/**
 * Item 2 Security Test: IoT Data Isolation, Socket Rooms & Agronomist Access
 * Verifies Farmer A cannot read Farmer B's IoT readings, history, or actuator state,
 * unscoped requests do not return global state to unrelated users, sockets are not
 * auto-joined to field-01/esp32-node-01, and agronomists only access fields for
 * farmers who have an assigned Consultation with them.
 */
import assert from 'assert';
import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import Farm from '../../../Database/Models/Farm';
import Field from '../../../Database/Models/Field';
import Device from '../../../Database/Models/Device';
import IoTReading from '../../../Database/Models/IoTReading';
import Consultation from '../../../Database/Models/Consultation';
import * as dbConfig from '../config/db';
import { getActuatorState, getIoTData, getIoTHistory } from '../controllers/iot.controller';
import { canUserAccessField, hashDeviceToken } from '../services/iot-domain.service';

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

export async function runItem2DataIsolationTests(): Promise<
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
    const agroAssigned = new mongoose.Types.ObjectId();
    const agroUnassigned = new mongoose.Types.ObjectId();

    const farmB = await Farm.create({ ownerId: farmerB, name: 'Farm B', location: 'Erode' });
    const fieldB = await Field.create({
      farmId: farmB._id,
      ownerId: farmerB,
      fieldCode: 'F-B2',
      name: 'Field B2',
      areaHectares: 2.0,
    });
    await Device.create({
      deviceId: 'dev-b-iso',
      farmId: farmB._id,
      fieldId: fieldB._id,
      ownerId: farmerB,
      credentialHash: hashDeviceToken('tok-b-iso'),
      status: 'active',
    });
    await IoTReading.create({
      deviceId: 'dev-b-iso',
      fieldId: String(fieldB._id),
      userId: String(farmerB),
      moisture: 33,
      temperature: 29,
      humidity: 58,
      pumpStatus: false,
      isSimulated: false,
      status: 'warning',
      rawTimestamp: new Date(),
    });
    await Consultation.create({
      userId: String(farmerB),
      expertId: String(agroAssigned),
      expertName: 'Assigned Agronomist',
      specialization: 'Rice',
      date: '2026-12-27',
      time: '10:00',
      query: 'Leaf review',
      status: 'confirmed',
    });

    // 1. Farmer A cannot read Farmer B's getIoTData
    try {
      const res = mockRes();
      await getIoTData(
        {
          query: { fieldId: String(fieldB._id), deviceId: 'dev-b-iso' },
          user: { id: String(farmerA), role: 'farmer' },
        } as any,
        res
      );
      assert.strictEqual(res.statusCode, 403, `Expected 403, got ${res.statusCode}`);
      results.push({
        name: 'Item 2: getIoTData blocks cross-farmer field/device read',
        passed: true,
      });
    } catch (e: any) {
      results.push({
        name: 'Item 2: getIoTData blocks cross-farmer field/device read',
        passed: false,
        error: e.message,
      });
    }

    // 2. Farmer A cannot read Farmer B's getIoTHistory
    try {
      const res = mockRes();
      await getIoTHistory(
        {
          query: { fieldId: String(fieldB._id), deviceId: 'dev-b-iso' },
          user: { id: String(farmerA), role: 'farmer' },
        } as any,
        res
      );
      assert.strictEqual(res.statusCode, 403, `Expected 403, got ${res.statusCode}`);
      results.push({
        name: 'Item 2: getIoTHistory blocks cross-farmer field/device read',
        passed: true,
      });
    } catch (e: any) {
      results.push({
        name: 'Item 2: getIoTHistory blocks cross-farmer field/device read',
        passed: false,
        error: e.message,
      });
    }

    // 3. Farmer A unscoped getIoTData & getActuatorState must NOT return global latest/active state
    try {
      const resData = mockRes();
      await getIoTData(
        { query: {}, user: { id: String(farmerA), role: 'farmer' } } as any,
        resData
      );
      assert.strictEqual(
        resData.statusCode,
        400,
        `Expected 400 on unscoped getIoTData, got ${resData.statusCode}`
      );

      const resAct = mockRes();
      await getActuatorState(
        { query: {}, user: { id: String(farmerA), role: 'farmer' } } as any,
        resAct
      );
      assert.strictEqual(
        resAct.statusCode,
        400,
        `Expected 400 on unscoped getActuatorState, got ${resAct.statusCode}`
      );
      results.push({
        name: 'Item 2: Unscoped getIoTData and getActuatorState do not leak global state',
        passed: true,
      });
    } catch (e: any) {
      results.push({
        name: 'Item 2: Unscoped getIoTData and getActuatorState do not leak global state',
        passed: false,
        error: e.message,
      });
    }

    // 4. Agronomist access decided by assigned consultation, NOT global wildcard
    try {
      const denied = await canUserAccessField(
        { id: String(agroUnassigned), role: 'agronomist' },
        String(fieldB._id)
      );
      const allowed = await canUserAccessField(
        { id: String(agroAssigned), role: 'agronomist' },
        String(fieldB._id)
      );
      assert.strictEqual(denied, false, 'Unassigned agronomist must NOT access Field B');
      assert.strictEqual(allowed, true, 'Assigned agronomist SHOULD access Field B');
      results.push({
        name: 'Item 2: Agronomist access scoped strictly to assigned consultations',
        passed: true,
      });
    } catch (e: any) {
      results.push({
        name: 'Item 2: Agronomist access scoped strictly to assigned consultations',
        passed: false,
        error: e.message,
      });
    }

    // 5. Socket.IO must NOT auto-join every user socket to field-01 / esp32-node-01
    try {
      const srv = fs.readFileSync(path.resolve(__dirname, '../server.ts'), 'utf8');
      assert.strictEqual(
        srv.includes("socket.join('field:field-01')"),
        false,
        'server.ts must NOT auto-join sockets to field:field-01'
      );
      assert.strictEqual(
        srv.includes("socket.join('device:esp32-node-01')"),
        false,
        'server.ts must NOT auto-join sockets to device:esp32-node-01'
      );
      results.push({
        name: 'Item 2: Socket.IO no longer auto-joins sockets to field-01 or esp32-node-01',
        passed: true,
      });
    } catch (e: any) {
      results.push({
        name: 'Item 2: Socket.IO no longer auto-joins sockets to field-01 or esp32-node-01',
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
  runItem2DataIsolationTests().then((r) => {
    for (const t of r) console.log(t.passed ? `PASS: ${t.name}` : `FAIL: ${t.name} -> ${t.error}`);
    process.exit(r.every((x) => x.passed) ? 0 : 1);
  });
}
