/**
 * Automated Test Suite: Sprint G — Predictive Agricultural Intelligence (Suite 26)
 */
import assert from 'assert';
import {
  evaluateFieldRisksFromRecords,
  evaluateSatelliteTrend,
  getModelAndDataReadiness,
  INSUFFICIENT_DATA_MSG,
} from '../services/predictive-intelligence.service';
import { getIntelligenceOverview } from '../controllers/intelligence.controller';
import * as dbConfig from '../config/db';
import mongoose from 'mongoose';
import Field from '../../../Database/Models/Field';

export async function runSprintGPredictiveIntelligenceTests(): Promise<
  { name: string; passed: boolean; error?: string }[]
> {
  const results: { name: string; passed: boolean; error?: string }[] = [];

  // 1. Model registry & data readiness accurately report real EfficientNet-B0 metrics and block yield training
  try {
    const readiness = getModelAndDataReadiness();
    const diseaseModel = readiness.models.find((m) => m.id === 'paddy_disease_classifier');
    const yieldModel = readiness.models.find((m) => m.id === 'rice_yield_predictor');
    assert.ok(diseaseModel);
    assert.strictEqual(diseaseModel.status, 'operational');
    assert.strictEqual(diseaseModel.metrics?.accuracy, 0.9484);
    assert.strictEqual(diseaseModel.metrics?.macro_f1, 0.9437);
    assert.ok(yieldModel);
    assert.strictEqual(yieldModel.status, 'blocked');
    assert.strictEqual(readiness.yieldTrainingReady, false);
    assert.ok(readiness.weatherCacheCount < 38);
    results.push({
      name: 'Readiness matrix: Reports real EfficientNet-B0 metrics & blocks yield model pending weather cache',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'Readiness matrix: Reports real EfficientNet-B0 metrics & blocks yield model pending weather cache',
      passed: false,
      error: e.message,
    });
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

  return results;
}
