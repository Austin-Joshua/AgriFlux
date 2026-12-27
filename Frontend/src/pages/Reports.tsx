import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import axios from 'axios';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  Eye,
  FileText,
  History,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { API_URL } from '../config';
import { getFriendlyApiError } from '../utils/apiError';
import SEO from '../components/SEO';
import FieldSelector, { SelectedFieldContext } from '../components/FieldSelector';
import { getInMemoryToken } from '../lib/authToken';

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
    label: 'Comprehensive Farm Intelligence',
    desc: 'Combines farm profile, cultivation records, disease assessments, satellite NDVI, market prices, action plan, and limitations.',
  },
  {
    value: 'farm_profile',
    label: 'Farm Profile',
    desc: 'Registered farms, field areas, crops, and verification status across your account.',
  },
  {
    value: 'disease_diagnosis',
    label: 'Crop Disease Diagnosis',
    desc: 'Genuine farmer leaf scans with TNAU guidance (QA test scans excluded automatically).',
  },
  {
    value: 'satellite_observation',
    label: 'Satellite Observation',
    desc: 'Sentinel-2 L2A NDVI observations on non-QA agricultural fields.',
  },
  {
    value: 'market_price',
    label: 'Market Price Summary',
    desc: 'Verified persisted mandi prices with provider attribution and observation dates.',
  },
  {
    value: 'action_plan',
    label: 'Crop Advisory & Action Plan',
    desc: 'Dosage-free, evidence-backed next steps and system readiness notes.',
  },
];

const REPORT_LABELS: Record<string, string> = Object.fromEntries(
  REPORT_OPTIONS.map((o) => [o.value, o.label])
);

const ALL_SECTIONS = [
  { id: 'farm_profile', label: 'Farm & Field Profile' },
  { id: 'cultivation', label: 'Cultivation & Activities' },
  { id: 'disease', label: 'Disease Assessments' },
  { id: 'satellite', label: 'Satellite NDVI' },
  { id: 'market', label: 'Verified Market Prices' },
  { id: 'action_plan', label: 'Action Plan' },
  { id: 'readiness', label: 'Readiness & Limitations' },
];

const Reports: React.FC = () => {
  const { t } = useTranslation();
  // Scope is derived automatically from authenticated farmer context on the backend.
  // Users can optionally expand a field filter only when narrowing a report to one field.
  const [selectedCtx, setSelectedCtx] = useState<SelectedFieldContext>({
    farm: null,
    field: null,
    coordinates: null,
  });
  const [showOptionalScope, setShowOptionalScope] = useState(false);
  const [reportType, setReportType] = useState<ReportType>('comprehensive');
  const [selectedSections, setSelectedSections] = useState<string[]>(
    ALL_SECTIONS.map((s) => s.id)
  );
  const [preview, setPreview] = useState<PreviewReport | null>(null);
  const [history, setHistory] = useState<HistoryRow[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const authHeaders = () => ({
    Authorization: `Bearer ${getInMemoryToken() || ''}`,
  });

  const loadHistory = useCallback(async () => {
    setLoadingHistory(true);
    try {
      const res = await axios.get(`${API_URL}/reports/history`, {
        headers: authHeaders(),
        timeout: 8000,
      });
      setHistory(Array.isArray(res.data?.data) ? res.data.data : []);
    } catch {
      // Non-fatal on initial load
    } finally {
      setLoadingHistory(false);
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
    ...(showOptionalScope && selectedCtx.farm?._id ? { farmId: selectedCtx.farm._id } : {}),
    ...(showOptionalScope && selectedCtx.field?._id ? { fieldId: selectedCtx.field._id } : {}),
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
      setError(getFriendlyApiError(err, 'Could not generate preview.'));
    } finally {
      setLoadingPreview(false);
    }
  };

  const triggerPdfDownload = async (reportId: string, filename: string) => {
    setDownloadingId(reportId);
    setError(null);
    try {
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
    } catch (err: unknown) {
      setError(getFriendlyApiError(err, 'Could not download PDF file.'));
    } finally {
      setDownloadingId(null);
    }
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
        setNotice('Report archived and PDF downloaded.');
      }
      await loadHistory();
    } catch (err: unknown) {
      setError(getFriendlyApiError(err, 'Could not generate PDF report.'));
    } finally {
      setGenerating(false);
    }
  };

  const selectedOption = REPORT_OPTIONS.find((o) => o.value === reportType) || REPORT_OPTIONS[0];
  const availableSectionCount = preview
    ? preview.sections.filter((s) => s.available).length
    : 0;

  const statusBadge = (status?: string) => {
    if (status === 'complete') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wide bg-[var(--af-emerald-soft)] text-[var(--af-text)]">
          <CheckCircle2 size={11} /> {t('reportsPage.statusComplete', 'Complete')}
        </span>
      );
    }
    if (status === 'partial') {
      return (
        <span className="af-badge-gold inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wide">
          {t('reportsPage.statusPartial', 'Partial')}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wide bg-[var(--af-card-elevated)] text-[var(--af-text-secondary)]">
        Saved
      </span>
    );
  };

  return (
    <div className="af-dash space-y-6">
      <SEO
        title="Advisory Reports — AgriFlux"
        description="Compose report-type-aware farm advisory dossiers and download verified PDFs."
      />

      {/* Compact Workspace Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="page-header flex items-center gap-2.5 leading-tight">
            <FileText size={24} style={{ color: 'var(--af-heading-secondary)' }} />
            <span>{t('reportsPage.title', 'Advisory Reports')}</span>
          </h1>
          <p className="text-sm text-[var(--af-text-secondary)] mt-1">
            {t(
              'reportsPage.subtitle',
              'Evidence-backed, print-ready PDF advisories compiled directly from your account persisted records.'
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadHistory()}
          disabled={loadingHistory}
          title={t('reportsPage.refreshHistory', 'Refresh report history')}
          aria-label={t('reportsPage.refreshHistory', 'Refresh report history')}
          className="af-btn-ghost h-9 w-9 rounded-full flex items-center justify-center disabled:opacity-50 self-start sm:self-auto"
        >
          <RefreshCw size={15} className={loadingHistory ? 'animate-spin' : ''} />
        </button>
      </div>

      {/* Inline Related Advisory Links */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--af-text-secondary)]">
        <span className="font-semibold text-[var(--af-text)]">
          {t('reportsPage.companionTools', 'Companion advisory tools:')}
        </span>
        <Link to="/disease-diagnosis" className="inline-flex items-center gap-1 af-link hover:underline">
          {t('nav.diseaseDiagnosis', 'Disease Diagnosis')} <ArrowRight size={12} />
        </Link>
        <Link to="/intelligence" className="inline-flex items-center gap-1 af-link hover:underline">
          {t('nav.intelligence', 'Predictive Intelligence')} <ArrowRight size={12} />
        </Link>
        <Link to="/knowledge" className="inline-flex items-center gap-1 af-link hover:underline">
          {t('nav.knowledge', 'Knowledge Centre')} <ArrowRight size={12} />
        </Link>
      </div>

      {error && (
        <div role="alert" className="px-4 py-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs font-semibold text-red-700 dark:text-red-300">
          {error}
        </div>
      )}
      {notice && (
        <div role="status" className="px-4 py-3 rounded-xl bg-[var(--af-sage-soft)] border border-[var(--af-primary)]/40 text-xs font-semibold text-[var(--af-text)]">
          {notice}
        </div>
      )}

      {/* Streamlined Controls Bar — No redundant Farm/Field Scope wall by default */}
      <section className="af-panel p-5 space-y-4">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-end">
          <div className="lg:col-span-8 space-y-1.5">
            <label htmlFor="af-report-type" className="block text-xs font-semibold text-[var(--af-text)]">
              {t('reportsPage.topicLabel', 'Report Topic & Template')}
            </label>
            <select
              id="af-report-type"
              value={reportType}
              onChange={(e) => setReportType(e.target.value as ReportType)}
              className="af-input w-full h-10 px-3.5 text-sm font-medium"
            >
              {REPORT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {t(`reportsPage.types.${opt.value}.label`, opt.label)}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-4 flex flex-wrap sm:flex-nowrap gap-2.5">
            <button
              type="button"
              disabled={loadingPreview}
              onClick={() => void handlePreview()}
              className="af-btn-ghost h-10 px-4 flex-1 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 whitespace-nowrap"
            >
              {loadingPreview ? <Loader2 size={14} className="animate-spin" /> : <Eye size={15} />}
              {t('reportsPage.previewBtn', 'Preview')}
            </button>
            <button
              type="button"
              disabled={generating}
              onClick={() => void handleGenerateAndDownload()}
              className="af-btn-primary h-10 px-5 flex-1 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 whitespace-nowrap"
            >
              {generating ? <Loader2 size={14} className="animate-spin" /> : <Download size={15} />}
              {generating
                ? t('reportsPage.saving', 'Saving…')
                : t('reportsPage.exportPdf', 'Export PDF')}
            </button>
          </div>
        </div>

        <p className="text-xs text-[var(--af-text-secondary)]">
          {t(`reportsPage.types.${selectedOption.value}.desc`, selectedOption.desc)}
        </p>

        {/* Contextual Controls: Comprehensive Section Toggles & Optional Field Narrowing */}
        <div className="pt-3 border-t border-[var(--af-border)] flex flex-col gap-3">
          {reportType === 'comprehensive' && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <span className="text-xs font-semibold text-[var(--af-text)]">
                {t('reportsPage.includedSections', 'Included sections:')}
              </span>
              {ALL_SECTIONS.map((s) => (
                <label
                  key={s.id}
                  className="inline-flex items-center gap-1.5 text-xs text-[var(--af-text-secondary)] cursor-pointer select-none hover:text-[var(--af-text)]"
                >
                  <input
                    type="checkbox"
                    checked={selectedSections.includes(s.id)}
                    onChange={() => toggleSection(s.id)}
                    className="accent-[var(--af-primary)] rounded"
                  />
                  {t(`reportsPage.sections.${s.id}`, s.label)}
                </label>
              ))}
            </div>
          )}

          <div>
            <button
              type="button"
              onClick={() => setShowOptionalScope((v) => !v)}
              aria-expanded={showOptionalScope}
              className="text-xs font-semibold af-link hover:underline inline-flex items-center gap-1"
            >
              {showOptionalScope ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              {showOptionalScope
                ? t('reportsPage.hideScope', 'Hide single-field filter (currently optional)')
                : t(
                    'reportsPage.showScope',
                    'Filter to a single farm or field (optional — defaults to all your records)'
                  )}
            </button>
            {showOptionalScope && (
              <div className="mt-2.5 max-w-xl space-y-1">
                <FieldSelector onChange={setSelectedCtx} />
                <p className="text-[11px] text-[var(--af-text-muted)]">
                  Leave unset to cover every farm and field linked to your authenticated account.
                </p>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Editorial Document Preview */}
      <section className="af-panel-editorial overflow-hidden">
        <div className="h-1.5 w-full" style={{ backgroundColor: 'var(--af-primary)' }} aria-hidden="true" />

        {preview ? (
          <article className="p-6 sm:p-8 space-y-7 max-w-5xl">
            <header className="pb-5 border-b border-[var(--af-border-strong)] flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div className="space-y-1.5">
                <p className="text-[10px] font-bold uppercase tracking-[0.14em]" style={{ color: 'var(--af-primary)' }}>
                  AgriFlux Advisory Dossier · {REPORT_LABELS[preview.reportType] || preview.reportType}
                </p>
                <h2 className="af-display text-xl sm:text-2xl font-bold text-[var(--af-text)] leading-tight">
                  {preview.title}
                </h2>
                <p className="text-xs text-[var(--af-text-secondary)]">
                  {preview.provenanceSummary}
                </p>
                <p className="text-[11px] font-mono text-[var(--af-text-muted)]">
                  Generated {new Date(preview.generatedAt).toLocaleString()}
                </p>
              </div>
              <div className="shrink-0">{statusBadge(preview.status)}</div>
            </header>

            {/* Executive Summary Metrics Strip */}
            <div className="grid grid-cols-3 gap-3">
              <div className="p-3.5 rounded-xl bg-[var(--af-card-botanical)] border border-[var(--af-border)]">
                <p className="text-[10px] uppercase tracking-wider text-[var(--af-text-muted)]">Sections Covered</p>
                <p className="af-display text-xl font-bold text-[var(--af-text)] af-mono mt-0.5">
                  {availableSectionCount} / {preview.sections.length}
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-[var(--af-card-botanical)] border border-[var(--af-border)]">
                <p className="text-[10px] uppercase tracking-wider text-[var(--af-text-muted)]">Cited Sources</p>
                <p className="af-display text-xl font-bold text-[var(--af-text)] af-mono mt-0.5">
                  {preview.sources.length}
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-[var(--af-card-botanical)] border border-[var(--af-border)]">
                <p className="text-[10px] uppercase tracking-wider text-[var(--af-text-muted)]">Disclaimers</p>
                <p className="af-display text-xl font-bold text-[var(--af-text)] af-mono mt-0.5">
                  {preview.limitations.length}
                </p>
              </div>
            </div>

            {/* Structured Report-Type-Aware Sections */}
            <div className="space-y-6">
              {preview.sections.map((sec, idx) => (
                <section
                  key={sec.id}
                  className="space-y-2.5 pb-6 border-b border-[var(--af-border)] last:border-b-0 last:pb-0"
                >
                  <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1">
                    <h3 className="af-display text-base font-bold text-[var(--af-text)]">
                      {idx + 1}. {sec.title}
                    </h3>
                    <span
                      className={`text-[10px] font-mono uppercase tracking-wide ${
                        sec.available ? 'text-[var(--af-teal)]' : 'text-[var(--af-text-muted)]'
                      }`}
                    >
                      {sec.statusNote}
                    </span>
                  </div>

                  <p className="text-sm text-[var(--af-text-secondary)] leading-relaxed">
                    {sec.summary}
                  </p>

                  {sec.rows.length > 0 && (
                    <div className="overflow-x-auto rounded-xl border border-[var(--af-border)] bg-[var(--af-card-botanical)]">
                      <table className="w-full text-xs border-collapse">
                        <tbody className="divide-y divide-[var(--af-border)]">
                          {sec.rows.map((r, i) => (
                            <tr key={i} className={i % 2 === 1 ? 'bg-[var(--af-card-elevated)]/60' : ''}>
                              <th scope="row" className="py-2.5 px-3.5 text-left font-semibold text-[var(--af-text)] w-2/5 sm:w-1/3 align-top">
                                {r.label}
                              </th>
                              <td className="py-2.5 px-3.5 text-[var(--af-text-secondary)] align-top font-mono text-[11px]">
                                {r.value}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {sec.bullets.length > 0 && (
                    <ul className="list-disc pl-5 text-sm text-[var(--af-text)] space-y-1.5 leading-relaxed">
                      {sec.bullets.map((b, i) => (
                        <li key={i}>{b}</li>
                      ))}
                    </ul>
                  )}
                </section>
              ))}
            </div>

            {preview.sources.length > 0 && (
              <footer className="pt-4 border-t border-[var(--af-border)] space-y-2">
                <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--af-text-muted)]">
                  Verified Reference Sources
                </p>
                <div className="flex flex-wrap gap-x-5 gap-y-1.5 text-xs">
                  {preview.sources.map((s) => (
                    <a
                      key={s.url}
                      href={s.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold af-link hover:underline"
                    >
                      {s.title} <ExternalLink size={11} />
                    </a>
                  ))}
                </div>
              </footer>
            )}

            {preview.limitations.length > 0 && (
              <div className="p-4 rounded-xl bg-[var(--af-copper-soft)] border border-[var(--af-copper)]/35 text-xs text-[var(--af-text)] space-y-1.5">
                <p className="font-semibold flex items-center gap-1.5" style={{ color: 'var(--af-copper)' }}>
                  <AlertCircle size={15} /> Limitations &amp; Data Transparency
                </p>
                <ul className="list-disc pl-5 space-y-0.5 text-[var(--af-text-secondary)]">
                  {preview.limitations.map((l, i) => (
                    <li key={i}>{l}</li>
                  ))}
                </ul>
              </div>
            )}
          </article>
        ) : (
          <div className="px-6 py-12 text-center space-y-2">
            <FileText size={28} className="mx-auto text-[var(--af-text-muted)] opacity-70" />
            <p className="af-display text-base font-bold text-[var(--af-text)]">
              {t('reportsPage.readyTitle', 'Ready to compose your dossier')}
            </p>
            <p className="text-xs text-[var(--af-text-secondary)] max-w-md mx-auto">
              {t(
                'reportsPage.readyDesc',
                'Choose a report topic above and click Preview to review every section, or Export PDF to archive and download it.'
              )}
            </p>
          </div>
        )}
      </section>

      {/* Saved Report History Table */}
      <section className="af-panel overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[var(--af-border)] flex items-center justify-between gap-2">
          <h2 className="section-header text-base text-[var(--af-heading-primary)] flex items-center gap-2">
            <History size={17} style={{ color: 'var(--af-gold)' }} />
            <span>{t('reportsPage.historyTitle', 'Saved Report History')}</span>
          </h2>
          <span className="text-xs af-mono text-[var(--af-text-muted)]">
            {t('reportsPage.archivedCount', '{{count}} archived', { count: history.length })}
          </span>
        </div>

        {history.length === 0 ? (
          <div className="px-5 py-10 text-center text-xs text-[var(--af-text-secondary)]">
            {t(
              'reportsPage.emptyHistory',
              'No archived reports yet. Use Export PDF above to save and download your first report.'
            )}
          </div>
        ) : (
          <div className="overflow-x-auto af-scrollbar">
            <table className="w-full text-xs border-collapse min-w-[640px]">
              <thead>
                <tr className="bg-[var(--af-card-elevated)] text-left text-[10px] font-bold uppercase tracking-wider text-[var(--af-text-muted)] border-b border-[var(--af-border)]">
                  <th className="py-2.5 px-5">{t('reportsPage.colName', 'Report Name')}</th>
                  <th className="py-2.5 px-3">{t('reportsPage.colType', 'Type')}</th>
                  <th className="py-2.5 px-3">{t('reportsPage.colGenerated', 'Generated')}</th>
                  <th className="py-2.5 px-3">{t('reportsPage.colStatus', 'Status')}</th>
                  <th className="py-2.5 px-5 text-right">{t('reportsPage.colAction', 'Action')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--af-border)]">
                {history.map((row) => (
                  <tr key={row._id} className="hover:bg-[var(--af-card-interactive)]/50 transition-colors">
                    <td className="py-3 px-5">
                      <p className="font-semibold text-[var(--af-text)]">{row.title}</p>
                      {row.provenanceSummary && (
                        <p className="text-[11px] text-[var(--af-text-muted)] truncate max-w-xs">
                          {row.provenanceSummary}
                        </p>
                      )}
                    </td>
                    <td className="py-3 px-3 text-[var(--af-text-secondary)] whitespace-nowrap">
                      {REPORT_LABELS[row.type] || row.type}
                    </td>
                    <td className="py-3 px-3 font-mono text-[11px] text-[var(--af-text-secondary)] whitespace-nowrap">
                      {new Date(row.createdAt).toLocaleString()}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">{statusBadge(row.status)}</td>
                    <td className="py-3 px-5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        disabled={downloadingId === row._id}
                        onClick={() =>
                          void triggerPdfDownload(
                            row._id,
                            `agriflux-${row.type}-${row._id.slice(-6)}.pdf`
                          )
                        }
                        className="af-btn-ghost inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-semibold disabled:opacity-50"
                      >
                        {downloadingId === row._id ? (
                          <Loader2 size={12} className="animate-spin" />
                        ) : (
                          <Download size={13} />
                        )}
                        {t('reportsPage.downloadPdf', 'Download PDF')}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};

export default Reports;
