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
 */
import assert from 'assert';
import fs from 'fs';
import path from 'path';
import { escapeRegExp, isOwnerOrAdmin, isRealAdmin } from '../middleware/auth';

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

  // 3. Shared isOwnerOrAdmin / isRealAdmin reject demo admin accounts
  try {
    assert.strictEqual(isRealAdmin({ role: 'admin', isDemo: false }), true);
    assert.strictEqual(isRealAdmin({ role: 'admin', isDemo: true }), false);
    assert.strictEqual(
      isOwnerOrAdmin('owner-1', { id: 'admin-1', role: 'admin', isDemo: true }),
      false
    );
    assert.strictEqual(
      isOwnerOrAdmin('owner-1', { id: 'admin-1', role: 'admin', isDemo: false }),
      true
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

  return results;
}
