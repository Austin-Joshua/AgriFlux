/**
 * Automated Test Suite: Sprint G — Predictive Agricultural Intelligence (Suite 26)
 */
import assert from 'assert';
import axios from 'axios';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  evaluateFieldRisksFromRecords,
  evaluateSatelliteTrend,
  getModelAndDataReadiness,
  INSUFFICIENT_DATA_MSG,
} from '../services/predictive-intelligence.service';
import { getDiseaseServiceStatus } from '../controllers/disease.controller';
import { getIntelligenceOverview } from '../controllers/intelligence.controller';
import * as dbConfig from '../config/db';
import mongoose from 'mongoose';
import Field from '../../../Database/Models/Field';

export async function runSprintGPredictiveIntelligenceTests(): Promise<
  { name: string; passed: boolean; error?: string }[]
> {
  const results: { name: string; passed: boolean; error?: string }[] = [];

  // 1. Model registry & data readiness accurately report real EfficientNet-B0 metrics when
  //    metadata is present, report unavailable when absent (clean checkout/CI), keep yield
  //    model blocked, and reflect both incomplete and complete weather cache states
  let tmpIncomplete: string | null = null;
  let tmpComplete: string | null = null;
  let tmpMetaDir: string | null = null;
  try {
    const localMetaExists =
      fs.existsSync(path.resolve(process.cwd(), 'ml/artifacts/model_metadata.json')) ||
      fs.existsSync(path.resolve(process.cwd(), 'Backend/ml/artifacts/model_metadata.json'));
    const readiness = getModelAndDataReadiness();
    const diseaseModel = readiness.models.find((m) => m.id === 'paddy_disease_classifier');
    const yieldModel = readiness.models.find((m) => m.id === 'rice_yield_predictor');
    const weatherItem = readiness.dataReadiness.find((d) => d.id === 'open_meteo_cache');
    assert.ok(diseaseModel);
    if (localMetaExists) {
      assert.strictEqual(diseaseModel.status, 'operational');
      assert.strictEqual(diseaseModel.metrics?.accuracy, 0.9484);
      assert.strictEqual(diseaseModel.metrics?.macro_f1, 0.9437);
    } else {
      // Git-ignored model_metadata.json is absent on clean checkouts/CI; service must report unavailable honestly.
      assert.strictEqual(diseaseModel.status, 'unavailable');
      assert.strictEqual(diseaseModel.metrics, null);
    }
    assert.ok(yieldModel);
    assert.strictEqual(yieldModel.status, 'blocked');
    assert.ok(Number.isInteger(readiness.weatherCacheCount) && readiness.weatherCacheCount >= 0);
    assert.ok(weatherItem);
    assert.strictEqual(
      weatherItem.status,
      readiness.weatherCacheCount >= 38 ? 'ready' : 'blocked',
      'open_meteo_cache status must truthfully match weatherCacheCount >= 38'
    );
    if (readiness.weatherCacheCount < 38) {
      assert.strictEqual(readiness.yieldTrainingReady, false);
    }

    // Isolated model metadata states: missing vs present (runs identically on clean CI checkout)
    tmpMetaDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agriflux-s26-meta-'));
    const missingMetaPath = path.join(tmpMetaDir, 'absent_metadata.json');
    const missingMetaReadiness = getModelAndDataReadiness({ modelMetaPath: missingMetaPath });
    const missingDisease = missingMetaReadiness.models.find(
      (m) => m.id === 'paddy_disease_classifier'
    );
    const missingPaddyData = missingMetaReadiness.dataReadiness.find(
      (d) => d.id === 'paddy_doctor'
    );
    assert.strictEqual(missingDisease?.status, 'unavailable');
    assert.strictEqual(missingDisease?.metrics, null);
    assert.strictEqual(missingPaddyData?.status, 'blocked');

    const presentMetaPath = path.join(tmpMetaDir, 'model_metadata.json');
    fs.writeFileSync(
      presentMetaPath,
      JSON.stringify({
        model_version: 'efficientnet_b0-paddy-v1',
        held_out_test_metrics: { accuracy: 0.9484, macro_f1: 0.9437 },
        dataset: {
          total_unique: 10333,
          splits: { train: 7233, val: 1550, test: 1550 },
          leakage_check: { train_val_overlap: 0, train_test_overlap: 0, val_test_overlap: 0 },
        },
      })
    );
    const presentMetaReadiness = getModelAndDataReadiness({ modelMetaPath: presentMetaPath });
    const presentDisease = presentMetaReadiness.models.find(
      (m) => m.id === 'paddy_disease_classifier'
    );
    const presentPaddyData = presentMetaReadiness.dataReadiness.find(
      (d) => d.id === 'paddy_doctor'
    );
    const presentYield = presentMetaReadiness.models.find((m) => m.id === 'rice_yield_predictor');
    assert.strictEqual(presentDisease?.status, 'operational');
    assert.strictEqual(presentDisease?.metrics?.accuracy, 0.9484);
    assert.strictEqual(presentDisease?.metrics?.macro_f1, 0.9437);
    assert.strictEqual(presentPaddyData?.status, 'ready');
    assert.strictEqual(presentYield?.status, 'blocked');

    // Isolated incomplete cache state (< 38 districts)
    tmpIncomplete = fs.mkdtempSync(path.join(os.tmpdir(), 'agriflux-s26-inc-'));
    for (let i = 1; i <= 3; i++) {
      fs.writeFileSync(path.join(tmpIncomplete, `district_${i}.json`), '{}');
    }
    fs.writeFileSync(
      path.join(tmpIncomplete, 'progress_manifest.json'),
      JSON.stringify({
        districts: [
          { district: 'D1', status: 'valid' },
          { district: 'D2', status: 'missing' },
        ],
      })
    );
    const incReadiness = getModelAndDataReadiness({ weatherCacheDir: tmpIncomplete });
    const incWeather = incReadiness.dataReadiness.find((d) => d.id === 'open_meteo_cache');
    assert.strictEqual(incReadiness.weatherCacheCount, 3);
    assert.strictEqual(incWeather?.status, 'blocked');
    assert.strictEqual(incReadiness.yieldTrainingReady, false);
    assert.deepStrictEqual(incReadiness.missingDistricts, ['D2']);

    // Isolated complete cache state (38 districts)
    tmpComplete = fs.mkdtempSync(path.join(os.tmpdir(), 'agriflux-s26-full-'));
    const fullDistricts: { district: string; status: string }[] = [];
    for (let i = 1; i <= 38; i++) {
      fs.writeFileSync(path.join(tmpComplete, `district_${i}.json`), '{}');
      fullDistricts.push({ district: `D${i}`, status: 'valid' });
    }
    fs.writeFileSync(
      path.join(tmpComplete, 'progress_manifest.json'),
      JSON.stringify({ districts: fullDistricts })
    );
    const fullReadiness = getModelAndDataReadiness({ weatherCacheDir: tmpComplete });
    const fullWeather = fullReadiness.dataReadiness.find((d) => d.id === 'open_meteo_cache');
    const fullYield = fullReadiness.models.find((m) => m.id === 'rice_yield_predictor');
    assert.strictEqual(fullReadiness.weatherCacheCount, 38);
    assert.strictEqual(fullWeather?.status, 'ready');
    assert.strictEqual(fullReadiness.missingDistricts.length, 0);
    assert.strictEqual(fullYield?.status, 'blocked');

    results.push({
      name: 'Readiness matrix: Reports real EfficientNet-B0 metrics, blocks yield model, & verifies complete/incomplete weather caches',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'Readiness matrix: Reports real EfficientNet-B0 metrics, blocks yield model, & verifies complete/incomplete weather caches',
      passed: false,
      error: e.message,
    });
  } finally {
    if (tmpIncomplete) fs.rmSync(tmpIncomplete, { recursive: true, force: true });
    if (tmpComplete) fs.rmSync(tmpComplete, { recursive: true, force: true });
    if (tmpMetaDir) fs.rmSync(tmpMetaDir, { recursive: true, force: true });
  }

  // 2. Satellite trend refuses to compute trend from 0 or 1 observation; computes delta from >= 2
  try {
    assert.strictEqual(evaluateSatelliteTrend([]).status, 'insufficient_data');
    const single = evaluateSatelliteTrend([
      { acquisitionDate: '2026-11-20T00:00:00Z', ndvi: { mean: 0.113 } },
    ]);
    assert.strictEqual(single.status, 'insufficient_data');
    assert.strictEqual(single.deltaNdvi, null);

    const two = evaluateSatelliteTrend([
      { acquisitionDate: '2026-11-20T00:00:00Z', ndvi: { mean: 0.3 } },
      { acquisitionDate: '2026-11-30T00:00:00Z', ndvi: { mean: 0.42 } },
    ]);
    assert.strictEqual(two.status, 'assessed');
    assert.strictEqual(two.deltaNdvi, 0.12);
    assert.strictEqual(two.direction, 'increasing');
    results.push({
      name: 'Satellite trend: Refuses 0/1 observation and computes real delta from >= 2 observations',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'Satellite trend: Refuses 0/1 observation and computes real delta from >= 2 observations',
      passed: false,
      error: e.message,
    });
  }

  // 3. Risk engine never forces low/medium/high when data is missing
  try {
    const emptyRisks = evaluateFieldRisksFromRecords({
      assessments: [],
      observations: [],
      latestRealReading: null,
      yieldTrainingReady: false,
      weatherCacheCount: 17,
    });
    assert.strictEqual(emptyRisks.length, 5);
    for (const r of emptyRisks) {
      assert.strictEqual(r.riskLevel, null, `${r.category} must not invent riskLevel`);
      assert.ok(r.status === 'insufficient_data' || r.status === 'blocked');
      assert.ok(r.missingInformation.length > 0);
    }
    const disease = emptyRisks.find((r) => r.category === 'disease');
    assert.strictEqual(disease?.summary, INSUFFICIENT_DATA_MSG);
    results.push({
      name: 'Risk engine: Returns insufficient_data/blocked with null riskLevel when evidence is missing',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'Risk engine: Returns insufficient_data/blocked with null riskLevel when evidence is missing',
      passed: false,
      error: e.message,
    });
  }

  // 4. Risk engine handles real disease classification, inconclusive scans, and real hardware moisture
  try {
    const risks = evaluateFieldRisksFromRecords({
      assessments: [
        {
          status: 'ok',
          predictedClass: 'blast',
          confidence: 0.9,
          modelVersion: 'efficientnet_b0-paddy-v1',
          createdAt: new Date().toISOString(),
        },
      ],
      observations: [{ acquisitionDate: '2026-11-20T00:00:00Z', ndvi: { mean: 0.113 } }],
      latestRealReading: {
        deviceId: 'esp32-real-01',
        soilMoisture: 24,
        timestamp: new Date().toISOString(),
        source: 'hardware_esp32',
      },
      yieldTrainingReady: false,
      weatherCacheCount: 17,
    });
    const d = risks.find((r) => r.category === 'disease');
    assert.strictEqual(d?.status, 'assessed');
    assert.strictEqual(d?.riskLevel, 'high');
    assert.strictEqual(d?.confidence, 0.9);
    const v = risks.find((r) => r.category === 'vegetation_change');
    assert.strictEqual(v?.status, 'insufficient_data');
    const irr = risks.find((r) => r.category === 'irrigation');
    assert.strictEqual(irr?.status, 'assessed');
    assert.strictEqual(irr?.riskLevel, 'high');
    results.push({
      name: 'Risk engine: Assesses real disease & hardware moisture while gating single-obs NDVI',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'Risk engine: Assesses real disease & hardware moisture while gating single-obs NDVI',
      passed: false,
      error: e.message,
    });
  }

  // 5. Cross-farmer field access returns 403 on GET /api/intelligence/overview
  {
    const origConn = (dbConfig as any).isDBConnected;
    const origReady = mongoose.connection.readyState;
    const origFieldFindOne = Field.findOne;
    try {
      Object.defineProperty(dbConfig, 'isDBConnected', { value: true, configurable: true });
      Object.defineProperty(mongoose.connection, 'readyState', { value: 1, configurable: true });

      const ownerA = new mongoose.Types.ObjectId();
      const farmerB = new mongoose.Types.ObjectId();
      const fieldId = String(new mongoose.Types.ObjectId());
      (Field as any).findOne = () => ({
        select: () => ({ lean: async () => ({ _id: fieldId, ownerId: ownerA }) }),
        lean: async () => ({ _id: fieldId, ownerId: ownerA }),
      });

      let status = 200;
      const res: any = {
        status(c: number) {
          status = c;
          return this;
        },
        json() {
          return this;
        },
      };
      await getIntelligenceOverview(
        { query: { fieldId }, user: { id: String(farmerB), role: 'farmer' } } as any,
        res
      );
      assert.strictEqual(status, 403);
      results.push({
        name: 'Intelligence security: Blocks cross-farmer fieldId overview access with 403',
        passed: true,
      });
    } catch (e: any) {
      results.push({
        name: 'Intelligence security: Blocks cross-farmer fieldId overview access with 403',
        passed: false,
        error: e.message,
      });
    } finally {
      Field.findOne = origFieldFindOne;
      Object.defineProperty(dbConfig, 'isDBConnected', { value: origConn, configurable: true });
      Object.defineProperty(mongoose.connection, 'readyState', {
        value: origReady,
        configurable: true,
      });
    }
  }

  // 6. Express /api/disease/status cold-start /ready probe requires BOTH ready === true AND integrityVerified === true
  {
    const origGet = axios.get;
    try {
      const makeRes = () => {
        let payload: any = null;
        let code = 200;
        return {
          res: {
            status(c: number) {
              code = c;
              return this;
            },
            json(body: any) {
              payload = body;
              return this;
            },
          } as any,
          getCode: () => code,
          getPayload: () => payload,
        };
      };

      // Case A: ready=true, integrityVerified=false -> MUST stay modelLoaded: false
      (axios as any).get = async (u: string) => {
        if (u.endsWith('/health')) {
          return { data: { status: 'model_missing', modelLoaded: false, checkpointExists: true } };
        }
        return {
          data: { ready: true, integrityVerified: false, modelVersion: 'efficientnet_b0-paddy-v1' },
        };
      };
      const a = makeRes();
      await getDiseaseServiceStatus({} as any, a.res);
      assert.strictEqual(a.getCode(), 200);
      assert.strictEqual(a.getPayload().modelLoaded, false);
      assert.strictEqual(a.getPayload().status, 'model_missing');

      // Case B: ready=true, integrityVerified=true -> promotes to modelLoaded: true
      (axios as any).get = async (u: string) => {
        if (u.endsWith('/health')) {
          return { data: { status: 'model_missing', modelLoaded: false, checkpointExists: true } };
        }
        return {
          data: { ready: true, integrityVerified: true, modelVersion: 'efficientnet_b0-paddy-v1' },
        };
      };
      const b = makeRes();
      await getDiseaseServiceStatus({} as any, b.res);
      assert.strictEqual(b.getCode(), 200);
      assert.strictEqual(b.getPayload().modelLoaded, true);
      assert.strictEqual(b.getPayload().integrityVerified, true);
      assert.strictEqual(b.getPayload().status, 'ok');

      results.push({
        name: 'Disease status fallback: Requires both ready=true and integrityVerified=true to promote modelLoaded',
        passed: true,
      });
    } catch (e: any) {
      results.push({
        name: 'Disease status fallback: Requires both ready=true and integrityVerified=true to promote modelLoaded',
        passed: false,
        error: e.message,
      });
    } finally {
      (axios as any).get = origGet;
    }
  }

  return results;
}
