/**
 * Phase 4 Regression Tests: Farmer Usability (Items 13-17)
 */
import assert from 'assert';
import fs from 'fs';
import path from 'path';

const repoRoot = path.resolve(__dirname, '../../..');
const readFile = (rel: string) => fs.readFileSync(path.join(repoRoot, rel), 'utf8');

function flattenKeys(obj: Record<string, any>, prefix = '', out: string[] = []): string[] {
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) flattenKeys(v, key, out);
    else out.push(key);
  }
  return out;
}

export async function runPhase4UsabilityTests(): Promise<
  { name: string; passed: boolean; error?: string }[]
> {
  const results: { name: string; passed: boolean; error?: string }[] = [];

  // 13. Full 6-locale parity
  try {
    const enKeys = new Set(flattenKeys(JSON.parse(readFile('Frontend/src/i18n/locales/en.json'))));
    for (const lang of ['hi', 'ta', 'te', 'kn', 'ml']) {
      const keys = new Set(
        flattenKeys(JSON.parse(readFile(`Frontend/src/i18n/locales/${lang}.json`)))
      );
      const missing = [...enKeys].filter((k) => !keys.has(k));
      const extra = [...keys].filter((k) => !enKeys.has(k));
      assert.strictEqual(missing.length, 0, `${lang}.json missing keys: ${missing.join(', ')}`);
      assert.strictEqual(extra.length, 0, `${lang}.json extra keys: ${extra.join(', ')}`);
    }
    results.push({
      name: 'Phase 4.13: All 6 locale files share exact key parity',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'Phase 4.13: All 6 locale files share exact key parity',
      passed: false,
      error: e.message,
    });
  }

  // 14 & 15. Mobile 44px touch targets + overflow guard + slow-server loader hint
  try {
    const css = readFile('Frontend/src/index.css');
    assert.ok(css.includes('min-height: 44px'), 'index.css must enforce 44px mobile touch targets');
    assert.ok(css.includes('overflow-x: clip'), 'index.css must guard against horizontal overflow');
    const loader = readFile('Frontend/src/components/PageLoader.tsx');
    assert.ok(loader.includes('slowServerHint'), 'PageLoader must explain slow free-tier wake-up');
    results.push({
      name: 'Phase 4.14-15: 44px mobile touch targets, overflow guard, and slow-server loader hint',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'Phase 4.14-15: 44px mobile touch targets, overflow guard, and slow-server loader hint',
      passed: false,
      error: e.message,
    });
  }

  // 16 & 17. Yield/Sustainability excluded from farmer nav & InvestorsHub deleted
  try {
    const app = readFile('Frontend/src/App.tsx');
    assert.ok(
      /path="\/yield"[\s\S]*?allowedRoles=\{\['agronomist',\s*'admin'\]\}/.test(app),
      '/yield must stay restricted to agronomist/admin'
    );
    assert.ok(
      /path="\/sustainability"[\s\S]*?allowedRoles=\{\['agronomist',\s*'admin'\]\}/.test(app),
      '/sustainability must stay restricted to agronomist/admin'
    );
    assert.strictEqual(
      fs.existsSync(path.join(repoRoot, 'Frontend/src/pages/InvestorsHub.tsx')),
      false,
      'Unrouted InvestorsHub.tsx must be deleted'
    );
    results.push({
      name: 'Phase 4.16-17: Yield/Sustainability hidden from farmers; unrouted InvestorsHub deleted',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'Phase 4.16-17: Yield/Sustainability hidden from farmers; unrouted InvestorsHub deleted',
      passed: false,
      error: e.message,
    });
  }

  return results;
}

if (require.main === module) {
  runPhase4UsabilityTests().then((r) => {
    for (const t of r) console.log(t.passed ? `PASS: ${t.name}` : `FAIL: ${t.name} -> ${t.error}`);
    process.exit(r.every((x) => x.passed) ? 0 : 1);
  });
}
