/**
 * Phase 2 Regression Tests: Truthfulness (Items 5-8)
 * Verifies:
 *  5. SustainabilityScore, AgronomistDashboard, and IrrigationIntelligence contain
 *     NO invented/hardcoded metrics or fake charts/reports/outbreaks.
 *  6. SoilAdvisor has NO assumed default soil stats, NO fake setTimeout delay,
 *     and defaults region to Tamil Nadu.
 *  7. ClimateSimulator clearly labels output as an illustrative estimate and shows
 *     its formula assumptions.
 *  8. README.md matches what actually works (no /send-otp, /verify-otp, or
 *     "Autonomous Irrigation Platform" claims).
 */
import assert from 'assert';
import fs from 'fs';
import path from 'path';

const repoRoot = path.resolve(__dirname, '../../..');
const readFile = (rel: string) => fs.readFileSync(path.join(repoRoot, rel), 'utf8');

export async function runPhase2TruthTests(): Promise<
  { name: string; passed: boolean; error?: string }[]
> {
  const results: { name: string; passed: boolean; error?: string }[] = [];

  // 5. No hardcoded fake metrics in SustainabilityScore, AgronomistDashboard, IrrigationIntelligence
  try {
    const sust = readFile('Frontend/src/pages/SustainabilityScore.tsx');
    assert.strictEqual(
      /useState\(98\)|useState\(96\)|useState\(94\)|useState\(99\)|'2\.4t'|'12kL'|'18%'|better than 72%/.test(
        sust
      ),
      false,
      'SustainabilityScore must NOT display hardcoded fake scores or savings'
    );
    assert.strictEqual(
      /month:\s*'Aug'/.test(sust),
      false,
      'SustainabilityScore must NOT render hardcoded 6-month trendData'
    );

    const agro = readFile('Frontend/src/pages/AgronomistDashboard.tsx');
    assert.strictEqual(
      /week:\s*'W1'|Sunrise Fields|Mango Grove|Lotus Fields|value:\s*68|88\/100|>42</.test(agro),
      false,
      'AgronomistDashboard must NOT contain hardcoded visitData, caseData, soilReports, or 42/88 KPIs'
    );
    assert.strictEqual(
      agro.includes("diseaseKey: 'agronomist.diseaseEarlyBlight'"),
      false,
      'AgronomistDashboard must NOT show hardcoded regional diseaseAlerts'
    );

    const irr = readFile('Frontend/src/pages/IrrigationIntelligence.tsx');
    assert.strictEqual(
      /const waterSaved = 2400|const efficiency = 84|scheduleDataBase|const etData =|synthesized from calibrated/.test(
        irr
      ),
      false,
      'IrrigationIntelligence must NOT show hardcoded waterSaved, efficiency, schedule/ET charts, or claim synthesized telemetry'
    );

    results.push({
      name: 'Phase 2.5: SustainabilityScore, AgronomistDashboard, and IrrigationIntelligence remove all hardcoded fake values',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'Phase 2.5: SustainabilityScore, AgronomistDashboard, and IrrigationIntelligence remove all hardcoded fake values',
      passed: false,
      error: e.message,
    });
  }

  // 6. SoilAdvisor: no assumed values, no fake delay, default region Tamil Nadu
  try {
    const soil = readFile('Frontend/src/pages/SoilAdvisor.tsx');
    assert.ok(/region:\s*'Tamil Nadu'/.test(soil), 'SoilAdvisor default region must be Tamil Nadu');
    assert.strictEqual(
      /setTimeout\(r,\s*1200\)/.test(soil),
      false,
      'SoilAdvisor must NOT include fake 1200ms analysis delay'
    );
    assert.strictEqual(
      /ph:\s*6\.8|salinity:\s*1\.2|moisture:\s*65|parseFloat\(input\.ph\)\s*\|\|\s*6\.8|parseFloat\(input\.salinity\)\s*\|\|\s*1\.2|parseFloat\(input\.moisture\)\s*\|\|\s*65/.test(
        soil
      ),
      false,
      'SoilAdvisor must NOT assume default pH 6.8, salinity 1.2, or moisture 65'
    );
    assert.strictEqual(
      /2\s*\{t\('common\.daysAgo'\)\}/.test(soil),
      false,
      'SoilAdvisor must NOT show hardcoded "2 days ago" last-updated stamp'
    );
    results.push({
      name: 'Phase 2.6: SoilAdvisor removes assumed values and fake delay, defaults to Tamil Nadu',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'Phase 2.6: SoilAdvisor removes assumed values and fake delay, defaults to Tamil Nadu',
      passed: false,
      error: e.message,
    });
  }

  // 7. ClimateSimulator labeled as illustrative estimate and shows assumptions
  try {
    const sim = readFile('Frontend/src/pages/ClimateSimulator.tsx');
    assert.ok(
      /Illustrative Estimate|estimate/i.test(sim),
      'ClimateSimulator must label results as an estimate'
    );
    assert.ok(
      /assumptions|Model Assumptions|BASE_YIELD/.test(sim) &&
        /0\.003|0\.006|0\.05|0\.08/.test(sim) &&
        /assumptionsTitle|Model Assumptions/i.test(sim),
      'ClimateSimulator must display its formula assumptions'
    );
    results.push({
      name: 'Phase 2.7: ClimateSimulator is labeled as an estimate and displays its assumptions',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'Phase 2.7: ClimateSimulator is labeled as an estimate and displays its assumptions',
      passed: false,
      error: e.message,
    });
  }

  // 8. README claims match what actually works
  try {
    const readme = readFile('README.md');
    assert.strictEqual(
      /Autonomous Irrigation Platform/.test(readme),
      false,
      'README must NOT claim Autonomous Irrigation Platform'
    );
    assert.strictEqual(
      /\/send-otp|\/verify-otp/.test(readme),
      false,
      'README must NOT list removed /send-otp or /verify-otp endpoints'
    );
    assert.ok(
      /501|not configured|unconfigured/i.test(readme),
      'README should accurately note forgot-password email delivery is unconfigured (501)'
    );
    results.push({
      name: 'Phase 2.8: README claims match implemented features honestly',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'Phase 2.8: README claims match implemented features honestly',
      passed: false,
      error: e.message,
    });
  }

  return results;
}

if (require.main === module) {
  runPhase2TruthTests().then((r) => {
    for (const t of r) console.log(t.passed ? `PASS: ${t.name}` : `FAIL: ${t.name} -> ${t.error}`);
    process.exit(r.every((x) => x.passed) ? 0 : 1);
  });
}
