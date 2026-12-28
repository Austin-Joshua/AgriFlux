import React, { useState, useEffect, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import {
  Calendar,
  AlertTriangle,
  Send,
  Loader,
  ShieldCheck,
  CheckCircle2,
  RotateCw,
  UserCheck,
  Zap,
  Target,
  Sprout,
  FlaskConical,
  ArrowRight,
  ClipboardCheck,
  Flag,
} from 'lucide-react';
import axios from 'axios';
import { API_URL } from '../config';
import { toast } from 'react-toastify';

interface FieldReviewItem {
  _id?: string;
  recommendationId: string;
  fieldId: string;
  fieldName: string;
  cropType: string;
  cropStage: string;
  action: string;
  actionLabel: string;
  urgency: 'critical' | 'high' | 'medium' | 'low';
  explanation: string;
  ruleVersion?: string;
  decisionRules?: string[];
  supportingObservations?: {
    soilMoisture?: { value: number; unit: string; provenance?: string };
    soilPh?: { value: number; unit: string };
    ambientTemp?: { value: number; unit: string };
    forecastRainMm?: { value: number; unit: string };
  };
  farmerAction?: {
    actionTaken: string;
    notes?: string;
    recordedAt?: string;
    actorName?: string;
  };
  agronomistReview?: {
    status: 'endorsed' | 'revision_requested' | 'inspection_required';
    notes: string;
    reviewerName: string;
    reviewedAt: string;
  };
  createdAt: string;
}

interface Consultation {
  _id: string;
  userId?:
    | {
        name?: string;
        email?: string;
        farmName?: string;
        location?: string;
      }
    | string;
  expertId: string;
  expertName: string;
  specialization: string;
  date: string;
  time: string;
  query: string;
  status: 'pending' | 'confirmed' | 'cancelled';
}

interface SoilReportRow {
  farm: string;
  farmer: string;
  pH: number;
  N: 'Low' | 'Adequate' | 'High';
  P: 'Low' | 'Adequate' | 'High';
  K: 'Low' | 'Adequate' | 'High';
  salinity: number;
  status: 'Healthy' | 'Review' | 'Action Required';
  date: string;
}

const AgronomistDashboard: React.FC = () => {
  const { t } = useTranslation();
  const { user, token } = useAuth();
  const isDemo = Boolean(user?.isDemo);
  const demoReadOnlyReason = t(
    'demo.writeDisabledReason',
    'Disabled in demo mode: demo accounts cannot modify real consultation or review records.'
  );
  const { isDark } = useTheme();
  const [searchParams, setSearchParams] = useSearchParams();

  const tabParam = searchParams.get('tab');
  const resolveTab = (
    raw: string | null
  ): 'overview' | 'soilAdvisory' | 'fieldVisits' | 'fieldDecisions' => {
    if (raw === 'consultations' || raw === 'fieldVisits') return 'fieldVisits';
    if (raw === 'fieldDecisions') return 'fieldDecisions';
    if (raw === 'soilReports' || raw === 'advisory') return 'soilAdvisory';
    return 'overview';
  };

  const [activeTab, setActiveTab] = useState<
    'overview' | 'soilAdvisory' | 'fieldVisits' | 'fieldDecisions'
  >(() => resolveTab(tabParam));

  useEffect(() => {
    setActiveTab(resolveTab(tabParam));
  }, [tabParam]);

  const navigateTab = (
    tab: 'overview' | 'soilAdvisory' | 'fieldVisits' | 'fieldDecisions'
  ) => {
    setActiveTab(tab);
    setSearchParams(
      tab === 'overview'
        ? {}
        : tab === 'fieldVisits'
          ? { tab: 'consultations' }
          : tab === 'fieldDecisions'
            ? { tab: 'fieldDecisions' }
            : { tab: 'soilReports' }
    );
  };

  const [advisoryAudience, setAdvisoryAudience] = useState('all');
  const [advisoryText, setAdvisoryText] = useState('');
  const [sentAdvisories, setSentAdvisories] = useState<
    { to: string; msg: string; time: string }[]
  >([]);
  const [consultations, setConsultations] = useState<Consultation[]>([]);
  const [loadingConsultations, setLoadingConsultations] = useState(false);
  const [consultationsError, setConsultationsError] = useState<string | null>(null);

  const [reviews, setReviews] = useState<FieldReviewItem[]>([]);
  const [loadingReviews, setLoadingReviews] = useState(false);
  const [reviewsError, setReviewsError] = useState<string | null>(null);
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [selectedReviewId, setSelectedReviewId] = useState<string | null>(null);
  const [submittingReview, setSubmittingReview] = useState<string | null>(null);

  const fetchReviews = useCallback(async () => {
    setLoadingReviews(true);
    setReviewsError(null);
    try {
      const res = await axios.get(`${API_URL}/field-intelligence/reviews`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.data?.success && Array.isArray(res.data.data)) {
        setReviews(res.data.data);
        const firstPending = res.data.data.find((r: FieldReviewItem) => !r.agronomistReview);
        setSelectedReviewId((prev) => prev || firstPending?.recommendationId || null);
      } else {
        setReviewsError(res.data?.message || t('common.error', 'Failed to load pending reviews.'));
      }
    } catch (err) {
      const msg =
        axios.isAxiosError(err) && err.response?.data?.message
          ? err.response.data.message
          : t('agronomist.reviewsLoadError', 'Could not load field decision reviews from the server.');
      setReviewsError(msg);
    } finally {
      setLoadingReviews(false);
    }
  }, [token, t]);

  useEffect(() => {
    if (user) {
      fetchReviews();
    }
  }, [user, fetchReviews]);

  const handleReviewDecision = async (
    recommendationId: string,
    status: 'endorsed' | 'revision_requested' | 'inspection_required'
  ) => {
    setSubmittingReview(recommendationId);
    try {
      const notes = reviewNotes[recommendationId] || `Agronomist status: ${status}`;
      const res = await axios.post(
        `${API_URL}/field-intelligence/review`,
        { recommendationId, status, notes },
        { headers: token ? { Authorization: `Bearer ${token}` } : {} }
      );
      if (res.data?.success) {
        toast.success(
          status === 'endorsed'
            ? t('agronomist.endorseDecision', 'Decision endorsed')
            : status === 'revision_requested'
              ? t('agronomist.requestRevision', 'Revision requested')
              : t('agronomist.inspectionRequired', 'Field inspection flagged')
        );
        fetchReviews();
      }
    } catch {
      toast.error(t('common.error', 'Failed to submit review.'));
    } finally {
      setSubmittingReview(null);
    }
  };

  const fetchConsultations = useCallback(async () => {
    if (!user) {
      setConsultations([]);
      return;
    }
    setLoadingConsultations(true);
    setConsultationsError(null);
    try {
      const res = await axios.get(`${API_URL}/consultations/all`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.data?.success && Array.isArray(res.data.data)) {
        setConsultations(res.data.data);
      } else {
        setConsultationsError(
          res.data?.message || t('agronomist.consultationsLoadError', 'Could not load consultations.')
        );
      }
    } catch (err) {
      const msg =
        axios.isAxiosError(err) && err.response?.data?.message
          ? err.response.data.message
          : t('agronomist.consultationsLoadError', 'Could not load consultations from the server.');
      setConsultationsError(msg);
    } finally {
      setLoadingConsultations(false);
    }
  }, [user, token, t]);

  const handleUpdateStatus = async (id: string, newStatus: 'confirmed' | 'cancelled') => {
    if (!user) {
      toast.error(t('common.error', 'Please sign in again to update consultation status.'));
      return;
    }
    try {
      const res = await axios.patch(
        `${API_URL}/consultations/${id}/status`,
        { status: newStatus },
        { headers: token ? { Authorization: `Bearer ${token}` } : {} }
      );
      if (!res.data?.success) {
        throw new Error(res.data?.message || 'Server did not confirm the status update.');
      }
      setConsultations((prev) => prev.map((c) => (c._id === id ? { ...c, status: newStatus } : c)));
      toast.success(
        newStatus === 'confirmed'
          ? t('agronomist.statusConfirmed', 'Confirmed')
          : t('agronomist.statusCancelled', 'Cancelled')
      );
    } catch (err) {
      const msg =
        axios.isAxiosError(err) && err.response?.data?.message
          ? err.response.data.message
          : err instanceof Error
            ? err.message
            : t('common.error', 'Failed to update consultation status.');
      toast.error(msg);
    }
  };

  useEffect(() => {
    if (user) {
      fetchConsultations();
    }
  }, [user, fetchConsultations]);

  const realSoilRows: SoilReportRow[] = reviews
    .filter((r) => typeof r.supportingObservations?.soilPh?.value === 'number')
    .map((r) => {
      const phVal = r.supportingObservations?.soilPh?.value as number;
      const status: SoilReportRow['status'] =
        phVal < 5.5 || phVal > 8.5
          ? 'Action Required'
          : phVal < 6.0 || phVal > 8.0
            ? 'Review'
            : 'Healthy';
      return {
        farm: r.fieldName,
        farmer: r.farmerAction?.actorName || t('agronomist.farmerLabel', 'Farmer'),
        pH: phVal,
        N: 'Adequate',
        P: 'Adequate',
        K: 'Adequate',
        salinity: 0,
        status,
        date: new Date(r.createdAt).toLocaleDateString(),
      };
    });

  const monitoredFieldIds = new Set(reviews.map((r) => r.fieldId).filter(Boolean));
  const caseData = [
    {
      name: t('agronomist.statusConfirmed', 'Confirmed'),
      value: consultations.filter((c) => c.status === 'confirmed').length,
      color: '#2ea06b',
    },
    {
      name: t('common.pending', 'Pending'),
      value: consultations.filter((c) => c.status === 'pending').length,
      color: '#e9a93b',
    },
    {
      name: t('agronomist.statusCancelled', 'Cancelled'),
      value: consultations.filter((c) => c.status === 'cancelled').length,
      color: '#ef4444',
    },
  ];
  const hasCaseData = caseData.some((c) => c.value > 0);
  const soilMeasuredCount = realSoilRows.length;

  const translateSoilStatus = (status: SoilReportRow['status']) =>
    status === 'Healthy'
      ? t('agronomist.soilHealthy', 'Healthy')
      : status === 'Review'
        ? t('agronomist.soilReview', 'Review')
        : t('agronomist.soilActionRequired', 'Action Required');

  const sendAdvisory = () => {
    if (!advisoryText.trim()) return;
    // No backend advisory broadcast endpoint exists yet — never show fake broadcast success.
    void setSentAdvisories;
    void advisoryAudience;
    toast.error(
      t(
        'agronomist.broadcastUnavailable',
        'Advisory broadcast is not yet connected to a server delivery service.'
      )
    );
  };

  const prefillAdvisoryFromSoil = (row: SoilReportRow) => {
    setAdvisoryText(
      t('agronomist.advisoryPrefill', {
        defaultValue:
          'Field observation for {{farm}}: measured soil pH {{pH}}. Recommended corrective action: ',
        farm: row.farm,
        pH: row.pH,
      })
    );
    setAdvisoryAudience(row.status === 'Action Required' ? 'highRisk' : 'all');
  };

  const pendingConsultationsCount = consultations.filter((c) => c.status === 'pending').length;
  const pendingReviews = reviews.filter((r) => !r.agronomistReview);
  const pendingReviewsCount = pendingReviews.length;
  const activeReview =
    reviews.find((r) => r.recommendationId === selectedReviewId && !r.agronomistReview) ||
    pendingReviews[0] ||
    null;

  const hour = new Date().getHours();
  const greetingKey = hour < 12 ? 'goodmorning' : hour < 17 ? 'goodafternoon' : 'goodevening';
  const greetingFallback =
    hour < 12 ? 'Good Morning' : hour < 17 ? 'Good Afternoon' : 'Good Evening';

  const chartAxisColor = isDark ? 'rgba(241,236,227,0.65)' : 'rgba(30,41,59,0.72)';
  const chartGridColor = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.08)';
  const tooltipStyle = {
    backgroundColor: isDark ? '#1a2234' : '#f8f4ec',
    border: `1px solid ${isDark ? 'rgba(233,198,110,0.28)' : 'rgba(15,23,42,0.14)'}`,
    borderRadius: '12px',
    fontSize: '12px',
    color: isDark ? '#f1ece3' : '#1e293b',
  };

  return (
    <div className="af-dash space-y-4">
      {/* Compact Contextual Header — No Active Duty / ICAR-TNAU badges & no in-page tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="min-w-0">
          {activeTab === 'overview' && (
            <>
              <h1 className="page-header truncate">
                {t(`dashboard.${greetingKey}`, greetingFallback)},{' '}
                <span className="text-[var(--af-accent)]">
                  {user?.name?.split(' ')[0] ||
                    user?.name ||
                    t('agronomist.specialist', 'Specialist')}
                </span>
              </h1>
              <p className="text-xs sm:text-sm text-[var(--af-text-muted)] mt-0.5">
                {t(
                  'agronomist.cropDiagnosticsSubtitle',
                  'Crop diagnostics, consultation triage, and field decision reviews'
                )}
              </p>
            </>
          )}

          {activeTab === 'fieldDecisions' && (
            <>
              <h1 className="page-header flex items-center gap-2">
                <Target size={20} className="text-[var(--af-accent)] shrink-0" />
                <span>{t('nav.decisionReviews', 'Decision Reviews')}</span>
              </h1>
              <p className="text-xs sm:text-sm text-[var(--af-text-muted)] mt-0.5">
                {t(
                  'agronomist.decisionReviewsSubtitle',
                  'Agronomic verification, prescription endorsement, and immutable audit gates'
                )}
              </p>
            </>
          )}

          {activeTab === 'fieldVisits' && (
            <>
              <h1 className="page-header flex items-center gap-2">
                <Calendar size={20} className="text-[var(--af-accent)] shrink-0" />
                <span>{t('nav.consultationTriage', 'Consultation & Triage')}</span>
              </h1>
              <p className="text-xs sm:text-sm text-[var(--af-text-muted)] mt-0.5">
                {t(
                  'agronomist.consultationsSubtitle',
                  'Diagnostic appointment triage, schedule management, and expert video queue'
                )}
              </p>
            </>
          )}

          {activeTab === 'soilAdvisory' && (
            <>
              <h1 className="page-header flex items-center gap-2">
                <FlaskConical size={20} className="text-[var(--af-accent)] shrink-0" />
                <span>
                  {t(
                    'agronomist.soilAndAdvisoryTitle',
                    'Soil Diagnostics & Regional Advisory'
                  )}
                </span>
              </h1>
              <p className="text-xs sm:text-sm text-[var(--af-text-muted)] mt-0.5">
                {t(
                  'agronomist.soilAndAdvisorySubtitle',
                  'Soil chemistry evaluation linked directly to regional farmer advisories'
                )}
              </p>
            </>
          )}
        </div>

        {/* Refresh button only on actionable queues */}
        {activeTab === 'fieldDecisions' && (
          <button
            type="button"
            onClick={fetchReviews}
            disabled={loadingReviews}
            className="af-btn-ghost inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold shrink-0 self-start sm:self-auto"
          >
            <RotateCw size={14} className={loadingReviews ? 'animate-spin' : ''} />
            <span>{t('agronomist.refreshQueue', 'Refresh Queue')}</span>
          </button>
        )}
        {activeTab === 'fieldVisits' && (
          <button
            type="button"
            onClick={fetchConsultations}
            disabled={loadingConsultations}
            className="af-btn-ghost inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold shrink-0 self-start sm:self-auto"
          >
            <RotateCw size={14} className={loadingConsultations ? 'animate-spin' : ''} />
            <span>{t('common.refresh', 'Refresh')}</span>
          </button>
        )}
      </div>

      {/* OVERVIEW — 4 Compact Jewel KPI Cards + Split Visits / Alerts / Case Status */}
      {activeTab === 'overview' && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <button
              type="button"
              onClick={() => navigateTab('overview')}
              className="af-jewel-forest p-3.5 text-left transition-transform hover:-translate-y-0.5"
            >
              <div className="flex items-center justify-between mb-1.5">
                <Sprout size={17} className="opacity-90" />
                <span className="text-[10px] font-semibold opacity-80">
                  {t('agronomist.fromReviews', 'Assigned queue')}
                </span>
              </div>
              <p className="text-[11px] font-semibold opacity-80 truncate">
                {t('agronomist.farmsMonitored', 'Fields in Review')}
              </p>
              <p className="text-xl font-bold af-display af-mono mt-0.5">
                {monitoredFieldIds.size}{' '}
                <span className="text-xs font-medium opacity-80">
                  {t('agronomist.parcels', 'Fields')}
                </span>
              </p>
            </button>

            <button
              type="button"
              onClick={() => navigateTab('fieldVisits')}
              className="af-jewel-blue p-3.5 text-left transition-transform hover:-translate-y-0.5"
            >
              <div className="flex items-center justify-between mb-1.5">
                <Calendar size={17} className="opacity-90" />
                <span className="text-[10px] font-semibold opacity-80">
                  {t('agronomist.triageActive', 'Triage Active')}
                </span>
              </div>
              <p className="text-[11px] font-semibold opacity-80 truncate">
                {t('nav.consultationTriage', 'Consultation & Triage')}
              </p>
              <p className="text-xl font-bold af-display af-mono mt-0.5">
                {pendingConsultationsCount}{' '}
                <span className="text-xs font-medium opacity-80">
                  {t('common.pending', 'Pending')}
                </span>
              </p>
            </button>

            <button
              type="button"
              onClick={() => navigateTab('fieldDecisions')}
              className="af-jewel-plum p-3.5 text-left transition-transform hover:-translate-y-0.5"
            >
              <div className="flex items-center justify-between mb-1.5">
                <Target size={17} className="opacity-90" />
                <span className="text-[10px] font-semibold opacity-80">
                  {t('agronomist.decisionCountLabel', 'Priority Reviews')}
                </span>
              </div>
              <p className="text-[11px] font-semibold opacity-80 truncate">
                {t('nav.decisionReviews', 'Decision Reviews')}
              </p>
              <p className="text-xl font-bold af-display af-mono mt-0.5">
                {pendingReviewsCount}{' '}
                <span className="text-xs font-medium opacity-80">
                  {t('agronomist.awaiting', 'Awaiting')}
                </span>
              </p>
            </button>

            <button
              type="button"
              onClick={() => navigateTab('soilAdvisory')}
              className="af-jewel-burgundy p-3.5 text-left transition-transform hover:-translate-y-0.5"
            >
              <div className="flex items-center justify-between mb-1.5">
                <FlaskConical size={17} className="opacity-90" />
                <span className="text-[10px] font-semibold opacity-80">
                  {t('agronomist.observedPh', 'pH Observations')}
                </span>
              </div>
              <p className="text-[11px] font-semibold opacity-80 truncate">
                {t('nav.soilAndAdvisory', 'Soil & Regional Advisory')}
              </p>
              <p className="text-xl font-bold af-display af-mono mt-0.5">
                {soilMeasuredCount > 0 ? soilMeasuredCount : '—'}{' '}
                <span className="text-xs font-medium opacity-80">
                  {t('agronomist.reportsShort', 'Reports')}
                </span>
              </p>
            </button>
          </div>

          {/* Split Row: Consultation Trend | Active Disease Alerts | Case Status */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-stretch">
            {/* Left: Weekly Consultation Activity */}
            <div className="lg:col-span-5 af-panel p-4 flex flex-col">
              <div className="flex items-center justify-between mb-2">
                <h2 className="text-sm font-bold text-[var(--af-text)] af-display">
                  {t('agronomist.fieldVisitsTrend', 'Scheduled Consultations')}
                </h2>
                <span className="text-[11px] font-mono text-[var(--af-text-muted)]">
                  {consultations.length}
                </span>
              </div>
              {consultations.length === 0 ? (
                <div className="flex-1 min-h-[195px] flex flex-col items-center justify-center text-center px-4">
                  <Calendar size={26} className="text-[var(--af-text-muted)] opacity-60 mb-2" />
                  <p className="text-xs text-[var(--af-text-muted)]">
                    {t(
                      'agronomist.noVisitsRecorded',
                      'No consultation visits recorded yet. Real scheduled bookings will appear here.'
                    )}
                  </p>
                </div>
              ) : (
                <div
                  className="flex-1 min-h-[195px]"
                  role="img"
                  aria-label={t('agronomist.fieldVisitsTrend', 'Scheduled Consultations')}
                >
                  <ResponsiveContainer width="100%" height={195}>
                    <AreaChart
                      data={Object.entries(
                        consultations.reduce<Record<string, number>>((acc, c) => {
                          acc[c.date] = (acc[c.date] || 0) + 1;
                          return acc;
                        }, {})
                      )
                        .sort(([a], [b]) => a.localeCompare(b))
                        .map(([date, visits]) => ({ date, visits }))}
                      margin={{ top: 8, right: 8, left: -18, bottom: 0 }}
                    >
                      <defs>
                        <linearGradient id="agVisitsGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.34} />
                          <stop offset="95%" stopColor="#3b82f6" stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke={chartGridColor} />
                      <XAxis
                        dataKey="date"
                        tick={{ fontSize: 10, fill: chartAxisColor }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        allowDecimals={false}
                        tick={{ fontSize: 11, fill: chartAxisColor }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        contentStyle={tooltipStyle}
                        formatter={(val: number) => [
                          val,
                          t('agronomist.visitsShort', 'Consultations'),
                        ]}
                      />
                      <Area
                        type="monotone"
                        dataKey="visits"
                        stroke="#3b82f6"
                        fill="url(#agVisitsGrad)"
                        strokeWidth={2.2}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            {/* Middle: Active Disease Alerts */}
            <div className="lg:col-span-4 af-panel p-4 flex flex-col">
              <div className="flex items-center justify-between mb-2.5">
                <h2 className="text-sm font-bold text-[var(--af-text)] af-display flex items-center gap-1.5">
                  <AlertTriangle size={14} className="text-rose-500 shrink-0" />
                  <span>{t('agronomist.activeAlerts', 'Active Disease Alerts')}</span>
                </h2>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100/90 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200">
                  0
                </span>
              </div>
              <div className="flex-1 flex flex-col items-center justify-center text-center py-6 px-3">
                <ShieldCheck size={24} className="text-[var(--af-text-muted)] opacity-60 mb-2" />
                <p className="text-xs text-[var(--af-text-muted)] leading-relaxed">
                  {t(
                    'agronomist.noDiseaseFeed',
                    'No regional outbreak feed is connected yet. Verified disease alerts will appear here once shared by assigned farms.'
                  )}
                </p>
              </div>
            </div>

            {/* Right: Case Status Donut */}
            <div className="lg:col-span-3 af-panel p-4 flex flex-col">
              <h2 className="text-sm font-bold text-[var(--af-text)] af-display mb-1">
                {t('agronomist.caseStatus', 'Case Status')}
              </h2>
              {!hasCaseData ? (
                <div className="flex-1 flex items-center justify-center text-center py-6">
                  <p className="text-xs text-[var(--af-text-muted)]">
                    {t('agronomist.noConsultationsYet', 'No consultations requested yet.')}
                  </p>
                </div>
              ) : (
                <>
                  <div className="flex justify-center my-auto" aria-hidden="true">
                    <PieChart width={148} height={148} accessibilityLayer={false} tabIndex={-1}>
                      <Pie
                        rootTabIndex={-1}
                        data={caseData.filter((c) => c.value > 0)}
                        cx={74}
                        cy={74}
                        innerRadius={42}
                        outerRadius={66}
                        dataKey="value"
                        stroke="none"
                      >
                        {caseData
                          .filter((c) => c.value > 0)
                          .map((c, i) => (
                            <Cell key={i} fill={c.color} />
                          ))}
                      </Pie>
                      <Tooltip contentStyle={tooltipStyle} />
                    </PieChart>
                  </div>
                  <div className="space-y-1.5 mt-1">
                    {caseData.map((c) => (
                      <div key={c.name} className="flex items-center justify-between text-xs">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: c.color }}
                          />
                          <span className="text-[var(--af-text-muted)] truncate">{c.name}</span>
                        </div>
                        <span className="font-bold af-mono text-[var(--af-text)]">{c.value}</span>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>
        </>
      )}

      {/* CONSULTATION & TRIAGE */}
      {activeTab === 'fieldVisits' && (
        <div className="space-y-3">
          {loadingConsultations ? (
            <div className="af-panel flex justify-center py-10">
              <Loader className="animate-spin text-[var(--af-accent)]" />
            </div>
          ) : consultationsError ? (
            <div role="alert" className="af-panel text-center py-8 space-y-3 border border-rose-500/30">
              <AlertTriangle size={24} className="mx-auto text-rose-500" />
              <p className="text-sm text-rose-600 dark:text-rose-400 font-medium">
                {consultationsError}
              </p>
              <button
                type="button"
                onClick={fetchConsultations}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--af-surface-2)] text-xs font-semibold text-[var(--af-text)]"
              >
                <RotateCw size={12} />
                <span>{t('common.retry', 'Retry')}</span>
              </button>
            </div>
          ) : consultations.length === 0 ? (
            <div className="af-panel text-center py-10">
              <Calendar size={28} className="mx-auto mb-2 text-[var(--af-text-muted)] opacity-60" />
              <p className="text-sm text-[var(--af-text-muted)]">
                {t('agronomist.noConsultationsYet', 'No consultations requested yet.')}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
              {consultations.map((v) => {
                const isUserObj = typeof v.userId === 'object' && v.userId !== null;
                const userProps = isUserObj
                  ? (v.userId as { name?: string; farmName?: string; location?: string })
                  : null;
                const farmerName = userProps?.name || t('agronomist.demoNameHint', 'Farmer');
                const farmName = userProps?.farmName || 'Green Valley Farm';
                const location = userProps?.location || 'Tamil Nadu';
                const statusLabel =
                  v.status === 'confirmed'
                    ? t('agronomist.statusConfirmed', 'Confirmed')
                    : v.status === 'cancelled'
                      ? t('agronomist.statusCancelled', 'Cancelled')
                      : t('agronomist.statusPending', 'Pending');

                return (
                  <div
                    key={v._id}
                    className="af-panel p-4 flex flex-col justify-between gap-3 border-l-4 border-l-[var(--af-accent)]"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <p className="font-bold text-sm text-[var(--af-text)] af-display">
                          {farmName}
                        </p>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider ${
                            v.status === 'confirmed'
                              ? 'bg-emerald-100/90 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-200'
                              : v.status === 'cancelled'
                                ? 'bg-rose-100/90 dark:bg-rose-950/50 text-rose-900 dark:text-rose-200'
                                : 'bg-amber-100/90 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200'
                          }`}
                        >
                          {statusLabel}
                        </span>
                      </div>
                      <p className="text-xs text-[var(--af-text-muted)]">
                        {t('agronomist.farmerLabel', 'Farmer')}:{' '}
                        <strong className="text-[var(--af-text)]">{farmerName}</strong> ·{' '}
                        {t('common.location', 'Location')}:{' '}
                        <strong className="text-[var(--af-text)]">{location}</strong>
                      </p>
                      <p className="text-xs text-[var(--af-accent)] font-medium">
                        {t('agronomist.requestedExpert', 'Requested Expert')}:{' '}
                        <strong>{v.expertName}</strong> ({v.specialization})
                      </p>
                      <div className="af-tile p-2.5 text-xs text-[var(--af-text-muted)] italic">
                        "{v.query}"
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-3 pt-2 border-t border-[var(--af-border)]">
                      <p className="text-[11px] af-mono text-[var(--af-text-muted)] flex items-center gap-1.5">
                        <Calendar size={12} /> {v.date} · {v.time}
                      </p>
                      {v.status === 'pending' && (
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={isDemo}
                            title={isDemo ? demoReadOnlyReason : undefined}
                            onClick={() => handleUpdateStatus(v._id, 'confirmed')}
                            className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 disabled:cursor-not-allowed text-white rounded-xl text-xs font-bold transition-colors"
                          >
                            {t('common.approve', 'Approve')}
                          </button>
                          <button
                            type="button"
                            disabled={isDemo}
                            title={isDemo ? demoReadOnlyReason : undefined}
                            onClick={() => handleUpdateStatus(v._id, 'cancelled')}
                            className="px-3 py-1.5 bg-rose-600 hover:bg-rose-500 disabled:opacity-45 disabled:cursor-not-allowed text-white rounded-xl text-xs font-bold transition-colors"
                          >
                            {t('common.reject', 'Reject')}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* DECISION REVIEWS — 2 Detailed Action Cards with clear CTAs + Queue */}
      {activeTab === 'fieldDecisions' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {/* Action Card 1: Endorse & Release Directive */}
            <div className="af-panel p-4 flex flex-col justify-between gap-3 border-t-2 border-t-emerald-500">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div className="w-9 h-9 rounded-xl bg-emerald-100/90 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-200 flex items-center justify-center shrink-0">
                      <ClipboardCheck size={18} />
                    </div>
                    <h2 className="text-sm sm:text-base font-bold text-[var(--af-text)] af-display">
                      {t('agronomist.actionCardEndorseTitle', 'Endorse & Release Directive')}
                    </h2>
                  </div>
                  <span className="text-[10px] font-bold af-mono px-2 py-0.5 rounded-full bg-emerald-100/90 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-200">
                    {pendingReviewsCount}
                  </span>
                </div>
                <p className="text-xs text-[var(--af-text-muted)] leading-relaxed">
                  {t(
                    'agronomist.actionCardEndorseDesc',
                    'Verify FAO-56 threshold logic, approve the current prescription, and log your agronomic endorsement to the audit trail.'
                  )}
                </p>
                {activeReview && (
                  <div className="af-tile p-2.5 text-xs space-y-1">
                    <p className="font-bold text-[var(--af-text)]">
                      {activeReview.fieldName} · {activeReview.cropType} (
                      {activeReview.cropStage})
                    </p>
                    <p className="text-[var(--af-text-muted)] line-clamp-2">
                      {activeReview.actionLabel || activeReview.action}
                    </p>
                  </div>
                )}
              </div>
              <button
                type="button"
                disabled={isDemo || !activeReview || submittingReview === activeReview.recommendationId}
                title={isDemo ? demoReadOnlyReason : undefined}
                onClick={() =>
                  activeReview && handleReviewDecision(activeReview.recommendationId, 'endorsed')
                }
                className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors"
              >
                <CheckCircle2 size={14} />
                <span>{t('agronomist.endorseDecision', 'Endorse Decision')}</span>
              </button>
            </div>

            {/* Action Card 2: Request Revision or Field Inspection */}
            <div className="af-panel p-4 flex flex-col justify-between gap-3 border-t-2 border-t-amber-500">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div className="w-9 h-9 rounded-xl bg-amber-100/90 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200 flex items-center justify-center shrink-0">
                      <Flag size={18} />
                    </div>
                    <h2 className="text-sm sm:text-base font-bold text-[var(--af-text)] af-display">
                      {t(
                        'agronomist.actionCardInspectTitle',
                        'Request Revision or Inspection'
                      )}
                    </h2>
                  </div>
                </div>
                <p className="text-xs text-[var(--af-text-muted)] leading-relaxed">
                  {t(
                    'agronomist.actionCardInspectDesc',
                    'Flag discrepancies in soil telemetry, sensor drift, or crop symptoms so the farmer receives updated guidance or an on-site visit.'
                  )}
                </p>
                <input
                  type="text"
                  aria-label={t('agronomist.diagnosticNotesLabel', 'Diagnostic directive or field validation notes')}
                  disabled={!activeReview}
                  value={activeReview ? reviewNotes[activeReview.recommendationId] || '' : ''}
                  onChange={(e) =>
                    activeReview &&
                    setReviewNotes((prev) => ({
                      ...prev,
                      [activeReview.recommendationId]: e.target.value,
                    }))
                  }
                  placeholder={t(
                    'agronomist.diagnosticNotesPlaceholder',
                    'Diagnostic directive or field validation notes...'
                  )}
                  className="input-field text-xs py-2"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={isDemo || !activeReview || submittingReview === activeReview.recommendationId}
                  title={isDemo ? demoReadOnlyReason : undefined}
                  onClick={() =>
                    activeReview &&
                    handleReviewDecision(activeReview.recommendationId, 'revision_requested')
                  }
                  className="py-2.5 px-3 rounded-xl border border-amber-600/50 dark:border-amber-400/50 text-amber-800 dark:text-amber-200 hover:bg-amber-500/10 disabled:opacity-45 disabled:cursor-not-allowed text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
                >
                  <AlertTriangle size={13} />
                  <span>{t('agronomist.requestRevision', 'Request Revision')}</span>
                </button>
                <button
                  type="button"
                  disabled={isDemo || !activeReview || submittingReview === activeReview.recommendationId}
                  title={isDemo ? demoReadOnlyReason : undefined}
                  onClick={() =>
                    activeReview &&
                    handleReviewDecision(activeReview.recommendationId, 'inspection_required')
                  }
                  className="py-2.5 px-3 rounded-xl border border-blue-600/50 dark:border-blue-400/50 text-blue-800 dark:text-blue-200 hover:bg-blue-500/10 disabled:opacity-45 disabled:cursor-not-allowed text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
                >
                  <UserCheck size={13} />
                  <span>{t('agronomist.inspectionRequired', 'Inspection Required')}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Pending / Completed Decision Queue */}
          <div className="af-panel p-4 space-y-3">
            <h2 className="text-sm font-bold text-[var(--af-text)] af-display">
              {t('agronomist.decisionQueue', 'Pending Decision Queue')}
            </h2>
            {loadingReviews ? (
              <div className="text-center py-8">
                <Loader size={22} className="animate-spin text-[var(--af-accent)] mx-auto mb-2" />
                <p className="text-xs text-[var(--af-text-muted)]">
                  {t('agronomist.loadingReviews', 'Loading pending field reviews...')}
                </p>
              </div>
            ) : reviewsError ? (
              <div role="alert" className="text-center py-6 space-y-2.5">
                <AlertTriangle size={24} className="text-rose-500 mx-auto" />
                <p className="text-xs text-rose-600 dark:text-rose-400 font-medium">
                  {reviewsError}
                </p>
                <button
                  type="button"
                  onClick={fetchReviews}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--af-surface-2)] text-xs font-semibold text-[var(--af-text)]"
                >
                  <RotateCw size={12} />
                  <span>{t('common.retry', 'Retry')}</span>
                </button>
              </div>
            ) : reviews.length === 0 ? (
              <div className="text-center py-8">
                <ShieldCheck size={28} className="text-emerald-500 mx-auto mb-2 opacity-80" />
                <p className="text-sm font-bold text-[var(--af-text)]">
                  {t('agronomist.noPendingReviews', 'No Pending Field Decision Reviews')}
                </p>
                <p className="text-xs text-[var(--af-text-muted)] mt-1">
                  {t(
                    'agronomist.noPendingReviewsDesc',
                    'All farmer recommendations are endorsed or operating within normal agronomic thresholds.'
                  )}
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {reviews.map((rec) => {
                  const isSelected = activeReview?.recommendationId === rec.recommendationId;
                  return (
                    <div
                      key={rec.recommendationId}
                      onClick={() => !rec.agronomistReview && setSelectedReviewId(rec.recommendationId)}
                      onKeyDown={(e) => {
                        if (!rec.agronomistReview && (e.key === 'Enter' || e.key === ' ')) {
                          e.preventDefault();
                          setSelectedReviewId(rec.recommendationId);
                        }
                      }}
                      role={!rec.agronomistReview ? 'button' : undefined}
                      tabIndex={!rec.agronomistReview ? 0 : undefined}
                      className={`af-tile p-3 space-y-2 transition-colors ${
                        isSelected ? 'ring-1 ring-[var(--af-accent)]' : ''
                      } ${!rec.agronomistReview ? 'cursor-pointer' : ''}`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-xs sm:text-sm text-[var(--af-text)]">
                            {rec.fieldName} · {rec.cropType} ({rec.cropStage})
                          </span>
                          <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-100/90 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-200">
                            {rec.ruleVersion || 'v2.1-FAO56'}
                          </span>
                          <span
                            className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                              rec.urgency === 'critical' || rec.urgency === 'high'
                                ? 'bg-rose-100/90 dark:bg-rose-950/50 text-rose-900 dark:text-rose-200'
                                : 'bg-amber-100/90 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200'
                            }`}
                          >
                            {rec.urgency}
                          </span>
                        </div>
                        <span className="text-[10px] af-mono text-[var(--af-text-muted)]">
                          {new Date(rec.createdAt).toLocaleString()}
                        </span>
                      </div>
                      <p className="text-xs text-[var(--af-text-muted)] leading-relaxed">
                        <strong className="text-[var(--af-text)]">
                          {rec.actionLabel || rec.action}:
                        </strong>{' '}
                        {rec.explanation}
                      </p>
                      {rec.decisionRules && rec.decisionRules.length > 0 && (
                        <p className="text-[11px] text-[var(--af-text-muted)] flex items-center gap-1">
                          <Zap size={11} className="text-amber-500 shrink-0" />
                          <span>
                            {t('agronomist.decisionRulesSummary', 'Rule Trigger')}:{' '}
                            {rec.decisionRules[0]}
                          </span>
                        </p>
                      )}
                      {rec.farmerAction && (
                        <p className="text-[11px] text-blue-700 dark:text-blue-300">
                          <strong>{t('agronomist.farmerResponse', 'Farmer Response')}:</strong>{' '}
                          {rec.farmerAction.actionTaken}
                          {rec.farmerAction.notes ? ` (${rec.farmerAction.notes})` : ''}
                        </p>
                      )}
                      {rec.agronomistReview && (
                        <div className="pt-1.5 border-t border-[var(--af-border)] flex items-center justify-between text-[11px] text-emerald-700 dark:text-emerald-400">
                          <span className="flex items-center gap-1 font-semibold">
                            <ShieldCheck size={13} />{' '}
                            {t('agronomist.endorsedBy', 'Endorsed by')}{' '}
                            {rec.agronomistReview.reviewerName}
                          </span>
                          <span className="uppercase font-mono">{rec.agronomistReview.status}</span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* COMBINED SOIL DIAGNOSTICS & REGIONAL ADVISORY (Zero ICAR-TNAU badge!) */}
      {activeTab === 'soilAdvisory' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-3.5 items-start">
          {/* Soil Diagnostics Table (7 cols) */}
          <div className="xl:col-span-7 af-panel p-4">
            <h2 className="text-sm font-bold text-[var(--af-text)] af-display mb-3 flex items-center gap-2">
              <FlaskConical size={15} className="text-[var(--af-accent)]" />
              <span>{t('agronomist.soilReportTitle', 'Soil Diagnostics Reports')}</span>
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[var(--af-border)]">
                    {[
                      t('agronomist.farm', 'Farm'),
                      'pH',
                      t('agronomist.nitrogen', 'N'),
                      t('agronomist.phosphorus', 'P'),
                      t('agronomist.potassium', 'K'),
                      t('agronomist.salinity', 'Salinity'),
                      t('agronomist.status', 'Status'),
                      '',
                    ].map((h, i) => (
                      <th
                        key={i}
                        className="text-left py-2 px-2 text-[10px] font-bold text-[var(--af-text-muted)] uppercase tracking-wider whitespace-nowrap"
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {realSoilRows.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-8 px-2 text-center text-xs text-[var(--af-text-muted)]">
                        {t(
                          'agronomist.noSoilReports',
                          'No soil lab observations attached to assigned reviews yet.'
                        )}
                      </td>
                    </tr>
                  ) : (
                    realSoilRows.map((r) => (
                      <tr
                        key={`${r.farm}-${r.date}`}
                        className="border-b border-[var(--af-border)]/60 hover:bg-white/5 transition-colors"
                      >
                        <td className="py-2.5 px-2">
                          <p className="font-semibold text-[var(--af-text)] whitespace-nowrap">
                            {r.farm}
                          </p>
                          <p className="text-[10px] text-[var(--af-text-muted)]">{r.farmer}</p>
                        </td>
                        <td className="py-2.5 px-2 af-mono font-bold">
                          <span
                            className={
                              r.pH < 6
                                ? 'text-rose-700 dark:text-rose-300'
                                : r.pH > 8
                                  ? 'text-amber-800 dark:text-amber-300'
                                  : 'text-emerald-700 dark:text-emerald-300'
                            }
                          >
                            {r.pH}
                          </span>
                        </td>
                        <td className="py-2.5 px-2 text-[var(--af-text-muted)]">—</td>
                        <td className="py-2.5 px-2 text-[var(--af-text-muted)]">—</td>
                        <td className="py-2.5 px-2 text-[var(--af-text-muted)]">—</td>
                        <td className="py-2.5 px-2 text-[var(--af-text-muted)]">—</td>
                        <td className="py-2.5 px-2 whitespace-nowrap">
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                              r.status === 'Healthy'
                                ? 'bg-emerald-100/90 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-200'
                                : r.status === 'Review'
                                  ? 'bg-amber-100/90 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200'
                                  : 'bg-rose-100/90 dark:bg-rose-950/50 text-rose-900 dark:text-rose-200'
                            }`}
                          >
                            {translateSoilStatus(r.status)}
                          </span>
                        </td>
                        <td className="py-2.5 px-2 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => prefillAdvisoryFromSoil(r)}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--af-accent)] hover:underline"
                          >
                            <span>{t('agronomist.useInAdvisory', 'Draft Advisory')}</span>
                            <ArrowRight size={11} />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Regional Advisory Composer & History (5 cols) */}
          <div className="xl:col-span-5 space-y-3.5">
            <div className="af-panel p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-[var(--af-text)] af-display flex items-center gap-2">
                  <Send size={14} className="text-[var(--af-accent)]" />
                  <span>{t('agronomist.sendAdvisory', 'Send Regional Advisory')}</span>
                </h2>
              </div>
              <div>
                <label htmlFor="agronomist-advisory-audience" className="label text-xs">
                  {t('agronomist.targetAudience', 'Target Audience')}
                </label>
                <select
                  className="input-field text-xs py-2"
                  id="agronomist-advisory-audience" value={advisoryAudience}
                  onChange={(e) => setAdvisoryAudience(e.target.value)}
                >
                  <option value="all">{t('agronomist.allFarmers', 'All Farmers')}</option>
                  <option value="regional">
                    {t('agronomist.regionalFarmers', 'Regional Farmers')}
                  </option>
                  <option value="crop">
                    {t('agronomist.cropFarmers', 'Crop-Specific Farmers')}
                  </option>
                  <option value="highRisk">
                    {t('agronomist.highRiskFarms', 'High-Risk Farms')}
                  </option>
                </select>
              </div>
              <div>
                <label htmlFor="agronomist-advisory-message" className="label text-xs">
                  {t('agronomist.advisoryMessage', 'Advisory Message')}
                </label>
                <textarea
                  className="input-field min-h-[108px] text-xs resize-none"
                  placeholder={t(
                    'agronomist.advisoryPlaceholder',
                    'Write soil corrective guidance, irrigation notes, or pest alerts...'
                  )}
                  id="agronomist-advisory-message" value={advisoryText}
                  onChange={(e) => setAdvisoryText(e.target.value)}
                />
              </div>
              <button
                type="button"
                onClick={sendAdvisory}
                className="btn-primary w-full flex items-center justify-center gap-2 py-2.5 text-xs"
              >
                <Send size={13} />
                <span>{t('agronomist.sendButton', 'Broadcast Advisory')}</span>
              </button>
            </div>

            <div className="af-panel p-4 space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--af-text-muted)]">
                {t('agronomist.sentAdvisories', 'Sent Advisories')}
              </h3>
              {sentAdvisories.length === 0 ? (
                <p className="text-xs text-[var(--af-text-muted)] text-center py-4">
                  {t('agronomist.noAdvisories', 'No advisories sent in this session yet.')}
                </p>
              ) : (
                <div className="space-y-2 max-h-[200px] overflow-y-auto pr-1">
                  {sentAdvisories.map((a, i) => (
                    <div key={i} className="af-tile p-2.5 space-y-1">
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="font-bold text-[var(--af-accent)]">
                          {t('common.to', 'To')}: {a.to}
                        </span>
                        <span className="af-mono text-[var(--af-text-muted)]">{a.time}</span>
                      </div>
                      <p className="text-xs text-[var(--af-text)] leading-relaxed">{a.msg}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AgronomistDashboard;
