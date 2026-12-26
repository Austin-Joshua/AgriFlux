/**
 * Phase 1 Behaviour Tests: Reset, Onboarding, Sensor-to-Pump, ACK Timeout/Late ACK, Consultation Status
 * Executes real controllers, MongoMemoryServer persistence, and the extracted iotAckState machine.
 */
import assert from 'assert';
import { execFileSync } from 'child_process';
import path from 'path';
import { pathToFileURL } from 'url';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import User from '../../../Database/Models/User';
import Farm from '../../../Database/Models/Farm';
import Field from '../../../Database/Models/Field';
import Device from '../../../Database/Models/Device';
import IoTReading from '../../../Database/Models/IoTReading';
import Consultation from '../../../Database/Models/Consultation';
import * as dbConfig from '../config/db';
import { forgotPassword, updateProfile } from '../controllers/auth.controller';
import { issueActuatorCommand, postIoTData } from '../controllers/iot.controller';
import { updateConsultationStatus } from '../controllers/consultation.controller';
import { hashDeviceToken } from '../services/iot-domain.service';

const mockRes = () => {
  const res: any = {
    statusCode: 200,
    body: null,
    status(c: number) {
      this.statusCode = c;
      return this;
    },
    json(b: any) {
      this.body = b;
      return this;
    },
  };
  return res;
};

export async function runPhase1BrokenFlowsTests(): Promise<
  { name: string; passed: boolean; error?: string }[]
> {
  const results: { name: string; passed: boolean; error?: string }[] = [];
  const mongod = await MongoMemoryServer.create();

  try {
    const modelMongoose = Farm.db.base;
    if (modelMongoose.connection.readyState !== 0) await modelMongoose.disconnect();
    await modelMongoose.connect(mongod.getUri());
    Object.defineProperty(dbConfig, 'isDBConnected', { get: () => true, configurable: true });

    // 1. Password reset behaviour: returns honest 501 (never fake success), 400 on missing email
    try {
      const rMissing = mockRes();
      await forgotPassword({ body: {} } as any, rMissing);
      assert.strictEqual(rMissing.statusCode, 400);

      const rUnconfigured = mockRes();
      await forgotPassword({ body: { email: 'farmer@example.com' } } as any, rUnconfigured);
      assert.strictEqual(rUnconfigured.statusCode, 501);
      assert.strictEqual(rUnconfigured.body?.success, false);
      assert.strictEqual(rUnconfigured.body?.code, 'EMAIL_PROVIDER_NOT_CONFIGURED');

      results.push({
        name: 'Behaviour 1: forgotPassword returns 400 on missing email and honest 501 when email is unconfigured',
        passed: true,
      });
    } catch (e: any) {
      results.push({
        name: 'Behaviour 1: forgotPassword returns 400 on missing email and honest 501 when email is unconfigured',
        passed: false,
        error: e.message,
      });
    }

    // 2. Onboarding profile save behaviour via updateProfile (persists to MongoDB, rejects invalid input)
    try {
      const farmer = await User.create({
        id: 'onboard-farmer-uuid-1',
        name: 'New Farmer',
        email: 'onboard-test@example.com',
        password: 'hashed-password-placeholder',
        role: 'farmer',
        isDemo: false,
      });

      const rOk = mockRes();
      await updateProfile(
        {
          user: { id: String(farmer._id), role: 'farmer' },
          body: { farmName: 'Kaveri Delta Farm', location: 'Thanjavur, Tamil Nadu' },
        } as any,
        rOk
      );
      assert.strictEqual(
        rOk.statusCode,
        200,
        `Expected 200 on updateProfile, got ${rOk.statusCode}: ${JSON.stringify(rOk.body)}`
      );
      assert.strictEqual(rOk.body?.user?.farmName, 'Kaveri Delta Farm');
      assert.strictEqual(rOk.body?.user?.location, 'Thanjavur, Tamil Nadu');

      const reloaded: any = await User.findById(farmer._id).lean();
      assert.strictEqual(reloaded?.farmName, 'Kaveri Delta Farm');
      assert.strictEqual(reloaded?.location, 'Thanjavur, Tamil Nadu');

      const rBad = mockRes();
      await updateProfile(
        {
          user: { id: String(farmer._id), role: 'farmer' },
          body: { name: 'X' },
        } as any,
        rBad
      );
      assert.strictEqual(rBad.statusCode, 400);

      results.push({
        name: 'Behaviour 2: Onboarding updateProfile persists farmName/location and rejects invalid name (400)',
        passed: true,
      });
    } catch (e: any) {
      results.push({
        name: 'Behaviour 2: Onboarding updateProfile persists farmName/location and rejects invalid name (400)',
        passed: false,
        error: e.message,
      });
    }

    // 3. Sensor reading sent WITHOUT fieldId resolves from Device, then pump ON succeeds
    try {
      const ownerId = new mongoose.Types.ObjectId();
      const farm = await Farm.create({ ownerId, name: 'Delta Farm', location: 'Thanjavur' });
      const field = await Field.create({
        farmId: farm._id,
        ownerId,
        fieldCode: 'F-RESOLVE-1',
        name: 'South Paddy',
        areaHectares: 1.5,
      });
      await Device.create({
        deviceId: 'esp32-resolve-01',
        farmId: farm._id,
        fieldId: field._id,
        ownerId,
        deviceType: 'esp32_soil_node',
        isSimulated: false,
        credentialHash: hashDeviceToken('tok-resolve-01'),
        status: 'active',
      });

      // Before any reading, pump ON must be blocked (422 missing/stale telemetry)
      const beforeRes = await issueActuatorCommand({
        user: { id: String(ownerId), role: 'farmer' },
        fieldId: String(field._id),
        deviceId: 'esp32-resolve-01',
        pumpStatus: true,
        channel: 'rest',
      });
      assert.strictEqual(
        beforeRes.statusCode,
        422,
        `Expected 422 before sensor reading, got ${beforeRes.statusCode}`
      );

      // Post reading WITHOUT fieldId or farmId
      const postRes = mockRes();
      await postIoTData(
        {
          device: {
            deviceId: 'esp32-resolve-01',
            fieldId: field._id,
            farmId: farm._id,
            ownerId,
          },
          body: {
            deviceId: 'esp32-resolve-01',
            moisture: 32,
            temperature: 29,
            humidity: 60,
            pumpStatus: false,
          },
        } as any,
        postRes
      );
      assert.strictEqual(
        postRes.statusCode,
        200,
        `postIoTData failed: ${JSON.stringify(postRes.body)}`
      );
      assert.strictEqual(
        String(postRes.body?.data?.fieldId),
        String(field._id),
        'postIoTData must resolve fieldId from the linked Device record'
      );

      const savedReading: any = await IoTReading.findOne({ deviceId: 'esp32-resolve-01' })
        .sort({ createdAt: -1 })
        .lean();
      assert.strictEqual(String(savedReading?.fieldId), String(field._id));

      // Now pump ON for that field + device must succeed
      const pumpRes = await issueActuatorCommand({
        user: { id: String(ownerId), role: 'farmer' },
        fieldId: String(field._id),
        deviceId: 'esp32-resolve-01',
        pumpStatus: true,
        channel: 'rest',
      });
      assert.ok(
        pumpRes.statusCode >= 200 && pumpRes.statusCode < 300,
        `Expected 2xx on pump ON after reading without fieldId, got ${pumpRes.statusCode}: ${JSON.stringify(pumpRes.body)}`
      );

      results.push({
        name: 'Behaviour 3: Sensor reading without fieldId resolves from Device and unlocks pump ON',
        passed: true,
      });
    } catch (e: any) {
      results.push({
        name: 'Behaviour 3: Sensor reading without fieldId resolves from Device and unlocks pump ON',
        passed: false,
        error: e.message,
      });
    }

    // 4. Pump ACK timeout marks state UNKNOWN & asks to check physically; late ACK reconciles state
    try {
      const ackModuleUrl = pathToFileURL(
        path.resolve(__dirname, '../../../Frontend/src/hooks/iotAckState.ts')
      ).href;
      const script = `
        import assert from 'node:assert';
        import { INITIAL_ACK_STATE, onCommandSent, onAckTimeout, onActuatorAck, onTelemetryPumpStatus } from ${JSON.stringify(ackModuleUrl)};
        const s1 = onCommandSent(INITIAL_ACK_STATE);
        assert.strictEqual(s1.pendingAck, true);
        assert.strictEqual(s1.pumpStateUnknown, false);
        const s2 = onAckTimeout(s1);
        assert.strictEqual(s2.pendingAck, false);
        assert.strictEqual(s2.pumpStateUnknown, true);
        assert.ok(/UNKNOWN/.test(s2.controlError || '') && /physically/i.test(s2.controlError || ''));
        const s3 = onActuatorAck(s2, { status: 'acknowledged', pumpStatus: true });
        assert.strictEqual(s3.pumpStateUnknown, false);
        assert.strictEqual(s3.pumpActive, true);
        assert.strictEqual(s3.controlError, null);
        assert.ok(/Late hardware acknowledgement/i.test(s3.lateAckNotice || ''));
        const sLateFail = onActuatorAck(s2, { status: 'failed' });
        assert.strictEqual(sLateFail.pumpStateUnknown, false);
        assert.ok(/physically/i.test(sLateFail.controlError || ''));
        const sLateTel = onTelemetryPumpStatus(s2, false);
        assert.strictEqual(sLateTel.pumpStateUnknown, false);
        assert.strictEqual(sLateTel.pumpActive, false);
        assert.ok(/Late telemetry update/i.test(sLateTel.lateAckNotice || ''));
        console.log('ACK_STATE_OK');
      `;
      const out = execFileSync(process.execPath, ['--input-type=module', '-e', script], {
        encoding: 'utf8',
      });
      assert.ok(out.includes('ACK_STATE_OK'));

      results.push({
        name: 'Behaviour 4: Pump ACK timeout reports UNKNOWN + check physically, and late ACKs reconcile state',
        passed: true,
      });
    } catch (e: any) {
      results.push({
        name: 'Behaviour 4: Pump ACK timeout reports UNKNOWN + check physically, and late ACKs reconcile state',
        passed: false,
        error: e.message,
      });
    }

    // 5. Consultation status workflow: authorized agronomist confirms, wrong user refused, farmer cancels
    try {
      const farmerId = new mongoose.Types.ObjectId();
      const assignedAgroId = String(new mongoose.Types.ObjectId());
      const otherAgroId = String(new mongoose.Types.ObjectId());

      const booking = await Consultation.create({
        userId: farmerId,
        expertId: assignedAgroId,
        expertName: 'Dr. Kavitha',
        specialization: 'Paddy',
        date: '2026-12-29',
        time: '10:00',
        query: 'Yellowing leaves',
        status: 'pending',
      });

      const rWrongAgro = mockRes();
      await updateConsultationStatus(
        {
          params: { id: String(booking._id) },
          body: { status: 'confirmed' },
          user: { id: otherAgroId, role: 'agronomist', name: 'Other Doc' },
        } as any,
        rWrongAgro
      );
      assert.strictEqual(rWrongAgro.statusCode, 403);

      const rFarmerConfirm = mockRes();
      await updateConsultationStatus(
        {
          params: { id: String(booking._id) },
          body: { status: 'confirmed' },
          user: { id: String(farmerId), role: 'farmer' },
        } as any,
        rFarmerConfirm
      );
      assert.strictEqual(rFarmerConfirm.statusCode, 403);

      const rConfirm = mockRes();
      await updateConsultationStatus(
        {
          params: { id: String(booking._id) },
          body: { status: 'confirmed' },
          user: { id: assignedAgroId, role: 'agronomist', name: 'Dr. Kavitha' },
        } as any,
        rConfirm
      );
      assert.strictEqual(
        rConfirm.statusCode,
        200,
        `Expected 200 on assigned agronomist confirm, got ${rConfirm.statusCode}: ${JSON.stringify(rConfirm.body)}`
      );
      const afterConfirm: any = await Consultation.findById(booking._id).lean();
      assert.strictEqual(afterConfirm?.status, 'confirmed');

      const rCancel = mockRes();
      await updateConsultationStatus(
        {
          params: { id: String(booking._id) },
          body: { status: 'cancelled' },
          user: { id: String(farmerId), role: 'farmer' },
        } as any,
        rCancel
      );
      assert.strictEqual(rCancel.statusCode, 200);
      const afterCancel: any = await Consultation.findById(booking._id).lean();
      assert.strictEqual(afterCancel?.status, 'cancelled');

      results.push({
        name: 'Behaviour 5: updateConsultationStatus enforces ownership and persists confirmed/cancelled transitions',
        passed: true,
      });
    } catch (e: any) {
      results.push({
        name: 'Behaviour 5: updateConsultationStatus enforces ownership and persists confirmed/cancelled transitions',
        passed: false,
        error: e.message,
      });
    }
  } finally {
    Object.defineProperty(dbConfig, 'isDBConnected', { get: () => false, configurable: true });
    await Farm.db.base.disconnect().catch(() => {});
    await mongod.stop();
  }

  return results;
}

if (require.main === module) {
  runPhase1BrokenFlowsTests().then((r) => {
    for (const t of r) console.log(t.passed ? `PASS: ${t.name}` : `FAIL: ${t.name} -> ${t.error}`);
    process.exit(r.every((x) => x.passed) ? 0 : 1);
  });
}
