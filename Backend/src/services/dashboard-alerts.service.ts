/**
 * Evidence-Backed Smart Alerts & Unified Dashboard Aggregation Service (Sprint F)
 * -------------------------------------------------------------------------------
 * Rules:
 *   - Strictly owner-scoped (never exposes one farmer's data to another).
 *   - Zero external API calls (reads persisted MongoDB records only).
 *   - Zero fabricated readings, prices, assessments, or NDVI thresholds.
 *   - Deduplicates alerts via unique { ownerId, dedupeKey } upsert ($setOnInsert).
 *   - Never triggers simulated sensor alerts or treats QA polygons as validated crop plots.
 */
import mongoose from 'mongoose';
import Farm from '../../../Database/Models/Farm';
import Field from '../../../Database/Models/Field';
import Device from '../../../Database/Models/Device';
import IoTReading from '../../../Database/Models/IoTReading';
import DiseaseAssessment from '../../../Database/Models/DiseaseAssessment';
import SatelliteObservation from '../../../Database/Models/SatelliteObservation';
import MarketPrice from '../../../Database/Models/MarketPrice';
import SmartAlert from '../../../Database/Models/SmartAlert';
import CultivationCycle from '../../../Database/Models/CultivationCycle';
import FarmActivity from '../../../Database/Models/FarmActivity';

export interface AlertCandidate {
  dedupeKey: string;
  title: string;
  description: string;
  severity: 'info' | 'warning' | 'critical';
  category: 'disease' | 'satellite' | 'iot' | 'market' | 'agronomic';
  farmId?: mongoose.Types.ObjectId | null;
  fieldId?: mongoose.Types.ObjectId | null;
  sourceType: 'DiseaseAssessment' | 'SatelliteObservation' | 'Device' | 'MarketPrice' | 'FieldRule';
  sourceId?: string | null;
  sourceRoute: string;
  provenance: string;
}

const STALE_MARKET_DAYS = 7;

const prettyLabel = (value: string) =>
  value
    .replace(/_/g, ' ')
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase());

export function buildAlertCandidatesFromRecords(input: {
  assessments: any[];
  observations: any[];
  devices: any[];
  latestMarket: any | null;
  plannedActivities?: any[];
  upcomingHarvestCycles?: any[];
  fieldById: Map<string, any>;
}): AlertCandidate[] {
  const candidates: AlertCandidate[] = [];

  // 1. Real crop disease assessments
  for (const a of input.assessments) {
    const fieldIdStr = a.fieldId ? String(a.fieldId) : '';
    const field = fieldIdStr ? input.fieldById.get(fieldIdStr) : null;
    if (a.status === 'ok' && a.predictedClass && a.predictedClass !== 'normal') {
      candidates.push({
        dedupeKey: `disease:${String(a._id)}`,
        title: `Leaf Disease Detected: ${prettyLabel(a.predictedClass)}`,
        description: `Model reported ${prettyLabel(a.predictedClass)} (${Math.round(Number(a.confidence) * 100)}% calibrated confidence). Inspect affected plants and review guidance.`,
        severity: Number(a.confidence) >= 0.85 ? 'warning' : 'info',
        category: 'disease',
        farmId: field?.farmId ?? null,
        fieldId: field?._id ?? null,
        sourceType: 'DiseaseAssessment',
        sourceId: String(a._id),
        sourceRoute: '/soil',
        provenance: a.modelVersion || 'efficientnet_b0-paddy-v1',
      });
    } else if (a.status === 'inconclusive') {
      candidates.push({
        dedupeKey: `disease:${String(a._id)}`,
        title: 'Disease Scan Inconclusive',
        description:
          'Recent leaf photo did not meet confidence threshold for a clear classification. Retake in bright natural light closer to the leaf.',
        severity: 'info',
        category: 'disease',
        farmId: field?.farmId ?? null,
        fieldId: field?._id ?? null,
        sourceType: 'DiseaseAssessment',
        sourceId: String(a._id),
        sourceRoute: '/soil',
        provenance: a.modelVersion || 'efficientnet_b0-paddy-v1',
      });
    }
  }

  // 2. Real persisted satellite observations (provenance notice only — no invented NDVI thresholds)
  for (const obs of input.observations) {
    const fieldIdStr = obs.fieldId ? String(obs.fieldId) : '';
    const field = fieldIdStr ? input.fieldById.get(fieldIdStr) : null;
    const dateStr = new Date(obs.acquisitionDate).toISOString().slice(0, 10);
    const cloudLabel =
      obs.cloudCoveragePercentage !== null && obs.cloudCoveragePercentage !== undefined
        ? `${obs.cloudCoveragePercentage}% cloud`
        : 'cloud cover unknown';
    candidates.push({
      dedupeKey: `satellite:${String(obs._id)}`,
      title: `New Sentinel-2 Observation (${dateStr})`,
      description: `Observed mean NDVI ${obs.ndvi?.mean ?? 'N/A'} for ${obs.regionName || field?.name || 'your field'} (Tile ${obs.tileId || 'N/A'}, ${cloudLabel}). Review boundary status before agronomic use.`,
      severity: 'info',
      category: 'satellite',
      farmId: field?.farmId ?? null,
      fieldId: field?._id ?? null,
      sourceType: 'SatelliteObservation',
      sourceId: String(obs._id),
      sourceRoute: '/crop-health',
      provenance: obs.sourceProvider || 'cdse_sentinel_hub_statistics',
    });
  }

  // 3. Real registered IoT devices (no simulated sensor alerts)
  for (const dev of input.devices) {
    if (dev.status === 'revoked') {
      candidates.push({
        dedupeKey: `iot:${dev.deviceId}:revoked`,
        title: `Device Revoked: ${dev.deviceId}`,
        description:
          'This device credential has been revoked and can no longer upload field telemetry.',
        severity: 'warning',
        category: 'iot',
        farmId: dev.farmId ?? null,
        fieldId: dev.fieldId ?? null,
        sourceType: 'Device',
        sourceId: dev.deviceId,
        sourceRoute: '/farms',
        provenance: 'device_registry',
      });
    } else if (!dev.lastSeenAt || dev.status === 'offline') {
      candidates.push({
        dedupeKey: `iot:${dev.deviceId}:awaiting-data`,
        title: `Awaiting Device Data: ${dev.deviceId}`,
        description: dev.lastSeenAt
          ? `No recent telemetry received since ${new Date(dev.lastSeenAt).toISOString().slice(0, 10)}. Check power and connectivity.`
          : 'Device is registered but has not sent live sensor telemetry yet.',
        severity: 'info',
        category: 'iot',
        farmId: dev.farmId ?? null,
        fieldId: dev.fieldId ?? null,
        sourceType: 'Device',
        sourceId: dev.deviceId,
        sourceRoute: '/farms',
        provenance: 'device_registry',
      });
    }
  }

  // 4. Verified persisted market data availability (no synthetic price alerts)
  if (input.latestMarket) {
    const m = input.latestMarket;
    const dStr = new Date(m.date).toISOString().slice(0, 10);
    candidates.push({
      dedupeKey: `market:${m.crop}:${dStr}`,
      title: `Verified Market Price Available: ${m.crop}`,
      description: `Latest persisted modal price ₹${m.modalPrice}/${m.unit || 'Quintal'} at ${m.market} (${dStr}, ${m.sourceProvider || 'verified_provider'}).`,
      severity: 'info',
      category: 'market',
      sourceType: 'MarketPrice',
      sourceId: String(m._id),
      sourceRoute: '/market',
      provenance: m.sourceProvider || 'agmarknet_data_gov_in',
    });
  }

  // 5. Explicit farmer-scheduled activities & expected harvests (never invented deadlines)
  for (const act of input.plannedActivities || []) {
    const dStr = new Date(act.activityDate).toISOString().slice(0, 10);
    candidates.push({
      dedupeKey: `schedule:${String(act._id)}`,
      title: `Scheduled: ${prettyLabel(act.activityType)} (${dStr})`,
      description: act.description || `Farmer-scheduled ${prettyLabel(act.category)} activity.`,
      severity: 'info',
      category: 'agronomic',
      farmId: act.farmId ?? null,
      fieldId: act.fieldId ?? null,
      sourceType: 'FieldRule',
      sourceId: String(act._id),
      sourceRoute: '/operations',
      provenance: 'farmer_entered_schedule',
    });
  }
  for (const c of input.upcomingHarvestCycles || []) {
    if (!c.expectedHarvestDate) continue;
    const dStr = new Date(c.expectedHarvestDate).toISOString().slice(0, 10);
    candidates.push({
      dedupeKey: `harvest:${String(c._id)}:${dStr}`,
      title: `Upcoming Harvest: ${c.crop} (${dStr})`,
      description: `Farmer-entered expected harvest date for ${c.crop}${c.variety ? ` (${c.variety})` : ''}.`,
      severity: 'info',
      category: 'agronomic',
      farmId: c.farmId ?? null,
      fieldId: c.fieldId ?? null,
      sourceType: 'FieldRule',
      sourceId: String(c._id),
      sourceRoute: '/operations',
      provenance: 'farmer_entered_schedule',
    });
  }

  return candidates;
}

export interface SyncAlertsSummary {
  candidatesEvaluated: number;
  createdCount: number;
  existingCount: number;
  unreadCount: number;
  syncedAt: string;
}

export async function syncOwnerSmartAlerts(ownerId: string): Promise<SyncAlertsSummary> {
  const syncedAt = new Date().toISOString();
  if (!mongoose.isValidObjectId(ownerId)) {
    return { candidatesEvaluated: 0, createdCount: 0, existingCount: 0, unreadCount: 0, syncedAt };
  }
  const ownerOid = new mongoose.Types.ObjectId(ownerId);

  const now = Date.now();
  const weekAhead = new Date(now + 7 * 86_400_000);
  const twoWeeksAhead = new Date(now + 14 * 86_400_000);
  const yesterday = new Date(now - 86_400_000);

  const [
    fields,
    assessments,
    observations,
    devices,
    latestMarket,
    plannedActivities,
    upcomingHarvestCycles,
  ] = await Promise.all([
    Field.find({ ownerId: ownerOid }).select('_id farmId name').lean(),
    DiseaseAssessment.find({ userId: ownerId, classification: { $ne: 'qa_test' } })
      .sort({ createdAt: -1 })
      .limit(20)
      .lean(),
    SatelliteObservation.find({ ownerId: ownerOid }).sort({ acquisitionDate: -1 }).limit(20).lean(),
    Device.find({ ownerId: ownerOid }).select('-credentialHash').lean(),
    MarketPrice.findOne({}).sort({ date: -1 }).lean(),
    FarmActivity.find({
      ownerId: ownerOid,
      status: 'planned',
      activityDate: { $gte: yesterday, $lte: weekAhead },
    })
      .limit(15)
      .lean(),
    CultivationCycle.find({
      ownerId: ownerOid,
      status: { $in: ['active', 'growing', 'ready_for_harvest'] },
      expectedHarvestDate: { $gte: yesterday, $lte: twoWeeksAhead },
    })
      .limit(10)
      .lean(),
  ]);

  const fieldById = new Map<string, any>();
  for (const f of fields) fieldById.set(String((f as any)._id), f);

  const candidates = buildAlertCandidatesFromRecords({
    assessments,
    observations,
    devices,
    latestMarket,
    plannedActivities,
    upcomingHarvestCycles,
    fieldById,
  });

  let createdCount = 0;
  if (candidates.length > 0) {
    const ops = candidates.map((c) => ({
      updateOne: {
        filter: { ownerId: ownerOid, dedupeKey: c.dedupeKey },
        update: {
          $setOnInsert: {
            ownerId: ownerOid,
            ...c,
            read: false,
            dismissed: false,
          },
        },
        upsert: true,
      },
    }));

    const writeRes = await SmartAlert.bulkWrite(ops, { ordered: false });
    createdCount = Number((writeRes as any)?.upsertedCount ?? 0);
  }

  const unreadCount = await SmartAlert.countDocuments({
    ownerId: ownerOid,
    dismissed: false,
    read: false,
  });

  return {
    candidatesEvaluated: candidates.length,
    createdCount,
    existingCount: Math.max(0, candidates.length - createdCount),
    unreadCount,
    syncedAt,
  };
}

export async function getOwnerDashboardOverview(ownerId: string, selectedFieldId?: string) {
  const ownerOid = new mongoose.Types.ObjectId(ownerId);
  const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  const [
    farms,
    fields,
    devices,
    assessments,
    assessmentsCount,
    satelliteObs,
    satelliteCount,
    marketCount,
    unreadAlertsCount,
    cultivationCycles,
    farmActivities,
  ] = await Promise.all([
    Farm.find({ ownerId: ownerOid }).sort({ createdAt: -1 }).lean(),
    Field.find({ ownerId: ownerOid }).sort({ createdAt: -1 }).lean(),
    Device.find({ ownerId: ownerOid }).select('-credentialHash').sort({ createdAt: -1 }).lean(),
    DiseaseAssessment.find({ userId: ownerId, classification: { $ne: 'qa_test' } })
      .sort({ createdAt: -1 })
      .limit(5)
      .lean(),
    DiseaseAssessment.countDocuments({ userId: ownerId, classification: { $ne: 'qa_test' } }),
    SatelliteObservation.find({
      ownerId: ownerOid,
      ...(selectedFieldId && mongoose.isValidObjectId(selectedFieldId)
        ? { fieldId: new mongoose.Types.ObjectId(selectedFieldId) }
        : {}),
    })
      .sort({ acquisitionDate: -1 })
      .limit(10)
      .lean(),
    SatelliteObservation.countDocuments({ ownerId: ownerOid }),
    MarketPrice.countDocuments({}),
    SmartAlert.countDocuments({ ownerId: ownerOid, dismissed: false, read: false }),
    CultivationCycle.find({
      ownerId: ownerOid,
      ...(selectedFieldId && mongoose.isValidObjectId(selectedFieldId)
        ? { fieldId: new mongoose.Types.ObjectId(selectedFieldId) }
        : {}),
    })
      .sort({ createdAt: -1 })
      .limit(20)
      .lean(),
    FarmActivity.find({
      ownerId: ownerOid,
      ...(selectedFieldId && mongoose.isValidObjectId(selectedFieldId)
        ? { fieldId: new mongoose.Types.ObjectId(selectedFieldId) }
        : {}),
    })
      .sort({ activityDate: -1 })
      .limit(20)
      .lean(),
  ]);

  // Prioritize market prices matching the farmer's own district, then state, before national fallback
  const ownerDistricts = Array.from(
    new Set((farms as any[]).map((f) => String(f.metadata?.district || '').trim()).filter(Boolean))
  );
  const ownerStates = Array.from(
    new Set(
      (farms as any[])
        .map((f) => String(f.metadata?.state || f.region || '').trim())
        .filter(Boolean)
    )
  );
  let marketPrices: any[] = [];
  let marketScope: 'district' | 'state' | 'national' = 'national';
  if (ownerDistricts.length > 0) {
    const distRegexes = ownerDistricts.map((d) => new RegExp(`^${escapeRegExp(d)}$`, 'i'));
    marketPrices = await MarketPrice.find({ district: { $in: distRegexes } })
      .sort({ date: -1 })
      .limit(6)
      .lean();
    if (marketPrices.length > 0) marketScope = 'district';
  }
  if (marketPrices.length === 0 && ownerStates.length > 0) {
    const stateRegexes = ownerStates.map((s) => new RegExp(`^${escapeRegExp(s)}$`, 'i'));
    marketPrices = await MarketPrice.find({ state: { $in: stateRegexes } })
      .sort({ date: -1 })
      .limit(6)
      .lean();
    if (marketPrices.length > 0) marketScope = 'state';
  }
  if (marketPrices.length === 0) {
    marketPrices = await MarketPrice.find({}).sort({ date: -1 }).limit(6).lean();
    marketScope = 'national';
  }

  // Batch latest real (non-simulator) IoT readings for registered devices
  const deviceIds = devices.map((d: any) => d.deviceId);
  const latestReadings =
    deviceIds.length > 0
      ? await IoTReading.aggregate([
          { $match: { deviceId: { $in: deviceIds }, source: { $ne: 'simulator' } } },
          { $sort: { timestamp: -1 } },
          { $group: { _id: '$deviceId', doc: { $first: '$$ROOT' } } },
        ])
      : [];
  const readingByDevice = new Map<string, any>();
  for (const r of latestReadings) readingByDevice.set(r._id, r.doc);

  const fieldsByFarm = new Map<string, any[]>();
  const fieldById = new Map<string, any>();
  for (const f of fields) {
    const fKey = String((f as any).farmId);
    fieldById.set(String((f as any)._id), f);
    const list = fieldsByFarm.get(fKey) || [];
    list.push(f);
    fieldsByFarm.set(fKey, list);
  }

  const farmsWithFields = farms.map((farm: any) => ({
    ...farm,
    fields: fieldsByFarm.get(String(farm._id)) || [],
  }));

  const devicesWithTelemetry = devices.map((dev: any) => {
    const field = fieldById.get(String(dev.fieldId));
    const reading = readingByDevice.get(dev.deviceId) || null;
    return {
      ...dev,
      fieldName: field?.name || null,
      latestReading: reading
        ? {
            soilMoisture: reading.soilMoisture ?? null,
            temperature: reading.temperature ?? null,
            humidity: reading.humidity ?? null,
            timestamp: reading.timestamp,
            source: reading.source,
          }
        : null,
      telemetryStatus: reading ? 'live_data' : 'Awaiting device data',
    };
  });

  const latestMarketDate = marketPrices.length > 0 ? new Date((marketPrices[0] as any).date) : null;
  const ageDays = latestMarketDate
    ? Math.floor((Date.now() - latestMarketDate.getTime()) / 86_400_000)
    : null;

  // Build real chronological activity feed (no fake items)
  const activity: Array<{
    id: string;
    type: 'farm' | 'field' | 'disease' | 'satellite' | 'device';
    title: string;
    subtitle: string;
    timestamp: string;
    route: string;
  }> = [];

  for (const f of farms.slice(0, 3) as any[]) {
    activity.push({
      id: `farm-${f._id}`,
      type: 'farm',
      title: `Farm registered: ${f.name}`,
      subtitle: [f.location, f.region].filter(Boolean).join(', '),
      timestamp: new Date(f.createdAt).toISOString(),
      route: '/farms',
    });
  }
  for (const obs of satelliteObs.slice(0, 3) as any[]) {
    activity.push({
      id: `sat-${obs._id}`,
      type: 'satellite',
      title: `Sentinel-2 NDVI observed (${obs.ndvi?.mean ?? 'N/A'})`,
      subtitle: `${obs.regionName} • Tile ${obs.tileId || 'N/A'}`,
      timestamp: new Date(obs.acquisitionDate).toISOString(),
      route: '/crop-health',
    });
  }
  for (const a of assessments.slice(0, 3) as any[]) {
    activity.push({
      id: `dis-${a._id}`,
      type: 'disease',
      title:
        a.status === 'ok' && a.predictedClass
          ? `Disease scan: ${prettyLabel(a.predictedClass)}`
          : 'Disease scan: Inconclusive',
      subtitle: `${Math.round(Number(a.confidence) * 100)}% confidence • ${a.modelVersion}`,
      timestamp: new Date(a.createdAt || a.inferenceTimestamp).toISOString(),
      route: '/soil',
    });
  }
  for (const dev of devices.slice(0, 2) as any[]) {
    activity.push({
      id: `dev-${dev._id}`,
      type: 'device',
      title: `Device registered: ${dev.deviceId}`,
      subtitle: dev.lastSeenAt ? 'Telemetry received' : 'Awaiting device data',
      timestamp: new Date(dev.createdAt).toISOString(),
      route: '/farms',
    });
  }
  activity.sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));

  const activeCycles = (cultivationCycles as any[]).filter((c) =>
    ['planned', 'active', 'growing', 'ready_for_harvest'].includes(c.status)
  );
  const harvestedCycles = (cultivationCycles as any[]).filter((c) =>
    ['harvested', 'completed'].includes(c.status)
  );
  const nextScheduled =
    (farmActivities as any[])
      .filter((a) => a.status === 'planned')
      .sort((a, b) => new Date(a.activityDate).getTime() - new Date(b.activityDate).getTime())[0] ||
    null;
  const recentCompleted = (farmActivities as any[])
    .filter((a) => a.status === 'completed')
    .slice(0, 4);

  return {
    summary: {
      farmsCount: farms.length,
      fieldsCount: fields.length,
      devicesCount: devices.length,
      assessmentsCount,
      satelliteObservationsCount: satelliteCount,
      marketPricesCount: marketCount,
      unreadAlertsCount,
      activeCyclesCount: activeCycles.length,
    },
    cultivation: {
      activeCyclesCount: activeCycles.length,
      fieldsUnderCultivation: new Set(activeCycles.map((c) => String(c.fieldId))).size,
      harvestedCyclesCount: harvestedCycles.length,
      activeCycles: activeCycles.slice(0, 5),
      nextScheduledActivity: nextScheduled,
      recentCompletedActivities: recentCompleted,
    },
    farms: farmsWithFields,
    devices: devicesWithTelemetry,
    satellite: {
      count: satelliteCount,
      latest: satelliteObs[0] || null,
      observations: satelliteObs,
      qaDisclaimer:
        'Verify field boundaries before agronomic decisions. Illustrative QA polygons are technical integration tests, not validated crop parcels.',
    },
    disease: {
      count: assessmentsCount,
      recent: assessments,
    },
    market: {
      available: marketPrices.length > 0,
      count: marketCount,
      scope: marketScope,
      regionLabel:
        marketScope === 'district'
          ? ownerDistricts[0]
          : marketScope === 'state'
            ? ownerStates[0]
            : null,
      isStale: ageDays !== null ? ageDays > STALE_MARKET_DAYS : false,
      latestDate: latestMarketDate ? latestMarketDate.toISOString().slice(0, 10) : null,
      prices: marketPrices,
    },
    recentActivity: activity.slice(0, 8),
  };
}
