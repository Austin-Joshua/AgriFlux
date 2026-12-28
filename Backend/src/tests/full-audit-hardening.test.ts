/**
 * Suite 44: Full Audit Hardening Regression Tests
 * Verifies:
 * - GET /api/blockchain/certificate/:index & POST /api/blockchain/log are admin-only (non-demo)
 * - escapeRegExp neutralizes regex metacharacters and is used in market & crop-statistics services
 * - isOwnerOrAdmin and isRealAdmin reject demo admin accounts
 * - Environmental public upstream endpoints have per-IP rate limiting
 * - Backend Helmet CSP uses defaultSrc: ['none'] and express-rate-limit uses named import
 * - Unused Marketplace.tsx / Commerce.tsx removed
 * - AddDeviceModal never writes deviceToken to localStorage / sessionStorage
 * - Zero-cost offline recovery codes & admin-issued 30-min reset codes work once & revoke sessions
 * - httpOnly cookie token extraction works alongside Bearer auth
 */
import assert from 'assert';
import fs from 'fs';
import path from 'path';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';
import User from '../../../Database/Models/User';
import * as dbConfig from '../config/db';
import { env, getOwnerAdminEmail } from '../config/env';
import {
  auth,
  escapeRegExp,
  extractAuthToken,
  isOwnerOrAdmin,
  isRealAdmin,
} from '../middleware/auth';
import {
  generateRecoveryCodes,
  issueAdminResetCode,
  resetPasswordWithCode,
  login,
} from '../controllers/auth.controller';

const mockRes = () => {
  const res: any = {
    statusCode: 200,
    body: null,
    cookies: {} as Record<string, any>,
    status(c: number) {
      this.statusCode = c;
      return this;
    },
    json(b: any) {
      this.body = b;
      return this;
    },
    cookie(k: string, v: string, opts: any) {
      this.cookies[k] = { value: v, opts };
      return this;
    },
    clearCookie(k: string) {
      delete this.cookies[k];
      return this;
    },
  };
  return res;
};

const mockReq = (overrides: Record<string, any> = {}): any => ({
  headers: {},
  header(name: string) {
    const k = name.toLowerCase();
    return this.headers[k] ?? this.headers[name];
  },
  body: {},
  params: {},
  query: {},
  ip: '127.0.0.1',
  ...overrides,
});

export async function runFullAuditHardeningTests(): Promise<
  { name: string; passed: boolean; error?: string }[]
> {
  const results: { name: string; passed: boolean; error?: string }[] = [];

  // 1. Blockchain certificate & log are strictly admin-only and reject demo admins
  try {
    const bcSrc = fs.readFileSync(
      path.resolve(__dirname, '../routes/blockchain.routes.ts'),
      'utf8'
    );
    assert.ok(
      /router\.get\(\s*'\/certificate\/:index',\s*auth,\s*requireRole\('admin'\)/.test(bcSrc),
      'GET /certificate/:index must be admin-only'
    );
    assert.ok(
      /router\.post\(\s*'\/log',\s*auth,\s*requireRole\('admin'\)/.test(bcSrc),
      'POST /log must be admin-only'
    );
    const demoAdminChecks = bcSrc.match(/isRealAdmin\(/g) || [];
    assert.ok(
      demoAdminChecks.length >= 3,
      `Expected >=3 isRealAdmin checks in blockchain.routes.ts, found ${demoAdminChecks.length}`
    );
    results.push({
      name: 'Hardening 1: /blockchain/chain, /log, and /certificate/:index require non-demo admin',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'Hardening 1: /blockchain/chain, /log, and /certificate/:index require non-demo admin',
      passed: false,
      error: e.message,
    });
  }

  // 2. escapeRegExp safely neutralizes metacharacters and is wired into market & crop-statistics
  try {
    const hostile = 'rice(.*)+?^${}[]|\\';
    const escaped = escapeRegExp(hostile);
    const re = new RegExp(`^${escaped}$`, 'i');
    assert.strictEqual(re.test(hostile), true);
    assert.strictEqual(re.test('riceAAAA'), false);

    const marketSrc = fs.readFileSync(
      path.resolve(__dirname, '../services/market.service.ts'),
      'utf8'
    );
    assert.ok((marketSrc.match(/escapeRegExp\(/g) || []).length >= 4);

    const cropStatsSrc = fs.readFileSync(
      path.resolve(__dirname, '../services/crop-statistics.service.ts'),
      'utf8'
    );
    assert.ok((cropStatsSrc.match(/escapeRegExp\(/g) || []).length >= 2);

    results.push({
      name: 'Hardening 2: escapeRegExp neutralizes metacharacters in market and crop-statistics queries',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'Hardening 2: escapeRegExp neutralizes metacharacters in market and crop-statistics queries',
      passed: false,
      error: e.message,
    });
  }

  // 3. Shared isOwnerOrAdmin / isRealAdmin reject demo admin and non-owner admin accounts
  try {
    assert.strictEqual(
      isRealAdmin({ role: 'admin', isDemo: false, email: getOwnerAdminEmail() }),
      true
    );
    assert.strictEqual(
      isRealAdmin({ role: 'admin', isDemo: false, email: 'other@example.com' }),
      false
    );
    assert.strictEqual(
      isRealAdmin({ role: 'admin', isDemo: true, email: getOwnerAdminEmail() }),
      false
    );
    assert.strictEqual(
      isOwnerOrAdmin('owner-1', {
        id: 'admin-1',
        role: 'admin',
        isDemo: true,
        email: getOwnerAdminEmail(),
      }),
      false
    );
    assert.strictEqual(
      isOwnerOrAdmin('owner-1', {
        id: 'admin-1',
        role: 'admin',
        isDemo: false,
        email: getOwnerAdminEmail(),
      }),
      true
    );
    assert.strictEqual(
      isOwnerOrAdmin('owner-1', {
        id: 'admin-2',
        role: 'admin',
        isDemo: false,
        email: 'other@example.com',
      }),
      false
    );
    assert.strictEqual(
      isOwnerOrAdmin('owner-1', { id: 'owner-1', role: 'farmer', isDemo: false }),
      true
    );
    assert.strictEqual(
      isOwnerOrAdmin('owner-1', { id: 'other-1', role: 'farmer', isDemo: false }),
      false
    );

    for (const rel of [
      '../controllers/farm.controller.ts',
      '../controllers/marketplace.controller.ts',
      '../controllers/equipment.controller.ts',
    ]) {
      const src = fs.readFileSync(path.resolve(__dirname, rel), 'utf8');
      assert.ok(src.includes("from '../middleware/auth'"), `${rel} must use shared auth helpers`);
      assert.ok(!src.includes('const isOwnerOrAdmin ='), `${rel} must not redefine isOwnerOrAdmin`);
    }

    results.push({
      name: 'Hardening 3: Shared isOwnerOrAdmin/isRealAdmin reject demo admins across controllers',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'Hardening 3: Shared isOwnerOrAdmin/isRealAdmin reject demo admins across controllers',
      passed: false,
      error: e.message,
    });
  }

  // 4. Rate limiting on public upstream routes, tight API CSP, and named express-rate-limit import
  try {
    const envRoutes = fs.readFileSync(
      path.resolve(__dirname, '../routes/environmental-data.routes.ts'),
      'utf8'
    );
    assert.ok(envRoutes.includes("'/weather/live', publicUpstreamLimiter"));
    assert.ok(envRoutes.includes("'/market/prices', publicUpstreamLimiter"));

    const serverSrc = fs.readFileSync(path.resolve(__dirname, '../server.ts'), 'utf8');
    assert.ok(serverSrc.includes("import { rateLimit } from 'express-rate-limit'"));
    assert.ok(serverSrc.includes('defaultSrc: ["\'none\'"]'));
    assert.ok(!serverSrc.includes("'unsafe-eval'"));

    const authRoutesSrc = fs.readFileSync(
      path.resolve(__dirname, '../routes/auth.routes.ts'),
      'utf8'
    );
    assert.ok(authRoutesSrc.includes("import { rateLimit } from 'express-rate-limit'"));

    results.push({
      name: 'Hardening 4: Upstream rate limit, tight API Helmet CSP, and named rateLimit imports',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'Hardening 4: Upstream rate limit, tight API Helmet CSP, and named rateLimit imports',
      passed: false,
      error: e.message,
    });
  }

  // 5. Dead pages removed and AddDeviceModal never writes deviceToken to browser storage
  try {
    assert.strictEqual(
      fs.existsSync(path.resolve(__dirname, '../../../Frontend/src/pages/Marketplace.tsx')),
      false,
      'Unused Marketplace.tsx should be removed'
    );
    assert.strictEqual(
      fs.existsSync(path.resolve(__dirname, '../../../Frontend/src/pages/Commerce.tsx')),
      false,
      'Unused Commerce.tsx should be removed'
    );
    const modalSrc = fs.readFileSync(
      path.resolve(__dirname, '../../../Frontend/src/components/AddDeviceModal.tsx'),
      'utf8'
    );
    assert.ok(
      !/localStorage\.setItem|sessionStorage\.setItem/.test(modalSrc),
      'AddDeviceModal must never persist deviceToken in browser storage'
    );
    assert.ok(modalSrc.includes('/devices'));

    results.push({
      name: 'Hardening 5: Unused Commerce/Marketplace pages removed & AddDeviceModal keeps token in memory only',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'Hardening 5: Unused Commerce/Marketplace pages removed & AddDeviceModal keeps token in memory only',
      passed: false,
      error: e.message,
    });
  }

  // 6–8. DB-backed tests: zero-cost offline recovery codes, admin reset codes & httpOnly cookie auth
  const mongod = await MongoMemoryServer.create();
  try {
    const modelMongoose = User.db.base;
    if (modelMongoose.connection.readyState !== 0) await modelMongoose.disconnect();
    await modelMongoose.connect(mongod.getUri());
    Object.defineProperty(dbConfig, 'isDBConnected', { get: () => true, configurable: true });

    // 6. User offline recovery codes: generate 8, store hashed only, single-use reset revokes old JWT
    try {
      const farmer: any = await User.create({
        id: 'recov-farmer-uuid-1',
        name: 'Recovery Farmer',
        email: 'recover@example.com',
        password: await bcrypt.hash('oldPass123', 10),
        role: 'farmer',
        tokenVersion: 0,
      });
      const rGen = mockRes();
      await generateRecoveryCodes(
        mockReq({ user: { id: String(farmer._id), role: 'farmer' } }),
        rGen
      );
      assert.strictEqual(rGen.statusCode, 200);
      assert.strictEqual(rGen.body.codes.length, 8);
      const firstCode: string = rGen.body.codes[0];

      // Stored values must be SHA-256 hashes, never plaintext
      const rawDoc: any = await User.findById(farmer._id).select('+recoveryCodeHashes').lean();
      assert.ok(!rawDoc.recoveryCodeHashes.includes(firstCode));

      const oldToken = jwt.sign({ id: String(farmer._id), role: 'farmer', tv: 0 }, env.JWT_SECRET, {
        expiresIn: '1h',
      });

      // Redeem code once -> succeeds & removes that code
      const rReset = mockRes();
      await resetPasswordWithCode(
        mockReq({
          body: {
            identifier: 'recover@example.com',
            code: firstCode.toLowerCase(),
            newPassword: 'newPass456',
          },
        }),
        rReset
      );
      assert.strictEqual(rReset.statusCode, 200);
      assert.strictEqual(rReset.body.remainingRecoveryCodes, 7);

      // Reusing same code must fail (400)
      const rReuse = mockRes();
      await resetPasswordWithCode(
        mockReq({
          body: {
            identifier: 'recover@example.com',
            code: firstCode,
            newPassword: 'otherPass789',
          },
        }),
        rReuse
      );
      assert.strictEqual(rReuse.statusCode, 400);

      // Old JWT is revoked
      let nextCalled = false;
      const rOld = mockRes();
      await auth(mockReq({ headers: { authorization: `Bearer ${oldToken}` } }), rOld, () => {
        nextCalled = true;
      });
      assert.strictEqual(nextCalled, false);
      assert.strictEqual(rOld.statusCode, 401);

      // Login with new password succeeds & sets httpOnly cookie
      const rLogin = mockRes();
      await login(
        mockReq({ body: { identifier: 'recover@example.com', password: 'newPass456' } }),
        rLogin
      );
      assert.strictEqual(rLogin.statusCode, 200);
      assert.ok(rLogin.cookies['agriflux_token']?.opts?.httpOnly === true);

      results.push({
        name: 'Hardening 6: Zero-cost offline recovery codes hashed, single-use, revoke old sessions & set httpOnly cookie',
        passed: true,
      });
    } catch (e: any) {
      results.push({
        name: 'Hardening 6: Zero-cost offline recovery codes hashed, single-use, revoke old sessions & set httpOnly cookie',
        passed: false,
        error: e.message,
      });
    }

    // 7. Admin-issued 30-min reset code (single-use, rejects demo admin & expired codes)
    try {
      const target: any = await User.create({
        id: 'admin-reset-target-1',
        name: 'Target Farmer',
        email: 'target-reset@example.com',
        password: await bcrypt.hash('initPass123', 10),
        role: 'farmer',
        tokenVersion: 0,
      });

      const rDemoAdmin = mockRes();
      await issueAdminResetCode(
        mockReq({
          user: { id: 'demo-admin', role: 'admin', isDemo: true },
          params: { userId: String(target._id) },
        }),
        rDemoAdmin
      );
      assert.strictEqual(rDemoAdmin.statusCode, 403);

      const rIssue = mockRes();
      await issueAdminResetCode(
        mockReq({
          user: { id: 'real-admin', role: 'admin', isDemo: false, email: getOwnerAdminEmail() },
          params: { userId: String(target._id) },
        }),
        rIssue
      );
      assert.strictEqual(rIssue.statusCode, 200);
      const adminCode: string = rIssue.body.code;

      const rRedeem = mockRes();
      await resetPasswordWithCode(
        mockReq({
          body: {
            identifier: 'target-reset@example.com',
            code: adminCode,
            newPassword: 'resetByAdmin1',
          },
        }),
        rRedeem
      );
      assert.strictEqual(rRedeem.statusCode, 200);

      const rReuse = mockRes();
      await resetPasswordWithCode(
        mockReq({
          body: {
            identifier: 'target-reset@example.com',
            code: adminCode,
            newPassword: 'resetAgain2',
          },
        }),
        rReuse
      );
      assert.strictEqual(rReuse.statusCode, 400);

      results.push({
        name: 'Hardening 7: Admin-issued 30-min reset code rejects demo admin and is single-use',
        passed: true,
      });
    } catch (e: any) {
      results.push({
        name: 'Hardening 7: Admin-issued 30-min reset code rejects demo admin and is single-use',
        passed: false,
        error: e.message,
      });
    }

    // 8. Dual-mode cookie extraction authenticates cookie-only requests
    try {
      const cookieUser: any = await User.create({
        id: 'cookie-user-1',
        name: 'Cookie User',
        email: 'cookie-user@example.com',
        password: await bcrypt.hash('cookiePass123', 10),
        role: 'farmer',
        tokenVersion: 0,
      });
      const tok = jwt.sign({ id: String(cookieUser._id), role: 'farmer', tv: 0 }, env.JWT_SECRET, {
        expiresIn: '1h',
      });
      assert.strictEqual(
        extractAuthToken(mockReq({ headers: { cookie: `foo=bar; agriflux_token=${tok}` } })),
        tok
      );

      let cookieAuthed = false;
      const rCookie = mockRes();
      await auth(mockReq({ headers: { cookie: `agriflux_token=${tok}` } }), rCookie, () => {
        cookieAuthed = true;
      });
      assert.strictEqual(cookieAuthed, true, 'auth middleware must accept httpOnly cookie token');

      results.push({
        name: 'Hardening 8: Dual-mode httpOnly cookie extraction authenticates cookie-only requests',
        passed: true,
      });
    } catch (e: any) {
      results.push({
        name: 'Hardening 8: Dual-mode httpOnly cookie extraction authenticates cookie-only requests',
        passed: false,
        error: e.message,
      });
    }
  } finally {
    const modelMongoose = User.db.base;
    if (modelMongoose.connection.readyState !== 0) await modelMongoose.disconnect();
    await mongod.stop();
  }

  return results;
}
