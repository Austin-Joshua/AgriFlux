/**
 * Suite 46: Same-Origin Proxy, ML Cold-Start Timeout, Dedicated AI/ML Rate Limits & Image Magic Bytes
 */
import assert from 'assert';
import fs from 'fs';
import path from 'path';
import { hasValidImageMagicBytes } from '../controllers/disease.controller';
import { env } from '../config/env';

export async function runProxyMlHardeningTests(): Promise<
  { name: string; passed: boolean; error?: string }[]
> {
  const results: { name: string; passed: boolean; error?: string }[] = [];

  // 1. Image magic byte validation (JPEG, PNG, WebP accepted; forged bytes rejected)
  try {
    const fakeJpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
    const fakePng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    const fakeWebp = Buffer.from('RIFF\x00\x00\x00\x00WEBP\x00\x00', 'binary');
    const forgedHtml = Buffer.from('<html><script>alert(1)</script></html>');
    const tooShort = Buffer.from([0xff, 0xd8, 0xff]);

    assert.strictEqual(hasValidImageMagicBytes(fakeJpeg, 'image/jpeg'), true);
    assert.strictEqual(hasValidImageMagicBytes(fakePng, 'image/png'), true);
    assert.strictEqual(hasValidImageMagicBytes(fakeWebp, 'image/webp'), true);
    assert.strictEqual(hasValidImageMagicBytes(forgedHtml, 'image/jpeg'), false);
    assert.strictEqual(hasValidImageMagicBytes(forgedHtml, 'image/png'), false);
    assert.strictEqual(hasValidImageMagicBytes(fakeJpeg, 'image/png'), false);
    assert.strictEqual(hasValidImageMagicBytes(tooShort, 'image/jpeg'), false);

    results.push({
      name: 'ProxyML 1: hasValidImageMagicBytes accepts JPEG/PNG/WebP and rejects forged/mismatched bytes',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'ProxyML 1: hasValidImageMagicBytes accepts JPEG/PNG/WebP and rejects forged/mismatched bytes',
      passed: false,
      error: e.message,
    });
  }

  // 2. ML timeout raised to 55s & dedicated rate limiters on assistant/chat and disease/predict
  try {
    const diseaseCtrl = fs.readFileSync(
      path.resolve(__dirname, '../controllers/disease.controller.ts'),
      'utf8'
    );
    assert.ok(diseaseCtrl.includes('55000'), 'ML default timeout must be >= 55000ms');
    assert.ok(
      env.ML_SERVICE_TIMEOUT_MS >= 55000,
      `env.ML_SERVICE_TIMEOUT_MS default must be >= 55000ms (got ${env.ML_SERVICE_TIMEOUT_MS})`
    );

    const assistantRoutes = fs.readFileSync(
      path.resolve(__dirname, '../routes/assistant.routes.ts'),
      'utf8'
    );
    assert.ok(assistantRoutes.includes("'/chat', chatLimiter"));

    const diseaseRoutes = fs.readFileSync(
      path.resolve(__dirname, '../routes/disease.routes.ts'),
      'utf8'
    );
    assert.ok(diseaseRoutes.includes("'/predict', predictLimiter"));

    results.push({
      name: 'ProxyML 2: 55s ML default timeout and dedicated rate limiters on /assistant/chat & /disease/predict',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'ProxyML 2: 55s ML default timeout and dedicated rate limiters on /assistant/chat & /disease/predict',
      passed: false,
      error: e.message,
    });
  }

  // 3. Same-origin Vercel /api proxy rewrite precedes SPA catch-all, SameSite=Lax cookie, silent anon /auth/me
  try {
    const vercel = JSON.parse(
      fs.readFileSync(path.resolve(__dirname, '../../../Frontend/vercel.json'), 'utf8')
    );
    const rewrites: Array<{ source: string; destination: string }> = vercel.rewrites || [];
    const apiIdx = rewrites.findIndex((r) => r.source === '/api/:path*');
    const spaIdx = rewrites.findIndex((r) => r.source === '/(.*)');
    assert.ok(apiIdx >= 0 && apiIdx < spaIdx, '/api/:path* rewrite must precede SPA catch-all');
    assert.ok(rewrites[apiIdx].destination.includes('agriflux-backend.onrender.com/api/:path*'));

    const configSrc = fs.readFileSync(
      path.resolve(__dirname, '../../../Frontend/src/config.ts'),
      'utf8'
    );
    assert.ok(configSrc.includes("isVercelHost ? '/api'"));

    const authCtrl = fs.readFileSync(
      path.resolve(__dirname, '../controllers/auth.controller.ts'),
      'utf8'
    );
    assert.ok(authCtrl.includes("sameSite: 'lax'"));

    const authCtx = fs.readFileSync(
      path.resolve(__dirname, '../../../Frontend/src/context/AuthContext.tsx'),
      'utf8'
    );
    assert.ok(
      authCtx.includes("const hasSessionHint = Boolean(localStorage.getItem('agriflux-user'))")
    );
    assert.ok(
      authCtx.includes('isAuthenticated: !!user,'),
      'isAuthenticated must rely on server-verified user so httpOnly cookie reloads stay signed in'
    );

    results.push({
      name: 'ProxyML 3: Same-origin Vercel /api proxy, SameSite=Lax cookie, and silent anonymous /auth/me guard',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'ProxyML 3: Same-origin Vercel /api proxy, SameSite=Lax cookie, and silent anonymous /auth/me guard',
      passed: false,
      error: e.message,
    });
  }

  return results;
}
