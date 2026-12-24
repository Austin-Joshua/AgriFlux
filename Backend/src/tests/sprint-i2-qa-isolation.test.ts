/**
 * Automated Test Suite: Sprint I.2 — QA Assessment Isolation & Data Integrity (Suite 29)
 */
import assert from 'assert';
import mongoose from 'mongoose';
import DiseaseAssessment from '../../../Database/Models/DiseaseAssessment';
import Farm from '../../../Database/Models/Farm';
import Field from '../../../Database/Models/Field';
import Device from '../../../Database/Models/Device';
import SatelliteObservation from '../../../Database/Models/SatelliteObservation';
import MarketPrice from '../../../Database/Models/MarketPrice';
import SmartAlert from '../../../Database/Models/SmartAlert';
import PredictionRecord from '../../../Database/Models/PredictionRecord';
import FarmActivity from '../../../Database/Models/FarmActivity';
import CultivationCycle from '../../../Database/Models/CultivationCycle';
import * as dbConfig from '../config/db';
import { env } from '../config/env';
import { getDiseaseHistory, predictDisease } from '../controllers/disease.controller';
import {
  getOwnerDashboardOverview,
  syncOwnerSmartAlerts,
} from '../services/dashboard-alerts.service';
import { getPredictiveIntelligenceOverview } from '../services/predictive-intelligence.service';

export async function runSprintI2QaIsolationTests(): Promise<
  { name: string; passed: boolean; error?: string }[]
> {
  const results: { name: string; passed: boolean; error?: string }[] = [];

  // 1. Schema defaults safely to farmer_assessment (low confidence is NOT auto-classified as QA)
  try {
    const defVal = (DiseaseAssessment.schema.path('classification') as any)?.defaultValue;
    assert.strictEqual(defVal, 'farmer_assessment');
    const doc = new DiseaseAssessment({
      userId: 'u1',
      status: 'inconclusive',
      predictedClass: null,
      confidence: 0.31,
      alternatives: [],
      modelVersion: 'efficientnet_b0-paddy-v1',
      supportedClasses: ['blast'],
      imageMimeType: 'image/png',
      imageSizeBytes: 1234,
      inferenceTimestamp: new Date(),
    });
    assert.strictEqual(
      doc.classification,
      'farmer_assessment',
      'Low-confidence assessment must NOT be auto-classified as qa_test'
    );
    results.push({
      name: 'QA classification: Schema defaults to farmer_assessment (never auto-flags low confidence)',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'QA classification: Schema defaults to farmer_assessment (never auto-flags low confidence)',
      passed: false,
      error: e.message,
    });
  }

  // 2. Dashboard, Smart Alerts sync, and Predictive Intelligence all exclude qa_test using { $ne: 'qa_test' }
  {
    const capturedFilters: Array<{ source: string; filter: any }> = [];
    const origAssFind = DiseaseAssessment.find;
    const origAssCount = DiseaseAssessment.countDocuments;
    const origFarmFind = Farm.find;
    const origFieldFind = Field.find;
    const origDevFind = Device.find;
    const origSatFind = SatelliteObservation.find;
    const origSatCount = SatelliteObservation.countDocuments;
    const origMktFind = MarketPrice.find;
    const origMktOne = MarketPrice.findOne;
    const origMktCount = MarketPrice.countDocuments;
    const origAlertCount = SmartAlert.countDocuments;
    const origPredFind = PredictionRecord.find;
    const origActFind = FarmActivity.find;
    const origCycFind = CultivationCycle.find;

    const emptyChain = (val: any) => ({
      select: () => emptyChain(val),
      sort: () => emptyChain(val),
      limit: () => emptyChain(val),
      lean: async () => val,
    });

    try {
      const uid = String(new mongoose.Types.ObjectId());
      (DiseaseAssessment as any).find = (filter: any) => {
        capturedFilters.push({ source: 'find', filter });
        return emptyChain([]);
      };
      (DiseaseAssessment as any).countDocuments = async (filter: any) => {
        capturedFilters.push({ source: 'count', filter });
        return 0;
      };
      (Farm as any).find = () => emptyChain([]);
      (Field as any).find = () => emptyChain([]);
      (Device as any).find = () => emptyChain([]);
      (SatelliteObservation as any).find = () => emptyChain([]);
      (SatelliteObservation as any).countDocuments = async () => 0;
      (MarketPrice as any).find = () => emptyChain([]);
      (MarketPrice as any).findOne = () => emptyChain(null);
      (MarketPrice as any).countDocuments = async () => 0;
      (SmartAlert as any).countDocuments = async () => 0;
      (PredictionRecord as any).find = () => emptyChain([]);
      (FarmActivity as any).find = () => emptyChain([]);
      (CultivationCycle as any).find = () => emptyChain([]);

      await getOwnerDashboardOverview(uid);
      await syncOwnerSmartAlerts(uid);
      await getPredictiveIntelligenceOverview(uid);

      assert.ok(capturedFilters.length >= 4);
      for (const entry of capturedFilters) {
        assert.deepStrictEqual(
          entry.filter?.classification,
          { $ne: 'qa_test' },
          `Expected { $ne: 'qa_test' } on ${entry.source} query to preserve legacy docs and exclude QA`
        );
      }

      results.push({
        name: 'QA isolation: Dashboard, SmartAlerts sync & Predictive Intelligence filter { $ne: "qa_test" }',
        passed: true,
      });
    } catch (e: any) {
      results.push({
        name: 'QA isolation: Dashboard, SmartAlerts sync & Predictive Intelligence filter { $ne: "qa_test" }',
        passed: false,
        error: e.message,
      });
    } finally {
      DiseaseAssessment.find = origAssFind;
      DiseaseAssessment.countDocuments = origAssCount;
      Farm.find = origFarmFind;
      Field.find = origFieldFind;
      Device.find = origDevFind;
      SatelliteObservation.find = origSatFind;
      SatelliteObservation.countDocuments = origSatCount;
      MarketPrice.find = origMktFind;
      MarketPrice.findOne = origMktOne;
      MarketPrice.countDocuments = origMktCount;
      SmartAlert.countDocuments = origAlertCount;
      PredictionRecord.find = origPredFind;
      FarmActivity.find = origActFind;
      CultivationCycle.find = origCycFind;
    }
  }

  // 3. History endpoint separates realCount and qaCount and preserves cross-farmer isolation
  {
    const origFind = DiseaseAssessment.find;
    const origConn = (dbConfig as any).isDBConnected;
    const origReady = mongoose.connection.readyState;
    try {
      Object.defineProperty(dbConfig, 'isDBConnected', { value: true, configurable: true });
      Object.defineProperty(mongoose.connection, 'readyState', { value: 1, configurable: true });

      let usedFilter: any = null;
      (DiseaseAssessment as any).find = (filter: any) => {
        usedFilter = filter;
        return {
          sort: () => ({
            limit: () => ({
              lean: async () => [
                { _id: '1', userId: 'u1', classification: 'qa_test' },
                { _id: '2', userId: 'u1' }, // legacy unclassified -> treated as real
              ],
            }),
          }),
        };
      };

      let body: any = null;
      const res: any = {
        status() {
          return this;
        },
        json(p: any) {
          body = p;
          return this;
        },
      };
      await getDiseaseHistory({ user: { id: 'u1', role: 'farmer' }, query: {} } as any, res);
      assert.strictEqual(usedFilter.userId, 'u1');
      assert.strictEqual(body.count, 2);
      assert.strictEqual(body.realCount, 1);
      assert.strictEqual(body.qaCount, 1);

      results.push({
        name: 'History separation: Reports realCount=1 & qaCount=1 (legacy doc kept as real, owner-scoped)',
        passed: true,
      });
    } catch (e: any) {
      results.push({
        name: 'History separation: Reports realCount=1 & qaCount=1 (legacy doc kept as real, owner-scoped)',
        passed: false,
        error: e.message,
      });
    } finally {
      DiseaseAssessment.find = origFind;
      Object.defineProperty(dbConfig, 'isDBConnected', { value: origConn, configurable: true });
      Object.defineProperty(mongoose.connection, 'readyState', {
        value: origReady,
        configurable: true,
      });
    }
  }

  // 4. Production environment rejects qaTestMode submissions with 403
  {
    const origEnv = env.NODE_ENV;
    try {
      (env as any).NODE_ENV = 'production';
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
      await predictDisease(
        {
          user: { id: 'u1', role: 'farmer' },
          body: { imageBase64: 'abc', mimeType: 'image/png', qaTestMode: true },
        } as any,
        res
      );
      assert.strictEqual(status, 403);
      results.push({
        name: 'QA mode guard: Rejects qaTestMode submissions in production (403)',
        passed: true,
      });
    } catch (e: any) {
      results.push({
        name: 'QA mode guard: Rejects qaTestMode submissions in production (403)',
        passed: false,
        error: e.message,
      });
    } finally {
      (env as any).NODE_ENV = origEnv;
    }
  }

  return results;
}
