/**
 * Suite 45: Final Audit Hardening Regression Tests
 * Verifies:
 * - Cookie-only mutations require allowlisted Origin/Referer (CSRF guard -> 403)
 * - reset-with-code enforces per-account brute-force cooldown (5 wrong codes -> 429 across IPs)
 * - All 8 remaining controllers use shared isRealAdmin / isOwnerOrAdmin
 * - equipment & marketplace controllers reuse shared escapeRegExp()
 * - AIService.simulateClimate is the single source of truth (no duplicate formula in ClimateSimulator.tsx)
 * - Firebase Analytics removed (stops googletagmanager CSP block) & target=_blank standardized
 */
import assert from 'assert';
import fs from 'fs';
import path from 'path';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';
import User from '../../../Database/Models/User';
import * as dbConfig from '../config/db';
import { env } from '../config/env';
import { auth, registerAllowedOrigins } from '../middleware/auth';
import { resetPasswordWithCode } from '../controllers/auth.controller';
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
  method: 'GET',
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

export async function runFinalAuditHardeningTests(): Promise<
  { name: string; passed: boolean; error?: string }[]
> {
  const results: { name: string; passed: boolean; error?: string }[] = [];
  const mongod = await MongoMemoryServer.create();

  try {
    const modelMongoose = User.db.base;
    if (modelMongoose.connection.readyState !== 0) await modelMongoose.disconnect();
    await modelMongoose.connect(mongod.getUri());
    Object.defineProperty(dbConfig, 'isDBConnected', { get: () => true, configurable: true });

    // 1. CSRF Origin guard for cookie-authenticated mutations
    try {
      registerAllowedOrigins(['https://agri-flux-sandy.vercel.app']);
      const u: any = await User.create({
        id: 'csrf-user-1',
        name: 'CSRF User',
        email: 'csrf@example.com',
        password: await bcrypt.hash('csrfPass123', 10),
        role: 'farmer',
        tokenVersion: 0,
      });
      const tok = jwt.sign({ id: String(u._id), role: 'farmer', tv: 0 }, env.JWT_SECRET, {
        expiresIn: '1h',
      });

      // Cross-site cookie POST must be blocked (403)
      const rEvil = mockRes();
      let evilNext = false;
      await auth(
        mockReq({
          method: 'POST',
          headers: { cookie: `agriflux_token=${tok}`, origin: 'https://evil.example' },
        }),
        rEvil,
        () => {
          evilNext = true;
        }
      );
      assert.strictEqual(evilNext, false);
      assert.strictEqual(rEvil.statusCode, 403);

      // Missing Origin/Referer on cookie POST must be blocked (403)
      const rNoOrigin = mockRes();
      await auth(
        mockReq({
          method: 'POST',
          headers: { cookie: `agriflux_token=${tok}` },
        }),
        rNoOrigin,
        () => {}
      );
      assert.strictEqual(rNoOrigin.statusCode, 403);

      // Allowlisted Origin on cookie POST must pass
      const rOk = mockRes();
      let okNext = false;
      await auth(
        mockReq({
          method: 'POST',
          headers: {
            cookie: `agriflux_token=${tok}`,
            origin: 'https://agri-flux-sandy.vercel.app',
          },
        }),
        rOk,
        () => {
          okNext = true;
        }
      );
      assert.strictEqual(okNext, true);

      // Bearer header mutation without Origin stays allowed (mobile/CLI clients)
      const rBearer = mockRes();
      let bearerNext = false;
      await auth(
        mockReq({
          method: 'POST',
          headers: { authorization: `Bearer ${tok}` },
        }),
        rBearer,
        () => {
          bearerNext = true;
        }
      );
      assert.strictEqual(bearerNext, true);

      results.push({
        name: 'Final 1: CSRF Origin guard blocks cross-site/missing-origin cookie mutations (403) and allows allowlisted origin',
        passed: true,
      });
    } catch (e: any) {
      results.push({
        name: 'Final 1: CSRF Origin guard blocks cross-site/missing-origin cookie mutations (403) and allows allowlisted origin',
        passed: false,
        error: e.message,
      });
    }

    // 2. Per-account brute-force cooldown on reset-with-code across different IPs
    try {
      await User.create({
        id: 'lockout-reset-1',
        name: 'Lockout User',
        email: 'resetlock@example.com',
        password: await bcrypt.hash('lockPass123', 10),
        role: 'farmer',
        tokenVersion: 0,
      });

      for (let i = 0; i < 5; i++) {
        const rBad = mockRes();
        await resetPasswordWithCode(
          mockReq({
            ip: `10.0.0.${i + 1}`, // rotating IPs
            body: {
              identifier: 'resetlock@example.com',
              code: 'WRONG-CODE',
              newPassword: 'newValidPassword1',
            },
          }),
          rBad
        );
        assert.strictEqual(rBad.statusCode, 400);
      }

      const rLocked = mockRes();
      await resetPasswordWithCode(
        mockReq({
          ip: '10.0.0.99',
          body: {
            identifier: 'resetlock@example.com',
            code: 'WRONG-CODE',
            newPassword: 'newValidPassword1',
          },
        }),
        rLocked
      );
      assert.strictEqual(rLocked.statusCode, 429, '6th wrong code across IPs must lock (429)');

      results.push({
        name: 'Final 2: reset-with-code locks per account after 5 failed attempts across IPs (429)',
        passed: true,
      });
    } catch (e: any) {
      results.push({
        name: 'Final 2: reset-with-code locks per account after 5 failed attempts across IPs (429)',
        passed: false,
        error: e.message,
      });
    }

    // 3. Shared isRealAdmin / isOwnerOrAdmin across remaining controllers & shared escapeRegExp
    try {
      const controllers = [
        'dashboard.controller.ts',
        'disease.controller.ts',
        'environmental-data.controller.ts',
        'finance.controller.ts',
        'operations.controller.ts',
        'report.controller.ts',
        'scheduler.controller.ts',
        'marketplace.controller.ts',
      ];
      for (const file of controllers) {
        const src = fs.readFileSync(path.resolve(__dirname, '../controllers', file), 'utf8');
        assert.ok(
          !/user\.role\s*(===|!==)\s*'admin'|role\s*===\s*'admin'/.test(src),
          `${file} must use isRealAdmin/isOwnerOrAdmin instead of raw role === 'admin'`
        );
      }
      for (const file of ['equipment.controller.ts', 'marketplace.controller.ts']) {
        const src = fs.readFileSync(path.resolve(__dirname, '../controllers', file), 'utf8');
        assert.ok(src.includes('escapeRegExp('), `${file} must reuse escapeRegExp()`);
      }

      results.push({
        name: 'Final 3: All 8 controllers use shared isRealAdmin/isOwnerOrAdmin and escapeRegExp()',
        passed: true,
      });
    } catch (e: any) {
      results.push({
        name: 'Final 3: All 8 controllers use shared isRealAdmin/isOwnerOrAdmin and escapeRegExp()',
        passed: false,
        error: e.message,
      });
    }

    // 4. Unified ClimateSimulator server formula + no Firebase Analytics + standardized rel
    try {
      const sim = await AIService.simulateClimate({
        cropType: 'Rice',
        rainfallChange: -20,
        tempChange: 2,
        drought: 1,
      });
      assert.strictEqual(sim.base, 4500);
      assert.ok(Array.isArray(sim.scenarios) && sim.scenarios.length === 5);
      assert.ok(sim.predicted < sim.base);
      assert.strictEqual(sim.provenance.isMachineLearningValidated, false);

      const simUi = fs.readFileSync(
        path.resolve(__dirname, '../../../Frontend/src/pages/ClimateSimulator.tsx'),
        'utf8'
      );
      assert.ok(
        !simUi.includes('const simulateScenario ='),
        'Duplicate local formula must be gone'
      );

      const fbSrc = fs.readFileSync(
        path.resolve(__dirname, '../../../Frontend/src/lib/firebase.ts'),
        'utf8'
      );
      assert.ok(!fbSrc.includes('getAnalytics'), 'Unused Firebase Analytics must be removed');

      for (const rel of [
        '../../../Frontend/src/pages/GovernmentSubsidies.tsx',
        '../../../Frontend/src/pages/Reports.tsx',
        '../../../Frontend/src/pages/DiseaseDiagnosis.tsx',
        '../../../Frontend/src/pages/KnowledgeCentre.tsx',
      ]) {
        const src = fs.readFileSync(path.resolve(__dirname, rel), 'utf8');
        assert.ok(!src.includes('rel="noreferrer"'), `${rel} must use rel="noopener noreferrer"`);
      }

      results.push({
        name: 'Final 4: Unified ClimateSimulator formula, Firebase Analytics removed, rel="noopener noreferrer" standardized',
        passed: true,
      });
    } catch (e: any) {
      results.push({
        name: 'Final 4: Unified ClimateSimulator formula, Firebase Analytics removed, rel="noopener noreferrer" standardized',
        passed: false,
        error: e.message,
      });
    }

    // 5. Complete localStorage JWT removal + Socket.IO cookie handshake support
    try {
      const serverSrc = fs.readFileSync(path.resolve(__dirname, '../server.ts'), 'utf8');
      assert.ok(
        serverSrc.includes('extractCookieToken(socket.handshake.headers?.cookie)'),
        'Socket.IO handshake must accept httpOnly agriflux_token cookie'
      );

      const useIoTSrc = fs.readFileSync(
        path.resolve(__dirname, '../../../Frontend/src/hooks/useIoT.ts'),
        'utf8'
      );
      assert.ok(
        useIoTSrc.includes('withCredentials: true'),
        'useIoT Socket.IO client must send credentials/cookie'
      );
      assert.ok(!useIoTSrc.includes("localStorage.getItem('agriflux-token')"));

      const authCtxSrc = fs.readFileSync(
        path.resolve(__dirname, '../../../Frontend/src/context/AuthContext.tsx'),
        'utf8'
      );
      assert.ok(!authCtxSrc.includes("localStorage.setItem('agriflux-token'"));
      assert.ok(!authCtxSrc.includes("localStorage.getItem('agriflux-token'"));

      results.push({
        name: 'Final 5: localStorage JWT storage removed and Socket.IO supports httpOnly cookie handshake',
        passed: true,
      });
    } catch (e: any) {
      results.push({
        name: 'Final 5: localStorage JWT storage removed and Socket.IO supports httpOnly cookie handshake',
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
