/**
 * Item 3 Security Test: Complete OTP Removal
 * Verifies /api/auth/send-otp and /api/auth/verify-otp routes are removed,
 * sendOtp/verifyOtp handlers and AuthContext helpers are gone, phone registration
 * works without any OTP, and no source/locale copy advertises OTP verification.
 */
import assert from 'assert';
import fs from 'fs';
import path from 'path';
import express from 'express';
import http from 'http';
import * as authController from '../controllers/auth.controller';
import authRoutes from '../routes/auth.routes';

const postJson = (server: http.Server, urlPath: string, body: unknown) =>
  new Promise<{ status: number; data: any }>((resolve, reject) => {
    const addr = server.address();
    if (!addr || typeof addr === 'string') return reject(new Error('No server address'));
    const payload = JSON.stringify(body);
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: addr.port,
        path: urlPath,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(payload),
        },
      },
      (res) => {
        let raw = '';
        res.on('data', (c) => (raw += c));
        res.on('end', () => {
          try {
            resolve({ status: res.statusCode || 0, data: raw ? JSON.parse(raw) : null });
          } catch {
            resolve({ status: res.statusCode || 0, data: raw });
          }
        });
      }
    );
    req.on('error', reject);
    req.write(payload);
    req.end();
  });

export async function runItem3OtpRemovedTests(): Promise<
  { name: string; passed: boolean; error?: string }[]
> {
  const results: { name: string; passed: boolean; error?: string }[] = [];
  const app = express();
  app.use(express.json());
  app.use('/api/auth', authRoutes);
  const server = await new Promise<http.Server>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });

  try {
    // 1. /api/auth/send-otp and /api/auth/verify-otp must return 404
    try {
      const sendRes = await postJson(server, '/api/auth/send-otp', { phone: '9876543210' });
      const verifyRes = await postJson(server, '/api/auth/verify-otp', {
        phone: '9876543210',
        otp: '123456',
      });
      assert.strictEqual(sendRes.status, 404, `Expected 404 on /send-otp, got ${sendRes.status}`);
      assert.strictEqual(
        verifyRes.status,
        404,
        `Expected 404 on /verify-otp, got ${verifyRes.status}`
      );
      results.push({
        name: 'Item 3: /api/auth/send-otp and /api/auth/verify-otp are removed (404)',
        passed: true,
      });
    } catch (e: any) {
      results.push({
        name: 'Item 3: /api/auth/send-otp and /api/auth/verify-otp are removed (404)',
        passed: false,
        error: e.message,
      });
    }

    // 2. auth.controller must not export sendOtp or verifyOtp
    try {
      assert.strictEqual((authController as any).sendOtp, undefined, 'sendOtp must be removed');
      assert.strictEqual((authController as any).verifyOtp, undefined, 'verifyOtp must be removed');
      results.push({
        name: 'Item 3: auth.controller no longer exports sendOtp or verifyOtp',
        passed: true,
      });
    } catch (e: any) {
      results.push({
        name: 'Item 3: auth.controller no longer exports sendOtp or verifyOtp',
        passed: false,
        error: e.message,
      });
    }

    // 3. Phone registration does not require OTP (offline demo mode check)
    try {
      const phone = `98${String(Date.now()).slice(-8)}`;
      const regRes = await postJson(server, '/api/auth/register', {
        name: 'OTP-Free Farmer',
        phone,
        password: 'password123',
      });
      assert.strictEqual(
        regRes.status,
        201,
        `Expected 201 without OTP, got ${regRes.status}: ${JSON.stringify(regRes.data)}`
      );
      assert.strictEqual(regRes.data?.user?.phoneVerified, false);
      results.push({
        name: 'Item 3: Phone registration succeeds without OTP and leaves phoneVerified=false',
        passed: true,
      });
    } catch (e: any) {
      results.push({
        name: 'Item 3: Phone registration succeeds without OTP and leaves phoneVerified=false',
        passed: false,
        error: e.message,
      });
    }

    // 4. Frontend AuthContext & locales contain no OTP helpers or claims
    try {
      const repoRoot = path.resolve(__dirname, '../../..');
      const authCtx = fs.readFileSync(
        path.join(repoRoot, 'Frontend/src/context/AuthContext.tsx'),
        'utf8'
      );
      assert.strictEqual(/sendOtp|verifyOtp|send-otp|verify-otp/.test(authCtx), false);
      for (const lang of ['en', 'hi', 'ta', 'te', 'kn', 'ml']) {
        const locale = fs.readFileSync(
          path.join(repoRoot, `Frontend/src/i18n/locales/${lang}.json`),
          'utf8'
        );
        assert.strictEqual(
          /\bOTP\b|ओटीपी/.test(locale),
          false,
          `Locale ${lang}.json still mentions OTP`
        );
      }
      results.push({
        name: 'Item 3: Frontend AuthContext and all 6 locales contain no OTP code or copy',
        passed: true,
      });
    } catch (e: any) {
      results.push({
        name: 'Item 3: Frontend AuthContext and all 6 locales contain no OTP code or copy',
        passed: false,
        error: e.message,
      });
    }
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }

  return results;
}

if (require.main === module) {
  runItem3OtpRemovedTests().then((r) => {
    for (const t of r) console.log(t.passed ? `PASS: ${t.name}` : `FAIL: ${t.name} -> ${t.error}`);
    process.exit(r.every((x) => x.passed) ? 0 : 1);
  });
}
