/**
 * Automated Test Suite: Sprint I — Crop Disease Diagnosis & Farmer Advisory (Suite 28)
 */
import assert from 'assert';
import {
  classifyDiagnosisResultState,
  DIAGNOSIS_DISCLAIMER,
  getDiseaseAdvisory,
} from '../services/disease-advisory.service';
import { getDiseaseAdvisoryByClass } from '../controllers/disease.controller';

const ALL_10_CLASSES = [
  'bacterial_leaf_blight',
  'bacterial_leaf_streak',
  'bacterial_panicle_blight',
  'blast',
  'brown_spot',
  'dead_heart',
  'downy_mildew',
  'hispa',
  'normal',
  'tungro',
];

export async function runSprintIDiseaseDiagnosisTests(): Promise<
  { name: string; passed: boolean; error?: string }[]
> {
  const results: { name: string; passed: boolean; error?: string }[] = [];

  // 1. 3-state diagnosis classification thresholds
  try {
    assert.strictEqual(classifyDiagnosisResultState('ok', 0.92), 'high_confidence');
    assert.strictEqual(classifyDiagnosisResultState('ok', 0.85), 'high_confidence');
    assert.strictEqual(classifyDiagnosisResultState('ok', 0.72), 'needs_review');
    assert.strictEqual(classifyDiagnosisResultState('inconclusive', 0.55), 'inconclusive');
    assert.strictEqual(classifyDiagnosisResultState('inconclusive', 0.9), 'inconclusive');
    assert.strictEqual(classifyDiagnosisResultState('ok', NaN), 'inconclusive');
    results.push({
      name: 'Diagnosis states: Classifies high_confidence, needs_review, and inconclusive accurately',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'Diagnosis states: Classifies high_confidence, needs_review, and inconclusive accurately',
      passed: false,
      error: e.message,
    });
  }

  // 2. All 10 supported Paddy Doctor classes return grounded advisory with TNAU citations & zero dosage prescriptions
  try {
    for (const cls of ALL_10_CLASSES) {
      const adv = getDiseaseAdvisory(cls);
      assert.strictEqual(adv.available, true, `${cls} should have grounded guidance`);
      assert.strictEqual(adv.diseaseClass, cls);
      assert.strictEqual(adv.disclaimer, DIAGNOSIS_DISCLAIMER);
      assert.ok(adv.sources.length > 0, `${cls} should include real RAG source citations`);
      const text = JSON.stringify(adv).toLowerCase();
      assert.ok(
        !/\b\d+\s*(ml\/l|g\/l|kg\/ha|ppm)\b/.test(text),
        `${cls} advisory must not invent pesticide dosages`
      );
    }
    results.push({
      name: 'Disease advisory: All 10 classes return TNAU-cited guidance with zero fabricated dosages',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'Disease advisory: All 10 classes return TNAU-cited guidance with zero fabricated dosages',
      passed: false,
      error: e.message,
    });
  }

  // 3. Unknown class returns honest unavailable advisory state
  try {
    const unknown = getDiseaseAdvisory('not_a_real_class');
    assert.strictEqual(unknown.available, false);
    assert.ok(unknown.summary.toLowerCase().includes('not available'));
    results.push({
      name: 'Disease advisory: Unknown class returns honest unavailable state',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'Disease advisory: Unknown class returns honest unavailable state',
      passed: false,
      error: e.message,
    });
  }

  // 4. Controller returns 401 when unauthenticated and 200 when authenticated
  try {
    const call = async (user: any, diseaseClass: string) => {
      let status = 200;
      let body: any = null;
      const res: any = {
        status(c: number) {
          status = c;
          return this;
        },
        json(p: any) {
          body = p;
          return this;
        },
      };
      await getDiseaseAdvisoryByClass({ user, params: { diseaseClass } } as any, res);
      return { status, body };
    };
    const unauth = await call(undefined, 'blast');
    assert.strictEqual(unauth.status, 401);
    const ok = await call({ id: 'u1', role: 'farmer' }, 'blast');
    assert.strictEqual(ok.status, 200);
    assert.strictEqual(ok.body?.data?.available, true);
    assert.strictEqual(ok.body?.data?.displayName, 'Rice Blast');
    results.push({
      name: 'Disease advisory endpoint: Requires auth (401) and returns grounded Rice Blast advisory',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'Disease advisory endpoint: Requires auth (401) and returns grounded Rice Blast advisory',
      passed: false,
      error: e.message,
    });
  }

  return results;
}
