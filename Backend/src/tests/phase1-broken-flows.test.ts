/**
 * Phase 1 Behaviour Tests: Reset, Onboarding, Sensor-to-Pump, ACK Timeout/Late ACK, Consultation Status
 * Executes real controllers, MongoMemoryServer persistence, and the extracted iotAckState machine.
 */
import assert from 'assert';
import fs from 'fs';
import path from 'path';
import ts from 'typescript';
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

    // 4. Pump ACK timeout marks state UNKNOWN & asks to check physically; old telemetry/stale ACK ignored; STOP & late ACK reconcile state
    try {
      const ackPath = path.resolve(__dirname, '../../../Frontend/src/hooks/iotAckState.ts');
      const ackSource = fs.readFileSync(ackPath, 'utf8');
      const transpiled = ts.transpileModule(ackSource, {
        compilerOptions: {
          module: ts.ModuleKind.CommonJS,
          target: ts.ScriptTarget.ES2020,
        },
        fileName: ackPath,
      }).outputText;

      const mod: { exports: Record<string, any> } = { exports: {} };
      new Function('exports', 'module', 'require', transpiled)(mod.exports, mod, require);
      const {
        INITIAL_ACK_STATE,
        onCommandSent,
        onAckTimeout,
        onActuatorAck,
        onTelemetryPumpStatus,
      } = mod.exports;

      // ON sent -> timeout -> UNKNOWN
      const s1 = onCommandSent(INITIAL_ACK_STATE, {
        commandId: 'cmd-on-1',
        sentAt: 1000,
        targetPumpStatus: true,
      });
      assert.strictEqual(s1.pendingAck, true);
      assert.strictEqual(s1.pumpStateUnknown, false);
      assert.strictEqual(s1.pendingCommandId, 'cmd-on-1');
      assert.strictEqual(s1.pendingCommandSentAt, 1000);
      const s2 = onAckTimeout(s1);
      assert.strictEqual(s2.pendingAck, false);
      assert.strictEqual(s2.pumpStateUnknown, true);
      assert.ok(/UNKNOWN/.test(s2.controlError || '') && /physically/i.test(s2.controlError || ''));
      assert.strictEqual(s2.controlErrorNotice?.key, 'irrigation.ackTimeout');

      // Old, equal, or missing-timestamp telemetry MUST NOT clear UNKNOWN
      for (const badTs of [900, 1000, undefined, null]) {
        const sOld = onTelemetryPumpStatus(s2, true, badTs);
        assert.strictEqual(
          sOld.pumpStateUnknown,
          true,
          'Old telemetry must not clear UNKNOWN for ts=' + badTs
        );
        assert.strictEqual(
          sOld.pumpActive,
          false,
          'Old telemetry must not flip pumpActive for ts=' + badTs
        );
      }

      // Unrelated or missing commandId ACK MUST NOT clear UNKNOWN
      const sWrongAck = onActuatorAck(s2, {
        commandId: 'cmd-other-0',
        status: 'acknowledged',
        pumpStatus: true,
      });
      assert.strictEqual(sWrongAck.pumpStateUnknown, true);
      const sMissingIdAck = onActuatorAck(s2, { status: 'acknowledged', pumpStatus: true });
      assert.strictEqual(sMissingIdAck.pumpStateUnknown, true);

      // STOP sent while UNKNOWN: awaits hardware confirm (does not pretend pump stopped)
      const sStopSent = onCommandSent(
        { ...s2, pumpActive: true },
        { commandId: 'cmd-stop-2', sentAt: 2000, targetPumpStatus: false }
      );
      assert.strictEqual(sStopSent.pendingAck, true);
      assert.strictEqual(sStopSent.pumpStateUnknown, false);
      assert.strictEqual(
        sStopSent.pumpActive,
        true,
        'STOP send must not claim pump stopped before ACK'
      );

      // Matching ACK for STOP confirms OFF
      const sStopAck = onActuatorAck(sStopSent, {
        commandId: 'cmd-stop-2',
        status: 'acknowledged',
        pumpStatus: false,
      });
      assert.strictEqual(sStopAck.pendingAck, false);
      assert.strictEqual(sStopAck.pumpStateUnknown, false);
      assert.strictEqual(sStopAck.pumpActive, false);
      assert.strictEqual(sStopAck.controlError, null);

      // Matching late ACK for timed-out ON reconciles state with translated notice key
      const s3 = onActuatorAck(s2, {
        commandId: 'cmd-on-1',
        status: 'acknowledged',
        pumpStatus: true,
      });
      assert.strictEqual(s3.pumpStateUnknown, false);
      assert.strictEqual(s3.pumpActive, true);
      assert.strictEqual(s3.controlError, null);
      assert.ok(/Late hardware acknowledgement/i.test(s3.lateAckNotice || ''));
      assert.strictEqual(s3.lateAckNoticeMeta?.key, 'irrigation.ackLateConfirmed');
      assert.strictEqual(s3.lateAckNoticeMeta?.params?.state, 'ON');

      // Matching late failure ACK clears UNKNOWN with error notice key
      const sLateFail = onActuatorAck(s2, { commandId: 'cmd-on-1', status: 'failed' });
      assert.strictEqual(sLateFail.pumpStateUnknown, false);
      assert.ok(/physically/i.test(sLateFail.controlError || ''));
      assert.strictEqual(sLateFail.controlErrorNotice?.key, 'irrigation.ackLateFailed');

      // Fresh telemetry strictly after sentAt clears UNKNOWN
      const sLateTel = onTelemetryPumpStatus(s2, false, 2500);
      assert.strictEqual(sLateTel.pumpStateUnknown, false);
      assert.strictEqual(sLateTel.pumpActive, false);
      assert.ok(/Late telemetry update/i.test(sLateTel.lateAckNotice || ''));
      assert.strictEqual(sLateTel.lateAckNoticeMeta?.key, 'irrigation.ackLateTelemetry');

      results.push({
        name: 'Behaviour 4: Pump ACK timeout -> UNKNOWN, old telemetry/stale ACK ignored, STOP awaits confirm, late ACK reconciles',
        passed: true,
      });
    } catch (e: any) {
      results.push({
        name: 'Behaviour 4: Pump ACK timeout -> UNKNOWN, old telemetry/stale ACK ignored, STOP awaits confirm, late ACK reconciles',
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
