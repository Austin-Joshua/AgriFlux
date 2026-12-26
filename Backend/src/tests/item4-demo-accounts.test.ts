/**
 * Item 4 Security Test: Server-Side Demo Account Restrictions
 * Verifies:
 *  1. Seeded demo accounts are marked isDemo=true, and production seeding never
 *     creates admin@agriflux.com with a default password.
 *  2. Demo user login includes isDemo=true in JWT and user payload.
 *  3. Demo users cannot change passwords, profiles, or roles (403), even if the
 *     JWT omits isDemo (checked against DB User.isDemo too).
 *  4. Demo users can only command simulated demo devices owned by them (403 on
 *     non-simulated devices or real users' fields/devices, even for demo admin).
 *  5. Demo users cannot read real users' IoT fields/devices (403).
 *  6. Login.tsx preserves Farmer and Agronomist demo pre-fill.
 */
import assert from 'assert';
import fs from 'fs';
import path from 'path';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import User from '../../../Database/Models/User';
import Farm from '../../../Database/Models/Farm';
import Field from '../../../Database/Models/Field';
import Device from '../../../Database/Models/Device';
import IoTReading from '../../../Database/Models/IoTReading';
import * as dbConfig from '../config/db';
import { env } from '../config/env';
import {
  changePassword,
  login,
  updateProfile,
  updateUserRole,
} from '../controllers/auth.controller';
import { getIoTData, issueActuatorCommand } from '../controllers/iot.controller';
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

export async function runItem4DemoAccountsTests(): Promise<
  { name: string; passed: boolean; error?: string }[]
> {
  const results: { name: string; passed: boolean; error?: string }[] = [];
  const mongod = await MongoMemoryServer.create();

  try {
    const modelMongoose = Farm.db.base;
    if (modelMongoose.connection.readyState !== 0) await modelMongoose.disconnect();
    await modelMongoose.connect(mongod.getUri());
    Object.defineProperty(dbConfig, 'isDBConnected', { get: () => true, configurable: true });

    // 1. seedDefaultAccounts marks seeded users isDemo=true and skips default-password admin in prod
    try {
      const origEnv = env.NODE_ENV;
      const origAllow = process.env.ALLOW_PRODUCTION_DEMO_SEEDING;
      const origAdminPw = process.env.DEMO_ADMIN_PASSWORD;
      (env as any).NODE_ENV = 'production';
      process.env.ALLOW_PRODUCTION_DEMO_SEEDING = 'true';
      delete process.env.DEMO_ADMIN_PASSWORD;

      try {
        await dbConfig.seedDefaultAccounts({ force: true, isCli: true });
      } finally {
        (env as any).NODE_ENV = origEnv;
        if (origAllow !== undefined) process.env.ALLOW_PRODUCTION_DEMO_SEEDING = origAllow;
        else delete process.env.ALLOW_PRODUCTION_DEMO_SEEDING;
        if (origAdminPw !== undefined) process.env.DEMO_ADMIN_PASSWORD = origAdminPw;
      }

      const seededFarmer: any = await User.findOne({ email: 'farmer@agriflux.com' }).lean();
      const seededAgro: any = await User.findOne({ email: 'agronomist@agriflux.com' }).lean();
      const seededAdmin: any = await User.findOne({ email: 'admin@agriflux.com' }).lean();
      assert.strictEqual(seededFarmer?.isDemo, true, 'Seeded farmer must have isDemo=true');
      assert.strictEqual(seededAgro?.isDemo, true, 'Seeded agronomist must have isDemo=true');
      assert.strictEqual(
        seededAdmin,
        null,
        'Production seeding must NOT create admin@agriflux.com with a default password'
      );
      results.push({
        name: 'Item 4: Seeded accounts marked isDemo=true; prod skips default-password demo admin',
        passed: true,
      });
    } catch (e: any) {
      results.push({
        name: 'Item 4: Seeded accounts marked isDemo=true; prod skips default-password demo admin',
        passed: false,
        error: e.message,
      });
    }

    // Create demo & real fixtures
    const pwHash = await bcrypt.hash('password123', 6);
    const demoFarmer: any =
      (await User.findOne({ email: 'farmer@agriflux.com' })) ||
      (await User.create({
        id: '11111111-1111-4111-8111-111111111111',
        email: 'farmer@agriflux.com',
        name: 'Demo Farmer',
        phone: '0000000001',
        password: pwHash,
        role: 'farmer',
        isDemo: true,
      }));
    const demoAdmin: any = await User.create({
      id: 'demo-admin-test-uuid-item4',
      email: 'demo-admin-test@agriflux.com',
      name: 'Demo Admin',
      phone: '0000000099',
      password: pwHash,
      role: 'admin',
      isDemo: true,
    });
    const realFarmer: any = await User.create({
      id: 'real-farmer-id-item4',
      email: 'real-farmer-item4@example.com',
      name: 'Real Farmer',
      phone: '9876500001',
      password: pwHash,
      role: 'farmer',
      isDemo: false,
    });

    const demoFarm = await Farm.create({
      ownerId: demoFarmer._id,
      name: 'Demo Farm',
      location: 'TN',
    });
    const demoField = await Field.create({
      farmId: demoFarm._id,
      ownerId: demoFarmer._id,
      fieldCode: 'DEMO-F1',
      name: 'Demo Field',
      areaHectares: 1,
    });
    await Device.create({
      deviceId: 'demo-sim-01',
      farmId: demoFarm._id,
      fieldId: demoField._id,
      ownerId: demoFarmer._id,
      deviceType: 'esp32_simulator',
      isSimulated: true,
      credentialHash: hashDeviceToken('tok-demo-sim'),
      status: 'active',
    });
    await Device.create({
      deviceId: 'demo-real-01',
      farmId: demoFarm._id,
      fieldId: demoField._id,
      ownerId: demoFarmer._id,
      deviceType: 'esp32_soil_node',
      isSimulated: false,
      credentialHash: hashDeviceToken('tok-demo-real'),
      status: 'active',
    });
    await IoTReading.create({
      deviceId: 'demo-sim-01',
      fieldId: String(demoField._id),
      userId: String(demoFarmer._id),
      moisture: 35,
      temperature: 28,
      humidity: 60,
      pumpStatus: false,
      isSimulated: true,
      status: 'healthy',
      rawTimestamp: new Date(),
    });

    const realFarm = await Farm.create({
      ownerId: realFarmer._id,
      name: 'Real Farm',
      location: 'TN',
    });
    const realField = await Field.create({
      farmId: realFarm._id,
      ownerId: realFarmer._id,
      fieldCode: 'REAL-F1',
      name: 'Real Field',
      areaHectares: 2,
    });
    await Device.create({
      deviceId: 'real-node-01',
      farmId: realFarm._id,
      fieldId: realField._id,
      ownerId: realFarmer._id,
      deviceType: 'esp32_soil_node',
      isSimulated: false,
      credentialHash: hashDeviceToken('tok-real-01'),
      status: 'active',
    });

    // 2. Demo login sets isDemo=true in JWT & response
    try {
      const res = mockRes();
      await login(
        { body: { identifier: 'farmer@agriflux.com', password: 'password123' } } as any,
        res
      );
      assert.strictEqual(res.statusCode, 200, `Expected 200 on demo login, got ${res.statusCode}`);
      const decoded: any = jwt.verify(res.body.token, env.JWT_SECRET);
      assert.strictEqual(decoded.isDemo, true, 'Demo JWT must contain isDemo=true');
      assert.strictEqual(
        res.body.user?.isDemo,
        true,
        'Demo login response must contain isDemo=true'
      );
      results.push({
        name: 'Item 4: Demo login sets isDemo=true in JWT and user payload',
        passed: true,
      });
    } catch (e: any) {
      results.push({
        name: 'Item 4: Demo login sets isDemo=true in JWT and user payload',
        passed: false,
        error: e.message,
      });
    }

    // 3. Demo users cannot change profile, password, or roles (403)
    try {
      const resProf = mockRes();
      await updateProfile(
        {
          user: { id: String(demoFarmer._id), role: 'farmer' }, // omit isDemo to verify DB check too
          body: { name: 'Hacked Demo' },
        } as any,
        resProf
      );
      assert.strictEqual(
        resProf.statusCode,
        403,
        `updateProfile expected 403, got ${resProf.statusCode}`
      );

      const resPw = mockRes();
      await changePassword(
        {
          user: { id: String(demoFarmer._id), role: 'farmer' },
          body: { currentPassword: 'password123', newPassword: 'NewPassword99' },
        } as any,
        resPw
      );
      assert.strictEqual(
        resPw.statusCode,
        403,
        `changePassword expected 403, got ${resPw.statusCode}`
      );

      const resRole = mockRes();
      await updateUserRole(
        {
          user: { id: String(demoAdmin._id), role: 'admin', isDemo: true },
          params: { userId: String(realFarmer._id) },
          body: { role: 'admin' },
        } as any,
        resRole
      );
      assert.strictEqual(
        resRole.statusCode,
        403,
        `updateUserRole expected 403, got ${resRole.statusCode}`
      );
      results.push({
        name: 'Item 4: Demo users blocked from changing profile, password, or roles (403)',
        passed: true,
      });
    } catch (e: any) {
      results.push({
        name: 'Item 4: Demo users blocked from changing profile, password, or roles (403)',
        passed: false,
        error: e.message,
      });
    }

    // 4. Demo user can command ONLY simulated demo device owned by them
    try {
      const resRealDev = await issueActuatorCommand({
        user: { id: String(demoFarmer._id), role: 'farmer', isDemo: true },
        fieldId: String(demoField._id),
        deviceId: 'demo-real-01',
        pumpStatus: false,
        channel: 'rest',
      });
      assert.strictEqual(
        resRealDev.statusCode,
        403,
        `Non-simulated device command expected 403, got ${resRealDev.statusCode}`
      );

      const resAdminDemoReal = await issueActuatorCommand({
        user: { id: String(demoAdmin._id), role: 'admin', isDemo: true },
        fieldId: String(realField._id),
        deviceId: 'real-node-01',
        pumpStatus: true,
        forceOverride: true,
        channel: 'rest',
      });
      assert.strictEqual(
        resAdminDemoReal.statusCode,
        403,
        `Demo admin commanding real user device expected 403, got ${resAdminDemoReal.statusCode}`
      );

      const resSimOk = await issueActuatorCommand({
        user: { id: String(demoFarmer._id), role: 'farmer', isDemo: true },
        fieldId: String(demoField._id),
        deviceId: 'demo-sim-01',
        pumpStatus: true,
        channel: 'rest',
      });
      assert.ok(
        resSimOk.statusCode >= 200 && resSimOk.statusCode < 300,
        `Simulated demo device command expected 2xx, got ${resSimOk.statusCode}: ${JSON.stringify(resSimOk.body)}`
      );
      results.push({
        name: 'Item 4: Demo users can command only owned simulated devices (403 on real/non-sim)',
        passed: true,
      });
    } catch (e: any) {
      results.push({
        name: 'Item 4: Demo users can command only owned simulated devices (403 on real/non-sim)',
        passed: false,
        error: e.message,
      });
    }

    // 5. Demo user (even demo admin) cannot read real user's field/device
    try {
      const resRead = mockRes();
      await getIoTData(
        {
          query: { fieldId: String(realField._id), deviceId: 'real-node-01' },
          user: { id: String(demoAdmin._id), role: 'admin', isDemo: true },
        } as any,
        resRead
      );
      assert.strictEqual(
        resRead.statusCode,
        403,
        `Demo admin reading real field expected 403, got ${resRead.statusCode}`
      );
      results.push({
        name: 'Item 4: Demo users (including demo admin) cannot read real users IoT data',
        passed: true,
      });
    } catch (e: any) {
      results.push({
        name: 'Item 4: Demo users (including demo admin) cannot read real users IoT data',
        passed: false,
        error: e.message,
      });
    }

    // 6. Login.tsx keeps Farmer & Agronomist demo pre-fill
    try {
      const loginTsx = fs.readFileSync(
        path.resolve(__dirname, '../../../Frontend/src/pages/Login.tsx'),
        'utf8'
      );
      assert.ok(loginTsx.includes('farmer@agriflux.com'), 'Login.tsx must keep farmer pre-fill');
      assert.ok(
        loginTsx.includes('agronomist@agriflux.com'),
        'Login.tsx must keep agronomist pre-fill'
      );
      assert.strictEqual(
        loginTsx.includes('admin123'),
        false,
        'Login.tsx must NOT pre-fill admin default password'
      );
      results.push({
        name: 'Item 4: Login.tsx keeps Farmer & Agronomist demo pre-fill without admin password',
        passed: true,
      });
    } catch (e: any) {
      results.push({
        name: 'Item 4: Login.tsx keeps Farmer & Agronomist demo pre-fill without admin password',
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
  runItem4DemoAccountsTests().then((r) => {
    for (const t of r) console.log(t.passed ? `PASS: ${t.name}` : `FAIL: ${t.name} -> ${t.error}`);
    process.exit(r.every((x) => x.passed) ? 0 : 1);
  });
}
