/**
 * Automated Test Suite: Sprint F — Unified Dashboard & Evidence-Backed Smart Alerts (Suite 25)
 */
import assert from 'assert';
import mongoose from 'mongoose';
import { buildAlertCandidatesFromRecords } from '../services/dashboard-alerts.service';
import SmartAlert from '../../../Database/Models/SmartAlert';
import {
  dismissAlert,
  getDashboardOverview,
  listAlerts,
  markAlertRead,
  syncAlerts,
} from '../controllers/dashboard.controller';
import Farm from '../../../Database/Models/Farm';
import Field from '../../../Database/Models/Field';
import Device from '../../../Database/Models/Device';
import DiseaseAssessment from '../../../Database/Models/DiseaseAssessment';
import SatelliteObservation from '../../../Database/Models/SatelliteObservation';
import MarketPrice from '../../../Database/Models/MarketPrice';
import FarmActivity from '../../../Database/Models/FarmActivity';
import CultivationCycle from '../../../Database/Models/CultivationCycle';
import * as dbConfig from '../config/db';

export async function runSprintFDashboardAlertsTests(): Promise<
  { name: string; passed: boolean; error?: string }[]
> {
  const results: { name: string; passed: boolean; error?: string }[] = [];

  // 1. Alert builder generates evidence-backed alerts only (no fake defaults, no invented NDVI thresholds)
  try {
    const farmId = new mongoose.Types.ObjectId();
    const fieldId = new mongoose.Types.ObjectId();
    const fieldById = new Map<string, any>([
      [String(fieldId), { _id: fieldId, farmId, name: 'East Plot' }],
    ]);

    const candidates = buildAlertCandidatesFromRecords({
      assessments: [
        {
          _id: new mongoose.Types.ObjectId(),
          fieldId,
          status: 'ok',
          predictedClass: 'bacterial_leaf_blight',
          confidence: 0.91,
          modelVersion: 'efficientnet_b0-paddy-v1',
        },
        {
          _id: new mongoose.Types.ObjectId(),
          status: 'ok',
          predictedClass: 'normal',
          confidence: 0.95,
          modelVersion: 'efficientnet_b0-paddy-v1',
        },
      ],
      observations: [
        {
          _id: new mongoose.Types.ObjectId(),
          fieldId,
          regionName: 'Thiruvallur, Tamil Nadu',
          tileId: 'T44PLV',
          cloudCoveragePercentage: 0.05,
          acquisitionDate: new Date('2026-11-20T00:00:00Z'),
          ndvi: { mean: 0.113 },
          sourceProvider: 'cdse_sentinel_hub_statistics',
        },
      ],
      devices: [
        {
          deviceId: 'esp32-east-01',
          farmId,
          fieldId,
          status: 'active',
          lastSeenAt: null,
        },
      ],
      latestMarket: {
        _id: new mongoose.Types.ObjectId(),
        crop: 'Paddy(Common)',
        market: 'Thanjavur',
        modalPrice: 2300,
        unit: 'Quintal',
        date: new Date('2026-12-20T00:00:00Z'),
        sourceProvider: 'agmarknet_data_gov_in',
      },
      fieldById,
    });

    // Normal leaf scan must NOT create a disease alert
    const diseaseAlerts = candidates.filter((c) => c.category === 'disease');
    assert.strictEqual(diseaseAlerts.length, 1);
    assert.ok(diseaseAlerts[0].title.includes('Bacterial Leaf Blight'));
    assert.strictEqual(diseaseAlerts[0].severity, 'warning');

    // Satellite observation notice must be 'info' (no invented NDVI alarm threshold)
    const satAlerts = candidates.filter((c) => c.category === 'satellite');
    assert.strictEqual(satAlerts.length, 1);
    assert.strictEqual(satAlerts[0].severity, 'info');
    assert.ok(satAlerts[0].description.includes('T44PLV'));
    assert.ok(satAlerts[0].description.includes('0.05% cloud'));

    // Device with no telemetry reports awaiting data
    const iotAlerts = candidates.filter((c) => c.category === 'iot');
    assert.strictEqual(iotAlerts.length, 1);
    assert.ok(iotAlerts[0].title.includes('Awaiting Device Data'));

    // Dedupe keys are unique and deterministic
    const keys = new Set(candidates.map((c) => c.dedupeKey));
    assert.strictEqual(keys.size, candidates.length);

    results.push({
      name: 'Smart Alerts: Generates evidence-backed alerts with deterministic dedupe keys',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'Smart Alerts: Generates evidence-backed alerts with deterministic dedupe keys',
      passed: false,
      error: e.message,
    });
  }

  // 2. Empty records yield zero alerts (no fabricated filler alerts)
  try {
    const empty = buildAlertCandidatesFromRecords({
      assessments: [],
      observations: [],
      devices: [],
      latestMarket: null,
      fieldById: new Map(),
    });
    assert.strictEqual(empty.length, 0);
    results.push({
      name: 'Smart Alerts: Returns zero alerts when no real source records exist',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'Smart Alerts: Returns zero alerts when no real source records exist',
      passed: false,
      error: e.message,
    });
  }

  // 3. Unique compound index { ownerId, dedupeKey } prevents duplicate alerts in DB schema
  try {
    const indexes = SmartAlert.schema.indexes();
    const hasDedupeIdx = indexes.some(
      ([fields, opts]: any) =>
        fields.ownerId === 1 && fields.dedupeKey === 1 && opts?.unique === true
    );
    assert.strictEqual(hasDedupeIdx, true);
    results.push({
      name: 'Smart Alerts schema: Enforces unique { ownerId, dedupeKey } deduplication index',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'Smart Alerts schema: Enforces unique { ownerId, dedupeKey } deduplication index',
      passed: false,
      error: e.message,
    });
  }

  // 4. Cross-farmer ownership isolation on read/dismiss (403 Forbidden)
  const origFindById = SmartAlert.findById;
  const origConn = (dbConfig as any).isDBConnected;
  const origReady = mongoose.connection.readyState;
  try {
    Object.defineProperty(dbConfig, 'isDBConnected', { value: true, configurable: true });
    Object.defineProperty(mongoose.connection, 'readyState', { value: 1, configurable: true });

    const ownerA = new mongoose.Types.ObjectId();
    const farmerB = new mongoose.Types.ObjectId();
    const alertId = new mongoose.Types.ObjectId();

    (SmartAlert as any).findById = async () => ({
      _id: alertId,
      ownerId: ownerA,
      read: false,
      dismissed: false,
      save: async () => {},
    });

    const invoke = async (handler: any, uid: string) => {
      let status = 200;
      let payload: any = null;
      const req: any = { params: { alertId: String(alertId) }, user: { id: uid, role: 'farmer' } };
      const res: any = {
        status(c: number) {
          status = c;
          return this;
        },
        json(b: any) {
          payload = b;
          return this;
        },
      };
      await handler(req, res);
      return { status, payload };
    };

    const crossRead = await invoke(markAlertRead, String(farmerB));
    assert.strictEqual(crossRead.status, 403);
    const crossDismiss = await invoke(dismissAlert, String(farmerB));
    assert.strictEqual(crossDismiss.status, 403);

    const ownRead = await invoke(markAlertRead, String(ownerA));
    assert.strictEqual(ownRead.status, 200);
    const ownDismiss = await invoke(dismissAlert, String(ownerA));
    assert.strictEqual(ownDismiss.status, 200);

    results.push({
      name: 'Smart Alerts security: Blocks cross-farmer read/dismiss (403) and allows owner (200)',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'Smart Alerts security: Blocks cross-farmer read/dismiss (403) and allows owner (200)',
      passed: false,
      error: e.message,
    });
  } finally {
    SmartAlert.findById = origFindById;
    Object.defineProperty(dbConfig, 'isDBConnected', { value: origConn, configurable: true });
    Object.defineProperty(mongoose.connection, 'readyState', {
      value: origReady,
      configurable: true,
    });
  }

  // 5. GET endpoints are strictly read-only (zero SmartAlert writes)
  {
    const origBulk = SmartAlert.bulkWrite;
    const origFind = SmartAlert.find;
    const origCount = SmartAlert.countDocuments;
    const origFarmFind = Farm.find;
    const origFieldFind = Field.find;
    const origDevFind = Device.find;
    const origAssFind = DiseaseAssessment.find;
    const origAssCount = DiseaseAssessment.countDocuments;
    const origSatFind = SatelliteObservation.find;
    const origSatCount = SatelliteObservation.countDocuments;
    const origMktFind = MarketPrice.find;
    const origMktCount = MarketPrice.countDocuments;
    const origCycleFind = CultivationCycle.find;
    const origActFind = FarmActivity.find;
    const origConn = (dbConfig as any).isDBConnected;
    const origReady = mongoose.connection.readyState;

    try {
      Object.defineProperty(dbConfig, 'isDBConnected', { value: true, configurable: true });
      Object.defineProperty(mongoose.connection, 'readyState', { value: 1, configurable: true });

      let bulkWriteCalls = 0;
      (SmartAlert as any).bulkWrite = async () => {
        bulkWriteCalls++;
        return { upsertedCount: 0 };
      };
      const emptyChain = (val: any) => ({
        select: () => emptyChain(val),
        sort: () => emptyChain(val),
        limit: () => emptyChain(val),
        lean: async () => val,
      });
      (SmartAlert as any).find = () => emptyChain([]);
      (SmartAlert as any).countDocuments = async () => 0;
      (Farm as any).find = () => emptyChain([]);
      (Field as any).find = () => emptyChain([]);
      (Device as any).find = () => emptyChain([]);
      (DiseaseAssessment as any).find = () => emptyChain([]);
      (DiseaseAssessment as any).countDocuments = async () => 0;
      (SatelliteObservation as any).find = () => emptyChain([]);
      (SatelliteObservation as any).countDocuments = async () => 0;
      (MarketPrice as any).find = () => emptyChain([]);
      (MarketPrice as any).countDocuments = async () => 0;
      (CultivationCycle as any).find = () => emptyChain([]);
      (FarmActivity as any).find = () => emptyChain([]);

      const userId = String(new mongoose.Types.ObjectId());
      const makeRes = () => {
        const out = { status: 200, body: null as any };
        return {
          out,
          res: {
            status(c: number) {
              out.status = c;
              return this;
            },
            json(b: any) {
              out.body = b;
              return this;
            },
          },
        };
      };

      const alertsCall = makeRes();
      await listAlerts(
        { query: {}, user: { id: userId, role: 'farmer' } } as any,
        alertsCall.res as any
      );
      assert.strictEqual(alertsCall.out.status, 200);
      assert.strictEqual(alertsCall.out.body.count, 0);

      const overviewCall = makeRes();
      await getDashboardOverview(
        { query: {}, user: { id: userId, role: 'farmer' } } as any,
        overviewCall.res as any
      );
      assert.strictEqual(overviewCall.out.status, 200);
      assert.strictEqual(overviewCall.out.body.data.summary.farmsCount, 0);

      assert.strictEqual(
        bulkWriteCalls,
        0,
        'GET /overview and GET /alerts must perform ZERO SmartAlert writes'
      );

      results.push({
        name: 'Read-only GETs: /overview and /alerts perform zero SmartAlert writes & handle empty accounts',
        passed: true,
      });
    } catch (e: any) {
      results.push({
        name: 'Read-only GETs: /overview and /alerts perform zero SmartAlert writes & handle empty accounts',
        passed: false,
        error: e.message,
      });
    } finally {
      SmartAlert.bulkWrite = origBulk;
      SmartAlert.find = origFind;
      SmartAlert.countDocuments = origCount;
      Farm.find = origFarmFind;
      Field.find = origFieldFind;
      Device.find = origDevFind;
      DiseaseAssessment.find = origAssFind;
      DiseaseAssessment.countDocuments = origAssCount;
      SatelliteObservation.find = origSatFind;
      SatelliteObservation.countDocuments = origSatCount;
      MarketPrice.find = origMktFind;
      MarketPrice.countDocuments = origMktCount;
      CultivationCycle.find = origCycleFind;
      FarmActivity.find = origActFind;
      Object.defineProperty(dbConfig, 'isDBConnected', { value: origConn, configurable: true });
      Object.defineProperty(mongoose.connection, 'readyState', {
        value: origReady,
        configurable: true,
      });
    }
  }

  // 6. POST /alerts/sync rejects unauthenticated (401), ignores body.ownerId, and is idempotent ($setOnInsert)
  {
    const origBulk = SmartAlert.bulkWrite;
    const origCount = SmartAlert.countDocuments;
    const origFieldFind = Field.find;
    const origDevFind = Device.find;
    const origAssFind = DiseaseAssessment.find;
    const origSatFind = SatelliteObservation.find;
    const origMktOne = MarketPrice.findOne;
    const origConn = (dbConfig as any).isDBConnected;
    const origReady = mongoose.connection.readyState;

    try {
      Object.defineProperty(dbConfig, 'isDBConnected', { value: true, configurable: true });
      Object.defineProperty(mongoose.connection, 'readyState', { value: 1, configurable: true });

      const authUser = new mongoose.Types.ObjectId();
      const spoofedOtherUser = new mongoose.Types.ObjectId();
      const capturedOps: any[] = [];
      const seenKeys = new Set<string>();

      const emptyChain = (val: any) => ({
        select: () => emptyChain(val),
        sort: () => emptyChain(val),
        limit: () => emptyChain(val),
        lean: async () => val,
      });

      (Field as any).find = () => emptyChain([]);
      (Device as any).find = () =>
        emptyChain([{ deviceId: 'esp32-sync-test', status: 'active', lastSeenAt: null }]);
      (DiseaseAssessment as any).find = () => emptyChain([]);
      (SatelliteObservation as any).find = () => emptyChain([]);
      (MarketPrice as any).findOne = () => emptyChain(null);
      const origActFind = FarmActivity.find;
      const origCycFind = CultivationCycle.find;
      (FarmActivity as any).find = () => emptyChain([]);
      (CultivationCycle as any).find = () => emptyChain([]);
      try {
        (SmartAlert as any).countDocuments = async () => 1;
        (SmartAlert as any).bulkWrite = async (ops: any[]) => {
          let upsertedCount = 0;
          for (const op of ops) {
            capturedOps.push(op);
            const key = `${op.updateOne.filter.ownerId}:${op.updateOne.filter.dedupeKey}`;
            if (!seenKeys.has(key)) {
              seenKeys.add(key);
              upsertedCount++;
            }
            // Verify existing read/dismissed states are preserved (never in $set)
            assert.strictEqual(op.updateOne.update.$set, undefined);
            assert.ok(op.updateOne.update.$setOnInsert);
          }
          return { upsertedCount };
        };

        const callSync = async (user: any, body: any) => {
          let status = 200;
          let payload: any = null;
          const res: any = {
            status(c: number) {
              status = c;
              return this;
            },
            json(b: any) {
              payload = b;
              return this;
            },
          };
          await syncAlerts({ user, body } as any, res);
          return { status, payload };
        };

        // Unauthenticated -> 401
        const unauth = await callSync(undefined, {});
        assert.strictEqual(unauth.status, 401);

        // First sync ignores body.ownerId and creates 1 alert for authUser
        const first = await callSync(
          { id: String(authUser), role: 'farmer' },
          { ownerId: String(spoofedOtherUser) }
        );
        assert.strictEqual(first.status, 200);
        assert.strictEqual(first.payload.createdCount, 1);
        assert.strictEqual(String(capturedOps[0].updateOne.filter.ownerId), String(authUser));

        // Second sync is idempotent -> 0 newly created
        const second = await callSync({ id: String(authUser), role: 'farmer' }, {});
        assert.strictEqual(second.status, 200);
        assert.strictEqual(second.payload.createdCount, 0);
        assert.strictEqual(second.payload.existingCount, 1);

        results.push({
          name: 'POST /alerts/sync: Requires auth (401), ignores body.ownerId, idempotent & preserves read/dismiss',
          passed: true,
        });
      } finally {
        FarmActivity.find = origActFind;
        CultivationCycle.find = origCycFind;
      }
    } catch (e: any) {
      results.push({
        name: 'POST /alerts/sync: Requires auth (401), ignores body.ownerId, idempotent & preserves read/dismiss',
        passed: false,
        error: e.message,
      });
    } finally {
      SmartAlert.bulkWrite = origBulk;
      SmartAlert.countDocuments = origCount;
      Field.find = origFieldFind;
      Device.find = origDevFind;
      DiseaseAssessment.find = origAssFind;
      SatelliteObservation.find = origSatFind;
      MarketPrice.findOne = origMktOne;
      Object.defineProperty(dbConfig, 'isDBConnected', { value: origConn, configurable: true });
      Object.defineProperty(mongoose.connection, 'readyState', {
        value: origReady,
        configurable: true,
      });
    }
  }

  return results;
}
