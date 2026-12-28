/**
 * Suite 48: PR Security Hardening Verification
 * Tests for:
 * 1. POST /api/environmental/soil/ingest farmer field ownership, unverified forced fields, no overwrite (409)
 * 2. socialLogin random password hash (never bcrypt(googleUid + '_google_auth')) + dry-run-first migration script
 * 3. bookConsultation requires expertId matching role=agronomist and uses DB expertName
 * 4. Generic production 500 messages + server-side error logging
 */
import assert from 'assert';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import User from '../../../Database/Models/User';
import Farm from '../../../Database/Models/Farm';
import Field from '../../../Database/Models/Field';
import SoilObservation from '../../../Database/Models/SoilObservation';
import Consultation from '../../../Database/Models/Consultation';
import * as dbConfig from '../config/db';
import { env, getOwnerAdminEmail } from '../config/env';
import { ingestSoilData, getSatelliteNDVI } from '../controllers/environmental-data.controller';
import { SoilDataService } from '../services/soil-data.service';
import { socialLogin } from '../controllers/auth.controller';
import { fixLegacyGooglePasswords } from '../scripts/fix-legacy-google-passwords';
import { bookConsultation } from '../controllers/consultation.controller';
import { safeErr } from '../utils/errors';

const mockRes = () => {
  const res: any = {
    statusCode: 200,
    body: null,
    headers: {} as Record<string, string>,
    status(c: number) {
      this.statusCode = c;
      return this;
    },
    json(b: any) {
      this.body = b;
      return this;
    },
    cookie() {
      return this;
    },
    setHeader(k: string, v: string) {
      this.headers[k] = v;
      return this;
    },
  };
  return res;
};

export async function runSecurityHardeningSuite48Tests(): Promise<
  { name: string; passed: boolean; error?: string }[]
> {
  const results: { name: string; passed: boolean; error?: string }[] = [];
  const mongod = await MongoMemoryServer.create();
  const uri = mongod.getUri();
  const modelMongoose = User.db.base;
  const origIsDbConnected = dbConfig.isDBConnected;
  const origNodeEnv = env.NODE_ENV;
  const origFetch = global.fetch;

  // Earlier unit suites stub connection.readyState as a non-writable own property;
  // deleting the own shadow restores Mongoose's native prototype accessor.
  const restoreReadyState = (conn: any) => {
    if (Object.prototype.hasOwnProperty.call(conn, 'readyState')) {
      delete conn.readyState;
    }
  };
  restoreReadyState(modelMongoose.connection);
  restoreReadyState(mongoose.connection);

  if (modelMongoose.connection.readyState === 0) {
    await modelMongoose.connect(uri);
  }
  if (mongoose.connection.readyState === 0) {
    await mongoose.connect(uri);
  }
  Object.defineProperty(dbConfig, 'isDBConnected', { value: true, configurable: true });

  const run = async (name: string, fn: () => Promise<void>) => {
    try {
      await fn();
      results.push({ name, passed: true });
    } catch (err: any) {
      results.push({ name, passed: false, error: err?.message || String(err) });
    }
  };

  try {
    const farmerA = await User.create({
      id: crypto.randomUUID(),
      name: 'Farmer A',
      email: 'farmera-s48@example.com',
      password: await bcrypt.hash('ValidPass123', 10),
      role: 'farmer',
      emailVerified: true,
    });
    const farmerB = await User.create({
      id: crypto.randomUUID(),
      name: 'Farmer B',
      email: 'farmerb-s48@example.com',
      password: await bcrypt.hash('ValidPass123', 10),
      role: 'farmer',
      emailVerified: true,
    });
    const agro = await User.create({
      id: crypto.randomUUID(),
      name: 'Dr. Real Agronomist',
      email: 'agro-s48@example.com',
      password: await bcrypt.hash('ValidPass123', 10),
      role: 'agronomist',
      emailVerified: true,
    });

    const farmA = await Farm.create({
      ownerId: String(farmerA._id),
      name: 'Farm A',
      location: 'Thanjavur, TN',
      coordinates: { latitude: 10.7955, longitude: 79.1055 },
    });
    const fieldA = await Field.create({
      farmId: farmA._id,
      ownerId: String(farmerA._id),
      fieldCode: 'FA-01',
      name: 'Plot A1',
      areaHectares: 1.5,
      cropType: 'Rice',
    });

    const farmB = await Farm.create({
      ownerId: String(farmerB._id),
      name: 'Farm B',
      location: 'Madurai, TN',
    });
    const fieldB = await Field.create({
      farmId: farmB._id,
      ownerId: String(farmerB._id),
      fieldCode: 'FB-01',
      name: 'Plot B1',
      areaHectares: 2.0,
      cropType: 'Wheat',
    });

    // 1. Soil ingest: farmer ownership, forced unverified provenance, no overwrite (409)
    await run(
      'Suite48 1: soil/ingest blocks missing/foreign fieldId, forces unverified farmer fields, and blocks overwrite (409)',
      async () => {
        const resNoField = mockRes();
        await ingestSoilData(
          {
            user: { id: String(farmerA._id), role: 'farmer', isDemo: false },
            body: { latitude: 10.79, longitude: 79.1, ph: 6.5, sampleDate: '2026-05-01' },
          } as any,
          resNoField
        );
        assert.strictEqual(resNoField.statusCode, 403, 'Missing fieldId must return 403');

        const resForeign = mockRes();
        await ingestSoilData(
          {
            user: { id: String(farmerA._id), role: 'farmer', isDemo: false },
            body: {
              fieldId: String(fieldB._id),
              latitude: 10.79,
              longitude: 79.1,
              ph: 6.5,
              sampleDate: '2026-05-01',
            },
          } as any,
          resForeign
        );
        assert.strictEqual(resForeign.statusCode, 403, 'Foreign fieldId must return 403');

        const resOwned = mockRes();
        await ingestSoilData(
          {
            user: { id: String(farmerA._id), role: 'farmer', isDemo: false },
            body: {
              fieldId: String(fieldA._id),
              latitude: 10.7955,
              longitude: 79.1055,
              ph: 6.6,
              sampleDate: '2026-05-01T00:00:00.000Z',
              samplingDepthBottomCm: 15,
              status: 'verified',
              source: 'Spoofed ICAR Lab',
              dataType: 'laboratory_soil_test',
            },
          } as any,
          resOwned
        );
        assert.strictEqual(
          resOwned.statusCode,
          201,
          `Owned field must succeed: ${JSON.stringify(resOwned.body)}`
        );
        assert.strictEqual(resOwned.body.data.status, 'unverified');
        assert.strictEqual(resOwned.body.data.source, 'farmer_submitted');
        assert.strictEqual(resOwned.body.data.dataType, 'farmer_submitted_soil_record');
        assert.strictEqual(resOwned.body.data.ownerId, String(farmerA._id));
        assert.strictEqual(resOwned.body.data.fieldId, String(fieldA._id));

        // Attempt overwrite of same fieldA + lat/lon/date/depth -> must be rejected with 409
        const resOverwrite = mockRes();
        await ingestSoilData(
          {
            user: { id: String(farmerA._id), role: 'farmer', isDemo: false },
            body: {
              fieldId: String(fieldA._id),
              latitude: 10.7955,
              longitude: 79.1055,
              ph: 9.2,
              sampleDate: '2026-05-01T00:00:00.000Z',
              samplingDepthBottomCm: 15,
            },
          } as any,
          resOverwrite
        );
        assert.strictEqual(resOverwrite.statusCode, 409, 'Overwrite attempt must return 409');

        const persisted = await SoilObservation.findOne({
          'coordinates.latitude': 10.7955,
          'coordinates.longitude': 79.1055,
        }).lean();
        assert.ok(persisted);
        assert.strictEqual((persisted as any).ph, 6.6, 'Original pH must remain untouched');
        assert.strictEqual((persisted as any).status, 'unverified');

        // Unverified farmer record must not surface as public latest soil profile
        const profile = await SoilDataService.getLatestSoilProfile({
          latitude: 10.7955,
          longitude: 79.1055,
        });
        assert.notStrictEqual(profile.data?.status, 'unverified');
      }
    );

    // 2. socialLogin random password + dry-run-first fix-legacy-google-passwords script
    await run(
      'Suite48 2: socialLogin stores random password hash and migration script rotates legacy hashes dry-run-first',
      async () => {
        const googleUid = 'g-uid-suite48-unique';
        const googleEmail = 'google-new-s48@example.com';

        const headerB64 = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString(
          'base64'
        );
        const payloadB64 = Buffer.from(
          JSON.stringify({
            uid: googleUid,
            user_id: googleUid,
            email: googleEmail,
            email_verified: true,
            name: 'Google Farmer S48',
          })
        ).toString('base64');
        const fakeIdToken = `${headerB64}.${payloadB64}.sig`;

        const resSocial = mockRes();
        await socialLogin({ body: { idToken: fakeIdToken, provider: 'google' } } as any, resSocial);
        assert.strictEqual(
          resSocial.statusCode,
          201,
          `socialLogin failed: ${JSON.stringify(resSocial.body)}`
        );

        const newUser: any = await User.findOne({ email: googleEmail }).select('+password').lean();
        assert.ok(newUser);
        const matchesPredictable = await bcrypt.compare(
          `${googleUid}_google_auth`,
          newUser.password
        );
        assert.strictEqual(
          matchesPredictable,
          false,
          'socialLogin must never store bcrypt(googleUid + _google_auth)'
        );

        // Seed a legacy Google account still using bcrypt(googleUid + '_google_auth')
        const legacyUid = 'legacy-google-uid-48';
        const legacyUser = await User.create({
          id: crypto.randomUUID(),
          name: 'Legacy Google User',
          email: 'legacy-google-s48@example.com',
          googleId: legacyUid,
          password: await bcrypt.hash(`${legacyUid}_google_auth`, 10),
          role: 'farmer',
          emailVerified: true,
          tokenVersion: 1,
        });

        const dryRes = await fixLegacyGooglePasswords({ apply: false });
        assert.strictEqual(dryRes.dryRun, true);
        assert.strictEqual(dryRes.matchedCount, 1);
        assert.strictEqual(dryRes.modifiedCount, 0);

        const stillLegacy: any = await User.findById(legacyUser._id).select('+password').lean();
        assert.strictEqual(
          await bcrypt.compare(`${legacyUid}_google_auth`, stillLegacy.password),
          true,
          'Dry run must not modify database'
        );

        const applyRes = await fixLegacyGooglePasswords({ apply: true });
        assert.strictEqual(applyRes.dryRun, false);
        assert.strictEqual(applyRes.matchedCount, 1);
        assert.strictEqual(applyRes.modifiedCount, 1);

        const fixed: any = await User.findById(legacyUser._id)
          .select('+password tokenVersion')
          .lean();
        assert.strictEqual(
          await bcrypt.compare(`${legacyUid}_google_auth`, fixed.password),
          false,
          'Applied migration must invalidate legacy predictable password'
        );
        assert.strictEqual(fixed.tokenVersion, 2, 'Applied migration must bump tokenVersion');
      }
    );

    // 3. bookConsultation requires role=agronomist and uses expert's DB name
    await run(
      'Suite48 3: bookConsultation rejects non-agronomist/missing expertId and uses authoritative DB expertName',
      async () => {
        const resNonExistent = mockRes();
        await bookConsultation(
          {
            user: { id: String(farmerA._id), role: 'farmer' },
            body: {
              expertId: 'non-existent-expert',
              expertName: 'Spoofed Name',
              specialization: 'Soil',
              date: '2026-12-30',
              time: '10:00',
              query: 'Need advice on rice leaf blast management urgently.',
            },
          } as any,
          resNonExistent
        );
        assert.strictEqual(resNonExistent.statusCode, 400);

        const resFarmerExpert = mockRes();
        await bookConsultation(
          {
            user: { id: String(farmerA._id), role: 'farmer' },
            body: {
              expertId: String(farmerB._id),
              expertName: 'Fake Doctor',
              specialization: 'Soil',
              date: '2026-12-30',
              time: '10:30',
              query: 'Need advice on rice leaf blast management urgently.',
            },
          } as any,
          resFarmerExpert
        );
        assert.strictEqual(
          resFarmerExpert.statusCode,
          400,
          'Farmer account cannot be booked as expert'
        );

        const resOk = mockRes();
        await bookConsultation(
          {
            user: { id: String(farmerA._id), role: 'farmer' },
            body: {
              expertId: String(agro._id),
              expertName: 'Spoofed Expert Name',
              specialization: 'Soil Science',
              date: '2026-12-30',
              time: '11:00',
              query: 'Need advice on rice leaf blast management urgently.',
            },
          } as any,
          resOk
        );
        assert.strictEqual(
          resOk.statusCode,
          201,
          `Booking valid agronomist failed: ${JSON.stringify(resOk.body)}`
        );
        assert.strictEqual(resOk.body.data.expertName, 'Dr. Real Agronomist');

        const saved = await Consultation.findById(resOk.body.data._id).lean();
        assert.strictEqual((saved as any).expertName, 'Dr. Real Agronomist');
      }
    );

    // 4. Generic production 500 messages + server-side error logging
    await run(
      'Suite48 4: Production 500 responses return generic messages and log error details server-side',
      async () => {
        const logged: any[] = [];
        const origConsoleError = console.error;
        console.error = (...args: any[]) => logged.push(args);
        (env as any).NODE_ENV = 'production';
        try {
          const masked = safeErr(
            new Error('SECRET_MONGO_HOST_INTERNAL_DETAIL'),
            'Internal server error.',
            'test'
          );
          assert.strictEqual(masked, 'Internal server error.');
          assert.ok(
            logged.some((entry) => entry.join(' ').includes('SECRET_MONGO_HOST_INTERNAL_DETAIL')),
            'safeErr must log details server-side in production'
          );

          // Verify getSatelliteNDVI masks 500 errors cleanly in production
          const resSat = mockRes();
          const origFind = (await import('../../../Database/Models/SatelliteObservation')).default
            .find;
          (await import('../../../Database/Models/SatelliteObservation')).default.find = (() => {
            throw new Error('RAW_DRIVER_STACK_LEAK');
          }) as any;
          try {
            await getSatelliteNDVI(
              { query: {}, user: { id: 'u1', email: getOwnerAdminEmail(), role: 'admin' } } as any,
              resSat
            );
          } finally {
            (await import('../../../Database/Models/SatelliteObservation')).default.find = origFind;
          }
          assert.strictEqual(resSat.statusCode, 500);
          assert.ok(!JSON.stringify(resSat.body).includes('RAW_DRIVER_STACK_LEAK'));
          assert.ok(
            logged.some((entry) => entry.join(' ').includes('RAW_DRIVER_STACK_LEAK')),
            'Satellite 500 handler must log details server-side'
          );
        } finally {
          console.error = origConsoleError;
          (env as any).NODE_ENV = origNodeEnv;
        }
      }
    );
  } finally {
    global.fetch = origFetch;
    (env as any).NODE_ENV = origNodeEnv;
    Object.defineProperty(dbConfig, 'isDBConnected', {
      value: origIsDbConnected,
      configurable: true,
    });
    if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
    if (modelMongoose !== mongoose && modelMongoose.connection.readyState !== 0) {
      await modelMongoose.disconnect();
    }
    await mongod.stop();
  }

  return results;
}
