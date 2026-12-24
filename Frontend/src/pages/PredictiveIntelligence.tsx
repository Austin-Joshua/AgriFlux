import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import {
  AlertCircle,
  Brain,
  CheckCircle2,
  Database,
  RefreshCw,
  Satellite,
  Save,
  ShieldAlert,
} from 'lucide-react';
import { API_URL } from '../config';
import SEO from '../components/SEO';
import FieldSelector, { SelectedFieldContext } from '../components/FieldSelector';

interface ModelEntry {
  id: string;
  name: string;
  version: string;
  status: string;
  task: string;
  metrics: { accuracy: number; macro_f1: number; test_samples: number } | null;
  calibration: string | null;
}

interface DataReadinessEntry {
  id: string;
  name: string;
  status: 'ready' | 'partial' | 'blocked';
  coverage: string;
  rowOrFileCount: string;
  timeRange: string;
  knownLimitations: string;
}

interface RiskItem {
  category: string;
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
}

interface IntelligenceData {
  models: ModelEntry[];
  dataReadiness: DataReadinessEntry[];
  readinessSummary?: {
    farmVerification: {
      totalFarms: number;
      totalFields: number;
      unverified: number;
      farmer_confirmed: number;
      externally_verified: number;
      qa_test: number;
    };
    satellite: {
      validObservationCount: number;
      lastObservationDate: string | null;
      fieldsTrendReady: number;
      fieldsBlocked: number;
    };
    weather: {
      cachedDistricts: number;
      totalDistricts: number;
      missingDistrictCount: number;
      dateRange?: { start_date?: string; end_date?: string } | null;
    };
    yield: {
      trainingReady: boolean;
      missingDistrictCount: number;
      status: string;
    };
    iot: {
      registeredDevices: number;
      devicesWithRealTelemetry: number;
      fieldsWithRealSensors: number;
    };
  };
  risks: RiskItem[];
  satelliteTrend: {
    status: 'assessed' | 'insufficient_data';
    observationCount: number;
    deltaNdvi: number | null;
    direction: string | null;
    message: string;
  };
  snapshotHistory: Array<{
    _id: string;
    category: string;
    status: string;
    riskLevel: string | null;
    summary: string;
    modelVersion: string;
    createdAt: string;
  }>;
}

const sourceBadge = (sourceType: RiskItem['sourceType']) => {
  switch (sourceType) {
    case 'model_prediction':
      return 'bg-indigo-50 text-indigo-700 dark:bg-indigo-900/30 dark:text-indigo-300';
    case 'observed':
      return 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300';
    case 'rule_assessment':
      return 'bg-sky-50 text-sky-700 dark:bg-sky-900/30 dark:text-sky-300';
    default:
      return 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300';
  }
};

const statusBadge = (status: string) => {
  if (status === 'ready' || status === 'operational' || status === 'assessed') {
    return 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300';
  }
  if (status === 'partial') {
    return 'bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300';
  }
  return 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300';
};

const PredictiveIntelligence: React.FC = () => {
  const [selectedCtx, setSelectedCtx] = useState<SelectedFieldContext>({
    farm: null,
    field: null,
    coordinates: null,
  });
  const [data, setData] = useState<IntelligenceData | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingSnapshot, setSavingSnapshot] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const authHeaders = () => ({
    Authorization: `Bearer ${localStorage.getItem('agriflux-token') || ''}`,
  });

  const loadData = useCallback(async (fieldId?: string) => {
    setLoading(true);
    setError(null);
    try {
      const qs = fieldId ? `?fieldId=${encodeURIComponent(fieldId)}` : '';
      const res = await axios.get(`${API_URL}/intelligence/overview${qs}`, {
        headers: authHeaders(),
        timeout: 10000,
      });
      setData(res.data?.data || null);
    } catch (err: unknown) {
      setError(
        axios.isAxiosError(err)
          ? err.response?.data?.message || err.message
          : 'Failed to load predictive intelligence.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData(selectedCtx.field?._id);
  }, [loadData, selectedCtx.field?._id]);

  const handleSaveSnapshot = async () => {
    setSavingSnapshot(true);
    setError(null);
    setNotice(null);
    try {
      const res = await axios.post(
        `${API_URL}/intelligence/evaluate`,
        selectedCtx.field?._id ? { fieldId: selectedCtx.field._id } : {},
        { headers: authHeaders(), timeout: 10000 }
      );
      setNotice(`Saved ${res.data?.savedCount ?? 0} provenance-tagged risk snapshot records.`);
      await loadData(selectedCtx.field?._id);
    } catch (err: unknown) {
      setError(
        axios.isAxiosError(err)
          ? err.response?.data?.message || err.message
          : 'Failed to save snapshot.'
      );
    } finally {
      setSavingSnapshot(false);
    }
  };

  return (
    <div className="space-y-6">
      <SEO
        title="Predictive Intelligence — AgriFlux"
        description="Evidence-backed risk assessments, model readiness, and honest uncertainty reporting."
      />

      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-gray-900 dark:text-white tracking-tight flex items-center gap-2">
            <Brain className="text-primary-600" size={24} /> Predictive Intelligence
          </h1>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            Transparent model registry, data-readiness gates, and evidence-backed risk assessments.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <FieldSelector onChange={setSelectedCtx} />
          <button
            type="button"
            onClick={() => void loadData(selectedCtx.field?._id)}
            className="px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 text-xs font-bold flex items-center gap-1.5"
          >
            <RefreshCw size={14} /> Refresh
          </button>
          <button
            type="button"
            disabled={savingSnapshot || loading}
            onClick={() => void handleSaveSnapshot()}
            className="btn-primary px-4 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 disabled:opacity-50"
          >
            <Save size={14} /> {savingSnapshot ? 'Saving…' : 'Save Risk Snapshot'}
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-xs font-bold text-red-700 dark:text-red-300">
          {error}
        </div>
      )}
      {notice && (
        <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800 text-xs font-bold text-emerald-700 dark:text-emerald-300">
          {notice}
        </div>
      )}

      {loading && !data ? (
        <div className="card py-12 text-center text-xs text-gray-400">
          Evaluating model &amp; data readiness…
        </div>
      ) : (
        data && (
          <>
            {/* Sprint H Validation Readiness Summary */}
            {data.readinessSummary && (
              <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                <div className="card p-3.5 space-y-1">
                  <p className="text-[10px] font-bold uppercase text-gray-400">Field Verification</p>
                  <p className="text-lg font-black text-gray-900 dark:text-white">
                    {data.readinessSummary.farmVerification.farmer_confirmed +
                      data.readinessSummary.farmVerification.externally_verified}
                    /{data.readinessSummary.farmVerification.totalFields}
                  </p>
                  <p className="text-[10px] text-amber-600 font-semibold">
                    {data.readinessSummary.farmVerification.unverified} awaiting verification
                    {data.readinessSummary.farmVerification.qa_test > 0
                      ? ` • ${data.readinessSummary.farmVerification.qa_test} QA`
                      : ''}
                  </p>
                </div>
                <div className="card p-3.5 space-y-1">
                  <p className="text-[10px] font-bold uppercase text-gray-400">Satellite Ready</p>
                  <p className="text-lg font-black text-gray-900 dark:text-white">
                    {data.readinessSummary.satellite.validObservationCount} obs
                  </p>
                  <p className="text-[10px] text-gray-500">
                    {data.readinessSummary.satellite.fieldsTrendReady} trend-ready •{' '}
                    {data.readinessSummary.satellite.fieldsBlocked} blocked
                  </p>
                </div>
                <div className="card p-3.5 space-y-1">
                  <p className="text-[10px] font-bold uppercase text-gray-400">Weather Cache</p>
                  <p className="text-lg font-black text-gray-900 dark:text-white">
                    {data.readinessSummary.weather.cachedDistricts}/
                    {data.readinessSummary.weather.totalDistricts}
                  </p>
                  <p className="text-[10px] text-amber-600 font-semibold">
                    {data.readinessSummary.weather.missingDistrictCount} districts missing
                  </p>
                </div>
                <div className="card p-3.5 space-y-1">
                  <p className="text-[10px] font-bold uppercase text-gray-400">Yield Model</p>
                  <p className="text-sm font-black uppercase text-amber-600 mt-1">
                    {data.readinessSummary.yield.trainingReady ? 'Ready' : 'Blocked'}
                  </p>
                  <p className="text-[10px] text-gray-500">
                    Needs {data.readinessSummary.yield.missingDistrictCount} more districts
                  </p>
                </div>
                <div className="card p-3.5 space-y-1">
                  <p className="text-[10px] font-bold uppercase text-gray-400">Real IoT Data</p>
                  <p className="text-lg font-black text-gray-900 dark:text-white">
                    {data.readinessSummary.iot.devicesWithRealTelemetry}/
                    {data.readinessSummary.iot.registeredDevices}
                  </p>
                  <p className="text-[10px] text-gray-500">
                    Simulator telemetry excluded
                  </p>
                </div>
              </div>
            )}

            {/* Risk Overview */}
            <div className="card space-y-4">
              <h2 className="section-header flex items-center gap-2">
                <ShieldAlert size={16} className="text-primary-600" /> Risk Overview
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {data.risks.map((r) => (
                  <div
                    key={r.category}
                    className="p-4 rounded-xl border border-gray-200 dark:border-gray-700 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-bold text-gray-900 dark:text-white">
                          {r.label}
                        </h3>
                        <div className="flex flex-wrap gap-1.5 mt-1">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${statusBadge(r.status)}`}
                          >
                            {r.status.replace('_', ' ')}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${sourceBadge(r.sourceType)}`}
                          >
                            {r.sourceType.replace('_', ' ')}
                          </span>
                          {r.riskLevel && (
                            <span className="px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300 text-[10px] font-bold uppercase">
                              Risk: {r.riskLevel}
                            </span>
                          )}
                        </div>
                      </div>
                      {r.confidence !== null && (
                        <span className="text-xs font-black text-primary-600">
                          {Math.round(r.confidence * 100)}%
                        </span>
                      )}
                    </div>

                    <p className="text-xs text-gray-700 dark:text-gray-200">{r.summary}</p>

                    {r.evidence.length > 0 && (
                      <ul className="text-[11px] text-emerald-700 dark:text-emerald-300 space-y-0.5">
                        {r.evidence.map((e, i) => (
                          <li key={i} className="flex items-start gap-1">
                            <CheckCircle2 size={12} className="shrink-0 mt-0.5" /> {e}
                          </li>
                        ))}
                      </ul>
                    )}

                    {r.missingInformation.length > 0 && (
                      <ul className="text-[11px] text-amber-700 dark:text-amber-300 space-y-0.5">
                        {r.missingInformation.map((m, i) => (
                          <li key={i} className="flex items-start gap-1">
                            <AlertCircle size={12} className="shrink-0 mt-0.5" /> Missing: {m}
                          </li>
                        ))}
                      </ul>
                    )}

                    {r.recommendedAction && (
                      <p className="text-[11px] text-gray-500 pt-1 border-t border-gray-100 dark:border-gray-800">
                        <strong>Suggested step:</strong> {r.recommendedAction}
                      </p>
                    )}

                    <p className="text-[10px] text-gray-400">
                      {r.modelVersion} • {r.provenance}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            {/* Satellite Trend Gate */}
            <div className="card space-y-2">
              <h2 className="section-header flex items-center gap-2">
                <Satellite size={16} className="text-indigo-600" /> Satellite Trend Analysis
              </h2>
              <p className="text-xs text-gray-700 dark:text-gray-200">
                {data.satelliteTrend.message}
              </p>
              <p className="text-[11px] text-gray-400">
                Observations evaluated: {data.satelliteTrend.observationCount} • Minimum required
                for trend: 2
              </p>
            </div>

            {/* Model Registry & Data Readiness */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="card space-y-3">
                <h2 className="section-header flex items-center gap-2">
                  <Brain size={16} className="text-primary-600" /> Model Registry
                </h2>
                {data.models.map((m) => (
                  <div
                    key={m.id}
                    className="p-3 rounded-xl border border-gray-200 dark:border-gray-700 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-bold text-gray-900 dark:text-white">{m.name}</p>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${statusBadge(m.status)}`}
                      >
                        {m.status}
                      </span>
                    </div>
                    <p className="text-[11px] text-gray-500">{m.task}</p>
                    <p className="text-[10px] text-gray-400">Version: {m.version}</p>
                    {m.metrics && (
                      <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                        Held-out test ({m.metrics.test_samples} samples): Accuracy{' '}
                        {(m.metrics.accuracy * 100).toFixed(2)}% • Macro F1{' '}
                        {(m.metrics.macro_f1 * 100).toFixed(2)}%
                      </p>
                    )}
                    {m.calibration && (
                      <p className="text-[10px] text-gray-400">{m.calibration}</p>
                    )}
                  </div>
                ))}
              </div>

              <div className="card space-y-3">
                <h2 className="section-header flex items-center gap-2">
                  <Database size={16} className="text-sky-600" /> Data Readiness Matrix
                </h2>
                {data.dataReadiness.map((d) => (
                  <div
                    key={d.id}
                    className="p-3 rounded-xl border border-gray-200 dark:border-gray-700 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-bold text-gray-900 dark:text-white">{d.name}</p>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${statusBadge(d.status)}`}
                      >
                        {d.status}
                      </span>
                    </div>
                    <p className="text-[11px] text-gray-600 dark:text-gray-300">
                      {d.coverage} • {d.rowOrFileCount}
                    </p>
                    <p className="text-[10px] text-gray-400">Range: {d.timeRange}</p>
                    <p className="text-[10px] text-amber-700 dark:text-amber-300">
                      {d.knownLimitations}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            {/* Snapshot History */}
            <div className="card space-y-3">
              <h2 className="section-header">Saved Risk Snapshot History</h2>
              {data.snapshotHistory.length === 0 ? (
                <p className="text-xs text-gray-400">
                  No snapshots saved yet. Click &ldquo;Save Risk Snapshot&rdquo; above to record an
                  immutable evidence snapshot.
                </p>
              ) : (
                <div className="space-y-2">
                  {data.snapshotHistory.map((h) => (
                    <div
                      key={h._id}
                      className="p-2.5 rounded-xl bg-gray-50 dark:bg-gray-800/60 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-1"
                    >
                      <div>
                        <span className="font-bold text-gray-900 dark:text-white uppercase text-[10px]">
                          {h.category.replace('_', ' ')}
                        </span>{' '}
                        <span className="text-gray-600 dark:text-gray-300">— {h.summary}</span>
                      </div>
                      <span className="text-[10px] text-gray-400 shrink-0">
                        {new Date(h.createdAt).toLocaleString()} • {h.modelVersion}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )
      )}
    </div>
  );
};

export default PredictiveIntelligence;
