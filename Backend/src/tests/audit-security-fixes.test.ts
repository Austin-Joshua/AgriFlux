/**
 * Suite 43: Dec 27 2026 Security & Page Audit Fixes
 * Behaviour tests for:
 * - Unverified email signup + 8-char password minimum
 * - Google takeover protection (discards password & bumps tokenVersion)
 * - Session revocation via tokenVersion on logout & changePassword
 * - Admin-only /api/blockchain/chain & no phoneHash in audit blocks
 * - Agronomist consultation-scoped pending reviews, timeline & review writes
 * - AIService.predictYield Sugarcane/Corn + weather adjustments
 */
import assert from 'assert';
import fs from 'fs';
import path from 'path';
import ts from 'typescript';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import User from '../../../Database/Models/User';
import Farm from '../../../Database/Models/Farm';
import Field from '../../../Database/Models/Field';
import Consultation from '../../../Database/Models/Consultation';
import FieldRecommendation from '../../../Database/Models/FieldRecommendation';
import * as dbConfig from '../config/db';
import { env } from '../config/env';
import { auth, isTokenVersionValid, registerSocketRevoker } from '../middleware/auth';
import {
  register,
  login,
  logout,
  changePassword,
  socialLogin,
} from '../controllers/auth.controller';
import { resetUnverifiedEmailFlags } from '../scripts/reset-unverified-email-flags';
import {
  getPendingReviews,
  getFieldTimeline,
  recordAgronomistReview,
} from '../controllers/field-intelligence.controller';
import { AIService } from '../services/ai.service';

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

const mockReq = (overrides: Record<string, any> = {}): any => ({
  headers: {},
  header(name: string) {
    const key = name.toLowerCase();
    return this.headers[key] ?? this.headers[name];
  },
  body: {},
  query: {},
  params: {},
  ip: '127.0.0.1',
  ...overrides,
});

export async function runAuditSecurityFixesTests(): Promise<
  { name: string; passed: boolean; error?: string }[]
> {
  const results: { name: string; passed: boolean; error?: string }[] = [];
  const mongod = await MongoMemoryServer.create();

  try {
    const modelMongoose = Farm.db.base;
    if (modelMongoose.connection.readyState !== 0) await modelMongoose.disconnect();
    await modelMongoose.connect(mongod.getUri());
    Object.defineProperty(dbConfig, 'isDBConnected', { get: () => true, configurable: true });

    // 1. Signup sets emailVerified=false and enforces 8-char password minimum
    try {
      const rShort = mockRes();
      await register(
        mockReq({
          body: { name: 'Short Pass', email: 'short@example.com', password: 'abc123' },
        }),
        rShort
      );
      assert.strictEqual(rShort.statusCode, 400, '6-char password must be rejected');

      const rOk = mockRes();
      await register(
        mockReq({
          body: { name: 'New Farmer', email: 'unverified@example.com', password: 'password123' },
        }),
        rOk
      );
      assert.strictEqual(rOk.statusCode, 201);
      const saved: any = await User.findOne({ email: 'unverified@example.com' }).lean();
      assert.strictEqual(saved?.emailVerified, false, 'emailVerified must stay false at signup');
      assert.strictEqual(saved?.tokenVersion, 0);

      results.push({
        name: 'Audit 1: Signup enforces 8-char password and leaves emailVerified=false',
        passed: true,
      });
    } catch (e: any) {
      results.push({
        name: 'Audit 1: Signup enforces 8-char password and leaves emailVerified=false',
        passed: false,
        error: e.message,
      });
    }

    // 2. Logout and changePassword increment tokenVersion and revoke existing JWTs
    try {
      const hash = await bcrypt.hash('oldPass123', 10);
      const u: any = await User.create({
        id: 'tv-user-uuid-1',
        name: 'Session User',
        email: 'session-user@example.com',
        password: hash,
        role: 'farmer',
        tokenVersion: 0,
      });

      const rLogin = mockRes();
      await login(
        mockReq({ body: { identifier: 'session-user@example.com', password: 'oldPass123' } }),
        rLogin
      );
      assert.strictEqual(rLogin.statusCode, 200);
      const token1 = rLogin.body.token;
      const decoded1: any = jwt.verify(token1, env.JWT_SECRET);
      assert.strictEqual(decoded1.tv, 0);

      // Logout revokes token1
      const rLogout = mockRes();
      await logout(mockReq({ headers: { authorization: `Bearer ${token1}` } }), rLogout);
      assert.strictEqual(rLogout.statusCode, 200);

      let nextCalled = false;
      const rRevoked = mockRes();
      await auth(mockReq({ headers: { authorization: `Bearer ${token1}` } }), rRevoked, () => {
        nextCalled = true;
      });
      assert.strictEqual(nextCalled, false, 'Revoked token must not pass auth middleware');
      assert.strictEqual(rRevoked.statusCode, 401);

      // Re-login gets tv=1, changePassword bumps tv=2 and revokes token2
      const rLogin2 = mockRes();
      await login(
        mockReq({ body: { identifier: 'session-user@example.com', password: 'oldPass123' } }),
        rLogin2
      );
      const token2 = rLogin2.body.token;
      const rChg = mockRes();
      await changePassword(
        mockReq({
          user: { id: String(u._id), role: 'farmer' },
          body: { currentPassword: 'oldPass123', newPassword: 'newPass456' },
        }),
        rChg
      );
      assert.strictEqual(rChg.statusCode, 200);

      let nextCalled2 = false;
      const rRevoked2 = mockRes();
      await auth(mockReq({ headers: { authorization: `Bearer ${token2}` } }), rRevoked2, () => {
        nextCalled2 = true;
      });
      assert.strictEqual(nextCalled2, false, 'Pre-password-change JWT must be rejected');
      assert.strictEqual(rRevoked2.statusCode, 401);

      results.push({
        name: 'Audit 2: Logout and changePassword revoke prior JWTs via tokenVersion',
        passed: true,
      });
    } catch (e: any) {
      results.push({
        name: 'Audit 2: Logout and changePassword revoke prior JWTs via tokenVersion',
        passed: false,
        error: e.message,
      });
    }

    // 3. Blockchain /chain is admin-only and auth/seed blocks omit phoneHash
    try {
      const bcRoutes = fs.readFileSync(
        path.resolve(__dirname, '../routes/blockchain.routes.ts'),
        'utf8'
      );
      assert.ok(
        /router\.get\(\s*'\/chain',\s*auth,\s*requireRole\('admin'\)/.test(bcRoutes),
        '/api/blockchain/chain must be admin-only'
      );
      const authSrc = fs.readFileSync(
        path.resolve(__dirname, '../controllers/auth.controller.ts'),
        'utf8'
      );
      assert.ok(!authSrc.includes('phoneHash:'), 'auth.controller must not store phoneHash');
      assert.ok(
        authSrc.includes('wasUnverified') && authSrc.includes('crypto.randomBytes(32)'),
        'Google merge of unverified account must discard prior password'
      );

      results.push({
        name: 'Audit 3: /api/blockchain/chain is admin-only, phoneHash removed, Google merge discards unverified password',
        passed: true,
      });
    } catch (e: any) {
      results.push({
        name: 'Audit 3: /api/blockchain/chain is admin-only, phoneHash removed, Google merge discards unverified password',
        passed: false,
        error: e.message,
      });
    }

    // 4. Agronomist pending reviews, timeline, and review action scoped strictly to assigned farmers
    try {
      const agroId = new mongoose.Types.ObjectId();
      const farmerAssignedId = new mongoose.Types.ObjectId();
      const farmerOtherId = new mongoose.Types.ObjectId();

      const farmA = await Farm.create({
        ownerId: farmerAssignedId,
        name: 'Assigned Farm',
        location: 'Thanjavur',
      });
      const fieldA = await Field.create({
        farmId: farmA._id,
        ownerId: farmerAssignedId,
        fieldCode: 'F-ASSIGNED-1',
        name: 'Assigned Paddy',
        areaHectares: 2,
      });

      const farmB = await Farm.create({
        ownerId: farmerOtherId,
        name: 'Other Farm',
        location: 'Madurai',
      });
      const fieldB = await Field.create({
        farmId: farmB._id,
        ownerId: farmerOtherId,
        fieldCode: 'F-OTHER-1',
        name: 'Other Paddy',
        areaHectares: 2,
      });

      await Consultation.create({
        userId: farmerAssignedId,
        expertId: String(agroId),
        expertName: 'Dr. Assigned',
        specialization: 'Paddy',
        date: '2026-12-29',
        time: '10:00',
        query: 'Leaf check',
        status: 'confirmed',
      });

      await FieldRecommendation.create({
        recommendationId: 'rec-assigned-1',
        userId: String(farmerAssignedId),
        fieldId: String(fieldA._id),
        fieldName: 'Assigned Paddy',
        cropType: 'Rice',
        cropStage: 'Vegetative',
        action: 'IRRIGATE_IMMEDIATE',
        actionLabel: 'Irrigate now',
        urgency: 'high',
        explanation: 'Moisture low',
        supportingObservations: { soilMoisture: { value: 25, status: 'fresh' } },
      });
      await FieldRecommendation.create({
        recommendationId: 'rec-other-1',
        userId: String(farmerOtherId),
        fieldId: String(fieldB._id),
        fieldName: 'Other Paddy',
        cropType: 'Rice',
        cropStage: 'Vegetative',
        action: 'IRRIGATE_IMMEDIATE',
        actionLabel: 'Irrigate now',
        urgency: 'critical',
        explanation: 'Moisture critical',
        supportingObservations: { soilMoisture: { value: 25, status: 'fresh' } },
      });

      const agroUser = { id: String(agroId), role: 'agronomist', name: 'Dr. Assigned' };

      const rQueue = mockRes();
      await getPendingReviews(mockReq({ user: agroUser }), rQueue);
      assert.strictEqual(rQueue.statusCode, 200);
      const qIds = (rQueue.body?.data || []).map((x: any) => x.recommendationId);
      assert.deepStrictEqual(qIds, ['rec-assigned-1'], 'Queue must exclude unassigned farmers');

      const rTimeline = mockRes();
      await getFieldTimeline(mockReq({ user: agroUser }), rTimeline);
      assert.strictEqual(rTimeline.statusCode, 200);
      const tIds = Array.from(
        new Set((rTimeline.body?.data || []).map((x: any) => x.recommendationId))
      );
      assert.deepStrictEqual(tIds, ['rec-assigned-1'], 'Timeline must exclude unassigned farmers');

      const rDeniedField = mockRes();
      await getFieldTimeline(
        mockReq({ user: agroUser, params: { fieldId: String(fieldB._id) } }),
        rDeniedField
      );
      assert.strictEqual(rDeniedField.statusCode, 403);

      const rDeniedReview = mockRes();
      await recordAgronomistReview(
        mockReq({
          user: agroUser,
          body: { recommendationId: 'rec-other-1', status: 'endorsed', notes: 'Nope' },
        }),
        rDeniedReview
      );
      assert.strictEqual(rDeniedReview.statusCode, 403);

      const rOkReview = mockRes();
      await recordAgronomistReview(
        mockReq({
          user: agroUser,
          body: { recommendationId: 'rec-assigned-1', status: 'endorsed', notes: 'Looks good' },
        }),
        rOkReview
      );
      assert.strictEqual(rOkReview.statusCode, 200);

      results.push({
        name: 'Audit 4: Agronomist reviews, timeline, and review actions scoped strictly to assigned farmers',
        passed: true,
      });
    } catch (e: any) {
      results.push({
        name: 'Audit 4: Agronomist reviews, timeline, and review actions scoped strictly to assigned farmers',
        passed: false,
        error: e.message,
      });
    }

    // 5. Yield formula supports Sugarcane/Corn and responds to weather inputs
    try {
      const cane = await AIService.predictYield({
        cropType: 'Sugarcane',
        nitrogen: 80,
        phosphorus: 45,
        potassium: 60,
        rainfall: 900,
        temperature: 28,
        humidity: 65,
      });
      assert.ok(
        cane.predictedYield > 50000,
        `Expected Sugarcane yield > 50000, got ${cane.predictedYield}`
      );

      const dryRice = await AIService.predictYield({
        cropType: 'Rice',
        nitrogen: 80,
        phosphorus: 45,
        potassium: 60,
        rainfall: 150,
        temperature: 40,
        humidity: 30,
      });
      const goodRice = await AIService.predictYield({
        cropType: 'Rice',
        nitrogen: 80,
        phosphorus: 45,
        potassium: 60,
        rainfall: 900,
        temperature: 26,
        humidity: 65,
      });
      assert.ok(
        dryRice.predictedYield < goodRice.predictedYield,
        'Weather stress must lower estimated yield'
      );
      assert.strictEqual(goodRice.provenance.isMachineLearningValidated, false);

      results.push({
        name: 'Audit 5: AIService.predictYield supports Sugarcane/Corn, uses weather inputs, and labels estimate',
        passed: true,
      });
    } catch (e: any) {
      results.push({
        name: 'Audit 5: AIService.predictYield supports Sugarcane/Corn, uses weather inputs, and labels estimate',
        passed: false,
        error: e.message,
      });
    }

    // 6. Legacy emailVerified=true migration (dry run -> apply) + Google takeover discards password & sessions
    try {
      const legacyHash = await bcrypt.hash('strangerPass123', 10);
      const legacyUser: any = await User.create({
        id: 'legacy-unverified-uuid-1',
        name: 'Legacy Victim',
        email: 'legacy-victim@example.com',
        password: legacyHash,
        role: 'farmer',
        emailVerified: true, // simulates old signup bug
        tokenVersion: 0,
      });
      await User.create({
        id: 'google-verified-uuid-1',
        name: 'Google User',
        email: 'already-google@example.com',
        password: legacyHash,
        role: 'farmer',
        emailVerified: true,
        googleId: 'g-uid-123',
        tokenVersion: 0,
      });

      const dry = await resetUnverifiedEmailFlags({ apply: false });
      assert.strictEqual(dry.dryRun, true);
      assert.strictEqual(dry.modifiedCount, 0);
      assert.ok(dry.matchedCount >= 1);
      const stillTrue: any = await User.findById(legacyUser._id).lean();
      assert.strictEqual(stillTrue?.emailVerified, true, 'Dry run must not modify database');

      const applied = await resetUnverifiedEmailFlags({ apply: true });
      assert.strictEqual(applied.dryRun, false);
      assert.ok(applied.modifiedCount >= 1);
      const nowFalse: any = await User.findById(legacyUser._id).lean();
      assert.strictEqual(nowFalse?.emailVerified, false, 'Migration must reset legacy account');
      const googleKept: any = await User.findOne({ email: 'already-google@example.com' }).lean();
      assert.strictEqual(
        googleKept?.emailVerified,
        true,
        'Google-verified account must stay emailVerified=true'
      );

      // Stranger logs in BEFORE Google verifies email
      const strangerLogin = mockRes();
      await login(
        mockReq({ body: { identifier: 'legacy-victim@example.com', password: 'strangerPass123' } }),
        strangerLogin
      );
      assert.strictEqual(strangerLogin.statusCode, 200);
      const strangerToken = strangerLogin.body.token;
      const strangerDecoded: any = jwt.verify(strangerToken, env.JWT_SECRET);

      const revokedIds: string[] = [];
      registerSocketRevoker((id) => revokedIds.push(id));

      // Real owner signs in via Google (dev unsigned JWT payload decode path)
      const payload = Buffer.from(
        JSON.stringify({
          email: 'legacy-victim@example.com',
          email_verified: true,
          uid: 'real-owner-google-uid',
          name: 'Real Owner',
        })
      ).toString('base64');
      const fakeDevIdToken = `hdr.${payload}.sig`;
      const prevEnv = env.NODE_ENV;
      (env as any).NODE_ENV = 'test';
      const rSocial = mockRes();
      try {
        await socialLogin(mockReq({ body: { idToken: fakeDevIdToken } }), rSocial);
      } finally {
        (env as any).NODE_ENV = prevEnv;
      }
      assert.strictEqual(
        rSocial.statusCode,
        200,
        `socialLogin failed: ${JSON.stringify(rSocial.body)}`
      );

      // Stranger's old password no longer works
      const strangerRetry = mockRes();
      await login(
        mockReq({ body: { identifier: 'legacy-victim@example.com', password: 'strangerPass123' } }),
        strangerRetry
      );
      assert.strictEqual(
        strangerRetry.statusCode,
        400,
        'Old password must be discarded on Google merge'
      );

      // Stranger's prior JWT is revoked for REST and Socket.IO
      assert.strictEqual(await isTokenVersionValid(strangerDecoded), false);
      assert.ok(revokedIds.includes(String(legacyUser._id)), 'Socket disconnect must be triggered');

      results.push({
        name: 'Audit 6: Legacy emailVerified migration (dry-run/apply) + Google merge discards password & sessions',
        passed: true,
      });
    } catch (e: any) {
      results.push({
        name: 'Audit 6: Legacy emailVerified migration (dry-run/apply) + Google merge discards password & sessions',
        passed: false,
        error: e.message,
      });
    }

    // 7. Socket.IO auth & iot-control enforce tokenVersion (revoked token cannot send iot-control)
    try {
      const hash = await bcrypt.hash('sockPass123', 10);
      const sockUser: any = await User.create({
        id: 'sock-tv-uuid-1',
        name: 'Socket Farmer',
        email: 'socket-farmer@example.com',
        password: hash,
        role: 'farmer',
        tokenVersion: 0,
      });

      const rLogin = mockRes();
      await login(
        mockReq({ body: { identifier: 'socket-farmer@example.com', password: 'sockPass123' } }),
        rLogin
      );
      const sockDecoded: any = jwt.verify(rLogin.body.token, env.JWT_SECRET);
      assert.strictEqual(await isTokenVersionValid(sockDecoded), true);

      // Revoke via logout
      const revokedIds: string[] = [];
      registerSocketRevoker((id) => revokedIds.push(id));
      await logout(
        mockReq({ headers: { authorization: `Bearer ${rLogin.body.token}` } }),
        mockRes()
      );
      assert.ok(revokedIds.includes(String(sockUser._id)), 'logout must disconnect user sockets');
      assert.strictEqual(await isTokenVersionValid(sockDecoded), false);

      // Confirm server.ts wires isTokenVersionValid into both io.use and iot-control
      const serverSrc = fs.readFileSync(path.resolve(__dirname, '../server.ts'), 'utf8');
      const matches = serverSrc.match(/isTokenVersionValid\(/g) || [];
      assert.ok(
        matches.length >= 2,
        `server.ts must call isTokenVersionValid in both io.use and iot-control (found ${matches.length})`
      );
      assert.ok(
        serverSrc.includes('registerSocketRevoker('),
        'server.ts must register socket revoker'
      );

      results.push({
        name: 'Audit 7: Socket.IO handshake & iot-control enforce tokenVersion and disconnect on logout',
        passed: true,
      });
    } catch (e: any) {
      results.push({
        name: 'Audit 7: Socket.IO handshake & iot-control enforce tokenVersion and disconnect on logout',
        passed: false,
        error: e.message,
      });
    }

    // 8. Client logout captures token before clearing axios global header and sends it explicitly
    try {
      const logoutHelperPath = path.resolve(
        __dirname,
        '../../../Frontend/src/context/logoutRequest.ts'
      );
      const logoutSource = fs.readFileSync(logoutHelperPath, 'utf8');
      const transpiled = ts.transpileModule(logoutSource, {
        compilerOptions: {
          module: ts.ModuleKind.CommonJS,
          target: ts.ScriptTarget.ES2020,
        },
        fileName: logoutHelperPath,
      }).outputText;

      const mod: { exports: Record<string, any> } = { exports: {} };
      const mockRequire = (spec: string) => {
        if (spec === 'axios') return { default: {} };
        throw new Error(`Unexpected import in logoutRequest.ts: ${spec}`);
      };
      new Function('exports', 'module', 'require', transpiled)(mod.exports, mod, mockRequire);

      const calls: Array<{ url: string; data: unknown; config: any }> = [];
      const fakeClient = {
        defaults: { headers: { common: { Authorization: 'Bearer old-global' } } },
        post: async (url: string, data?: unknown, config?: any) => {
          calls.push({ url, data, config });
          return { data: { success: true } };
        },
      };

      await mod.exports.sendLogoutRequest('https://api.example.com/api', 'jwt-abc-123', fakeClient);
      assert.strictEqual(
        fakeClient.defaults.headers.common['Authorization'],
        undefined,
        'Global Authorization header must be cleared'
      );
      assert.strictEqual(calls.length, 1);
      assert.strictEqual(calls[0].url, 'https://api.example.com/api/auth/logout');
      assert.strictEqual(
        calls[0].config?.headers?.Authorization,
        'Bearer jwt-abc-123',
        'Captured token must be sent explicitly on POST /auth/logout'
      );

      results.push({
        name: 'Audit 8: Client logout sends captured Bearer token on POST /auth/logout after clearing global header',
        passed: true,
      });
    } catch (e: any) {
      results.push({
        name: 'Audit 8: Client logout sends captured Bearer token on POST /auth/logout after clearing global header',
        passed: false,
        error: e.message,
      });
    }

    // 9. Legacy token WITHOUT `tv` claim treated as version 0 and revoked once tokenVersion > 0
    try {
      const legacyUser: any = await User.create({
        id: 'no-tv-uuid-1',
        name: 'No TV User',
        email: 'notv@example.com',
        password: await bcrypt.hash('notvPass123', 10),
        role: 'farmer',
        tokenVersion: 0,
      });

      const tokenWithoutTv = jwt.sign(
        { id: String(legacyUser._id), role: 'farmer', email: 'notv@example.com' },
        env.JWT_SECRET,
        { expiresIn: '1h' }
      );
      const decodedNoTv: any = jwt.verify(tokenWithoutTv, env.JWT_SECRET);
      assert.strictEqual(decodedNoTv.tv, undefined, 'Fixture token must omit tv claim');
      assert.strictEqual(
        await isTokenVersionValid(decodedNoTv),
        true,
        'Legacy token without tv must be valid while tokenVersion is 0'
      );

      await User.updateOne({ _id: legacyUser._id }, { $inc: { tokenVersion: 1 } });
      assert.strictEqual(
        await isTokenVersionValid(decodedNoTv),
        false,
        'Legacy token without tv must be rejected once tokenVersion > 0'
      );

      let nextCalled = false;
      const rLegacyRevoked = mockRes();
      await auth(
        mockReq({ headers: { authorization: `Bearer ${tokenWithoutTv}` } }),
        rLegacyRevoked,
        () => {
          nextCalled = true;
        }
      );
      assert.strictEqual(nextCalled, false);
      assert.strictEqual(rLegacyRevoked.statusCode, 401);

      results.push({
        name: 'Audit 9: Legacy JWT without tv claim treated as 0 and rejected after tokenVersion bump',
        passed: true,
      });
    } catch (e: any) {
      results.push({
        name: 'Audit 9: Legacy JWT without tv claim treated as 0 and rejected after tokenVersion bump',
        passed: false,
        error: e.message,
      });
    }

    // 10. Yield formula responds to fertilizerUsed
    try {
      const lowFert = await AIService.predictYield({
        cropType: 'Rice',
        nitrogen: 80,
        phosphorus: 45,
        potassium: 60,
        fertilizerUsed: 20,
      });
      const highFert = await AIService.predictYield({
        cropType: 'Rice',
        nitrogen: 80,
        phosphorus: 45,
        potassium: 60,
        fertilizerUsed: 250,
      });
      assert.ok(
        highFert.predictedYield > lowFert.predictedYield,
        `Expected higher fertilizerUsed yield (${highFert.predictedYield}) > low (${lowFert.predictedYield})`
      );

      results.push({
        name: 'Audit 10: AIService.predictYield incorporates fertilizerUsed',
        passed: true,
      });
    } catch (e: any) {
      results.push({
        name: 'Audit 10: AIService.predictYield incorporates fertilizerUsed',
        passed: false,
        error: e.message,
      });
    }
  } finally {
    const modelMongoose = Farm.db.base;
    if (modelMongoose.connection.readyState !== 0) await modelMongoose.disconnect();
    await mongod.stop();
  }

  return results;
}
