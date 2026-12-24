import React, { useCallback, useEffect, useState } from 'react';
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
import { API_URL } from '../config';
import SEO from '../components/SEO';
import FieldSelector, { SelectedFieldContext } from '../components/FieldSelector';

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

const formatName = (value: string | null) =>
  value
    ? value
        .replace(/_/g, ' ')
        .trim()
        .replace(/\b\w/g, (c) => c.toUpperCase())
    : 'Inconclusive';

const stateBadge = (state: PredictionResult['resultState']) => {
  if (state === 'high_confidence') {
    return {
      label: 'High Confidence',
      cls: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300',
    };
  }
  if (state === 'needs_review') {
    return {
      label: 'Needs Further Review',
      cls: 'bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300',
    };
  }
  return {
    label: 'Inconclusive / Low Quality',
    cls: 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300',
  };
};

const DiseaseDiagnosis: React.FC = () => {
  const [serviceStatus, setServiceStatus] = useState<'checking' | 'online' | 'offline'>('checking');
  const [selectedCtx, setSelectedCtx] = useState<SelectedFieldContext>({
    farm: null,
    field: null,
    coordinates: null,
  });
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<PredictionResult | null>(null);
  const [history, setHistory] = useState<HistoryRow[]>([]);
  const [historyFilter, setHistoryFilter] = useState<'all' | 'farmer_assessment' | 'qa_test'>('all');
  const [selectedAdvisory, setSelectedAdvisory] = useState<DiseaseAdvisory | null>(null);

  const authHeaders = () => ({
    Authorization: `Bearer ${localStorage.getItem('agriflux-token') || ''}`,
  });

  const loadStatusAndHistory = useCallback(async () => {
    try {
      const [sRes, hRes] = await Promise.all([
        axios.get(`${API_URL}/disease/status`, { headers: authHeaders(), timeout: 5000 }),
        axios.get(`${API_URL}/disease/history`, { headers: authHeaders(), timeout: 8000 }),
      ]);
      setServiceStatus(sRes.data?.serviceReachable && sRes.data?.modelLoaded ? 'online' : 'offline');
      setHistory(Array.isArray(hRes.data?.data) ? hRes.data.data : []);
    } catch {
      setServiceStatus('offline');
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
      setError('Please choose a JPEG, PNG, or WEBP image.');
      return;
    }
    if (next.size > MAX_BYTES) {
      setError('Image is larger than 10 MB. Please choose a smaller photograph.');
      return;
    }
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(next);
    setPreviewUrl(URL.createObjectURL(next));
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
        { headers: authHeaders(), timeout: 30000 }
      );
      const payload = res.data as PredictionResult;
      setResult(payload);
      if (payload.advisory) setSelectedAdvisory(payload.advisory);
      await loadStatusAndHistory();
    } catch (err: unknown) {
      setError(
        axios.isAxiosError(err)
          ? err.response?.data?.message || err.message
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

  return (
    <div className="space-y-6">
      <SEO
        title="Crop Disease Diagnosis — AgriFlux"
        description="Upload or capture a rice leaf photo for real EfficientNet-B0 classification and evidence-backed TNAU guidance."
      />

      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-gray-900 dark:text-white tracking-tight flex items-center gap-2">
            <Leaf className="text-primary-600" size={24} /> Crop Disease Diagnosis
          </h1>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            Take a clear photograph of the affected rice leaf. Keep the leaf in focus and ensure good
            lighting.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span
            className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${
              serviceStatus === 'online'
                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300'
                : serviceStatus === 'checking'
                  ? 'bg-gray-100 text-gray-600'
                  : 'bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300'
            }`}
          >
            {serviceStatus === 'online'
              ? 'ML Service Ready'
              : serviceStatus === 'checking'
                ? 'Checking model…'
                : 'ML Service Offline'}
          </span>
          <button
            type="button"
            onClick={() => void loadStatusAndHistory()}
            className="p-2 rounded-xl border border-gray-200 dark:border-gray-700 text-gray-500"
            title="Refresh status"
          >
            <RefreshCw size={14} />
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-xs font-bold text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Step 1-3: Upload & Run */}
        <div className="card space-y-4">
          <h2 className="section-header">1. Upload Leaf Photograph &amp; Select Field</h2>

          <FieldSelector onChange={setSelectedCtx} />

          {!previewUrl ? (
            <div className="border-2 border-dashed border-gray-200 dark:border-gray-700 rounded-2xl p-8 text-center space-y-3">
              <Leaf className="mx-auto text-gray-300" size={32} />
              <p className="text-xs text-gray-500">
                Supported formats: JPEG, PNG, WEBP (max 10 MB). Photos are not permanently stored as
                raw images.
              </p>
              <div className="flex flex-wrap justify-center gap-2">
                <label className="btn-primary px-4 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 cursor-pointer">
                  <Camera size={14} /> Capture Photo
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    capture="environment"
                    onChange={(e) => handleSelectFile(e.target.files?.[0] || null)}
                    className="hidden"
                  />
                </label>
                <label className="px-4 py-2 rounded-xl border border-gray-200 dark:border-gray-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer">
                  <Upload size={14} /> Upload Image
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
            <div className="space-y-3">
              <img
                src={previewUrl}
                alt="Selected rice leaf preview"
                className="w-full h-64 object-cover rounded-2xl border border-gray-200 dark:border-gray-700"
              />
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-gray-500 truncate">
                  {file?.name} ({file ? `${(file.size / 1024).toFixed(0)} KB` : ''})
                </span>
                <div className="flex items-center gap-2">
                  <label className="px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 font-bold cursor-pointer">
                    Replace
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
                    className="px-3 py-1.5 rounded-lg border border-red-200 dark:border-red-800 text-red-600 font-bold flex items-center gap-1"
                  >
                    <Trash2 size={12} /> Remove
                  </button>
                </div>
              </div>
            </div>
          )}

          <button
            type="button"
            disabled={!file || running}
            onClick={() => void handleRunDiagnosis()}
            className="btn-primary w-full py-2.5 rounded-xl text-xs font-black flex items-center justify-center gap-2 disabled:opacity-40"
          >
            {running ? <Loader2 size={14} className="animate-spin" /> : <Leaf size={14} />}
            {running ? 'Analyzing leaf image…' : 'Run AI Diagnosis'}
          </button>

          <p className="text-[11px] text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-xl p-2.5 flex items-start gap-1.5">
            <AlertTriangle size={13} className="shrink-0 mt-0.5" />
            AI-generated preliminary assessment. Confirm uncertain or serious cases with a qualified
            agricultural expert.
          </p>
        </div>

        {/* Step 4: Diagnosis Result */}
        <div className="card space-y-4">
          <h2 className="section-header">2. Diagnosis Report</h2>
          {!result ? (
            <div className="py-12 text-center text-xs text-gray-400">
              Select a leaf photo and run analysis to view calibrated model results here.
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-lg font-black text-gray-900 dark:text-white">
                    {formatName(result.predictedClass)}
                  </p>
                  <p className="text-xs text-gray-500">
                    Model: {result.modelVersion} •{' '}
                    {new Date(result.inferenceTimestamp).toLocaleString()}
                  </p>
                </div>
                {badge && (
                  <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold ${badge.cls}`}>
                    {badge.label}
                  </span>
                )}
              </div>

              <div className="p-3 rounded-xl bg-gray-50 dark:bg-gray-800/60 flex items-center justify-between text-xs">
                <span className="font-semibold text-gray-600 dark:text-gray-300">
                  Calibrated Confidence
                </span>
                <span className="text-lg font-black text-primary-600">
                  {(result.confidence * 100).toFixed(1)}%
                </span>
              </div>

              {result.alternatives?.length > 0 && (
                <div className="space-y-1">
                  <p className="text-[11px] font-bold text-gray-500">Alternative predictions</p>
                  {result.alternatives.map((alt) => (
                    <div
                      key={alt.class}
                      className="flex items-center justify-between text-xs py-1 border-b border-gray-100 dark:border-gray-800 last:border-0"
                    >
                      <span>{formatName(alt.class)}</span>
                      <span className="font-bold">{(alt.confidence * 100).toFixed(1)}%</span>
                    </div>
                  ))}
                </div>
              )}

              {result.persisted && (
                <p className="text-[11px] text-emerald-700 dark:text-emerald-300 flex items-center gap-1">
                  <CheckCircle2 size={12} /> Saved to your assessment history.
                </p>
              )}
              {result.persistenceWarning && (
                <p className="text-[11px] text-amber-700 dark:text-amber-300">
                  {result.persistenceWarning}
                </p>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Step 5: Evidence-Based Advisory */}
      {selectedAdvisory && (
        <div className="card space-y-3">
          <h2 className="section-header flex items-center gap-2">
            <BookOpen size={16} className="text-primary-600" /> Supporting Agricultural Guidance —{' '}
            {selectedAdvisory.displayName}
          </h2>
          <p className="text-xs text-gray-700 dark:text-gray-200">{selectedAdvisory.summary}</p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div>
              <p className="font-bold text-gray-800 dark:text-gray-100 mb-1">
                Symptoms to inspect next
              </p>
              <ul className="list-disc pl-4 space-y-0.5 text-gray-600 dark:text-gray-300">
                {selectedAdvisory.symptomsToInspect.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ul>
            </div>
            <div>
              <p className="font-bold text-gray-800 dark:text-gray-100 mb-1">
                Safe immediate steps
              </p>
              <ul className="list-disc pl-4 space-y-0.5 text-gray-600 dark:text-gray-300">
                {selectedAdvisory.safeNextSteps.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ul>
            </div>
          </div>
          <p className="text-[11px] text-amber-700 dark:text-amber-300">
            <strong>When to seek expert help:</strong> {selectedAdvisory.whenToSeekExpert}
          </p>
          {selectedAdvisory.sources.length > 0 && (
            <div className="pt-2 border-t border-gray-100 dark:border-gray-800 flex flex-wrap gap-3 text-[11px]">
              {selectedAdvisory.sources.map((src) => (
                <a
                  key={src.id}
                  href={src.url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-primary-600 font-bold hover:underline flex items-center gap-1"
                >
                  {src.title} <ExternalLink size={11} />
                </a>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Step 6: Assessment History */}
      <div className="card space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="section-header flex items-center gap-2">
              <History size={16} className="text-primary-600" /> Your Assessment History (
              {history.length})
            </h2>
            <p className="text-[11px] text-gray-400">
              QA test assessments are excluded from production analytics, risk scoring, and Smart
              Alerts.
            </p>
          </div>
          <div className="flex items-center gap-1 text-[11px] font-bold">
            {(
              [
                ['all', `All (${history.length})`],
                [
                  'farmer_assessment',
                  `Farmer (${history.filter((h) => h.classification !== 'qa_test').length})`,
                ],
                [
                  'qa_test',
                  `QA Test (${history.filter((h) => h.classification === 'qa_test').length})`,
                ],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setHistoryFilter(key)}
                className={`px-2.5 py-1 rounded-lg border transition-colors ${
                  historyFilter === key
                    ? 'bg-primary-600 text-white border-primary-600'
                    : 'border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        {history.filter((row) =>
          historyFilter === 'all'
            ? true
            : historyFilter === 'qa_test'
              ? row.classification === 'qa_test'
              : row.classification !== 'qa_test'
        ).length === 0 ? (
          <p className="text-xs text-gray-400">No assessments match this filter.</p>
        ) : (
          <div className="space-y-2">
            {history
              .filter((row) =>
                historyFilter === 'all'
                  ? true
                  : historyFilter === 'qa_test'
                    ? row.classification === 'qa_test'
                    : row.classification !== 'qa_test'
              )
              .map((row) => (
                <div
                  key={row._id}
                  className="p-3 rounded-xl border border-gray-200 dark:border-gray-700 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div>
                    <p className="font-bold text-gray-900 dark:text-white flex items-center gap-2">
                      {row.status === 'ok' ? formatName(row.predictedClass) : 'Inconclusive'}
                      {row.classification === 'qa_test' && (
                        <span className="px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300 text-[9px] font-black uppercase tracking-wider">
                          QA TEST
                        </span>
                      )}
                    </p>
                    <p className="text-[11px] text-gray-500">
                      {new Date(row.createdAt).toLocaleString()} • {row.modelVersion}
                    </p>
                    {row.classification === 'qa_test' && row.classificationReason && (
                      <p className="text-[10px] text-amber-700 dark:text-amber-300 mt-0.5">
                        {row.classificationReason}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-black text-primary-600">
                      {(row.confidence * 100).toFixed(1)}%
                    </span>
                    {row.predictedClass && (
                      <button
                        type="button"
                        onClick={() => void handleOpenHistoryAdvisory(row.predictedClass)}
                        className="text-[11px] font-bold text-primary-600 hover:underline"
                      >
                        View Guidance
                      </button>
                    )}
                  </div>
                </div>
              ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default DiseaseDiagnosis;
