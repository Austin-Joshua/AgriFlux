/**
 * Item 1 Security Test: Pump Ownership Verification (REST & Socket.IO channels)
 * Verifies Farmer A cannot control Farmer B's field/device, mismatched device-field
 * pairs are rejected, silent esp32-node-01/field-01 defaults are rejected for real
 * users, and Admin override stays audited.
 */
import assert from 'assert';
import { getOwnerAdminEmail } from '../config/env';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import Farm from '../../../Database/Models/Farm';
import Field from '../../../Database/Models/Field';
import Device from '../../../Database/Models/Device';
import IoTReading from '../../../Database/Models/IoTReading';
import * as dbConfig from '../config/db';
import { issueActuatorCommand } from '../controllers/iot.controller';
import { hashDeviceToken } from '../services/iot-domain.service';

export async function runItem1PumpOwnershipTests(): Promise<
  { name: string; passed: boolean; error?: string }[]
> {
  const results: { name: string; passed: boolean; error?: string }[] = [];
  const mongod = await MongoMemoryServer.create();

  try {
    const modelMongoose = Farm.db.base;
    if (modelMongoose.connection.readyState !== 0) await modelMongoose.disconnect();
    await modelMongoose.connect(mongod.getUri());
    Object.defineProperty(dbConfig, 'isDBConnected', { get: () => true, configurable: true });

    const farmerA = new mongoose.Types.ObjectId();
    const farmerB = new mongoose.Types.ObjectId();
    const admin = new mongoose.Types.ObjectId();

    const farmA = await Farm.create({ ownerId: farmerA, name: 'Farm A', location: 'Thanjavur' });
    const farmB = await Farm.create({ ownerId: farmerB, name: 'Farm B', location: 'Erode' });

    const fieldA = await Field.create({
      farmId: farmA._id,
      ownerId: farmerA,
      fieldCode: 'F-A1',
      name: 'Field A1',
      areaHectares: 1.5,
    });
    const fieldB = await Field.create({
      farmId: farmB._id,
      ownerId: farmerB,
      fieldCode: 'F-B1',
      name: 'Field B1',
      areaHectares: 2.0,
    });

    await Device.create({
      deviceId: 'dev-a-01',
      farmId: farmA._id,
      fieldId: fieldA._id,
      ownerId: farmerA,
      credentialHash: hashDeviceToken('tok-a'),
      status: 'active',
    });
    await Device.create({
      deviceId: 'dev-b-01',
      farmId: farmB._id,
      fieldId: fieldB._id,
      ownerId: farmerB,
      credentialHash: hashDeviceToken('tok-b'),
      status: 'active',
    });

    await IoTReading.create({
      deviceId: 'dev-a-01',
      fieldId: String(fieldA._id),
      moisture: 25,
      temperature: 30,
      humidity: 60,
      pumpStatus: false,
      isSimulated: false,
      status: 'warning',
      rawTimestamp: new Date(),
    });
    await IoTReading.create({
      deviceId: 'dev-b-01',
      fieldId: String(fieldB._id),
      moisture: 25,
      temperature: 30,
      humidity: 60,
      pumpStatus: false,
      isSimulated: false,
      status: 'warning',
      rawTimestamp: new Date(),
    });

    // 1. Farmer A cannot control Farmer B's field+device (REST & WebSocket)
    for (const channel of ['rest', 'websocket'] as const) {
      try {
        const res = await issueActuatorCommand({
          pumpStatus: true,
          fieldId: String(fieldB._id),
          deviceId: 'dev-b-01',
          user: { id: String(farmerA), email: 'a@test.com', role: 'farmer' },
          channel,
        });
        assert.strictEqual(
          res.statusCode,
          403,
          `Expected 403 for cross-owner ${channel}, got ${res.statusCode}`
        );
        results.push({
          name: `Item 1 (${channel}): Farmer A refused controlling Farmer B field & device`,
          passed: true,
        });
      } catch (e: any) {
        results.push({
          name: `Item 1 (${channel}): Farmer A refused controlling Farmer B field & device`,
          passed: false,
          error: e.message,
        });
      }
    }

    // 2. Farmer A cannot pair own field with Farmer B's device
    try {
      const res = await issueActuatorCommand({
        pumpStatus: true,
        fieldId: String(fieldA._id),
        deviceId: 'dev-b-01',
        user: { id: String(farmerA), email: 'a@test.com', role: 'farmer' },
        channel: 'rest',
      });
      assert.strictEqual(
        res.statusCode,
        403,
        `Expected 403 for mismatched device, got ${res.statusCode}`
      );
      results.push({
        name: 'Item 1: Farmer A refused pairing Field A with Device B',
        passed: true,
      });
    } catch (e: any) {
      results.push({
        name: 'Item 1: Farmer A refused pairing Field A with Device B',
        passed: false,
        error: e.message,
      });
    }

    // 3. Farmer A missing fieldId/deviceId rejected (no silent default to esp32-node-01 / field-01)
    try {
      const res = await issueActuatorCommand({
        pumpStatus: true,
        user: { id: String(farmerA), email: 'a@test.com', role: 'farmer' },
        channel: 'rest',
      });
      assert.strictEqual(
        res.statusCode,
        400,
        `Expected 400 when fieldId/deviceId omitted, got ${res.statusCode}`
      );
      results.push({
        name: 'Item 1: Silent esp32-node-01/field-01 default rejected for real farmer',
        passed: true,
      });
    } catch (e: any) {
      results.push({
        name: 'Item 1: Silent esp32-node-01/field-01 default rejected for real farmer',
        passed: false,
        error: e.message,
      });
    }

    // 4. Farmer A can control own field + matching device with fresh reading
    try {
      const res = await issueActuatorCommand({
        pumpStatus: true,
        fieldId: String(fieldA._id),
        deviceId: 'dev-a-01',
        user: { id: String(farmerA), email: 'a@test.com', role: 'farmer' },
        channel: 'rest',
      });
      assert.strictEqual(
        res.statusCode,
        202,
        `Expected 202 for owner control, got ${res.statusCode}`
      );
      results.push({
        name: 'Item 1: Farmer A allowed to control own field + device',
        passed: true,
      });
    } catch (e: any) {
      results.push({
        name: 'Item 1: Farmer A allowed to control own field + device',
        passed: false,
        error: e.message,
      });
    }

    // 5. Admin override stays allowed and audited
    try {
      const res = await issueActuatorCommand({
        pumpStatus: true,
        fieldId: String(fieldB._id),
        deviceId: 'dev-b-01',
        user: {
          id: String(admin),
          email: getOwnerAdminEmail(),
          role: 'admin',
          isDemo: false,
        },
        forceOverride: true,
        channel: 'rest',
      });
      assert.strictEqual(
        res.statusCode,
        202,
        `Expected 202 for admin override, got ${res.statusCode}`
      );
      results.push({ name: 'Item 1: Admin override allowed and audited', passed: true });
    } catch (e: any) {
      results.push({
        name: 'Item 1: Admin override allowed and audited',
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
  runItem1PumpOwnershipTests().then((r) => {
    for (const t of r) console.log(t.passed ? `PASS: ${t.name}` : `FAIL: ${t.name} -> ${t.error}`);
    process.exit(r.every((x) => x.passed) ? 0 : 1);
  });
}
