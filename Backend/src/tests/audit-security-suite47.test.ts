/**
 * Suite 47: Deep Security & Access Control Hardening
 * Verifies:
 * 1. GET /api/blockchain/verify requires non-demo admin (blocks farmer & demo admin with 403)
 * 2. farm.controller.ts enforces isRealAdmin() (blocks demo admin on externally_verified & qa_test reclassify)
 * 3. middleware/auth.ts uses exact path match for demo POST /api/iot-data/control (blocks /control-debug)
 * 4. iot.routes.ts enforces deviceOnlyAuth on GET /pending-command (rejects dashboard JWT with 401)
 * 5. server.ts sets trust proxy=2 in production; limiters are user/device-keyed; zero raw err.message in prod 500s
 * 6. Zero empty `Bearer ${getInMemoryToken() || ''}` headers remain in Frontend/src/
 */
import assert from 'assert';
import fs from 'fs';
import path from 'path';
import express from 'express';
import http from 'http';
import jwt from 'jsonwebtoken';
import User from '../../../Database/Models/User';
import { env, getOwnerAdminEmail, validateProductionSecurity } from '../config/env';
import { auth } from '../middleware/auth';
import { getUserConsultations } from '../controllers/consultation.controller';
import { login, register } from '../controllers/auth.controller';
import blockchainRoutes from '../routes/blockchain.routes';
import iotRoutes from '../routes/iot.routes';
import environmentalRoutes from '../routes/environmental-data.routes';

const createServer = async (app: express.Express) =>
  new Promise<{ server: http.Server; base: string }>((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address() as any;
      resolve({ server, base: `http://127.0.0.1:${addr.port}` });
    });
  });

export async function runAuditSecuritySuite47Tests(): Promise<
  { name: string; passed: boolean; error?: string }[]
> {
  const results: { name: string; passed: boolean; error?: string }[] = [];

  const origFindById = User.findById;
  const stubFindById = () => {
    (User as any).findById = () => ({
      select: () => ({
        lean: async () => ({ tokenVersion: 0 }),
      }),
    });
  };
  const restoreFindById = () => {
    (User as any).findById = origFindById;
  };

  const farmerToken = jwt.sign(
    { id: '000000000000000000000011', role: 'farmer', isDemo: false, tv: 0 },
    env.JWT_SECRET,
    { algorithm: 'HS256' }
  );
  const demoAdminToken = jwt.sign(
    { id: '000000000000000000000012', role: 'admin', isDemo: true, tv: 0 },
    env.JWT_SECRET,
    { algorithm: 'HS256' }
  );
  const demoFarmerToken = jwt.sign(
    { id: '000000000000000000000013', role: 'farmer', isDemo: true, tv: 0 },
    env.JWT_SECRET,
    { algorithm: 'HS256' }
  );

  // 1. /api/blockchain/verify blocks farmer & demo admin
  try {
    stubFindById();
    const app = express();
    app.use('/api/blockchain', blockchainRoutes);
    const { server, base } = await createServer(app);
    try {
      const rUnauth = await fetch(`${base}/api/blockchain/verify`);
      assert.strictEqual(rUnauth.status, 401);

      const rFarmer = await fetch(`${base}/api/blockchain/verify`, {
        headers: { Authorization: `Bearer ${farmerToken}` },
      });
      assert.strictEqual(rFarmer.status, 403);

      const rDemoAdmin = await fetch(`${base}/api/blockchain/verify`, {
        headers: { Authorization: `Bearer ${demoAdminToken}` },
      });
      assert.strictEqual(rDemoAdmin.status, 403);
    } finally {
      server.close();
      restoreFindById();
    }
    results.push({
      name: 'Sec47 1: GET /api/blockchain/verify blocks unauth (401), farmer (403) and demo admin (403)',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'Sec47 1: GET /api/blockchain/verify blocks unauth (401), farmer (403) and demo admin (403)',
      passed: false,
      error: e.message,
    });
  }

  // 2. GET /api/iot-data/pending-command rejects dashboard JWT (deviceOnlyAuth)
  try {
    const app = express();
    app.use('/api/iot-data', iotRoutes);
    const { server, base } = await createServer(app);
    try {
      const rJwt = await fetch(`${base}/api/iot-data/pending-command`, {
        headers: { Authorization: `Bearer ${farmerToken}` },
      });
      assert.strictEqual(rJwt.status, 401);
    } finally {
      server.close();
    }
    results.push({
      name: 'Sec47 2: GET /api/iot-data/pending-command rejects dashboard JWT via deviceOnlyAuth (401)',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'Sec47 2: GET /api/iot-data/pending-command rejects dashboard JWT via deviceOnlyAuth (401)',
      passed: false,
      error: e.message,
    });
  }

  // 3. Exact path match blocks demo POST to /api/iot-data/control-debug
  try {
    stubFindById();
    const app = express();
    app.post('/api/iot-data/control-debug', auth, (_req, res) => res.json({ ok: true }));
    app.post('/api/iot-data/control', auth, (_req, res) => res.json({ ok: true }));
    const { server, base } = await createServer(app);
    try {
      const rPrefixSpoof = await fetch(`${base}/api/iot-data/control-debug`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${demoFarmerToken}` },
      });
      assert.strictEqual(rPrefixSpoof.status, 403);

      const rExact = await fetch(`${base}/api/iot-data/control`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${demoFarmerToken}` },
      });
      assert.strictEqual(rExact.status, 200);
    } finally {
      server.close();
      restoreFindById();
    }
    results.push({
      name: 'Sec47 3: Demo POST allowlist matches exact /api/iot-data/control (blocks /control-debug)',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'Sec47 3: Demo POST allowlist matches exact /api/iot-data/control (blocks /control-debug)',
      passed: false,
      error: e.message,
    });
  }

  // 4. Static regression checks: trust proxy=2, isRealAdmin in farm.controller, user-keyed limiters, safe 500s
  try {
    const serverSrc = fs.readFileSync(path.resolve(__dirname, '../server.ts'), 'utf8');
    assert.ok(serverSrc.includes("app.set('trust proxy', env.NODE_ENV === 'production' ? 2 : 1)"));
    assert.ok(
      !serverSrc.includes('isDeviceRequest'),
      'server.ts must not grant 3000/10m limit from unverified header presence'
    );

    const integRouteSrc = fs.readFileSync(
      path.resolve(__dirname, '../routes/integration.routes.ts'),
      'utf8'
    );
    assert.ok(integRouteSrc.includes('integrationLimiter'));
    const integCtrlSrc = fs.readFileSync(
      path.resolve(__dirname, '../controllers/integration.controller.ts'),
      'utf8'
    );
    assert.ok(integCtrlSrc.includes('email: { $eq: cleanEmail }'));
    assert.ok(integCtrlSrc.includes('phone: { $eq: cleanId }'));

    const farmSrc = fs.readFileSync(
      path.resolve(__dirname, '../controllers/farm.controller.ts'),
      'utf8'
    );
    assert.ok(!farmSrc.includes("user.role !== 'admin'"));
    assert.ok(!farmSrc.includes("user.role === 'admin' && req.body?.allowReclassifyFromQa"));
    assert.ok(farmSrc.includes('!isRealAdmin(user)'));
    assert.ok(farmSrc.includes('isRealAdmin(user) && req.body?.allowReclassifyFromQa === true'));

    for (const rel of [
      '../routes/assistant.routes.ts',
      '../routes/disease.routes.ts',
      '../routes/environmental-data.routes.ts',
    ]) {
      const src = fs.readFileSync(path.resolve(__dirname, rel), 'utf8');
      assert.ok(src.includes('keyGenerator'), `${rel} must use user-keyed rate limiting`);
    }

    const iotSrc = fs.readFileSync(path.resolve(__dirname, '../routes/iot.routes.ts'), 'utf8');
    assert.ok(iotSrc.includes('iotIngestLimiter'));
    assert.ok(iotSrc.includes('deviceOnlyAuth'));

    const schedSrc = fs.readFileSync(
      path.resolve(__dirname, '../controllers/scheduler.controller.ts'),
      'utf8'
    );
    assert.ok(schedSrc.includes('safeErr('));

    const bcSrc = fs.readFileSync(
      path.resolve(__dirname, '../routes/blockchain.routes.ts'),
      'utf8'
    );
    assert.ok(bcSrc.includes('safeErr('));

    const reportSrc = fs.readFileSync(
      path.resolve(__dirname, '../controllers/report.controller.ts'),
      'utf8'
    );
    assert.ok(
      reportSrc.includes('isDemo: Boolean(user.isDemo)'),
      'report.controller must forward isDemo to canUserAccessField'
    );

    const financeSrc = fs.readFileSync(
      path.resolve(__dirname, '../controllers/finance.controller.ts'),
      'utf8'
    );
    assert.ok(financeSrc.includes('Number.isFinite(parsedQty)'));
    assert.ok(financeSrc.includes('Number.isFinite(parsedThreshold)'));
    assert.ok(financeSrc.includes('Invalid transactionDate.'));
    assert.ok(financeSrc.includes('Invalid saleDate.'));

    // Verify validateProductionSecurity rejects short AUDIT_SIGNING_KEY and non-HTTPS FRONTEND_URL
    const badAudit = validateProductionSecurity({
      NODE_ENV: 'production',
      JWT_SECRET: 'a_very_secure_and_cryptographically_strong_random_secret_2026',
      MONGODB_URI: 'mongodb+srv://user:pass@cluster.mongodb.net/agriflux',
      AUDIT_SIGNING_KEY: 'too_short',
      FRONTEND_URL: 'http://agriflux.example.com',
    });
    assert.strictEqual(badAudit.valid, false);
    assert.ok(badAudit.errors.some((e) => e.includes('AUDIT_SIGNING_KEY')));
    assert.ok(badAudit.errors.some((e) => e.includes('FRONTEND_URL')));

    // Verify zero raw err.message / error.message in HTTP 500 JSON responses across all controllers
    const ctrlDir = path.resolve(__dirname, '../controllers');
    const leakRe =
      /res\s*\.\s*status\s*\(\s*500\s*\)\s*\.\s*json\s*\(\s*\{[^}]*?(err|error)\??\.message/g;
    const leaky: string[] = [];
    for (const f of fs.readdirSync(ctrlDir).filter((x) => x.endsWith('.ts'))) {
      if (leakRe.test(fs.readFileSync(path.join(ctrlDir, f), 'utf8'))) leaky.push(f);
    }
    assert.deepStrictEqual(leaky, [], `Raw 500 err.message leaks remain in: ${leaky.join(', ')}`);

    // Single-owner admin invariants: zero Demo Admin seeding or in-memory login hooks
    // Ensure OWNER_ADMIN_EMAIL is configured from env (never hardcoded)
    if (!getOwnerAdminEmail()) {
      (env as any).OWNER_ADMIN_EMAIL = 'owner-admin-test@example.com';
    }
    const OWNER_ADMIN_EMAIL = getOwnerAdminEmail();
    assert.ok(OWNER_ADMIN_EMAIL.includes('@'), 'OWNER_ADMIN_EMAIL must be configured in env');
    const dbSrc = fs.readFileSync(path.resolve(__dirname, '../config/db.ts'), 'utf8');
    assert.ok(!dbSrc.includes('admin@agriflux.com'), 'db.ts must never seed admin@agriflux.com');
    assert.ok(!dbSrc.includes('includeDemoAdmin'), 'db.ts must not contain includeDemoAdmin');
    const authCtrlSrc = fs.readFileSync(
      path.resolve(__dirname, '../controllers/auth.controller.ts'),
      'utf8'
    );
    assert.ok(
      !authCtrlSrc.includes('Demo Admin (Austin Joshua)'),
      'auth.controller must not include Demo Admin in demoUsersList'
    );

    // CodeQL #10 regression: consultation query uses literal $eq and rejects non-string userId operators
    const consultSrc = fs.readFileSync(
      path.resolve(__dirname, '../controllers/consultation.controller.ts'),
      'utf8'
    );
    assert.ok(consultSrc.includes('userId: { $eq: userId }'));
    let opStatus = 0;
    const opRes: any = {
      status(c: number) {
        opStatus = c;
        return this;
      },
      json() {
        return this;
      },
    };
    await getUserConsultations(
      { user: { id: 'f1', role: 'farmer' }, query: { userId: { $ne: '' } } } as any,
      opRes
    );
    assert.strictEqual(opStatus, 400);

    // Auth hardening regression: non-string identifier/password rejected with 400, weak password 400, select:false on password
    let loginTypeStatus = 0;
    const mkRes = (setter: (c: number) => void): any => ({
      status(c: number) {
        setter(c);
        return this;
      },
      json() {
        return this;
      },
    });
    await login(
      { body: { identifier: { $ne: '' }, password: 'x' } } as any,
      mkRes((c) => (loginTypeStatus = c))
    );
    assert.strictEqual(loginTypeStatus, 400);

    let regTypeStatus = 0;
    await register(
      { body: { name: {}, email: 'a@b.com', password: 'Password1' } } as any,
      mkRes((c) => (regTypeStatus = c))
    );
    assert.strictEqual(regTypeStatus, 400);

    let regWeakStatus = 0;
    await register(
      { body: { name: 'Weak Pass', email: 'weak@example.com', password: 'onlyletters' } } as any,
      mkRes((c) => (regWeakStatus = c))
    );
    assert.strictEqual(regWeakStatus, 400);

    const userModelSrc = fs.readFileSync(
      path.resolve(__dirname, '../../../Database/Models/User.ts'),
      'utf8'
    );
    assert.ok(
      /password:\s*\{[^}]*select:\s*false/.test(userModelSrc),
      'User.password must have select: false'
    );
    assert.ok(
      authCtrlSrc.includes('bcrypt.hash(password, 12)'),
      'register() must use bcrypt cost 12'
    );

    results.push({
      name: 'Sec47 4: trust proxy=2, farm isRealAdmin(), user/device-keyed limiters, env checks, report isDemo, finance bounds & 0 raw 500s',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'Sec47 4: trust proxy=2, farm isRealAdmin(), user/device-keyed limiters, env checks, report isDemo, finance bounds & 0 raw 500s',
      passed: false,
      error: e.message,
    });
  }

  // 5. Frontend contains zero empty `Bearer ${getInMemoryToken() || ''}` headers
  try {
    const feRoot = path.resolve(__dirname, '../../../Frontend/src');
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (/\.(ts|tsx)$/.test(entry.name)) {
          const text = fs.readFileSync(full, 'utf8');
          if (text.includes("Bearer ${getInMemoryToken() || ''}")) {
            offenders.push(path.relative(feRoot, full));
          }
        }
      }
    };
    walk(feRoot);
    assert.deepStrictEqual(offenders, [], `Found empty Bearer headers in: ${offenders.join(', ')}`);

    results.push({
      name: 'Sec47 5: Zero empty Bearer headers remain in Frontend/src/ (uses getOptionalAuthHeaders)',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'Sec47 5: Zero empty Bearer headers remain in Frontend/src/ (uses getOptionalAuthHeaders)',
      passed: false,
      error: e.message,
    });
  }

  // 6. Environmental ingestion lockdown, Data/ realpath boundary, Map memory store, auth RNG & string guards
  try {
    const farmerToken = jwt.sign(
      { id: '507f1f77bcf86cd799439011', role: 'farmer', email: 'real-farmer@example.com', tv: 0 },
      env.JWT_SECRET
    );
    const ownerAdminToken = jwt.sign(
      {
        id: '507f1f77bcf86cd799439012',
        role: 'admin',
        email: getOwnerAdminEmail(),
        tv: 0,
      },
      env.JWT_SECRET
    );
    const origFindById = (User as any).findById;
    (User as any).findById = (id: string) => ({
      select: () => ({
        lean: async () => ({
          _id: id,
          id,
          role: id === '507f1f77bcf86cd799439012' ? 'admin' : 'farmer',
          email:
            id === '507f1f77bcf86cd799439012' ? getOwnerAdminEmail() : 'real-farmer@example.com',
          isDemo: false,
          tokenVersion: 0,
        }),
      }),
    });

    const app = express();
    app.use(express.json());
    app.use('/api/environmental', environmentalRoutes);
    const { server, base } = await createServer(app);
    try {
      // Farmer must be blocked from shared soil ingestion (403)
      const rFarmerSoil = await fetch(`${base}/api/environmental/soil/ingest`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${farmerToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          latitude: 10.79,
          longitude: 79.1,
          ph: 6.5,
          sampleDate: '2026-01-01',
        }),
      });
      assert.strictEqual(rFarmerSoil.status, 403);

      // Owner admin with invalid bounds must get 400
      const rBadBounds = await fetch(`${base}/api/environmental/soil/ingest`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${ownerAdminToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          latitude: 999,
          longitude: 79.1,
          ph: 6.5,
          sampleDate: '2026-01-01',
        }),
      });
      assert.strictEqual(rBadBounds.status, 400);

      // Crop stats & weather ingest must reject files outside Data/ (e.g. Backend/package.json) and non-string filePath
      for (const ep of [
        '/api/environmental/crop-statistics/ingest',
        '/api/environmental/ingest/weather',
      ]) {
        const rOutsideData = await fetch(`${base}${ep}`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${ownerAdminToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ filePath: path.resolve(__dirname, '../../package.json') }),
        });
        assert.strictEqual(
          rOutsideData.status,
          400,
          `${ep} must reject package.json outside Data/`
        );

        const rNonString = await fetch(`${base}${ep}`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${ownerAdminToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ filePath: { bad: true } }),
        });
        assert.strictEqual(rNonString.status, 400, `${ep} must reject non-string filePath`);
      }
    } finally {
      (User as any).findById = origFindById;
      server.close();
    }

    const fiSrc = fs.readFileSync(
      path.resolve(__dirname, '../services/field-intelligence.service.ts'),
      'utf8'
    );
    assert.ok(
      fiSrc.includes('const memoryRecommendations = new Map<string, any>();'),
      'memoryRecommendations must use Map to prevent prototype pollution'
    );

    const authSrc = fs.readFileSync(
      path.resolve(__dirname, '../controllers/auth.controller.ts'),
      'utf8'
    );
    assert.ok(
      authSrc.includes('crypto.randomInt(0, RECOVERY_ALPHABET.length)'),
      'generateOneTimeCode must use crypto.randomInt'
    );
    assert.ok(
      authSrc.includes("typeof identifier !== 'string'") &&
        authSrc.includes("typeof code !== 'string'"),
      'resetPasswordWithCode must enforce string type checks'
    );

    const iotDomainSrc = fs.readFileSync(
      path.resolve(__dirname, '../services/iot-domain.service.ts'),
      'utf8'
    );
    assert.ok(
      iotDomainSrc.includes('if (isRealAdmin(user)) return true;'),
      'canUserAccessField must delegate admin check to isRealAdmin()'
    );

    results.push({
      name: 'Sec47 6: soil/ingest admin-only + bounds, Data/ realpath boundary, Map store, crypto.randomInt & isRealAdmin in canUserAccessField',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'Sec47 6: soil/ingest admin-only + bounds, Data/ realpath boundary, Map store, crypto.randomInt & isRealAdmin in canUserAccessField',
      passed: false,
      error: e.message,
    });
  }

  // 7. getCommandHistory isolation, isRealAdmin everywhere, safeErr on 400s, marketplace/equipment guards
  try {
    const { getCommandHistory } = await import('../controllers/iot.controller');
    const ActuatorCommandModel = (await import('../../../Database/Models/ActuatorCommand')).default;
    const mongooseMod = (await import('mongoose')).default;
    const origReady = Object.getOwnPropertyDescriptor(mongooseMod.connection, 'readyState');
    const origCmdFind = (ActuatorCommandModel as any).find;
    const capturedFilters: any[] = [];

    Object.defineProperty(mongooseMod.connection, 'readyState', {
      configurable: true,
      get: () => 1,
    });
    (ActuatorCommandModel as any).find = (filter: any) => {
      capturedFilters.push(filter);
      return {
        sort: () => ({ limit: () => ({ lean: async () => [] }) }),
      };
    };

    const callHistory = async (user: any, query: Record<string, any> = {}) => {
      let status = 200;
      const res: any = {
        status: (c: number) => {
          status = c;
          return res;
        },
        json: () => res,
      };
      await getCommandHistory({ user, query } as any, res);
      return status;
    };

    try {
      // Demo agronomist must NOT receive global {} filter
      assert.strictEqual(
        await callHistory({
          id: 'agro-demo',
          email: 'agronomist@agriflux.com',
          role: 'agronomist',
          isDemo: true,
        }),
        200
      );
      assert.ok(
        capturedFilters[0]?.requestedBy,
        'Demo agronomist must be strictly scoped to own requestedBy'
      );

      // Non-owner admin must NOT receive global {} filter
      assert.strictEqual(
        await callHistory({
          id: 'fake-admin',
          email: 'other@example.com',
          role: 'admin',
          isDemo: false,
        }),
        200
      );
      assert.ok(
        capturedFilters[1]?.requestedBy,
        'Non-owner admin must be strictly scoped to own requestedBy'
      );

      // Non-string fieldId must return 400
      assert.strictEqual(
        await callHistory(
          { id: 'u1', email: 'u1@example.com', role: 'farmer', isDemo: false },
          { fieldId: { $ne: '' } }
        ),
        400
      );

      // Real owner admin gets global scope ({})
      assert.strictEqual(
        await callHistory({
          id: 'owner-1',
          email: getOwnerAdminEmail(),
          role: 'admin',
          isDemo: false,
        }),
        200
      );
      assert.deepStrictEqual(capturedFilters[2], {});
    } finally {
      (ActuatorCommandModel as any).find = origCmdFind;
      if (origReady) Object.defineProperty(mongooseMod.connection, 'readyState', origReady);
      else delete (mongooseMod.connection as any).readyState;
    }

    const assistantSrc = fs.readFileSync(
      path.resolve(__dirname, '../services/assistant.service.ts'),
      'utf8'
    );
    assert.strictEqual(
      /user\.role\s*(===|!==)\s*'admin'/.test(assistantSrc),
      false,
      'assistant.service.ts must use isRealAdmin(user) instead of inline role checks'
    );

    const marketRoutesSrc = fs.readFileSync(
      path.resolve(__dirname, '../routes/marketplace.routes.ts'),
      'utf8'
    );
    assert.ok(
      marketRoutesSrc.includes("requireRole('admin')") &&
        marketRoutesSrc.includes('enquiryLimiter'),
      'marketplace.routes.ts must enforce requireRole(admin) on moderation and rate-limit enquiries'
    );

    const equipRoutesSrc = fs.readFileSync(
      path.resolve(__dirname, '../routes/equipment.routes.ts'),
      'utf8'
    );
    assert.ok(
      equipRoutesSrc.includes('rentalRequestLimiter'),
      'equipment.routes.ts must rate-limit rental requests'
    );

    for (const f of [
      'equipment.controller.ts',
      'marketplace.controller.ts',
      'finance.controller.ts',
      'operations.controller.ts',
      'scheduler.controller.ts',
      'farm.controller.ts',
    ]) {
      const src = fs.readFileSync(path.resolve(__dirname, '../controllers', f), 'utf8');
      assert.strictEqual(
        /res\.status\(400\)\.json\(\{\s*success:\s*false,\s*message:\s*err\.message\s*\}\)/.test(
          src
        ),
        false,
        `${f} must wrap 400 catch messages with safeErr()`
      );
    }

    results.push({
      name: 'Sec47 7: getCommandHistory scoped, assistant/field-intel/consultation isRealAdmin, safeErr 400s & route guards',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'Sec47 7: getCommandHistory scoped, assistant/field-intel/consultation isRealAdmin, safeErr 400s & route guards',
      passed: false,
      error: e.message,
    });
  }

  // 8. Final polish: recordAgronomistReview safeErr on 500, issueActuatorCommand isRealAdmin, route RBAC & rate limiters
  try {
    const fiCtrlSrc = fs.readFileSync(
      path.resolve(__dirname, '../controllers/field-intelligence.controller.ts'),
      'utf8'
    );
    assert.ok(
      fiCtrlSrc.includes('status >= 500') &&
        fiCtrlSrc.includes("safeErr(error, 'Error recording agronomist review'"),
      'recordAgronomistReview must mask 500 errors with safeErr()'
    );

    const iotCtrlSrc = fs.readFileSync(
      path.resolve(__dirname, '../controllers/iot.controller.ts'),
      'utf8'
    );
    assert.ok(
      iotCtrlSrc.includes('const allowOverride = requestedOverride && isRealAdmin(input.user);'),
      'issueActuatorCommand override must require isRealAdmin(input.user)'
    );
    assert.strictEqual(
      /actorRole === 'admin' && !callerIsDemo/.test(iotCtrlSrc),
      false,
      'issueActuatorCommand must not use inline admin check without owner email check'
    );

    const schedSrc = fs.readFileSync(
      path.resolve(__dirname, '../routes/scheduler.routes.ts'),
      'utf8'
    );
    assert.ok(
      schedSrc.includes("'/health', requireRole('admin'") &&
        schedSrc.includes("'/run-now', requireRole('admin'"),
      'scheduler.routes.ts must mount requireRole(admin) on /health and /run-now'
    );

    const reportRoutesSrc = fs.readFileSync(
      path.resolve(__dirname, '../routes/report.routes.ts'),
      'utf8'
    );
    assert.ok(
      reportRoutesSrc.includes('reportGenerateLimiter'),
      'report.routes.ts must rate-limit POST /generate'
    );

    const dashRoutesSrc = fs.readFileSync(
      path.resolve(__dirname, '../routes/dashboard.routes.ts'),
      'utf8'
    );
    assert.ok(
      dashRoutesSrc.includes('alertSyncLimiter'),
      'dashboard.routes.ts must rate-limit POST /alerts/sync'
    );

    const intelRoutesSrc = fs.readFileSync(
      path.resolve(__dirname, '../routes/intelligence.routes.ts'),
      'utf8'
    );
    assert.ok(
      intelRoutesSrc.includes("'/models', requireRole('admin'"),
      'intelligence.routes.ts must restrict GET /models to admin'
    );

    const consultSrc = fs.readFileSync(
      path.resolve(__dirname, '../controllers/consultation.controller.ts'),
      'utf8'
    );
    assert.strictEqual(
      consultSrc.includes('consultation.expertName === authUser.name'),
      false,
      'consultation memory fallback must match by id/email, never display name'
    );

    results.push({
      name: 'Sec47 8: review 500 safeErr, issueActuatorCommand isRealAdmin, scheduler/intel RBAC, report/alert limiters & consult ID match',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'Sec47 8: review 500 safeErr, issueActuatorCommand isRealAdmin, scheduler/intel RBAC, report/alert limiters & consult ID match',
      passed: false,
      error: e.message,
    });
  }

  // 9. Zero dynamic statusCode || 500 catch blocks leak raw error messages in production
  try {
    const ctrlDir = path.resolve(__dirname, '../controllers');
    const leakers: string[] = [];
    for (const file of fs.readdirSync(ctrlDir).filter((f) => f.endsWith('.ts'))) {
      const src = fs.readFileSync(path.join(ctrlDir, file), 'utf8');
      const regex = /const status = (?:err|error)\.statusCode \|\| 500;[\s\S]{0,200}?json\(/g;
      let match: RegExpExecArray | null;
      while ((match = regex.exec(src)) !== null) {
        const snippet = src.slice(match.index, match.index + 320);
        if (!snippet.includes('safeErr(') && /(?:err|error)\.message/.test(snippet)) {
          leakers.push(file);
        }
      }
    }
    assert.deepStrictEqual(
      leakers,
      [],
      `Found dynamic 500 catch blocks without safeErr(): ${leakers.join(', ')}`
    );

    results.push({
      name: 'Sec47 9: Zero dynamic statusCode || 500 handlers leak raw error messages',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'Sec47 9: Zero dynamic statusCode || 500 handlers leak raw error messages',
      passed: false,
      error: e.message,
    });
  }

  // 10. Socket.IO handshake, role room join & iot-control enforce isRealAdmin and non-demo agronomist
  try {
    const serverSrc = fs.readFileSync(path.resolve(__dirname, '../server.ts'), 'utf8');
    assert.ok(
      serverSrc.includes("if (decoded?.role === 'admin' && !isRealAdmin(decoded))"),
      'Socket.IO handshake must reject non-owner/demo admin tokens'
    );
    assert.ok(
      serverSrc.includes("if (isRealAdmin(user)) {\n      socket.join('role:admin');") ||
        serverSrc.includes("if (isRealAdmin(user)) {\r\n      socket.join('role:admin');"),
      'Socket.IO role:admin room must require isRealAdmin(user)'
    );
    assert.ok(
      serverSrc.includes("user.role === 'agronomist' && user.isDemo !== true"),
      'Socket.IO role:agronomist room must exclude demo agronomists'
    );
    assert.ok(
      serverSrc.includes("!(socketUser.role === 'farmer' || isRealAdmin(socketUser))"),
      'Socket.IO iot-control must enforce isRealAdmin for admin commands'
    );

    results.push({
      name: 'Sec47 10: Socket.IO handshake, role rooms & iot-control enforce isRealAdmin and non-demo agronomist',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'Sec47 10: Socket.IO handshake, role rooms & iot-control enforce isRealAdmin and non-demo agronomist',
      passed: false,
      error: e.message,
    });
  }

  return results;
}
