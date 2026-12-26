/**
 * Predictive Agricultural Intelligence Service (Sprint G)
 * -------------------------------------------------------
 * Design rules:
 *   - Strictly distinguishes observed facts, model predictions, rule-based assessments,
 *     and unavailable/blocked capabilities.
 *   - Never invents missing weather, NDVI trends, yield predictions, sensor readings,
 *     or confidence scores.
 *   - Never forces a low/medium/high risk score from incomplete information.
 *   - Never initiates external CDSE/STAC/Open-Meteo network calls.
 *   - Strictly owner-scoped.
 */
import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';
import Farm from '../../../Database/Models/Farm';
import Field from '../../../Database/Models/Field';
import Device from '../../../Database/Models/Device';
import IoTReading from '../../../Database/Models/IoTReading';
import DiseaseAssessment from '../../../Database/Models/DiseaseAssessment';
import SatelliteObservation from '../../../Database/Models/SatelliteObservation';
import MarketPrice from '../../../Database/Models/MarketPrice';
import PredictionRecord from '../../../Database/Models/PredictionRecord';
import { computeBoundaryHash } from './cdse-statistics.service';

export const INSUFFICIENT_DATA_MSG = 'Insufficient data to produce a reliable assessment.';

export interface DataReadinessItem {
  id: string;
  name: string;
  status: 'ready' | 'partial' | 'blocked';
  coverage: string;
  rowOrFileCount: string;
  timeRange: string;
  knownLimitations: string;
  modelsAllowed: string[];
}

export interface RiskAssessmentItem {
  category: 'disease' | 'vegetation_change' | 'environmental' | 'yield' | 'irrigation';
  label: string;
  status: 'assessed' | 'insufficient_data' | 'blocked';
  riskLevel: 'low' | 'moderate' | 'high' | null;
  confidence: number | null;
  sourceType: 'observed' | 'model_prediction' | 'rule_assessment' | 'insufficient_data';
  summary: string;
  evidence: string[];
  missingInformation: string[];
  recommendedAction: string | null;
  modelVersion: string;
  provenance: string;
  evaluatedAt: string;
}

const resolveExistingPath = (candidates: string[]): string | null => {
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return null;
};

const readJsonSafe = (p: string | null): any | null => {
  if (!p) return null;
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch {
    return null;
  }
};

export function getModelAndDataReadiness(options?: {
  weatherCacheDir?: string;
  modelMetaPath?: string;
}) {
  const modelMetaPath =
    options?.modelMetaPath ??
    resolveExistingPath([
      path.resolve(process.cwd(), 'ml/artifacts/model_metadata.json'),
      path.resolve(process.cwd(), 'Backend/ml/artifacts/model_metadata.json'),
    ]);
  const yieldMetaPath = resolveExistingPath([
    path.resolve(process.cwd(), '../Data/datasets/yield/processed/preprocessing_metadata.json'),
    path.resolve(process.cwd(), 'Data/datasets/yield/processed/preprocessing_metadata.json'),
  ]);
  const weatherCacheDir =
    options?.weatherCacheDir ??
    resolveExistingPath([
      path.resolve(process.cwd(), '../Data/datasets/yield/weather_cache'),
      path.resolve(process.cwd(), 'Data/datasets/yield/weather_cache'),
    ]);

  const modelMeta = readJsonSafe(modelMetaPath);
  const yieldMeta = readJsonSafe(yieldMetaPath);

  let weatherCacheCount = 0;
  let missingDistricts: string[] = [];
  let manifestDateRange: { start_date?: string; end_date?: string } | null = null;
  let weatherQuotaStatus: string | null = null;

  if (weatherCacheDir) {
    try {
      weatherCacheCount = fs
        .readdirSync(weatherCacheDir)
        .filter((f) => f.endsWith('.json') && f !== 'progress_manifest.json').length;
    } catch {
      weatherCacheCount = 0;
    }
    const manifest = readJsonSafe(path.join(weatherCacheDir, 'progress_manifest.json'));
    if (manifest) {
      manifestDateRange = manifest.date_range || null;
      weatherQuotaStatus = manifest.previous_task_status || null;
      if (Array.isArray(manifest.districts)) {
        missingDistricts = manifest.districts
          .filter((d: any) => d.status !== 'valid')
          .map((d: any) => String(d.district));
      }
    }
  }

  const models = [
    {
      id: 'paddy_disease_classifier',
      name: 'Paddy Leaf Disease Classifier (EfficientNet-B0)',
      version: modelMeta?.model_version || 'efficientnet_b0-paddy-v1',
      status: modelMeta ? 'operational' : 'unavailable',
      task: 'Single-image leaf disease classification (10 classes) — NOT future outbreak forecasting',
      metrics: modelMeta?.held_out_test_metrics || null,
      leakageCheck: modelMeta?.dataset?.leakage_check || null,
      calibration: 'Temperature-scaled validation calibration (T=1.1625, threshold=0.70)',
    },
    {
      id: 'rice_yield_predictor',
      name: 'District-Level Rice Yield Predictor (Tamil Nadu)',
      version: 'tn-rice-yield-v1 (research_candidate)',
      status: 'blocked',
      task: 'Seasonal district yield estimation (research candidate held pending season-specific DES APY provenance)',
      metrics: null,
      leakageCheck: { note: 'Same-year area/production excluded from apy_feature_dataset.csv' },
      calibration: null,
    },
  ];

  const dataReadiness: DataReadinessItem[] = [
    {
      id: 'paddy_doctor',
      name: 'Paddy Doctor Disease Dataset',
      status: modelMeta ? 'ready' : 'blocked',
      coverage: '10 paddy disease/normal classes',
      rowOrFileCount: modelMeta
        ? `${modelMeta.dataset.total_unique} unique images (${modelMeta.dataset.splits.train}/${modelMeta.dataset.splits.val}/${modelMeta.dataset.splits.test})`
        : 'Unavailable',
      timeRange: 'Static curated image dataset',
      knownLimitations: 'Classifies uploaded leaf images only; no temporal outbreak history.',
      modelsAllowed: ['efficientnet_b0-paddy-v1'],
    },
    {
      id: 'des_apy_tn',
      name: 'DES India APY Rice Dataset (Tamil Nadu)',
      status: yieldMeta ? 'partial' : 'blocked',
      coverage: '38 Tamil Nadu districts, Whole Year Rice',
      rowOrFileCount: yieldMeta
        ? `${yieldMeta.row_counts.apy_observations} district-year rows (${yieldMeta.row_counts.apy_feature_dataset} complete)`
        : 'Unavailable',
      timeRange: '1997–98 to 2022–23 (26 years)',
      knownLimitations: 'Missing complete 38-district weather join; 189 empty & 4 partial rows.',
      modelsAllowed: [],
    },
    {
      id: 'open_meteo_cache',
      name: 'Historical District Weather Cache (Open-Meteo)',
      status: weatherCacheCount >= 38 ? 'ready' : 'blocked',
      coverage: `${weatherCacheCount} / 38 Tamil Nadu districts cached`,
      rowOrFileCount: `${weatherCacheCount} district JSON file(s)`,
      timeRange:
        weatherCacheCount >= 38
          ? '1997-06-01 to 2023-05-31 (complete)'
          : '1997-06-01 to 2023-05-31 (not mounted in this container / incomplete)',
      knownLimitations:
        weatherCacheCount >= 38
          ? 'Complete historical cache verified offline (38/38 districts).'
          : 'Git-ignored research cache is not mounted in this deployment container; live field forecasts use Open-Meteo Forecast API.',
      modelsAllowed: [],
    },
  ];

  return {
    models,
    dataReadiness,
    yieldTrainingReady: Boolean(yieldMeta?.training_ready === true && weatherCacheCount >= 38),
    weatherCacheCount,
    missingDistricts,
    manifestDateRange,
    weatherQuotaStatus,
  };
}

export function buildSatelliteAcquisitionPlan(field: any, observations: any[]) {
  const hasPolygon =
    field?.boundary?.type === 'Polygon' && Array.isArray(field.boundary.coordinates);
  const currentBoundaryHash = hasPolygon ? computeBoundaryHash(field.boundary) : null;
  const verificationStatus = field?.verificationStatus || 'unverified';

  const comparable = observations.filter(
    (o) =>
      typeof o?.ndvi?.mean === 'number' &&
      Number.isFinite(o.ndvi.mean) &&
      (!currentBoundaryHash || !o.fieldBoundaryHash || o.fieldBoundaryHash === currentBoundaryHash)
  );
  const mismatchedCount = currentBoundaryHash
    ? observations.filter((o) => o.fieldBoundaryHash && o.fieldBoundaryHash !== currentBoundaryHash)
        .length
    : 0;

  const blockers: string[] = [];
  if (!hasPolygon) blockers.push('Field has no saved WGS84 Polygon boundary.');
  if (verificationStatus === 'qa_test') {
    blockers.push('Field is marked qa_test (illustrative polygon, not a verified crop parcel).');
  } else if (verificationStatus === 'unverified') {
    blockers.push('Field boundary is awaiting farmer confirmation.');
  }
  if (comparable.length < 2) {
    blockers.push(
      `Only ${comparable.length} comparable observation(s) available; minimum 2 required for NDVI trend analysis.`
    );
  }
  if (mismatchedCount > 0) {
    blockers.push(
      `${mismatchedCount} historical observation(s) use a previous field boundary hash and cannot be mixed directly.`
    );
  }

  return {
    fieldId: field?._id ? String(field._id) : null,
    fieldBoundaryHash: currentBoundaryHash,
    verificationStatus,
    totalObservations: observations.length,
    comparableObservationCount: comparable.length,
    mismatchedBoundaryCount: mismatchedCount,
    trendEligible: blockers.length === 0,
    blockers,
  };
}

export function evaluateSatelliteTrend(observations: any[]): {
  status: 'assessed' | 'insufficient_data';
  observationCount: number;
  deltaNdvi: number | null;
  direction: 'increasing' | 'decreasing' | 'stable' | null;
  message: string;
} {
  const valid = observations.filter(
    (o) => typeof o?.ndvi?.mean === 'number' && Number.isFinite(o.ndvi.mean)
  );
  if (valid.length < 2) {
    return {
      status: 'insufficient_data',
      observationCount: valid.length,
      deltaNdvi: null,
      direction: null,
      message:
        valid.length === 0
          ? 'No persisted Sentinel-2 NDVI observations exist for this field.'
          : 'Only 1 observation exists. At least 2 valid observations on different dates are required to compute a trend.',
    };
  }
  const sorted = [...valid].sort(
    (a, b) => new Date(a.acquisitionDate).getTime() - new Date(b.acquisitionDate).getTime()
  );
  const prev = sorted[sorted.length - 2];
  const latest = sorted[sorted.length - 1];
  const delta = Math.round((latest.ndvi.mean - prev.ndvi.mean) * 1000) / 1000;
  const direction = delta > 0.05 ? 'increasing' : delta < -0.05 ? 'decreasing' : 'stable';
  return {
    status: 'assessed',
    observationCount: sorted.length,
    deltaNdvi: delta,
    direction,
    message: `Observed NDVI changed by ${delta >= 0 ? '+' : ''}${delta} between ${new Date(prev.acquisitionDate).toISOString().slice(0, 10)} and ${new Date(latest.acquisitionDate).toISOString().slice(0, 10)}.`,
  };
}

export function evaluateFieldRisksFromRecords(input: {
  assessments: any[];
  observations: any[];
  latestRealReading: any | null;
  yieldTrainingReady: boolean;
  weatherCacheCount: number;
}): RiskAssessmentItem[] {
  const evaluatedAt = new Date().toISOString();
  const risks: RiskAssessmentItem[] = [];

  // 1. Crop disease risk (from real EfficientNet-B0 assessments ONLY — never forecasts future outbreaks)
  if (input.assessments.length === 0) {
    risks.push({
      category: 'disease',
      label: 'Crop Disease Risk',
      status: 'insufficient_data',
      riskLevel: null,
      confidence: null,
      sourceType: 'insufficient_data',
      summary: INSUFFICIENT_DATA_MSG,
      evidence: [],
      missingInformation: ['No leaf image disease assessments recorded for this account/field.'],
      recommendedAction:
        'Upload a clear paddy leaf photograph in Soil & Disease Advisor to run classification.',
      modelVersion: 'efficientnet_b0-paddy-v1',
      provenance: 'DiseaseAssessment (MongoDB)',
      evaluatedAt,
    });
  } else {
    const latest = input.assessments[0];
    if (latest.status === 'inconclusive') {
      risks.push({
        category: 'disease',
        label: 'Crop Disease Risk',
        status: 'insufficient_data',
        riskLevel: null,
        confidence: Number(latest.confidence),
        sourceType: 'model_prediction',
        summary: 'Latest leaf scan was inconclusive and did not meet the 70% confidence threshold.',
        evidence: [
          `Inconclusive scan (${Math.round(Number(latest.confidence) * 100)}% top score) on ${new Date(latest.createdAt || latest.inferenceTimestamp).toISOString().slice(0, 10)}.`,
        ],
        missingInformation: ['A clear, well-lit leaf photograph is needed for classification.'],
        recommendedAction: 'Retake the leaf photo in natural daylight and re-run classification.',
        modelVersion: latest.modelVersion || 'efficientnet_b0-paddy-v1',
        provenance: 'DiseaseAssessment (calibrated softmax)',
        evaluatedAt,
      });
    } else if (latest.predictedClass === 'normal') {
      risks.push({
        category: 'disease',
        label: 'Crop Disease Risk',
        status: 'assessed',
        riskLevel: 'low',
        confidence: Number(latest.confidence),
        sourceType: 'model_prediction',
        summary: 'Latest analyzed leaf image classified as normal (no visible disease detected).',
        evidence: [
          `Classified "normal" (${Math.round(Number(latest.confidence) * 100)}% calibrated confidence) — single-image observation only, not a future outbreak forecast.`,
        ],
        missingInformation: ['No longitudinal disease incidence history for outbreak forecasting.'],
        recommendedAction: 'Continue routine scouting across multiple plants in the field.',
        modelVersion: latest.modelVersion || 'efficientnet_b0-paddy-v1',
        provenance: 'DiseaseAssessment (calibrated softmax)',
        evaluatedAt,
      });
    } else {
      const conf = Number(latest.confidence);
      risks.push({
        category: 'disease',
        label: 'Crop Disease Risk',
        status: 'assessed',
        riskLevel: conf >= 0.85 ? 'high' : 'moderate',
        confidence: conf,
        sourceType: 'model_prediction',
        summary: `Latest leaf image classified as ${String(latest.predictedClass).replace(/_/g, ' ')}.`,
        evidence: [
          `Model reported "${latest.predictedClass}" (${Math.round(conf * 100)}% calibrated confidence) on ${new Date(latest.createdAt || latest.inferenceTimestamp).toISOString().slice(0, 10)}.`,
        ],
        missingInformation: [
          'Single-image classifier does not confirm field-wide prevalence or predict future spread.',
        ],
        recommendedAction:
          'Inspect neighboring plants and consult an agronomist before applying any chemical treatment.',
        modelVersion: latest.modelVersion || 'efficientnet_b0-paddy-v1',
        provenance: 'DiseaseAssessment (calibrated softmax)',
        evaluatedAt,
      });
    }
  }

  // 2. Vegetation change (Satellite NDVI trend — requires >= 2 real observations)
  const trend = evaluateSatelliteTrend(input.observations);
  risks.push({
    category: 'vegetation_change',
    label: 'Satellite Vegetation Change',
    status: trend.status === 'assessed' ? 'assessed' : 'insufficient_data',
    riskLevel:
      trend.status === 'assessed' ? (trend.direction === 'decreasing' ? 'moderate' : 'low') : null,
    confidence: null,
    sourceType: trend.status === 'assessed' ? 'observed' : 'insufficient_data',
    summary: trend.status === 'assessed' ? trend.message : INSUFFICIENT_DATA_MSG,
    evidence:
      trend.observationCount > 0
        ? [
            `${trend.observationCount} persisted Sentinel-2 observation(s) available; latest mean NDVI ${input.observations[0]?.ndvi?.mean ?? 'N/A'}.`,
          ]
        : [],
    missingInformation:
      trend.status === 'insufficient_data'
        ? ['At least 2 valid observations on different dates over a verified field polygon.']
        : [],
    recommendedAction:
      trend.status === 'insufficient_data'
        ? 'Ensure a verified agricultural field boundary is saved before collecting multi-date imagery.'
        : 'Field-check zones showing sustained vegetation decline.',
    modelVersion: input.observations[0]?.processingVersion || 's2-l2a-ndvi-stat-v1',
    provenance: 'SatelliteObservation (Copernicus Sentinel-2 L2A)',
    evaluatedAt,
  });

  // 3. Environmental / Weather risk (no unverified assumptions, bulk Open-Meteo paused)
  risks.push({
    category: 'environmental',
    label: 'Environmental & Weather Risk',
    status: 'insufficient_data',
    riskLevel: null,
    confidence: null,
    sourceType: 'insufficient_data',
    summary: INSUFFICIENT_DATA_MSG,
    evidence: [],
    missingInformation: [
      `Historical district weather cache incomplete (${input.weatherCacheCount}/38 Tamil Nadu districts).`,
      'No field-scoped live weather station or forecast snapshot stored for risk scoring.',
    ],
    recommendedAction:
      'Use live forecast checks on Climate Risk with verified field coordinates; do not assume historical baseline.',
    modelVersion: 'env-readiness-gate-v1',
    provenance: 'Open-Meteo Cache Audit',
    evaluatedAt,
  });

  // 4. Crop Yield Risk (explicitly blocked until 38-district weather cache is complete)
  risks.push({
    category: 'yield',
    label: 'Crop Yield Risk',
    status: input.yieldTrainingReady ? 'insufficient_data' : 'blocked',
    riskLevel: null,
    confidence: null,
    sourceType: 'insufficient_data',
    summary: input.yieldTrainingReady
      ? INSUFFICIENT_DATA_MSG
      : 'Yield prediction model is blocked pending complete 38-district weather enrichment.',
    evidence: ['DES APY dataset ready (988 rows, 795 complete) for Tamil Nadu Rice (1997–2023).'],
    missingInformation: [
      `${Math.max(0, 38 - input.weatherCacheCount)} Tamil Nadu district historical weather caches missing.`,
      'Trained yield model artifact and temporal baseline evaluation do not exist yet.',
    ],
    recommendedAction: 'Resume controlled weather ingestion when API quota window permits.',
    modelVersion: 'yield-readiness-gate-v1',
    provenance: 'DES APY + Open-Meteo Cache Audit',
    evaluatedAt,
  });

  // 5. Irrigation Risk (requires genuine non-simulator sensor telemetry)
  if (!input.latestRealReading) {
    risks.push({
      category: 'irrigation',
      label: 'Irrigation-Related Risk',
      status: 'insufficient_data',
      riskLevel: null,
      confidence: null,
      sourceType: 'insufficient_data',
      summary: INSUFFICIENT_DATA_MSG,
      evidence: [],
      missingInformation: ['No verified real-hardware (non-simulator) soil moisture telemetry.'],
      recommendedAction: 'Connect a registered ESP32 soil moisture node to enable moisture alerts.',
      modelVersion: 'irrigation-readiness-gate-v1',
      provenance: 'IoTReading (non-simulator filter)',
      evaluatedAt,
    });
  } else {
    const m = Number(input.latestRealReading.soilMoisture);
    const hasMoisture = Number.isFinite(m);
    risks.push({
      category: 'irrigation',
      label: 'Irrigation-Related Risk',
      status: hasMoisture ? 'assessed' : 'insufficient_data',
      riskLevel: hasMoisture ? (m < 30 ? 'high' : m < 45 ? 'moderate' : 'low') : null,
      confidence: null,
      sourceType: hasMoisture ? 'rule_assessment' : 'insufficient_data',
      summary: hasMoisture
        ? `Real hardware telemetry reports ${m}% soil moisture.`
        : INSUFFICIENT_DATA_MSG,
      evidence: hasMoisture
        ? [
            `Reading ${m}% from ${input.latestRealReading.deviceId} at ${new Date(input.latestRealReading.timestamp).toISOString()}.`,
          ]
        : [],
      missingInformation: hasMoisture ? [] : ['Soil moisture reading missing or non-numeric.'],
      recommendedAction:
        hasMoisture && m < 30
          ? 'Inspect field soil moisture and confirm irrigation readiness before watering.'
          : 'Continue routine monitoring.',
      modelVersion: 'irrigation-rule-v1',
      provenance: `IoTReading (${input.latestRealReading.source})`,
      evaluatedAt,
    });
  }

  return risks;
}

export async function getPredictiveIntelligenceOverview(ownerId: string, fieldId?: string) {
  const ownerOid = new mongoose.Types.ObjectId(ownerId);
  const validFieldOid =
    fieldId && mongoose.isValidObjectId(fieldId) ? new mongoose.Types.ObjectId(fieldId) : null;

  const readiness = getModelAndDataReadiness();

  const [farms, fields, devices, assessments, observations, marketCount, history] =
    await Promise.all([
      Farm.find({ ownerId: ownerOid }).sort({ createdAt: -1 }).lean(),
      Field.find({ ownerId: ownerOid }).sort({ createdAt: -1 }).lean(),
      Device.find({ ownerId: ownerOid }).select('-credentialHash').lean(),
      DiseaseAssessment.find({
        userId: ownerId,
        classification: { $ne: 'qa_test' },
        ...(fieldId ? { fieldId } : {}),
      })
        .sort({ createdAt: -1 })
        .limit(10)
        .lean(),
      SatelliteObservation.find({
        ownerId: ownerOid,
        ...(validFieldOid ? { fieldId: validFieldOid } : {}),
      })
        .sort({ acquisitionDate: -1 })
        .limit(12)
        .lean(),
      MarketPrice.countDocuments({}),
      PredictionRecord.find({
        ownerId: ownerOid,
        ...(validFieldOid ? { fieldId: validFieldOid } : {}),
      })
        .sort({ createdAt: -1 })
        .limit(15)
        .lean(),
    ]);

  const deviceIds = devices.map((d: any) => d.deviceId);
  const latestRealReading =
    deviceIds.length > 0
      ? await IoTReading.findOne({ deviceId: { $in: deviceIds }, source: { $ne: 'simulator' } })
          .sort({ timestamp: -1 })
          .lean()
      : null;

  const risks = evaluateFieldRisksFromRecords({
    assessments,
    observations,
    latestRealReading,
    yieldTrainingReady: readiness.yieldTrainingReady,
    weatherCacheCount: readiness.weatherCacheCount,
  });

  const satelliteTrend = evaluateSatelliteTrend(observations);

  const verificationCounts = {
    unverified: 0,
    farmer_confirmed: 0,
    externally_verified: 0,
    qa_test: 0,
  };
  for (const f of fields as any[]) {
    const st = f.verificationStatus || 'unverified';
    if (st in verificationCounts) {
      verificationCounts[st as keyof typeof verificationCounts]++;
    } else {
      verificationCounts.unverified++;
    }
  }

  const acquisitionPlans = fields.map((f: any) =>
    buildSatelliteAcquisitionPlan(
      f,
      observations.filter((o: any) => o.fieldId && String(o.fieldId) === String(f._id))
    )
  );
  const fieldsWithRealIoT = new Set<string>();
  if (latestRealReading?.fieldId) fieldsWithRealIoT.add(String(latestRealReading.fieldId));

  const readinessSummary = {
    farmVerification: {
      totalFarms: farms.length,
      totalFields: fields.length,
      ...verificationCounts,
    },
    satellite: {
      validObservationCount: observations.length,
      lastObservationDate:
        observations.length > 0
          ? new Date((observations[0] as any).acquisitionDate).toISOString().slice(0, 10)
          : null,
      fieldsTrendReady: acquisitionPlans.filter((p) => p.trendEligible).length,
      fieldsBlocked: acquisitionPlans.filter((p) => !p.trendEligible).length,
    },
    weather: {
      cachedDistricts: readiness.weatherCacheCount,
      totalDistricts: 38,
      missingDistrictCount: Math.max(0, 38 - readiness.weatherCacheCount),
      missingDistricts: readiness.missingDistricts,
      dateRange: readiness.manifestDateRange,
      quotaStatus: readiness.weatherQuotaStatus,
    },
    yield: {
      trainingReady: readiness.yieldTrainingReady,
      missingDistrictCount: Math.max(0, 38 - readiness.weatherCacheCount),
      status: readiness.yieldTrainingReady ? 'ready' : 'blocked',
    },
    iot: {
      registeredDevices: devices.length,
      devicesWithRealTelemetry: latestRealReading ? 1 : 0,
      fieldsWithRealSensors: fieldsWithRealIoT.size,
      simulatorExcluded: true,
    },
  };

  return {
    scope: {
      farmsCount: farms.length,
      fieldsCount: fields.length,
      devicesCount: devices.length,
      marketRecordsCount: marketCount,
      selectedFieldId: fieldId || null,
    },
    models: readiness.models,
    dataReadiness: readiness.dataReadiness,
    readinessSummary,
    acquisitionPlans,
    risks,
    satelliteTrend,
    recentDiseaseAssessments: assessments,
    recentObservations: observations,
    snapshotHistory: history,
  };
}

export async function persistRiskEvaluationSnapshot(ownerId: string, fieldId?: string) {
  const overview = await getPredictiveIntelligenceOverview(ownerId, fieldId);
  const ownerOid = new mongoose.Types.ObjectId(ownerId);
  const fieldOid =
    fieldId && mongoose.isValidObjectId(fieldId) ? new mongoose.Types.ObjectId(fieldId) : null;

  const docs = overview.risks.map((r) => ({
    ownerId: ownerOid,
    fieldId: fieldOid,
    category: r.category,
    status: r.status,
    riskLevel: r.riskLevel,
    confidence: r.confidence,
    summary: r.summary,
    evidence: r.evidence,
    missingInformation: r.missingInformation,
    recommendedAction: r.recommendedAction,
    modelVersion: r.modelVersion,
    provenance: r.provenance,
    sourceType: r.sourceType,
  }));

  const saved = await PredictionRecord.insertMany(docs);
  return { savedCount: saved.length, risks: overview.risks };
}
