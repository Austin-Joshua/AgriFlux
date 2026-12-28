import assert from 'assert';
import fs from 'fs';
import path from 'path';
import { env, getOwnerAdminEmail } from '../config/env';
import { isOwnerAdminEmail, isRealAdmin } from '../middleware/auth';

export async function runPhase1KnownGapsTests(): Promise<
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

  await run(
    'Phase1 1: useIoT retries transient socket-token failures with backoff and stops on unmount/401',
    () => {
      const retrySrc = fs.readFileSync(
        path.resolve(__dirname, '../../../Frontend/src/hooks/socketRetry.ts'),
        'utf8'
      );
      const hookSrc = fs.readFileSync(
        path.resolve(__dirname, '../../../Frontend/src/hooks/useIoT.ts'),
        'utf8'
      );
      assert.ok(retrySrc.includes('1000, 2000, 4000, 8000, 15000, 30000'));
      assert.ok(hookSrc.includes('getSocketTokenRetryDelayMs'));
      assert.ok(hookSrc.includes('scheduleRetry()'));
      assert.ok(hookSrc.includes('clearRetryTimer()'));
      assert.ok(hookSrc.includes('res.status === 401 || res.status === 403'));
    }
  );

  await run(
    'Phase1 2: server.ts keeps public /health and /ready minimal; full diagnostics require owner admin',
    () => {
      const serverSrc = fs.readFileSync(path.resolve(__dirname, '../server.ts'), 'utf8');
      assert.ok(serverSrc.includes('isHealthCallerOwnerAdmin(req)'));
      assert.ok(
        serverSrc.includes('if (!(await isHealthCallerOwnerAdmin(req)))'),
        '/health must return minimal status unless caller is authenticated owner admin'
      );
      assert.strictEqual(
        serverSrc.includes('Autonomous Intelligence Mesh'),
        false,
        'Inflated system name should be removed'
      );
      const adminSrc = fs.readFileSync(
        path.resolve(__dirname, '../../../Frontend/src/pages/AdminDashboard.tsx'),
        'utf8'
      );
      assert.ok(
        adminSrc.includes('axios.get(`${API_URL}/health`,') &&
          adminSrc.includes('headers: authHeaders()'),
        'AdminDashboard must send auth headers to /health for diagnostics'
      );
    }
  );

  await run(
    'Phase1 3: OWNER_ADMIN_EMAIL is env-only; empty denies everyone and no email is hardcoded',
    () => {
      const origEnv = env.OWNER_ADMIN_EMAIL;
      const origProc = process.env.OWNER_ADMIN_EMAIL;
      try {
        (env as any).OWNER_ADMIN_EMAIL = '';
        delete process.env.OWNER_ADMIN_EMAIL;
        assert.strictEqual(getOwnerAdminEmail(), '');
        assert.strictEqual(isOwnerAdminEmail('anyone@example.com'), false);
        assert.strictEqual(
          isRealAdmin({ role: 'admin', isDemo: false, email: 'anyone@example.com' }),
          false
        );

        (env as any).OWNER_ADMIN_EMAIL = 'configured-owner@example.com';
        assert.strictEqual(isOwnerAdminEmail('Configured-Owner@Example.com'), true);
        assert.strictEqual(
          isRealAdmin({ role: 'admin', isDemo: false, email: 'configured-owner@example.com' }),
          true
        );
        assert.strictEqual(
          isRealAdmin({ role: 'admin', isDemo: true, email: 'configured-owner@example.com' }),
          false
        );
      } finally {
        (env as any).OWNER_ADMIN_EMAIL = origEnv;
        if (origProc !== undefined) process.env.OWNER_ADMIN_EMAIL = origProc;
        else delete process.env.OWNER_ADMIN_EMAIL;
      }

      const envSrc = fs.readFileSync(path.resolve(__dirname, '../config/env.ts'), 'utf8');
      const feConfigSrc = fs.readFileSync(
        path.resolve(__dirname, '../../../Frontend/src/config.ts'),
        'utf8'
      );
      const authCtrlSrc = fs.readFileSync(
        path.resolve(__dirname, '../controllers/auth.controller.ts'),
        'utf8'
      );
      assert.strictEqual(envSrc.includes('austinjoshuamj'), false);
      assert.strictEqual(feConfigSrc.includes('austinjoshuamj'), false);
      assert.ok(feConfigSrc.includes('user.isOwnerAdmin === true'));
      assert.strictEqual(authCtrlSrc.includes('only ${OWNER_ADMIN_EMAIL}'), false);
      assert.ok(authCtrlSrc.includes('isOwnerAdmin: isRealAdmin('));
    }
  );

  await run(
    'Phase1 4: audit-private/ is git-ignored and generated root report files are not tracked',
    () => {
      const gitignore = fs.readFileSync(path.resolve(__dirname, '../../../.gitignore'), 'utf8');
      assert.ok(gitignore.includes('audit-private/'));
      assert.strictEqual(
        fs.existsSync(path.resolve(__dirname, '../../../SECURITY_AUDIT_REPORT.md')),
        false
      );
      assert.strictEqual(
        fs.existsSync(path.resolve(__dirname, '../../../ENGINEERING_QUALITY_SCORECARD.md')),
        false
      );
    }
  );

  return results;
}
