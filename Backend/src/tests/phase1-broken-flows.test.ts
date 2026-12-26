/**
 * Phase 1 Regression Tests: Broken Flows (Items 1-4)
 * Reproduces:
 *  1. useIoT must accept/send fieldId & deviceId on REST + Socket.IO, join field room,
 *     disable commands without a linked device, and time out pending hardware ACK.
 *  2. ForgotPassword must NOT show fake success when POST /auth/forgot-password fails.
 *  3. AuthContext.completeOnboarding must use PATCH /auth/profile (not social-login),
 *     propagate errors, and Login.tsx must read fresh requiresOnboarding from loginWithProvider.
 *  4. AgronomistDashboard must NOT swallow errors with .catch(() => {}) or merge
 *     agriflux_local_consultations from localStorage, and must only update UI on server success.
 */
import assert from 'assert';
import fs from 'fs';
import path from 'path';

const repoRoot = path.resolve(__dirname, '../../..');
const readFront = (rel: string) =>
  fs.readFileSync(path.join(repoRoot, 'Frontend/src', rel), 'utf8');

export async function runPhase1BrokenFlowsTests(): Promise<
  { name: string; passed: boolean; error?: string }[]
> {
  const results: { name: string; passed: boolean; error?: string }[] = [];

  // 1. useIoT sends fieldId & deviceId, joins field room, disables without device, times out ACK
  try {
    const src = readFront('hooks/useIoT.ts');
    assert.ok(
      /fieldId\s*\?\s*:|fieldId/.test(src) && /deviceId\s*\?\s*:|deviceId/.test(src),
      'useIoT must accept fieldId and deviceId parameters'
    );
    assert.ok(
      src.includes("emit('join-field'"),
      'useIoT must emit join-field to subscribe to the selected field room'
    );
    assert.ok(
      /emit\('iot-control',\s*\{[^}]*fieldId[^}]*deviceId|emit\('iot-control',\s*\{[^}]*deviceId[^}]*fieldId/s.test(
        src
      ),
      'useIoT socket iot-control must include fieldId and deviceId'
    );
    assert.ok(
      /JSON\.stringify\(\{[^}]*fieldId[^}]*deviceId|JSON\.stringify\(\{[^}]*deviceId[^}]*fieldId/s.test(
        src
      ),
      'useIoT REST /iot-data/control must include fieldId and deviceId'
    );
    assert.ok(
      /ackTimeout|ACK_TIMEOUT_MS|setTimeout\(/.test(src),
      'useIoT must implement a timeout while waiting for hardware ACK'
    );
    assert.ok(
      /canControl|noDeviceReason|hasLinkedDevice/.test(src),
      'useIoT must expose whether a linked device allows control and a reason when disabled'
    );
    assert.strictEqual(
      /useState\(45\.0\)|useState\(24\.5\)|useState\(62\.0\)/.test(src),
      false,
      'useIoT must NOT initialize sensor state with invented readings (45.0 / 24.5 / 62.0)'
    );
    const irr = readFront('pages/IrrigationIntelligence.tsx');
    assert.ok(
      /useIoT\(\s*\{/.test(irr),
      'IrrigationIntelligence must pass selected field/device context into useIoT'
    );
    results.push({
      name: 'Phase 1.1: useIoT sends fieldId/deviceId, joins field room, disables without device, and times out ACK',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'Phase 1.1: useIoT sends fieldId/deviceId, joins field room, disables without device, and times out ACK',
      passed: false,
      error: e.message,
    });
  }

  // 2. ForgotPassword removes fake success on error
  try {
    const src = readFront('pages/ForgotPassword.tsx');
    assert.strictEqual(
      /if\s*\(\s*email\.includes\('@'\)\s*\)/.test(src),
      false,
      'ForgotPassword must NOT fake success when email includes @ after request fails'
    );
    assert.strictEqual(
      /catch\s*\([^)]*\)\s*\{[^}]*setSent\(true\)/s.test(src),
      false,
      'ForgotPassword catch block must NEVER set sent=true'
    );
    results.push({
      name: 'Phase 1.2: ForgotPassword never shows fake success on server failure or 501',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'Phase 1.2: ForgotPassword never shows fake success on server failure or 501',
      passed: false,
      error: e.message,
    });
  }

  // 3. Onboarding uses PATCH /auth/profile, shows errors, and Login avoids stale requiresOnboarding
  try {
    const authCtx = readFront('context/AuthContext.tsx');
    const onboard = readFront('pages/Onboarding.tsx');
    const login = readFront('pages/Login.tsx');

    const completeBlock = authCtx.slice(
      authCtx.indexOf('const completeOnboarding'),
      authCtx.indexOf('// ── Registration')
    );
    assert.ok(
      /axios\.patch\(\s*`\$\{API_URL\}\/auth\/profile`/.test(completeBlock),
      'completeOnboarding must call PATCH /auth/profile'
    );
    assert.strictEqual(
      completeBlock.includes('/auth/social-login'),
      false,
      'completeOnboarding must NOT call POST /auth/social-login with the AgriFlux JWT'
    );
    assert.strictEqual(
      /catch\s*\{\s*\/\*\s*Best-effort\s*\*\//.test(completeBlock),
      false,
      'completeOnboarding must NOT swallow errors with best-effort catch'
    );
    assert.ok(
      /setError|err\.response|toast\.error/.test(onboard) &&
        /axios\.isAxiosError|instanceof Error/.test(onboard),
      'Onboarding must display real server error messages when save fails'
    );
    assert.strictEqual(
      /if\s*\(!requiresOnboarding\s*\|\|\s*role\s*===\s*'admin'\)/.test(login),
      false,
      'Login.tsx must NOT read stale requiresOnboarding closure after await loginWithProvider'
    );
    results.push({
      name: 'Phase 1.3: Onboarding saves via PATCH /auth/profile with real errors and fresh redirect after Google login',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'Phase 1.3: Onboarding saves via PATCH /auth/profile with real errors and fresh redirect after Google login',
      passed: false,
      error: e.message,
    });
  }

  // 4. AgronomistDashboard removes swallowed errors, localStorage merging, and fake optimistic updates
  try {
    const src = readFront('pages/AgronomistDashboard.tsx');
    assert.strictEqual(
      src.includes('agriflux_local_consultations'),
      false,
      'AgronomistDashboard must NOT read or write agriflux_local_consultations in localStorage'
    );
    assert.strictEqual(
      src.includes('.catch(() => {})'),
      false,
      'AgronomistDashboard must NOT swallow API errors with .catch(() => {})'
    );
    assert.ok(
      src.includes('consultationError') || src.includes('consultationsError'),
      'AgronomistDashboard must surface consultation fetch errors to the user'
    );
    assert.ok(
      src.includes('reviewsError'),
      'AgronomistDashboard must surface field review fetch errors to the user'
    );
    assert.strictEqual(
      src.includes("toast.success(\n      t('agronomist.advisorySentToast'"),
      false,
      'AgronomistDashboard must NOT fake broadcast success toast without a backend API'
    );
    results.push({
      name: 'Phase 1.4: AgronomistDashboard removes swallowed errors, localStorage merging, and fake broadcast success',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'Phase 1.4: AgronomistDashboard removes swallowed errors, localStorage merging, and fake broadcast success',
      passed: false,
      error: e.message,
    });
  }

  return results;
}

if (require.main === module) {
  runPhase1BrokenFlowsTests().then((r) => {
    for (const t of r) console.log(t.passed ? `PASS: ${t.name}` : `FAIL: ${t.name} -> ${t.error}`);
    process.exit(r.every((x) => x.passed) ? 0 : 1);
  });
}
