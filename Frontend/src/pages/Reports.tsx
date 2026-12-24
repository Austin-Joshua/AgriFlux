import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import {
  AlertCircle,
  Download,
  ExternalLink,
  Eye,
  FileText,
  History,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { API_URL } from '../config';
import SEO from '../components/SEO';
import FieldSelector, { SelectedFieldContext } from '../components/FieldSelector';

type ReportType =
  | 'comprehensive'
  | 'farm_profile'
  | 'disease_diagnosis'
  | 'satellite_observation'
  | 'market_price'
  | 'action_plan';

interface ReportSection {
  id: string;
  title: string;
  available: boolean;
  statusNote: string;
  summary: string;
  rows: Array<{ label: string; value: string }>;
  bullets: string[];
}

interface PreviewReport {
  reportType: ReportType;
  title: string;
  generatedAt: string;
  status: 'complete' | 'partial';
  provenanceSummary: string;
  sections: ReportSection[];
  limitations: string[];
  sources: Array<{ title: string; url: string }>;
}

interface HistoryRow {
  _id: string;
  type: ReportType;
  title: string;
  status?: 'complete' | 'partial';
  provenanceSummary?: string;
  createdAt: string;
}

const REPORT_OPTIONS: Array<{ value: ReportType; label: string; desc: string }> = [
  {
    value: 'comprehensive',
    label: 'Comprehensive Farm Intelligence Report',
    desc: 'Combines eligible farm, disease, satellite, market, and action-plan sections.',
  },
  {
    value: 'farm_profile',
    label: 'Farm Profile Report',
    desc: 'Farm details, fields, areas, crops, and verification status.',
  },
  {
    value: 'disease_diagnosis',
    label: 'Crop Disease Diagnosis Report',
    desc: 'Genuine farmer leaf scans with TNAU guidance (QA test scans excluded).',
  },
  {
    value: 'satellite_observation',
    label: 'Satellite Observation Report',
    desc: 'Sentinel-2 L2A NDVI observations on non-QA agricultural fields.',
  },
  {
    value: 'market_price',
    label: 'Market Price Report',
    desc: 'Verified persisted mandi prices with provider attribution.',
  },
  {
    value: 'action_plan',
    label: 'Crop Advisory & Action Plan',
    desc: 'Dosage-free, evidence-backed next steps and system readiness notes.',
  },
];

const ALL_SECTIONS = [
  { id: 'farm_profile', label: 'Farm & Field Profile' },
  { id: 'cultivation', label: 'Cultivation History & Activities' },
  { id: 'disease', label: 'Crop Disease Assessments' },
  { id: 'satellite', label: 'Satellite NDVI Observations' },
  { id: 'market', label: 'Verified Market Prices' },
  { id: 'action_plan', label: 'Action Plan' },
  { id: 'readiness', label: 'Data Readiness & Limitations' },
];

const Reports: React.FC = () => {
  const [selectedCtx, setSelectedCtx] = useState<SelectedFieldContext>({
    farm: null,
    field: null,
    coordinates: null,
  });
  const [reportType, setReportType] = useState<ReportType>('comprehensive');
  const [selectedSections, setSelectedSections] = useState<string[]>(
    ALL_SECTIONS.map((s) => s.id)
  );
  const [preview, setPreview] = useState<PreviewReport | null>(null);
  const [history, setHistory] = useState<HistoryRow[]>([]);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const authHeaders = () => ({
    Authorization: `Bearer ${localStorage.getItem('agriflux-token') || ''}`,
  });

  const loadHistory = useCallback(async () => {
    try {
      const res = await axios.get(`${API_URL}/reports/history`, {
        headers: authHeaders(),
        timeout: 8000,
      });
      setHistory(Array.isArray(res.data?.data) ? res.data.data : []);
    } catch {
      // Non-fatal on initial load
    }
  }, []);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const toggleSection = (id: string) => {
    setSelectedSections((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const buildPayload = () => ({
    reportType,
    ...(selectedCtx.farm?._id ? { farmId: selectedCtx.farm._id } : {}),
    ...(selectedCtx.field?._id ? { fieldId: selectedCtx.field._id } : {}),
    ...(reportType === 'comprehensive' ? { sections: selectedSections } : {}),
  });

  const handlePreview = async () => {
    setLoadingPreview(true);
    setError(null);
    setNotice(null);
    try {
      const res = await axios.post(`${API_URL}/reports/preview`, buildPayload(), {
        headers: authHeaders(),
        timeout: 12000,
      });
      setPreview(res.data?.data || null);
    } catch (err: unknown) {
      setError(
        axios.isAxiosError(err)
          ? err.response?.data?.message || err.message
          : 'Could not generate preview.'
      );
    } finally {
      setLoadingPreview(false);
    }
  };

  const triggerPdfDownload = async (reportId: string, filename: string) => {
    const pdfRes = await axios.get(`${API_URL}/reports/${reportId}/pdf`, {
      headers: authHeaders(),
      responseType: 'blob',
      timeout: 15000,
    });
    const url = URL.createObjectURL(new Blob([pdfRes.data], { type: 'application/pdf' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const handleGenerateAndDownload = async () => {
    setGenerating(true);
    setError(null);
    setNotice(null);
    try {
      const res = await axios.post(`${API_URL}/reports/generate`, buildPayload(), {
        headers: authHeaders(),
        timeout: 15000,
      });
      const reportId = res.data?.reportId;
      if (res.data?.data) setPreview(res.data.data);
      if (reportId) {
        await triggerPdfDownload(reportId, `agriflux-${reportType}-${reportId.slice(-6)}.pdf`);
        setNotice('Report saved and PDF downloaded.');
      }
      await loadHistory();
    } catch (err: unknown) {
      setError(
        axios.isAxiosError(err)
          ? err.response?.data?.message || err.message
          : 'Could not generate PDF report.'
      );
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="space-y-6">
      <SEO
        title="Advisory Reports — AgriFlux"
        description="Build and download evidence-backed farm advisory PDF reports."
      />

      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-gray-900 dark:text-white tracking-tight flex items-center gap-2">
            <FileText className="text-primary-600" size={24} /> Farmer Advisory Reports
          </h1>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            Generate honest, print-ready PDF reports from your persisted AgriFlux data. QA test
            records are excluded automatically.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadHistory()}
          className="px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 text-xs font-bold flex items-center gap-1.5 self-start"
        >
          <RefreshCw size={14} /> Refresh History
        </button>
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

      {/* Report Builder */}
      <div className="card space-y-4">
        <h2 className="section-header">1. Configure Your Report</h2>

        <FieldSelector onChange={setSelectedCtx} />

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {REPORT_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => setReportType(opt.value)}
              className={`p-3 rounded-xl border text-left transition-all ${
                reportType === opt.value
                  ? 'border-primary-500 bg-primary-50/60 dark:bg-primary-900/20'
                  : 'border-gray-200 dark:border-gray-700 hover:border-primary-300'
              }`}
            >
              <p className="text-xs font-bold text-gray-900 dark:text-white">{opt.label}</p>
              <p className="text-[11px] text-gray-500 mt-0.5">{opt.desc}</p>
            </button>
          ))}
        </div>

        {reportType === 'comprehensive' && (
          <div className="space-y-1.5">
            <p className="text-xs font-bold text-gray-700 dark:text-gray-200">
              Include sections:
            </p>
            <div className="flex flex-wrap gap-2">
              {ALL_SECTIONS.map((s) => (
                <label
                  key={s.id}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 text-xs cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={selectedSections.includes(s.id)}
                    onChange={() => toggleSection(s.id)}
                  />
                  {s.label}
                </label>
              ))}
            </div>
          </div>
        )}

        <div className="flex flex-wrap gap-2 pt-2">
          <button
            type="button"
            disabled={loadingPreview}
            onClick={() => void handlePreview()}
            className="px-4 py-2 rounded-xl border border-gray-200 dark:border-gray-700 text-xs font-bold flex items-center gap-1.5"
          >
            {loadingPreview ? <Loader2 size={14} className="animate-spin" /> : <Eye size={14} />}
            Preview Report
          </button>
          <button
            type="button"
            disabled={generating}
            onClick={() => void handleGenerateAndDownload()}
            className="btn-primary px-5 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 disabled:opacity-50"
          >
            {generating ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
            {generating ? 'Generating PDF…' : 'Save & Download PDF'}
          </button>
        </div>
      </div>

      {/* Preview */}
      {preview && (
        <div className="card space-y-4 border-2 border-primary-200 dark:border-primary-800">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-black text-gray-900 dark:text-white">
                {preview.title}
              </h2>
              <p className="text-[11px] text-gray-500">
                Preview generated {new Date(preview.generatedAt).toLocaleString()} •{' '}
                {preview.provenanceSummary}
              </p>
            </div>
            <span
              className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase ${
                preview.status === 'complete'
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300'
                  : 'bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300'
              }`}
            >
              {preview.status}
            </span>
          </div>

          <div className="space-y-3">
            {preview.sections.map((sec) => (
              <div
                key={sec.id}
                className="p-3 rounded-xl border border-gray-200 dark:border-gray-700 space-y-1.5 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-bold text-gray-900 dark:text-white">{sec.title}</h3>
                  <span className="text-[10px] font-semibold text-gray-500">{sec.statusNote}</span>
                </div>
                <p className="text-gray-600 dark:text-gray-300">{sec.summary}</p>
                {sec.rows.length > 0 && (
                  <div className="space-y-1 pt-1">
                    {sec.rows.map((r, i) => (
                      <div
                        key={i}
                        className="flex flex-col sm:flex-row sm:justify-between gap-0.5 py-1 border-b border-gray-100 dark:border-gray-800 last:border-0 text-[11px]"
                      >
                        <span className="font-bold text-gray-800 dark:text-gray-200">
                          {r.label}
                        </span>
                        <span className="text-gray-600 dark:text-gray-300">{r.value}</span>
                      </div>
                    ))}
                  </div>
                )}
                {sec.bullets.length > 0 && (
                  <ul className="list-disc pl-4 text-[11px] text-gray-600 dark:text-gray-300 space-y-0.5">
                    {sec.bullets.map((b, i) => (
                      <li key={i}>{b}</li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>

          {preview.sources.length > 0 && (
            <div className="flex flex-wrap gap-3 pt-2 border-t border-gray-100 dark:border-gray-800 text-[11px]">
              {preview.sources.map((s) => (
                <a
                  key={s.url}
                  href={s.url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-primary-600 font-bold hover:underline flex items-center gap-1"
                >
                  {s.title} <ExternalLink size={11} />
                </a>
              ))}
            </div>
          )}

          {preview.limitations.length > 0 && (
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 text-[11px] text-amber-800 dark:text-amber-300 space-y-1">
              <p className="font-bold flex items-center gap-1">
                <AlertCircle size={13} /> Limitations &amp; Disclaimers
              </p>
              <ul className="list-disc pl-4 space-y-0.5">
                {preview.limitations.map((l, i) => (
                  <li key={i}>{l}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* Report History */}
      <div className="card space-y-3">
        <h2 className="section-header flex items-center gap-2">
          <History size={16} className="text-primary-600" /> Saved Report History ({history.length})
        </h2>
        {history.length === 0 ? (
          <p className="text-xs text-gray-400">
            No saved reports yet. Click &ldquo;Save &amp; Download PDF&rdquo; above to archive a
            report.
          </p>
        ) : (
          <div className="space-y-2">
            {history.map((row) => (
              <div
                key={row._id}
                className="p-3 rounded-xl border border-gray-200 dark:border-gray-700 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div>
                  <p className="font-bold text-gray-900 dark:text-white">{row.title}</p>
                  <p className="text-[11px] text-gray-500">
                    {new Date(row.createdAt).toLocaleString()} •{' '}
                    {row.provenanceSummary || row.type}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    void triggerPdfDownload(row._id, `agriflux-${row.type}-${row._id.slice(-6)}.pdf`)
                  }
                  className="px-3 py-1.5 rounded-lg border border-primary-200 dark:border-primary-800 text-primary-700 dark:text-primary-300 font-bold flex items-center gap-1 self-start"
                >
                  <Download size={12} /> Download PDF
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default Reports;
