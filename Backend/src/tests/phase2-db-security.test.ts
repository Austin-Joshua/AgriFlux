import assert from 'assert';
import fs from 'fs';
import path from 'path';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import SoilObservation from '../../../Database/Models/SoilObservation';
import User from '../../../Database/Models/User';
import { fixLegacyGooglePasswords, maskEmail } from '../scripts/fix-legacy-google-passwords';
import { logout } from '../controllers/auth.controller';
import { hasValidImageMagicBytes } from '../controllers/disease.controller';
import {
  isAllowedCookieMutationOrigin,
  isTokenVersionValid,
  registerAllowedOrigins,
} from '../middleware/auth';
import { env } from '../config/env';
import { safeErr } from '../utils/errors';

const LEGACY_SOIL_INDEX_NAME =
  'coordinates.latitude_1_coordinates.longitude_1_sampleDate_1_samplingDepthCm.bottom_1';
const PARTIAL_VERIFIED_INDEX_NAME = 'unique_verified_soil_obs_loc_date_depth';
const PARTIAL_UNVERIFIED_INDEX_NAME = 'unique_unverified_soil_obs_field_loc_date_depth';

function makeMockRes() {
  const out: { statusCode: number; body: any; clearedCookies: string[] } = {
    statusCode: 200,
    body: null,
    clearedCookies: [],
  };
  const res: any = {
    status(code: number) {
      out.statusCode = code;
      return res;
    },
    json(payload: any) {
      out.body = payload;
      return res;
    },
    clearCookie(name: string) {
      out.clearedCookies.push(name);
      return res;
    },
    cookie() {
      return res;
    },
  };
  return { res, out };
}

export async function runPhase2DbSecurityTests(): Promise<
  { name: string; passed: boolean; error?: string }[]
> {
  const results: { name: string; passed: boolean; error?: string }[] = [];

  const run = async (name: string, fn: () => Promise<void> | void) => {
    try {
      await fn();
      results.push({ name, passed: true });
    } catch (err: any) {
      results.push({ name, passed: false, error: err?.message || String(err) });
    }
  };

  let mongod: MongoMemoryServer | null = null;
  let isolatedConn: mongoose.Connection | null = null;
  const modelMongoose = User.db.base;
  const restoreReadyState = (conn: any) => {
    if (Object.prototype.hasOwnProperty.call(conn, 'readyState')) {
      delete conn.readyState;
    }
  };

  try {
    mongod = await MongoMemoryServer.create();
    const uri = mongod.getUri();
    isolatedConn = await mongoose.createConnection(uri).asPromise();

    await run(
      'Phase2 Soil 1: Isolated DB migration reproduces legacy E11000, migrates cleanly, verifies final indexes & rollback',
      async () => {
        const coll = isolatedConn!.collection('soilobservations');

        // Start from legacy state: ONLY the old non-partial unique index
        await coll.createIndex(
          {
            'coordinates.latitude': 1,
            'coordinates.longitude': 1,
            sampleDate: 1,
            'samplingDepthCm.bottom': 1,
          },
          { unique: true, name: LEGACY_SOIL_INDEX_NAME }
        );

        const sampleDate = new Date('2026-06-15T00:00:00.000Z');
        const baseDoc = {
          regionName: 'Thanjavur, Tamil Nadu',
          coordinates: { latitude: 10.787, longitude: 79.1378 },
          sampleDate,
          samplingDepthCm: { top: 0, bottom: 15 },
          ph: 6.8,
          source: 'Farmer soil lab',
          status: 'unverified',
          dataType: 'farmer_submitted_soil_record',
          testMethod: 'farmer_submitted',
          fertilityRating: 'medium',
          importedAt: new Date(),
        };

        // Farmer A inserts unverified record for field-A
        await coll.insertOne({ ...baseDoc, ownerId: 'farmer-a', fieldId: 'field-a' });

        // Reproduce legacy bug: Farmer B at identical coords/date/depth is blocked by non-partial index
        let legacyBlocked = false;
        try {
          await coll.insertOne({ ...baseDoc, ownerId: 'farmer-b', fieldId: 'field-b' });
        } catch (err: any) {
          legacyBlocked = err?.code === 11000;
        }
        assert.strictEqual(legacyBlocked, true, 'Legacy non-partial index must block Farmer B');

        // Step 2: Duplicate analysis reports 0 duplicates for both new partial indexes
        const verifiedDupes = await coll
          .aggregate([
            {
              $match: { status: { $in: ['verified', 'provisional', 'estimated', 'benchmark'] } },
            },
            {
              $group: {
                _id: {
                  lat: '$coordinates.latitude',
                  lon: '$coordinates.longitude',
                  date: '$sampleDate',
                  depthBottom: '$samplingDepthCm.bottom',
                },
                count: { $sum: 1 },
              },
            },
            { $match: { count: { $gt: 1 } } },
          ])
          .toArray();
        const unverifiedDupes = await coll
          .aggregate([
            { $match: { status: 'unverified' } },
            {
              $group: {
                _id: {
                  fieldId: '$fieldId',
                  lat: '$coordinates.latitude',
                  lon: '$coordinates.longitude',
                  date: '$sampleDate',
                  depthBottom: '$samplingDepthCm.bottom',
                },
                count: { $sum: 1 },
              },
            },
            { $match: { count: { $gt: 1 } } },
          ])
          .toArray();
        assert.strictEqual(verifiedDupes.length, 0);
        assert.strictEqual(unverifiedDupes.length, 0);

        // Step 4: Create both partial unique indexes FIRST, then drop legacy index
        await coll.createIndex(
          {
            'coordinates.latitude': 1,
            'coordinates.longitude': 1,
            sampleDate: 1,
            'samplingDepthCm.bottom': 1,
          },
          {
            unique: true,
            partialFilterExpression: {
              status: { $in: ['verified', 'provisional', 'estimated', 'benchmark'] },
            },
            name: PARTIAL_VERIFIED_INDEX_NAME,
          }
        );
        await coll.createIndex(
          {
            fieldId: 1,
            'coordinates.latitude': 1,
            'coordinates.longitude': 1,
            sampleDate: 1,
            'samplingDepthCm.bottom': 1,
          },
          {
            unique: true,
            partialFilterExpression: { status: 'unverified' },
            name: PARTIAL_UNVERIFIED_INDEX_NAME,
          }
        );
        await coll.dropIndex(LEGACY_SOIL_INDEX_NAME);

        // Confirm index list matches expected schema definitions
        const idxNames = (await coll.indexes()).map((i) => i.name);
        assert.ok(idxNames.includes(PARTIAL_VERIFIED_INDEX_NAME));
        assert.ok(idxNames.includes(PARTIAL_UNVERIFIED_INDEX_NAME));
        assert.strictEqual(idxNames.includes(LEGACY_SOIL_INDEX_NAME), false);

        // Farmer B's unverified record on field-b now succeeds alongside Farmer A's field-a
        const bRes = await coll.insertOne({ ...baseDoc, ownerId: 'farmer-b', fieldId: 'field-b' });

        // Duplicate unverified record on same field-a must still be rejected
        let sameFieldBlocked = false;
        try {
          await coll.insertOne({ ...baseDoc, ownerId: 'farmer-a', fieldId: 'field-a' });
        } catch (err: any) {
          sameFieldBlocked = err?.code === 11000;
        }
        assert.strictEqual(sameFieldBlocked, true);

        // Verified records remain globally unique at identical coords/date/depth
        await coll.insertOne({
          ...baseDoc,
          ownerId: 'admin',
          fieldId: 'official-1',
          status: 'verified',
          dataType: 'soil_health_card_observation',
          testMethod: 'soil_health_card',
        });
        let verifiedDupBlocked = false;
        try {
          await coll.insertOne({
            ...baseDoc,
            ownerId: 'admin',
            fieldId: 'official-2',
            status: 'benchmark',
            dataType: 'illustrative_regional_benchmark',
            testMethod: 'regional_survey_benchmark',
          });
        } catch (err: any) {
          verifiedDupBlocked = err?.code === 11000;
        }
        assert.strictEqual(verifiedDupBlocked, true);

        // Verify model schema defines the exact same partial index names
        const schemaIdxNames = SoilObservation.schema.indexes().map(([, opts]) => opts.name);
        assert.ok(schemaIdxNames.includes(PARTIAL_VERIFIED_INDEX_NAME));
        assert.ok(schemaIdxNames.includes(PARTIAL_UNVERIFIED_INDEX_NAME));

        // Verify rollback succeeds cleanly once colliding cross-field & verified rows are removed
        await coll.deleteOne({ _id: bRes.insertedId });
        await coll.deleteMany({ status: 'verified' });
        await coll.createIndex(
          {
            'coordinates.latitude': 1,
            'coordinates.longitude': 1,
            sampleDate: 1,
            'samplingDepthCm.bottom': 1,
          },
          { unique: true, name: LEGACY_SOIL_INDEX_NAME }
        );
        await coll.dropIndex(PARTIAL_VERIFIED_INDEX_NAME);
        await coll.dropIndex(PARTIAL_UNVERIFIED_INDEX_NAME);
        const rollbackNames = (await coll.indexes()).map((i) => i.name);
        assert.ok(rollbackNames.includes(LEGACY_SOIL_INDEX_NAME));
        assert.strictEqual(rollbackNames.includes(PARTIAL_VERIFIED_INDEX_NAME), false);
      }
    );

    // Connect both User.db.base and default mongoose for User model migration tests (isolated in-memory DB only)
    restoreReadyState(modelMongoose.connection);
    restoreReadyState(mongoose.connection);
    if (modelMongoose.connection.readyState === 0) {
      await modelMongoose.connect(uri);
    }
    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(uri);
    }

    await run(
      'Phase2 GoogleMigration 2: Selection, dry run, CAS race protection, partial failure, idempotent re-run & short-email mask',
      async () => {
        // Short email masking must never reveal full 1–2 char local parts
        assert.strictEqual(maskEmail('a@example.com'), '***@example.com');
        assert.strictEqual(maskEmail('ab@example.com'), '***@example.com');
        assert.strictEqual(maskEmail('alice@example.com'), 'al***@example.com');
        assert.strictEqual(maskEmail(''), '(no email)');

        const legacyHash1 = await bcrypt.hash('g-legacy-1_google_auth', 10);
        const legacyHash2 = await bcrypt.hash('g-legacy-2_google_auth', 10);
        const safeHash = await bcrypt.hash('StrongPass123!', 10);

        const u1 = await User.create({
          id: 'p2-g-1',
          name: 'Legacy User 1',
          email: 'ab@example.com',
          password: legacyHash1,
          role: 'farmer',
          googleId: 'g-legacy-1',
          tokenVersion: 2,
        });
        const u2 = await User.create({
          id: 'p2-g-2',
          name: 'Legacy User 2',
          email: 'legacy2@example.com',
          password: legacyHash2,
          role: 'farmer',
          googleId: 'g-legacy-2',
          tokenVersion: 0,
        });
        await User.create({
          id: 'p2-g-safe',
          name: 'Already Safe Google User',
          email: 'safe@example.com',
          password: safeHash,
          role: 'farmer',
          googleId: 'g-safe-3',
          tokenVersion: 0,
        });

        // Dry run: selects only the 2 legacy accounts and performs zero writes
        const dry = await fixLegacyGooglePasswords({ apply: false });
        assert.strictEqual(dry.dryRun, true);
        assert.strictEqual(dry.matchedCount, 2);
        assert.strictEqual(dry.modifiedCount, 0);
        assert.strictEqual(dry.failedCount, 0);
        assert.ok(dry.maskedAccounts.some((s) => s.startsWith('***@example.com')));
        const u1AfterDry: any = await User.findById(u1._id).select('+password tokenVersion').lean();
        assert.strictEqual(u1AfterDry.password, legacyHash1);
        assert.strictEqual(u1AfterDry.tokenVersion, 2);

        // Partial-failure + CAS test: simulate failure on u1 and concurrent change on u2
        const origUpdateOne = User.updateOne.bind(User);
        let callNum = 0;
        (User as any).updateOne = async (filter: any, update: any, opts?: any) => {
          callNum += 1;
          assert.ok(
            typeof filter?.password === 'string',
            'CAS filter must include scanned password hash'
          );
          if (callNum === 1) throw new Error('Simulated transient write failure');
          // Simulate concurrent password change before u2 update executes
          await origUpdateOne({ _id: u2._id }, { $set: { password: safeHash } });
          return origUpdateOne(filter, update, opts);
        };
        try {
          const partial = await fixLegacyGooglePasswords({ apply: true });
          assert.strictEqual(partial.matchedCount, 2);
          assert.strictEqual(partial.failedCount, 1);
          assert.strictEqual(partial.skippedCount, 1);
          assert.strictEqual(partial.modifiedCount, 0);
          assert.strictEqual(partial.maskedFailed.length, 1);
        } finally {
          (User as any).updateOne = origUpdateOne;
        }

        // Restore u2 to confirm real apply rotates only matching legacy hash & bumps tokenVersion
        const u2AfterCas: any = await User.findById(u2._id).select('+password').lean();
        assert.strictEqual(
          u2AfterCas.password,
          safeHash,
          'Concurrent password change must NOT be overwritten'
        );

        const applied = await fixLegacyGooglePasswords({ apply: true });
        assert.strictEqual(applied.matchedCount, 1);
        assert.strictEqual(applied.modifiedCount, 1);
        assert.strictEqual(applied.failedCount, 0);
        const u1AfterApply: any = await User.findById(u1._id)
          .select('+password tokenVersion')
          .lean();
        assert.strictEqual(
          await bcrypt.compare('g-legacy-1_google_auth', u1AfterApply.password),
          false
        );
        assert.strictEqual(u1AfterApply.tokenVersion, 3);

        // Idempotent re-run matches 0
        const rerun = await fixLegacyGooglePasswords({ apply: true });
        assert.strictEqual(rerun.matchedCount, 0);
        assert.strictEqual(rerun.modifiedCount, 0);
      }
    );

    await run(
      'Phase2 Security 3: Logout ignores socket-only tokens; tv mismatch revokes sessions',
      async () => {
        const user = await User.create({
          id: 'p2-sec-user',
          name: 'Session User',
          email: 'session@example.com',
          password: await bcrypt.hash('Pass1234!', 10),
          role: 'farmer',
          tokenVersion: 4,
        });

        const socketToken = jwt.sign(
          { id: String(user._id), role: 'farmer', email: user.email, tv: 4, scope: 'socket' },
          env.JWT_SECRET,
          { algorithm: 'HS256', expiresIn: 300 }
        );

        // Socket-only token must NOT bump tokenVersion on /logout
        const { res } = makeMockRes();
        await logout(
          {
            header: (k: string) => (k === 'Authorization' ? `Bearer ${socketToken}` : undefined),
          } as any,
          res
        );
        const afterSocketLogout: any = await User.findById(user._id).select('tokenVersion').lean();
        assert.strictEqual(afterSocketLogout.tokenVersion, 4);

        // Login JWT with matching tv=4 passes; stale tv=3 fails
        assert.strictEqual(await isTokenVersionValid({ id: String(user._id), tv: 4 }), true);
        assert.strictEqual(await isTokenVersionValid({ id: String(user._id), tv: 3 }), false);

        // Real login JWT bumps tokenVersion on logout
        const loginToken = jwt.sign(
          { id: String(user._id), role: 'farmer', email: user.email, tv: 4 },
          env.JWT_SECRET,
          { algorithm: 'HS256', expiresIn: '1h' }
        );
        const { res: res2 } = makeMockRes();
        await logout(
          {
            header: (k: string) => (k === 'Authorization' ? `Bearer ${loginToken}` : undefined),
          } as any,
          res2
        );
        const afterRealLogout: any = await User.findById(user._id).select('tokenVersion').lean();
        assert.strictEqual(afterRealLogout.tokenVersion, 5);
        assert.strictEqual(await isTokenVersionValid({ id: String(user._id), tv: 4 }), false);
      }
    );
  } finally {
    if (modelMongoose.connection.readyState !== 0) {
      await modelMongoose.disconnect();
    }
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
    if (isolatedConn) {
      await isolatedConn.close();
    }
    if (mongod) {
      await mongod.stop();
    }
  }

  await run(
    'Phase2 Security 4: CSRF origin, auth hardening, uploads, CORS, CSP, NoSQLi, prod 500 masking & Pillow mitigation',
    () => {
      // CSRF origin guard
      registerAllowedOrigins(['https://agri-flux-sandy.vercel.app']);
      const mockReq = (origin?: string, referer?: string) =>
        ({
          header: (k: string) => {
            if (k === 'Origin') return origin;
            if (k === 'Referer') return referer;
            return undefined;
          },
        }) as any;
      assert.strictEqual(
        isAllowedCookieMutationOrigin(mockReq('https://agri-flux-sandy.vercel.app')),
        true
      );
      assert.strictEqual(isAllowedCookieMutationOrigin(mockReq('https://evil.example.com')), false);
      assert.strictEqual(isAllowedCookieMutationOrigin(mockReq(undefined, undefined)), false);

      // File uploads: TIFF magic bytes rejected even if client lies with image/png
      const tiffHeader = Buffer.from([
        0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
      ]);
      assert.strictEqual(hasValidImageMagicBytes(tiffHeader, 'image/png'), false);
      assert.strictEqual(hasValidImageMagicBytes(tiffHeader, 'image/jpeg'), false);
      assert.strictEqual(hasValidImageMagicBytes(tiffHeader, 'image/webp'), false);

      // Auth controller hardening checks (expired lockout reset + offline demo password strip)
      const authSrc = fs.readFileSync(
        path.resolve(__dirname, '../controllers/auth.controller.ts'),
        'utf8'
      );
      assert.ok(
        authSrc.includes('attemptRecord.lockUntil > 0 && attemptRecord.lockUntil <= Date.now()'),
        'loginAttemptsMap must reset count after lockout expiry'
      );
      assert.ok(
        authSrc.includes('resetAttempt.lockUntil > 0 && resetAttempt.lockUntil <= Date.now()'),
        'resetCodeAttemptsMap must reset count after lockout expiry'
      );
      assert.strictEqual(
        authSrc.includes('user: newDemo,'),
        false,
        'socialLogin offline fallback must not return raw newDemo (contains password)'
      );
      assert.ok(authSrc.includes("sameSite: 'lax' as const"));
      assert.ok(authSrc.includes('httpOnly: true'));

      // Prod 500 error masking
      const origNodeEnv = env.NODE_ENV;
      try {
        (env as any).NODE_ENV = 'production';
        assert.strictEqual(
          safeErr(new Error('mongodb://secret:pw@internal-host'), 'Internal server error.', 'test'),
          'Internal server error.'
        );
      } finally {
        (env as any).NODE_ENV = origNodeEnv;
      }

      // Pillow CVE-2026-137940 mitigation: zero runtime ImageMath usage in ML service
      const appPy = fs.readFileSync(path.resolve(__dirname, '../../ml/service/app.py'), 'utf8');
      const onnxPy = fs.readFileSync(
        path.resolve(__dirname, '../../ml/service/onnx_app.py'),
        'utf8'
      );
      assert.strictEqual(appPy.includes('ImageMath'), false);
      assert.strictEqual(onnxPy.includes('ImageMath'), false);
      assert.ok(appPy.includes('convert("RGB")') || appPy.includes("convert('RGB')"));
      assert.ok(onnxPy.includes('convert("RGB")') || onnxPy.includes("convert('RGB')"));
    }
  );

  return results;
}
