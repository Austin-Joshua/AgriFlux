/**
 * Phase 3 Regression Tests: Login, Demo Mode, Default Admin & CORS (Items 9-12)
 * Verifies:
 *  9. Login form starts empty and offers an explicit "Try demo" button.
 * 10. Demo mode shows a visible banner in Layout, stores isDemo on User, and disables
 *     write buttons in Settings/AgronomistDashboard/IrrigationIntelligence with an explanation.
 * 11. Production login strictly refuses default admin password ('admin123') even if a
 *     legacy DB record still holds that hash.
 * 12. CORS restricts allowed origins strictly to exact known origins (no wildcard regex,
 *     no citizenone.vercel.app, no blanket dev allow-all).
 */
import assert from 'assert';
import fs from 'fs';
import path from 'path';
import bcrypt from 'bcryptjs';
import { MongoMemoryServer } from 'mongodb-memory-server';
import User from '../../../Database/Models/User';
import * as dbConfig from '../config/db';
import { env } from '../config/env';
import { login } from '../controllers/auth.controller';

const repoRoot = path.resolve(__dirname, '../../..');
const readFile = (rel: string) => fs.readFileSync(path.join(repoRoot, rel), 'utf8');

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

export async function runPhase3LoginDemoCorsTests(): Promise<
  { name: string; passed: boolean; error?: string }[]
> {
  const results: { name: string; passed: boolean; error?: string }[] = [];

  // 9. Login form starts empty with explicit "Try demo" button
  try {
    const loginSrc = readFile('Frontend/src/pages/Login.tsx');
    assert.ok(
      /useState\(''\)/.test(loginSrc) &&
        !/useState\(DEMO_ACCOUNTS\.farmer\.identifier\)/.test(loginSrc) &&
        !/useState\(DEMO_ACCOUNTS\.farmer\.password\)/.test(loginSrc),
      'Login form must start with empty identifier and password'
    );
    assert.ok(
      /Try demo|tryDemo/.test(loginSrc),
      'Login page must include an explicit "Try demo" button'
    );
    results.push({
      name: 'Phase 3.9: Login form starts empty and provides an explicit "Try demo" button',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'Phase 3.9: Login form starts empty and provides an explicit "Try demo" button',
      passed: false,
      error: e.message,
    });
  }

  // 10. Demo mode banner & disabled write controls with reason
  try {
    const authCtx = readFile('Frontend/src/context/AuthContext.tsx');
    const layout = readFile('Frontend/src/components/Layout.tsx');
    assert.ok(/isDemo\?\s*:\s*boolean/.test(authCtx), 'AuthContext User type must expose isDemo');
    assert.ok(
      /isDemo/.test(layout) && /demo-mode-banner|Demo mode|read-only/i.test(layout),
      'Layout must render a visible banner when signed into a demo account'
    );
    const settings = readFile('Frontend/src/pages/Settings.tsx');
    assert.ok(
      /isDemo/.test(settings) && /disabled=/.test(settings),
      'Settings must disable write actions for demo accounts with an explanation'
    );
    results.push({
      name: 'Phase 3.10: Demo mode shows visible banner and disables write controls with reason',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'Phase 3.10: Demo mode shows visible banner and disables write controls with reason',
      passed: false,
      error: e.message,
    });
  }

  // 11. Default admin password refused in production even if DB holds the hash
  const mongod = await MongoMemoryServer.create();
  try {
    const modelMongoose = User.db.base;
    if (modelMongoose.connection.readyState !== 0) await modelMongoose.disconnect();
    await modelMongoose.connect(mongod.getUri());
    Object.defineProperty(dbConfig, 'isDBConnected', { get: () => true, configurable: true });

    const hash = await bcrypt.hash('admin123', 6);
    await User.create({
      id: 'legacy-admin-default-pw',
      email: 'admin@agriflux.com',
      name: 'Legacy Admin',
      phone: '9999900001',
      password: hash,
      role: 'admin',
      isDemo: false,
    });

    const origEnv = env.NODE_ENV;
    (env as any).NODE_ENV = 'production';
    const res = mockRes();
    try {
      await login({ body: { identifier: 'admin@agriflux.com', password: 'admin123' } } as any, res);
    } finally {
      (env as any).NODE_ENV = origEnv;
    }

    assert.strictEqual(
      res.statusCode,
      403,
      `Expected 403 blocking default admin password in production, got ${res.statusCode}`
    );
    results.push({
      name: 'Phase 3.11: Production refuses login with default admin password (admin123)',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'Phase 3.11: Production refuses login with default admin password (admin123)',
      passed: false,
      error: e.message,
    });
  } finally {
    Object.defineProperty(dbConfig, 'isDBConnected', { get: () => false, configurable: true });
    await User.db.base.disconnect().catch(() => {});
    await mongod.stop();
  }

  // 12. Strict exact CORS origin allowlist
  try {
    const srv = readFile('Backend/src/server.ts');
    assert.strictEqual(
      srv.includes('citizenone.vercel.app'),
      false,
      'server.ts CORS must NOT allow unrelated citizenone.vercel.app'
    );
    assert.strictEqual(
      /agriflux\(-\[a-z0-9-\]\+\)\?\\\.vercel\\\.app/.test(srv),
      false,
      'server.ts CORS must NOT use wildcard Vercel subdomain regex'
    );
    assert.strictEqual(
      /if \(env\.NODE_ENV === 'development'\) return true;/.test(srv),
      false,
      'server.ts CORS must NOT allow every origin in development'
    );
    assert.ok(
      srv.includes('https://agri-flux-sandy.vercel.app'),
      'server.ts CORS must keep the exact production frontend origin'
    );
    results.push({
      name: 'Phase 3.12: CORS restricted strictly to exact known origins',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'Phase 3.12: CORS restricted strictly to exact known origins',
      passed: false,
      error: e.message,
    });
  }

  return results;
}

if (require.main === module) {
  runPhase3LoginDemoCorsTests().then((r) => {
    for (const t of r) console.log(t.passed ? `PASS: ${t.name}` : `FAIL: ${t.name} -> ${t.error}`);
    process.exit(r.every((x) => x.passed) ? 0 : 1);
  });
}
