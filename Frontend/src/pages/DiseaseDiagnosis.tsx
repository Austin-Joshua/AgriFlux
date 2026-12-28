import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import axios from 'axios';
import {
  AlertTriangle,
  BookOpen,
  Camera,
  CheckCircle2,
  ExternalLink,
  History,
  Leaf,
  Loader2,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { API_URL } from '../config';
import SEO from '../components/SEO';
import FieldSelector, { SelectedFieldContext } from '../components/FieldSelector';
import { getOptionalAuthHeaders } from '../lib/authToken';

interface DiseaseAdvisory {
  diseaseClass: string;
  displayName: string;
  available: boolean;
  summary: string;
  symptomsToInspect: string[];
  safeNextSteps: string[];
  whenToSeekExpert: string;
  additionalEvidenceNeeded: string[];
  disclaimer: string;
  sources: Array<{ id: string; title: string; url: string }>;
}

interface PredictionResult {
  status: 'ok' | 'inconclusive';
  resultState: 'high_confidence' | 'needs_review' | 'inconclusive';
  predictedClass: string | null;
  confidence: number;
  alternatives: Array<{ class: string; confidence: number }>;
  modelVersion: string;
  inferenceTimestamp: string;
  disclaimer?: string;
  persisted?: boolean;
  assessmentId?: string | null;
  persistenceWarning?: string;
  limitations?: string[];
  advisory?: DiseaseAdvisory | null;
}

interface HistoryRow {
  _id: string;
  fieldId?: string;
  status: 'ok' | 'inconclusive';
  predictedClass: string | null;
  confidence: number;
  modelVersion: string;
  classification?: 'farmer_assessment' | 'qa_test';
  classificationReason?: string | null;
  createdAt: string;
}

const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_BYTES = 10 * 1024 * 1024;
const CHART_COLORS = [
  'var(--af-chart-1)',
  'var(--af-chart-2)',
  'var(--af-chart-3)',
  'var(--af-chart-4)',
  'var(--af-emerald)',
  'var(--af-chart-neutral)',
];

const formatName = (value: string | null) =>
  value
    ? value
        .replace(/_/g, ' ')
        .trim()
        .replace(/\b\w/g, (c) => c.toUpperCase())
    : 'Inconclusive';

const stateBadge = (state: PredictionResult['resultState']) => {
  if (state === 'high_confidence') {
    return { label: 'High Confidence Prediction', cls: 'bg-[var(--af-sage-soft)] text-[var(--af-text)]' };
  }
  if (state === 'needs_review') {
    return { label: 'Needs Expert Review', cls: 'bg-[var(--af-copper-soft)] text-[var(--af-copper)]' };
  }
  return { label: 'Inconclusive / Low Quality', cls: 'bg-[var(--af-surface-warm)] text-[var(--af-text-secondary)]' };
};

const DiseaseDiagnosis: React.FC = () => {
  const { t } = useTranslation();
  const [serviceStatus, setServiceStatus] = useState<'checking' | 'online' | 'offline'>('checking');
  const [checking, setChecking] = useState(false);
  const [selectedCtx, setSelectedCtx] = useState<SelectedFieldContext>({
    farm: null,
    field: null,
    coordinates: null,
  });
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<PredictionResult | null>(null);
  const [history, setHistory] = useState<HistoryRow[]>([]);
  const [historyFilter, setHistoryFilter] = useState<'all' | 'farmer_assessment' | 'qa_test'>('all');
  const [selectedAdvisory, setSelectedAdvisory] = useState<DiseaseAdvisory | null>(null);

  const authHeaders = () => getOptionalAuthHeaders();

  const loadStatusAndHistory = useCallback(async () => {
    setChecking(true);
    try {
      const [sRes, hRes] = await Promise.allSettled([
        axios.get(`${API_URL}/disease/status`, { headers: authHeaders(), timeout: 5000 }),
        axios.get(`${API_URL}/disease/history`, { headers: authHeaders(), timeout: 8000 }),
      ]);
      if (sRes.status === 'fulfilled') {
        setServiceStatus(
          sRes.value.data?.serviceReachable && sRes.value.data?.modelLoaded ? 'online' : 'offline'
        );
      } else {
        setServiceStatus('offline');
      }
      if (hRes.status === 'fulfilled') {
        setHistory(Array.isArray(hRes.value.data?.data) ? hRes.value.data.data : []);
      }
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    void loadStatusAndHistory();
  }, [loadStatusAndHistory]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const handleSelectFile = (next: File | null) => {
    setError(null);
    setResult(null);
    setSelectedAdvisory(null);
    if (!next) {
      setFile(null);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
      return;
    }
    if (!ALLOWED_TYPES.includes(next.type)) {
      setError('Unsupported format. Please select a JPEG, PNG, or WEBP image.');
      return;
    }
    if (next.size > MAX_BYTES) {
      setError('Image exceeds the 10 MB limit. Please select a smaller photograph.');
      return;
    }
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(next);
    setPreviewUrl(URL.createObjectURL(next));
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragging(false);
    const dropped = e.dataTransfer.files?.[0] || null;
    handleSelectFile(dropped);
  };

  const fileToBase64 = (target: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Could not read the selected image.'));
      reader.readAsDataURL(target);
    });

  const handleRunDiagnosis = async () => {
    if (!file || running) return;
    if (serviceStatus === 'offline') {
      setError(
        'Diagnosis service is currently unavailable. Please try again when the inference service is online.'
      );
      return;
    }
    setRunning(true);
    setError(null);
    setResult(null);
    setSelectedAdvisory(null);
    try {
      const base64 = await fileToBase64(file);
      const res = await axios.post(
        `${API_URL}/disease/predict`,
        {
          imageBase64: base64,
          mimeType: file.type,
          filename: file.name,
          ...(selectedCtx.field?._id ? { fieldId: selectedCtx.field._id } : {}),
        },
        { headers: authHeaders(), timeout: 60000 }
      );
      const payload = res.data as PredictionResult;
      setResult(payload);
      if (payload.advisory) setSelectedAdvisory(payload.advisory);
      await loadStatusAndHistory();
    } catch (err: unknown) {
      setError(
        axios.isAxiosError(err)
          ? err.response?.data?.message ||
              'Diagnosis service is currently unavailable. Please try again when the inference service is online.'
          : 'Could not run disease diagnosis.'
      );
    } finally {
      setRunning(false);
    }
  };

  const handleOpenHistoryAdvisory = async (diseaseClass: string | null) => {
    if (!diseaseClass) return;
    try {
      const res = await axios.get(
        `${API_URL}/disease/advisory/${encodeURIComponent(diseaseClass)}`,
        { headers: authHeaders(), timeout: 8000 }
      );
      setSelectedAdvisory(res.data?.data || null);
    } catch {
      setError('Could not load advisory details for this assessment.');
    }
  };

  const badge = result ? stateBadge(result.resultState) : null;
  const realRows = history.filter((h) => h.classification !== 'qa_test');
  const filteredHistory = history.filter((row) =>
    historyFilter === 'all'
      ? true
      : historyFilter === 'qa_test'
        ? row.classification === 'qa_test'
        : row.classification !== 'qa_test'
  );

  return (
    <div className="af-dash space-y-4">
      <SEO
        title="Crop Disease Diagnosis — AgriFlux"
        description="Upload or capture a rice leaf photo for real EfficientNet-B0 classification and verified TNAU guidance."
      />

      {/* A. Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="page-header flex items-center gap-2.5">
            <Leaf size={22} style={{ color: 'var(--af-heading-secondary)' }} />
            <span>{t('diseasePage.title', 'Crop Disease Diagnosis')}</span>
          </h1>
          <p className="text-xs sm:text-sm text-[var(--af-text-secondary)] mt-0.5">
            {t(
              'diseasePage.subtitle',
              'EfficientNet-B0 rice leaf screening with calibrated confidence and verified TNAU references.'
            )}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span
            className={`px-2.5 py-1 min-w-[116px] text-center rounded-full text-[11px] font-semibold whitespace-nowrap ${
              serviceStatus === 'online'
                ? 'bg-[var(--af-emerald-soft)] text-[var(--af-text)]'
                : serviceStatus === 'checking'
                  ? 'bg-[var(--af-surface-warm)] text-[var(--af-text-muted)]'
                  : 'af-badge-burgundy'
            }`}
          >
            {serviceStatus === 'online'
              ? t('diseasePage.mlReady', 'ML Service Ready')
              : serviceStatus === 'checking'
                ? t('diseasePage.mlChecking', 'Checking model…')
                : t('diseasePage.mlOffline', 'ML Service Unavailable')}
          </span>
          <button
            type="button"
            disabled={checking}
            onClick={() => void loadStatusAndHistory()}
            title="Refresh data"
            aria-label="Refresh data"
            className="af-btn-ghost h-9 w-9 rounded-full flex items-center justify-center disabled:opacity-50"
          >
            <RefreshCw size={15} className={checking ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="px-3.5 py-2.5 rounded-xl bg-red-500/10 border border-red-500/30 text-xs font-semibold text-red-700 dark:text-red-300"
        >
          {error}
        </div>
      )}

      {/* B & C. Main Diagnostic Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Upload Workspace */}
        <section className="lg:col-span-6 af-panel p-4 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="section-header text-base text-[var(--af-heading-primary)]">
              {t('diseasePage.uploadHeading', '1. Leaf Image Upload')}
            </h2>
            <span className="text-[10.5px] af-mono text-[var(--af-text-muted)]">
              {t('diseasePage.fileSpecs', 'JPEG, PNG, WEBP · Max 10 MB')}
            </span>
          </div>

          <FieldSelector onChange={setSelectedCtx} />

          {!previewUrl ? (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={handleDrop}
              className={`border-2 border-dashed rounded-2xl p-8 text-center space-y-3 transition-colors ${
                dragging
                  ? 'border-[var(--af-gold)] bg-[var(--af-gold-soft)]'
                  : 'border-[var(--af-border-strong)] bg-[var(--af-surface-contrast)]'
              }`}
            >
              <Upload className="mx-auto text-[var(--af-text-muted)]" size={28} />
              <div className="space-y-1">
                <p className="text-xs font-semibold text-[var(--af-text)]">
                  {t('diseasePage.dropTitle', 'Drag and drop a clear rice leaf photograph here')}
                </p>
                <p className="text-[11px] text-[var(--af-text-muted)]">
                  {t(
                    'diseasePage.dropDesc',
                    'Ensure good lighting and leaf focus. Raw photos are not permanently stored.'
                  )}
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-2 pt-1">
                <label className="af-btn-primary px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer">
                  <Camera size={14} /> {t('diseasePage.captureBtn', 'Capture Photo')}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    capture="environment"
                    onChange={(e) => handleSelectFile(e.target.files?.[0] || null)}
                    className="hidden"
                  />
                </label>
                <label className="af-btn-ghost px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer">
                  <Upload size={14} /> {t('diseasePage.browseBtn', 'Browse Files')}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => handleSelectFile(e.target.files?.[0] || null)}
                    className="hidden"
                  />
                </label>
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              <img
                src={previewUrl}
                alt={t('diseasePage.previewAlt', 'Selected rice leaf preview')}
                className="w-full h-60 object-cover rounded-2xl border border-[var(--af-border-strong)]"
              />
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-[var(--af-text-secondary)] truncate">
                  <strong className="text-[var(--af-text)]">{file?.name}</strong>{' '}
                  {file ? `(${(file.size / 1024).toFixed(0)} KB · ${file.type})` : ''}
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <label className="af-btn-ghost px-3 py-1.5 rounded-lg font-semibold cursor-pointer">
                    {t('diseasePage.replaceBtn', 'Replace')}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={(e) => handleSelectFile(e.target.files?.[0] || null)}
                      className="hidden"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => handleSelectFile(null)}
                    className="af-badge-burgundy px-3 py-1.5 rounded-lg font-semibold flex items-center gap-1"
                  >
                    <Trash2 size={12} /> {t('diseasePage.removeBtn', 'Remove')}
                  </button>
                </div>
              </div>
            </div>
          )}

          <button
            type="button"
            disabled={!file || running || serviceStatus === 'offline'}
            onClick={() => void handleRunDiagnosis()}
            className="af-btn-primary w-full py-2.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 disabled:opacity-45 disabled:cursor-not-allowed"
          >
            {running ? <Loader2 size={14} className="animate-spin" /> : <Leaf size={14} />}
            <span>
              {running
                ? t(
                    'diseasePage.analyzing',
                    'Waking up disease detection service (first scan may take up to 45s)…'
                  )
                : serviceStatus === 'offline'
                  ? t('diseasePage.serviceOfflineBtn', 'Inference Service Offline')
                  : t('diseasePage.runBtn', 'Run AI Diagnosis')}
            </span>
          </button>

          <p className="text-[11px] text-[var(--af-text-muted)] flex items-start gap-1.5">
            <AlertTriangle size={12} className="shrink-0 mt-0.5" style={{ color: 'var(--af-gold)' }} />
            <span>{t('diseasePage.predictionDisclaimer', 'Outputs are model predictions, not confirmed laboratory diagnoses. Confirm serious cases with a qualified agronomist.')}</span>
          </p>
        </section>

        {/* Diagnosis Results Panel */}
        <section className="lg:col-span-6 af-panel-secondary p-4 space-y-3.5">
          <h2 className="section-header text-base text-[var(--af-heading-primary)]">
            {t('diseasePage.resultHeading', '2. Diagnostic Result')}
          </h2>

          {!result ? (
            <div className="af-tile-sub min-h-[220px] flex flex-col items-center justify-center py-6 px-4 text-center space-y-2.5">
              {serviceStatus === 'offline' ? (
                <div
                  role="status"
                  className="max-w-md px-3.5 py-2.5 rounded-xl border text-left text-xs bg-amber-50 dark:bg-amber-950/40 border-amber-300/80 dark:border-amber-700/60 text-amber-950 dark:text-amber-100 flex items-start gap-2"
                >
                  <AlertTriangle
                    size={15}
                    className="shrink-0 mt-0.5 text-amber-700 dark:text-amber-300"
                  />
                  <div>
                    <p className="font-semibold">
                      {t(
                        'diseasePage.offlineBannerTitle',
                        'Diagnosis service is currently unavailable. Please try again when the inference service is online.'
                      )}
                    </p>
                    <p className="text-[11px] text-amber-900 dark:text-amber-200 mt-0.5">
                      {t(
                        'diseasePage.offlineBannerDesc',
                        'You can still select, validate, and preview a leaf photograph below, and review your historical assessments.'
                      )}
                    </p>
                  </div>
                </div>
              ) : (
                <>
                  <Leaf className="mx-auto text-[var(--af-text-muted)]" size={26} />
                  <p className="text-xs font-semibold text-[var(--af-text)]">
                    {file
                      ? t('diseasePage.imageReady', 'Image validated and ready')
                      : t('diseasePage.awaitingPhoto', 'Awaiting leaf photograph')}
                  </p>
                  <p className="text-[11px] text-[var(--af-text-secondary)]">
                    {t('diseasePage.awaitingOnline', 'Run analysis after selecting a leaf image to view calibrated prediction output.')}
                  </p>
                </>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="af-display text-lg font-semibold text-[var(--af-text)]">
                    {formatName(result.predictedClass)}
                  </p>
                  <p className="text-[11px] text-[var(--af-text-muted)]">
                    Rice leaf screening · Model: {result.modelVersion} · {new Date(result.inferenceTimestamp).toLocaleString()}
                  </p>
                </div>
                {badge && (
                  <span className={`px-2.5 py-1 rounded-full text-[10px] font-semibold ${badge.cls}`}>
                    {badge.label}
                  </span>
                )}
              </div>

              <div className="af-tile-sub p-3 space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[var(--af-text-secondary)]">Calibrated Model Score</span>
                  <span className="af-display text-lg font-semibold text-[var(--af-primary)]">
                    {(result.confidence * 100).toFixed(1)}%
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-[var(--af-surface-warm)] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[var(--af-primary)]"
                    style={{ width: `${Math.min(100, Math.round(result.confidence * 100))}%` }}
                  />
                </div>
              </div>

              {result.alternatives?.length > 0 && (
                <div className="space-y-1">
                  <p className="text-[11px] font-semibold text-[var(--af-text-muted)]">Alternative classes</p>
                  {result.alternatives.map((alt) => (
                    <div
                      key={alt.class}
                      className="flex items-center justify-between text-xs py-1 border-b border-[var(--af-border)] last:border-0 text-[var(--af-text-secondary)]"
                    >
                      <span>{formatName(alt.class)}</span>
                      <span className="font-semibold text-[var(--af-text)]">{(alt.confidence * 100).toFixed(1)}%</span>
                    </div>
                  ))}
                </div>
              )}

              {result.persisted && (
                <p className="text-[11px] text-[var(--af-primary)] flex items-center gap-1 font-medium">
                  <CheckCircle2 size={13} /> Saved to assessment history.
                </p>
              )}
              {result.persistenceWarning && (
                <p className="text-[11px] text-[var(--af-copper)]">{result.persistenceWarning}</p>
              )}
            </div>
          )}
        </section>
      </div>

      {/* D. Verified Agricultural Guidance */}
      {selectedAdvisory && (
        <section className="af-panel-botanical p-4 space-y-3">
          <h2 className="af-display text-base font-semibold text-[var(--af-text)] flex items-center gap-2">
            <BookOpen size={16} style={{ color: 'var(--af-primary)' }} />
            <span>Verified Guidance — {selectedAdvisory.displayName}</span>
          </h2>
          <p className="text-xs text-[var(--af-text-secondary)] leading-relaxed">{selectedAdvisory.summary}</p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="af-tile-sub p-3 space-y-1.5">
              <p className="font-semibold text-[var(--af-text)]">Symptoms to inspect</p>
              <ul className="list-disc pl-4 space-y-0.5 text-[var(--af-text-secondary)]">
                {selectedAdvisory.symptomsToInspect.map((s, i) => <li key={i}>{s}</li>)}
              </ul>
            </div>
            <div className="af-tile-sub p-3 space-y-1.5">
              <p className="font-semibold text-[var(--af-text)]">Management &amp; safe next steps</p>
              <ul className="list-disc pl-4 space-y-0.5 text-[var(--af-text-secondary)]">
                {selectedAdvisory.safeNextSteps.map((s, i) => <li key={i}>{s}</li>)}
              </ul>
            </div>
          </div>
          <p className="text-[11px] text-[var(--af-copper)]">
            <strong>When to seek expert help:</strong> {selectedAdvisory.whenToSeekExpert}
          </p>
          {selectedAdvisory.sources.length > 0 && (
            <div className="pt-2 border-t border-[var(--af-border)] flex flex-wrap gap-3 text-[11px]">
              {selectedAdvisory.sources.map((src) => (
                <a key={src.id} href={src.url} target="_blank" rel="noopener noreferrer" className="af-link font-semibold hover:underline flex items-center gap-1">
                  {src.title} <ExternalLink size={11} />
                </a>
              ))}
            </div>
          )}
        </section>
      )}

      {/* F. Classification Analytics (ONLY when >= 2 real non-QA scans exist) */}
      {realRows.length >= 2 && (() => {
        const counts = new Map<string, number>();
        realRows.forEach((h) => {
          const label = h.status === 'ok' ? formatName(h.predictedClass) : 'Inconclusive';
          counts.set(label, (counts.get(label) || 0) + 1);
        });
        const dist = Array.from(counts.entries()).map(([name, value]) => ({ name, value }));
        return (
          <section className="af-panel-secondary p-4 flex flex-col sm:flex-row sm:items-center gap-4">
            <div className="w-24 h-24 shrink-0" aria-hidden="true">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart accessibilityLayer={false} tabIndex={-1}>
                  <Pie rootTabIndex={-1} data={dist} dataKey="value" nameKey="name" innerRadius={24} outerRadius={42} paddingAngle={2}>
                    {dist.map((d, i) => <Cell key={d.name} fill={CHART_COLORS[i % CHART_COLORS.length]} />)}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'var(--af-tooltip-bg)',
                      borderColor: 'var(--af-tooltip-border)',
                      borderRadius: '0.75rem',
                      color: 'var(--af-text)',
                      fontSize: '12px',
                    }}
                    formatter={(v: unknown) => [`${v} / ${realRows.length}`, 'Scans']}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="space-y-1.5 text-xs">
              <h2 className="af-display text-sm font-semibold text-[var(--af-text)]">
                Classification Distribution (Denominator: {realRows.length} non-QA scans)
              </h2>
              <div className="flex flex-wrap gap-x-4 gap-y-1">
                {dist.map((d, i) => (
                  <span key={d.name} className="inline-flex items-center gap-1.5 text-[11px] text-[var(--af-text-secondary)]">
                    <span className="w-2 h-2 rounded-full" style={{ backgroundColor: CHART_COLORS[i % CHART_COLORS.length] }} />
                    {d.name}: <strong className="text-[var(--af-text)]">{d.value}</strong>
                  </span>
                ))}
              </div>
            </div>
          </section>
        );
      })()}

      {/* E. Diagnosis History */}
      <section className="af-panel p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="section-header text-base text-[var(--af-heading-primary)] flex items-center gap-2">
              <History size={16} style={{ color: 'var(--af-gold)' }} />
              <span>{t('diseasePage.historyHeading', 'Diagnosis History')} ({history.length})</span>
            </h2>
            <p className="text-[11px] text-[var(--af-text-muted)]">
              {t('diseasePage.historyDesc', 'Raw photos are not permanently stored. QA test assessments are excluded from analytics and Smart Alerts.')}
            </p>
          </div>
          <div className="flex items-center gap-1 text-[11px] font-semibold">
            {(
              [
                ['all', `${t('diseasePage.filterAll', 'All')} (${history.length})`],
                ['farmer_assessment', `${t('diseasePage.filterFarmer', 'Farmer')} (${realRows.length})`],
                ['qa_test', `${t('diseasePage.filterQa', 'QA')} (${history.filter((h) => h.classification === 'qa_test').length})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setHistoryFilter(key)}
                className={`px-2.5 py-1 rounded-lg border transition-colors ${
                  historyFilter === key
                    ? 'af-btn-primary border-transparent'
                    : 'border-[var(--af-border)] text-[var(--af-text-secondary)] hover:text-[var(--af-text)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {filteredHistory.length === 0 ? (
          <div className="af-tile p-4 text-xs text-[var(--af-text-secondary)]">
            {t('diseasePage.emptyHistory', 'No assessments match this filter.')}
          </div>
        ) : (
          <div className="space-y-2">
            {filteredHistory.map((row) => (
              <div
                key={row._id}
                className="af-tile p-3 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-[var(--af-text)] flex flex-wrap items-center gap-2">
                    <span>{row.status === 'ok' ? formatName(row.predictedClass) : 'Inconclusive'}</span>
                    {row.classification === 'qa_test' && (
                      <span className="px-2 py-0.5 rounded-full bg-[var(--af-copper-soft)] text-[var(--af-copper)] text-[9.5px] font-bold uppercase">
                        QA Test
                      </span>
                    )}
                  </p>
                  <p className="text-[11px] text-[var(--af-text-muted)]">
                    {new Date(row.createdAt).toLocaleString()} · {row.modelVersion}
                  </p>
                  {row.classification === 'qa_test' && row.classificationReason && (
                    <p className="text-[10.5px] text-[var(--af-copper)] mt-0.5">{row.classificationReason}</p>
                  )}
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span className="font-semibold text-[var(--af-primary)]">
                    {(row.confidence * 100).toFixed(1)}%
                  </span>
                  {row.predictedClass && (
                    <button
                      type="button"
                      onClick={() => void handleOpenHistoryAdvisory(row.predictedClass)}
                      className="text-[11px] font-semibold af-link hover:underline"
                    >
                      {t('diseasePage.viewGuidance', 'View Guidance')}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};

export default DiseaseDiagnosis;
