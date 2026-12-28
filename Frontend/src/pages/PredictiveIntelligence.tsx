import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import axios from 'axios';
import {
  AlertCircle,
  Brain,
  CheckCircle2,
  Database,
  History,
  RefreshCw,
  Satellite,
  Save,
  ShieldAlert,
  Sprout,
} from 'lucide-react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { API_URL } from '../config';
import SEO from '../components/SEO';
import FieldSelector, { SelectedFieldContext } from '../components/FieldSelector';
import { useAuth } from '../context/AuthContext';
import CropSwitchingAdvisor from './CropSwitchingAdvisor';
import { getOptionalAuthHeaders } from '../lib/authToken';

type IntelTab = 'overview' | 'risks' | 'crop-switching';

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

const STATUS_COLORS: Record<string, string> = {
  ready: 'var(--af-chart-1)',
  operational: 'var(--af-chart-1)',
  assessed: 'var(--af-chart-1)',
  partial: 'var(--af-chart-2)',
  insufficient_data: 'var(--af-chart-4)',
  blocked: 'var(--af-chart-3)',
};

const tooltipStyle: React.CSSProperties = {
  backgroundColor: 'var(--af-tooltip-bg)',
  borderColor: 'var(--af-tooltip-border)',
  borderRadius: '0.75rem',
  color: 'var(--af-text)',
  fontSize: '12px',
};

const statusPill = (status: string) => {
  if (status === 'ready' || status === 'operational' || status === 'assessed') {
    return 'bg-[var(--af-sage-soft)] text-[var(--af-text)]';
  }
  if (status === 'partial') {
    return 'bg-[var(--af-copper-soft)] text-[var(--af-copper)]';
  }
  return 'bg-[var(--af-surface-warm)] text-[var(--af-text-muted)]';
};

const riskLevelPill = (level: RiskItem['riskLevel']) => {
  if (level === 'high') return 'af-badge-burgundy';
  if (level === 'moderate') return 'af-badge-gold';
  return 'bg-[var(--af-emerald-soft)] text-[var(--af-text)] border border-[var(--af-emerald)]/40';
};

const formatStatus = (s: string, isAdmin = false, t?: (k: string, d: string) => string) => {
  if (!isAdmin) {
    if (s === 'blocked') return t ? t('intelPage.statusCollecting', 'Collecting History') : 'Collecting History';
    if (s === 'insufficient_data') return t ? t('intelPage.statusNeedsData', 'Needs Field Data') : 'Needs Field Data';
    if (s === 'assessed') return t ? t('intelPage.statusAvailable', 'Available') : 'Available';
  }
  return s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
};

const makeStatusDist = (
  items: Array<{ status: string }>,
  isAdmin = false,
  t?: (k: string, d: string) => string
) => {
  const m = new Map<string, number>();
  items.forEach((it) => m.set(it.status, (m.get(it.status) || 0) + 1));
  return Array.from(m.entries()).map(([raw, value]) => ({
    raw,
    name: formatStatus(raw, isAdmin, t),
    value,
    fill: STATUS_COLORS[raw] || 'var(--af-chart-5)',
  }));
};

const sanitizeFarmerText = (
  text: string,
  isAdmin: boolean,
  t?: (k: string, d: string) => string
): string => {
  if (isAdmin) return text;
  if (/blocked pending|weather enrichment|0\/38|not-trained|cache incomplete/i.test(text)) {
    return t
      ? t(
          'intelPage.seasonalCalibrating',
          'Seasonal outlook is being calibrated as more field and historical records are verified.'
        )
      : 'Seasonal outlook is being calibrated as more field and historical records are verified.';
  }
  return text;
};

const PredictiveIntelligence: React.FC = () => {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get('tab');
  const activeTab: IntelTab =
    tabParam === 'risks' || tabParam === 'crop-switching' ? tabParam : 'overview';
  const setActiveTab = (next: IntelTab) => {
    const params = new URLSearchParams(searchParams);
    if (next === 'overview') params.delete('tab');
    else params.set('tab', next);
    setSearchParams(params, { replace: false });
  };

  const [selectedCtx, setSelectedCtx] = useState<SelectedFieldContext>({
    farm: null,
    field: null,
    coordinates: null,
  });
  const [data, setData] = useState<IntelligenceData | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingSnapshot, setSavingSnapshot] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const authHeaders = () => getOptionalAuthHeaders();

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
      setLastUpdated(new Date().toISOString());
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
    if (savingSnapshot || loading) return;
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

  const modelsReady = useMemo(
    () =>
      data
        ? data.models.filter((m) => m.status === 'ready' || m.status === 'operational').length
        : 0,
    [data]
  );
  const risksAssessed = useMemo(
    () => (data ? data.risks.filter((r) => r.status === 'assessed').length : 0),
    [data]
  );
  const datasetsReady = useMemo(
    () => (data ? data.dataReadiness.filter((d) => d.status === 'ready').length : 0),
    [data]
  );
  const readinessDist = useMemo(
    () => (data ? makeStatusDist(data.dataReadiness, isAdmin, t) : []),
    [data, isAdmin, t]
  );
  const riskDist = useMemo(
    () => (data ? makeStatusDist(data.risks, isAdmin, t) : []),
    [data, isAdmin, t]
  );

  return (
    <div className="af-dash space-y-4">
      <SEO
        title="Predictive Intelligence — AgriFlux"
        description="Evidence-backed risk assessments, model registry, dataset readiness, and crop switching heuristics."
      />

      {/* A. Compact Two-Region Header — all controls grouped & right-aligned */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="page-header flex items-center gap-2.5 leading-tight">
            <Brain size={24} className="shrink-0" style={{ color: 'var(--af-heading-secondary)' }} />
            <span>{t('intelPage.title', 'Predictive Intelligence')}</span>
          </h1>
          <p className="text-sm font-normal text-[var(--af-text-secondary)] mt-1">
            {t(
              'intelPage.subtitle',
              'Transparent model readiness, risk evaluation coverage, and provenance-tagged assessments.'
            )}
          </p>
          <p className="text-[11px] af-mono text-[var(--af-text-muted)] mt-0.5 min-h-[16px] leading-4">
            {lastUpdated
              ? `${t('intelPage.updated', 'Updated')} ${new Date(lastUpdated).toLocaleTimeString(i18n.language)}`
              : '\u00A0'}
          </p>
        </div>

        <div className="flex flex-wrap xl:flex-nowrap items-center xl:justify-end gap-2 shrink-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-xs font-medium text-[var(--af-text-secondary)] whitespace-nowrap hidden sm:inline">
              {t('intelPage.activeField', 'Active Field')}
            </span>
            <div className="min-w-[200px] sm:min-w-[280px] min-h-[40px] flex items-center">
              <FieldSelector onChange={setSelectedCtx} />
            </div>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadData(selectedCtx.field?._id)}
            title="Refresh data"
            aria-label="Refresh data"
            className="af-btn-ghost h-9 w-9 rounded-full flex items-center justify-center shrink-0 disabled:opacity-50"
          >
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
          </button>
          <button
            type="button"
            disabled={savingSnapshot || loading}
            onClick={() => void handleSaveSnapshot()}
            className="af-btn-primary h-9 px-3.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <Save size={14} />
            <span>{savingSnapshot ? 'Saving…' : 'Save Snapshot'}</span>
          </button>
        </div>
      </div>

      {/* URL-Synced Tabs — Compact, balanced sizing */}
      <div
        role="tablist"
        aria-label="Predictive Intelligence sections"
        className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[var(--af-card-botanical)] border border-[var(--af-border)]"
      >
        {(
          [
            { id: 'overview', label: 'Predictive Overview', icon: Brain },
            { id: 'risks', label: 'Risk Evaluation', icon: ShieldAlert },
            { id: 'crop-switching', label: 'Crop Switching Advisor', icon: Sprout },
          ] as const
        ).map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            id={`intel-tab-${id}`}
            type="button"
            role="tab"
            aria-selected={activeTab === id}
            onClick={() => setActiveTab(id)}
            className={`h-8 px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              activeTab === id
                ? 'bg-[var(--af-btn-primary-bg)] text-[var(--af-btn-primary-text)] shadow-sm'
                : 'text-[var(--af-text-secondary)] hover:text-[var(--af-text)] hover:bg-[var(--af-card-interactive)]'
            }`}
          >
            <Icon size={14} />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {activeTab === 'crop-switching' && (
        <div role="tabpanel" aria-labelledby="intel-tab-crop-switching">
          <CropSwitchingAdvisor embedded />
        </div>
      )}

      {activeTab !== 'crop-switching' && error && (
        <div
          role="alert"
          className="px-3.5 py-2.5 rounded-xl bg-red-500/10 border border-red-500/30 text-xs font-semibold text-red-700 dark:text-red-300"
        >
          {error}
        </div>
      )}
      {activeTab !== 'crop-switching' && notice && (
        <div className="px-3.5 py-2.5 rounded-xl bg-[var(--af-sage-soft)] border border-[var(--af-primary)]/30 text-xs font-semibold text-[var(--af-text)]">
          {notice}
        </div>
      )}

      {activeTab !== 'crop-switching' &&
        (loading && !data ? (
          <div className="space-y-4" aria-busy="true" aria-live="polite">
            <div className="grid grid-cols-2 xl:grid-cols-4 gap-2.5 sm:gap-3.5">
              {[0, 1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="af-panel p-4 h-[92px] animate-pulse bg-[var(--af-surface-warm)]"
                />
              ))}
            </div>
            <div className="af-panel p-5 min-h-[320px] flex items-center justify-center text-xs text-[var(--af-text-muted)]">
              Evaluating model &amp; dataset readiness…
            </div>
          </div>
        ) : (
          data && (
            <div className="space-y-4">
              {/* B. 4 Real-Data Dark Jewel-Tone KPI Cards (2x2 on mobile) */}
              <div className="grid grid-cols-2 xl:grid-cols-4 gap-2.5 sm:gap-3.5">
                {isAdmin ? (
                  <>
                    <div className="af-jewel-blue p-4 space-y-1.5">
                      <p className="af-jewel-title text-xs">
                        {t('intelPage.kpiModelsAvailable', 'Models Available')}
                      </p>
                      <p className="af-jewel-value af-mono text-2xl leading-none">{data.models.length}</p>
                      <p className="af-jewel-desc text-[11px]">
                        {t('intelPage.kpiModelsAvailableDesc', 'Registered in intelligence engine')}
                      </p>
                    </div>
                    <div className="af-jewel-forest p-4 space-y-1.5">
                      <p className="af-jewel-title text-xs">
                        {t('intelPage.kpiModelsReady', 'Models Ready')}
                      </p>
                      <p className="af-jewel-value af-mono text-2xl leading-none">
                        {modelsReady}/{data.models.length}
                      </p>
                      <p className="af-jewel-desc text-[11px]">
                        {t('intelPage.kpiModelsReadyDesc', 'Operational or ready status')}
                      </p>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="af-jewel-blue p-4 space-y-1.5">
                      <p className="af-jewel-title text-xs">
                        {t('intelPage.kpiFieldChecks', 'Field Checks')}
                      </p>
                      <p className="af-jewel-value af-mono text-2xl leading-none">{data.risks.length}</p>
                      <p className="af-jewel-desc text-[11px]">
                        {t('intelPage.kpiFieldChecksDesc', 'Active crop & weather checks')}
                      </p>
                    </div>
                    <div className="af-jewel-forest p-4 space-y-1.5">
                      <p className="af-jewel-title text-xs">
                        {t('intelPage.kpiSatObs', 'Satellite Passes')}
                      </p>
                      <p className="af-jewel-value af-mono text-2xl leading-none">
                        {data.satelliteTrend.observationCount}
                      </p>
                      <p className="af-jewel-desc text-[11px]">
                        {t('intelPage.kpiSatObsDesc', 'Saved field vegetation scans')}
                      </p>
                    </div>
                  </>
                )}
                <div className="af-jewel-plum p-4 space-y-1.5">
                  <p className="af-jewel-title text-xs">
                    {t('intelPage.kpiRisksAssessed', 'Checks Available')}
                  </p>
                  <p className="af-jewel-value af-mono text-2xl leading-none">
                    {risksAssessed}/{data.risks.length}
                  </p>
                  <p className="af-jewel-desc text-[11px]">
                    {t('intelPage.kpiRisksAssessedDesc', 'Backed by real field evidence')}
                  </p>
                </div>
                <div className="af-jewel-burgundy p-4 space-y-1.5">
                  <p className="af-jewel-title text-xs">
                    {isAdmin
                      ? t('intelPage.kpiDatasetsReady', 'Dataset Readiness')
                      : t('intelPage.kpiDataNeeded', 'Data Needed')}
                  </p>
                  <p className="af-jewel-value af-mono text-2xl leading-none">
                    {isAdmin
                      ? `${datasetsReady}/${data.dataReadiness.length}`
                      : data.risks.length - risksAssessed}
                  </p>
                  <p className="af-jewel-desc text-[11px]">
                    {isAdmin && data.readinessSummary?.weather
                      ? t('intelPage.weatherCacheStatus', 'Weather cache {{cached}}/{{total}}', {
                          cached: data.readinessSummary.weather.cachedDistricts,
                          total: data.readinessSummary.weather.totalDistricts,
                        })
                      : t('intelPage.sourceGatesFarmer', 'Checks awaiting field or image data')}
                  </p>
                </div>
              </div>

              {/* C. Primary Visual Focus — Risk Overview / Expanded Risk Evaluation */}
              <section className="af-panel p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 className="af-display text-lg font-bold text-[var(--af-text)] flex items-center gap-2">
                      <ShieldAlert size={18} style={{ color: 'var(--af-copper)' }} />
                      <span>{activeTab === 'risks' ? 'Detailed Risk Evaluation' : 'Risk Overview'}</span>
                    </h2>
                    <p className="text-xs font-normal text-[var(--af-text-secondary)] mt-0.5">
                      Evaluates disease, satellite, climate, and soil evidence gates without inventing unsupported risk scores.
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 text-[11px] font-mono text-[var(--af-text-muted)]">
                    <Satellite size={13} style={{ color: 'var(--af-teal)' }} />
                    <span>Satellite trend obs: {data.satelliteTrend.observationCount}/2 min</span>
                  </div>
                </div>

                <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
                  {/* Donut Chart Summary */}
                  <div className="xl:col-span-4 af-tile p-5 flex items-center gap-4">
                    <div className="w-28 h-28 shrink-0" aria-hidden="true">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart accessibilityLayer={false} tabIndex={-1}>
                          <Pie rootTabIndex={-1} data={riskDist} dataKey="value" nameKey="name" innerRadius={28} outerRadius={48} paddingAngle={2}>
                            {riskDist.map((d) => <Cell key={d.raw} fill={d.fill} />)}
                          </Pie>
                          <Tooltip contentStyle={tooltipStyle} formatter={(v: unknown) => [`${v} / ${data.risks.length}`, 'Checks']} />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                    <div className="space-y-1.5 text-xs min-w-0">
                      <p className="af-display font-bold text-sm text-[var(--af-text)]">Evaluation Coverage</p>
                      <p className="text-[11px] font-mono text-[var(--af-text-muted)]">Total: {data.risks.length} checks</p>
                      {riskDist.map((d) => (
                        <div key={d.raw} className="flex items-center gap-1.5 text-xs">
                          <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: d.fill }} />
                          <span className="text-[var(--af-text-secondary)] truncate">{d.name}:</span>
                          <strong className="af-mono text-[var(--af-text)]">{d.value}</strong>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Balanced Risk Cards */}
                  <div className="xl:col-span-8 grid grid-cols-1 md:grid-cols-2 gap-3">
                    {data.risks.map((r) => (
                      <article key={r.category} className="af-tile p-4 space-y-2 text-xs flex flex-col justify-between">
                        <div className="space-y-1.5">
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="af-display text-sm font-bold text-[var(--af-text)] leading-tight">{r.label}</h3>
                            <div className="flex items-center gap-1 shrink-0">
                              {r.riskLevel && (
                                <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase ${riskLevelPill(r.riskLevel)}`}>
                                  {r.riskLevel}
                                </span>
                              )}
                              <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${statusPill(r.status)}`}>
                                {formatStatus(r.status, isAdmin, t)}
                              </span>
                            </div>
                          </div>
                          <p className="text-xs font-normal text-[var(--af-text-secondary)] leading-relaxed">
                            {sanitizeFarmerText(r.summary, isAdmin, t)}
                          </p>
                        </div>
                        <div className="space-y-1">
                          {r.evidence.length > 0 && (
                            <p className="text-[11px] text-[var(--af-primary)] flex items-start gap-1">
                              <CheckCircle2 size={12} className="shrink-0 mt-0.5" />
                              <span>{r.evidence[0]}</span>
                            </p>
                          )}
                          {r.missingInformation.length > 0 && (
                            <p className="text-[11px] text-[var(--af-copper)] flex items-start gap-1">
                              <AlertCircle size={12} className="shrink-0 mt-0.5" />
                              <span>
                                {isAdmin ? 'Missing: ' : 'Needed: '}
                                {r.missingInformation
                                  .filter((m) => isAdmin || !/weather cache|model artifact|0\/38|tamil nadu district/i.test(m))
                                  .join(', ') || 'Additional field observations and seasonal history.'}
                              </span>
                            </p>
                          )}
                          {r.recommendedAction && (
                            <p className="text-[11px] text-[var(--af-text-muted)] pt-1.5 border-t border-[var(--af-border)]">
                              Next: {r.recommendedAction}
                            </p>
                          )}
                        </div>
                      </article>
                    ))}
                  </div>
                </div>
              </section>

              {activeTab === 'overview' && isAdmin && (
                <>
                  {/* D. Compact Model Readiness Table */}
                  <section className="af-panel p-4 space-y-3">
                    <h2 className="af-display text-base font-semibold text-[var(--af-text)] flex items-center gap-2">
                      <Brain size={16} style={{ color: 'var(--af-primary)' }} />
                      <span>Model Readiness</span>
                    </h2>
                    <div className="overflow-x-auto af-scrollbar">
                      <table className="w-full text-left text-xs min-w-[620px]">
                        <thead>
                          <tr className="border-b border-[var(--af-border)] text-[10px] uppercase tracking-wider text-[var(--af-text-muted)]">
                            <th className="py-2 pr-3 font-semibold">Model</th>
                            <th className="py-2 pr-3 font-semibold">Task</th>
                            <th className="py-2 pr-3 font-semibold">Status</th>
                            <th className="py-2 pr-3 font-semibold">Held-out Evaluation</th>
                            <th className="py-2 font-semibold">Version / Notes</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--af-border)]">
                          {data.models.map((m) => (
                            <tr key={m.id} className="text-[var(--af-text-secondary)]">
                              <td className="py-2.5 pr-3 font-semibold text-[var(--af-text)]">{m.name}</td>
                              <td className="py-2.5 pr-3">{m.task}</td>
                              <td className="py-2.5 pr-3">
                                <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase ${statusPill(m.status)}`}>
                                  {m.status}
                                </span>
                              </td>
                              <td className="py-2.5 pr-3">
                                {m.metrics
                                  ? `Acc ${(m.metrics.accuracy * 100).toFixed(1)}% · F1 ${(m.metrics.macro_f1 * 100).toFixed(1)}% (n=${m.metrics.test_samples})`
                                  : 'Not evaluated'}
                              </td>
                              <td className="py-2.5 text-[11px] text-[var(--af-text-muted)]">
                                {m.version}{m.calibration ? ` · ${m.calibration}` : ''}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>

                  {/* E. Dataset Readiness */}
                  <section className="af-panel-secondary p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="af-display text-base font-semibold text-[var(--af-text)] flex items-center gap-2">
                        <Database size={16} style={{ color: 'var(--af-teal)' }} />
                        <span>Dataset Readiness</span>
                      </h2>
                      <div className="flex items-center gap-3 text-[11px]">
                        {readinessDist.map((d) => (
                          <span key={d.raw} className="inline-flex items-center gap-1 text-[var(--af-text-secondary)]">
                            <span className="w-2 h-2 rounded-full" style={{ backgroundColor: d.fill }} />
                            {d.name}: <strong className="text-[var(--af-text)]">{d.value}</strong>
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
                      {data.dataReadiness.map((d) => (
                        <div key={d.id} className="af-tile-sub p-3 space-y-1 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <p className="font-semibold text-[var(--af-text)] truncate">{d.name}</p>
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase shrink-0 ${statusPill(d.status)}`}>
                              {d.status}
                            </span>
                          </div>
                          <p className="text-[11px] text-[var(--af-text-secondary)]">{d.coverage} · {d.rowOrFileCount}</p>
                          <p className="text-[10.5px] text-[var(--af-text-muted)]">Range: {d.timeRange}</p>
                          <p className="text-[10.5px] text-[var(--af-copper)]">{d.knownLimitations}</p>
                        </div>
                      ))}
                    </div>
                  </section>
                </>
              )}

              {/* F. Historical Risk Snapshots */}
              <section className="af-panel p-4 space-y-2.5">
                <h2 className="af-display text-sm font-semibold text-[var(--af-text)] flex items-center gap-2">
                  <History size={15} style={{ color: 'var(--af-primary)' }} />
                  <span>Historical Assessments ({data.snapshotHistory.length})</span>
                </h2>
                {data.snapshotHistory.length === 0 ? (
                  <p className="text-xs text-[var(--af-text-muted)]">
                    No saved risk snapshots yet. Click &ldquo;Save Snapshot&rdquo; above to archive an evidence-tagged assessment.
                  </p>
                ) : (
                  <div className="overflow-x-auto af-scrollbar">
                    <table className="w-full text-left text-xs min-w-[520px]">
                      <thead>
                        <tr className="border-b border-[var(--af-border)] text-[10px] uppercase tracking-wider text-[var(--af-text-muted)]">
                          <th className="py-1.5 pr-3 font-semibold">Date</th>
                          <th className="py-1.5 pr-3 font-semibold">Category</th>
                          <th className="py-1.5 pr-3 font-semibold">Result</th>
                          <th className="py-1.5 font-semibold">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--af-border)]">
                        {data.snapshotHistory.slice(0, 10).map((h) => (
                          <tr key={h._id} className="text-[var(--af-text-secondary)]">
                            <td className="py-2 pr-3 font-mono text-[11px] whitespace-nowrap">{new Date(h.createdAt).toLocaleDateString()}</td>
                            <td className="py-2 pr-3 font-medium text-[var(--af-text)] uppercase text-[10.5px]">{formatStatus(h.category)}</td>
                            <td className="py-2 pr-3">{h.summary}</td>
                            <td className="py-2">
                              <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${statusPill(h.status)}`}>
                                {formatStatus(h.status)}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </div>
          )
        ))}
    </div>
  );
};

export default PredictiveIntelligence;
