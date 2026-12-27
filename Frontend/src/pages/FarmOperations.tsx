import React, { useCallback, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { useTranslation } from 'react-i18next';
import {
  Calendar as CalendarIcon,
  CheckCircle2,
  ClipboardList,
  Clock,
  Layers,
  Plus,
  RefreshCw,
  Sprout,
  Trash2,
} from 'lucide-react';
import { API_URL } from '../config';
import { getFriendlyApiError } from '../utils/apiError';
import SEO from '../components/SEO';
import FieldSelector, { SelectedFieldContext } from '../components/FieldSelector';
import { formatLocalizedDate, formatLocalizedNumber } from '../utils/localeFormat';
import { getOptionalAuthHeaders } from '../lib/authToken';
import { useAuth } from '../context/AuthContext';

interface GrowthStageEntry {
  stage: string;
  observedDate: string;
  notes?: string;
}

interface CycleItem {
  _id: string;
  farmId: string;
  fieldId: string;
  crop: string;
  variety?: string;
  season?: string;
  plantingMethod?: string;
  nurseryDate?: string | null;
  sowingDate?: string | null;
  transplantationDate?: string | null;
  expectedHarvestDate?: string | null;
  actualHarvestDate?: string | null;
  currentGrowthStage?: string | null;
  growthStageHistory: GrowthStageEntry[];
  status: string;
  notes?: string;
}

interface ActivityItem {
  _id: string;
  farmId: string;
  fieldId: string;
  cultivationCycleId?: string | null;
  category: string;
  activityType: string;
  activityDate: string;
  status: 'planned' | 'completed' | 'cancelled';
  description?: string;
  quantity?: number | null;
  unit?: string | null;
  productName?: string | null;
  growthStage?: string | null;
  notes?: string;
}

const CATEGORIES = [
  { value: 'land_preparation', label: 'Land Preparation' },
  { value: 'nursery_planting', label: 'Nursery & Planting' },
  { value: 'irrigation', label: 'Irrigation' },
  { value: 'fertilizer_nutrient', label: 'Fertilizer & Nutrient' },
  { value: 'weed_pest', label: 'Weed & Pest' },
  { value: 'crop_maintenance', label: 'Crop Maintenance' },
  { value: 'harvesting', label: 'Harvesting' },
];

const RICE_STAGES = [
  'Nursery',
  'Seedling',
  'Transplanting',
  'Tillering',
  'Stem elongation',
  'Panicle initiation',
  'Booting',
  'Heading',
  'Flowering',
  'Grain filling',
  'Maturity',
  'Harvest',
];

const GENERAL_STAGES = [
  'Sowing / Planting',
  'Germination / Emergence',
  'Vegetative growth',
  'Flowering',
  'Fruiting / Grain fill',
  'Maturity',
  'Harvest',
];

const prettyLabel = (s: string) =>
  s
    .replace(/_/g, ' ')
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase());

type TabKey = 'overview' | 'cycles' | 'activities' | 'calendar' | 'timeline';

interface OpsSummary {
  activeCyclesCount: number;
  harvestedCyclesCount: number;
  upcomingActivitiesCount: number;
  completedActivitiesCount: number;
  fieldsUnderCultivation: number;
}

const OPS_CACHE_TTL_MS = 60_000;
const opsOverviewCache = new Map<
  string,
  { at: number; summary: OpsSummary; cycles: CycleItem[]; activities: ActivityItem[] }
>();

const FarmOperations: React.FC = () => {
  const { user } = useAuth();
  const { t, i18n } = useTranslation();
  const [tab, setTab] = useState<TabKey>('overview');
  const [calendarView, setCalendarView] = useState<'list' | 'weekly' | 'monthly'>('list');
  const [selectedCtx, setSelectedCtx] = useState<SelectedFieldContext>({
    farm: null,
    field: null,
    coordinates: null,
  });
  const [cycles, setCycles] = useState<CycleItem[]>([]);
  const [activities, setActivities] = useState<ActivityItem[]>([]);
  const [summary, setSummary] = useState({
    activeCyclesCount: 0,
    harvestedCyclesCount: 0,
    upcomingActivitiesCount: 0,
    completedActivitiesCount: 0,
    fieldsUnderCultivation: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState('');

  // New Cycle form
  const [showCycleForm, setShowCycleForm] = useState(false);
  const [cycleForm, setCycleForm] = useState({
    crop: 'Rice',
    variety: '',
    season: '',
    plantingMethod: '',
    sowingDate: '',
    transplantationDate: '',
    expectedHarvestDate: '',
    status: 'active',
    notes: '',
  });

  // Growth stage quick update
  const [stageCycleId, setStageCycleId] = useState<string | null>(null);
  const [stageForm, setStageForm] = useState({
    stage: 'Tillering',
    observedDate: new Date().toISOString().slice(0, 10),
    notes: '',
  });

  // New Activity form
  const [showActivityForm, setShowActivityForm] = useState(false);
  const [actForm, setActForm] = useState({
    cultivationCycleId: '',
    category: 'irrigation',
    activityType: 'Irrigation performed',
    activityDate: new Date().toISOString().slice(0, 10),
    status: 'completed' as 'planned' | 'completed',
    quantity: '',
    unit: '',
    productName: '',
    notes: '',
  });

  const authHeaders = () => getOptionalAuthHeaders();

  const loadData = useCallback(async (fieldId?: string) => {
    const cacheKey = `${user?.id || 'anon'}:${fieldId || 'all'}`;
    const cached = opsOverviewCache.get(cacheKey);
    if (cached && Date.now() - cached.at < OPS_CACHE_TTL_MS) {
      setSummary(cached.summary);
      setCycles(cached.cycles);
      setActivities(cached.activities);
      setLoading(false);
    } else {
      setLoading(true);
    }
    setError(null);
    try {
      const qs = fieldId ? `?fieldId=${encodeURIComponent(fieldId)}` : '';
      const res = await axios.get(`${API_URL}/operations/overview${qs}`, {
        headers: authHeaders(),
        timeout: 10000,
      });
      const d = res.data?.data;
      if (d) {
        const nextCycles = Array.isArray(d.cycles) ? d.cycles : [];
        const nextActivities = Array.isArray(d.activities) ? d.activities : [];
        setSummary(d.summary);
        setCycles(nextCycles);
        setActivities(nextActivities);
        opsOverviewCache.set(cacheKey, {
          at: Date.now(),
          summary: d.summary,
          cycles: nextCycles,
          activities: nextActivities,
        });
      }
    } catch (err: unknown) {
      setError(getFriendlyApiError(err, t('operationsPage.loadError', 'Failed to load farm operations.')));
    } finally {
      setLoading(false);
    }
  }, [t, user?.id]);

  useEffect(() => {
    void loadData(selectedCtx.field?._id);
  }, [loadData, selectedCtx.field?._id]);

  const handleCreateCycle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCtx.field?._id) {
      setError(t('operationsPage.selectFieldFirst', 'Please select a farm and field first.'));
      return;
    }
    setError(null);
    setNotice(null);
    try {
      await axios.post(
        `${API_URL}/operations/cycles`,
        { fieldId: selectedCtx.field._id, ...cycleForm },
        { headers: authHeaders() }
      );
      setNotice(t('operationsPage.cycleSaved', 'Cultivation cycle saved.'));
      setShowCycleForm(false);
      await loadData(selectedCtx.field._id);
    } catch (err: unknown) {
      setError(getFriendlyApiError(err, t('operationsPage.cycleSaveError', 'Could not save cultivation cycle.')));
    }
  };

  const handleRecordStage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stageCycleId) return;
    setError(null);
    setNotice(null);
    try {
      await axios.post(`${API_URL}/operations/cycles/${stageCycleId}/growth-stage`, stageForm, {
        headers: authHeaders(),
      });
      setNotice(t('operationsPage.stageSaved', 'Growth stage recorded.'));
      setStageCycleId(null);
      await loadData(selectedCtx.field?._id);
    } catch (err: unknown) {
      setError(getFriendlyApiError(err, t('operationsPage.stageSaveError', 'Could not record growth stage.')));
    }
  };

  const handleCreateActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCtx.field?._id) {
      setError(t('operationsPage.selectFieldFirst', 'Please select a farm and field first.'));
      return;
    }
    setError(null);
    setNotice(null);
    try {
      await axios.post(
        `${API_URL}/operations/activities`,
        {
          fieldId: selectedCtx.field._id,
          ...actForm,
          ...(actForm.cultivationCycleId ? { cultivationCycleId: actForm.cultivationCycleId } : {}),
        },
        { headers: authHeaders() }
      );
      setNotice(t('operationsPage.activitySaved', 'Activity logged.'));
      setShowActivityForm(false);
      await loadData(selectedCtx.field._id);
    } catch (err: unknown) {
      setError(getFriendlyApiError(err, t('operationsPage.activitySaveError', 'Could not log activity.')));
    }
  };

  const handleDeleteActivity = async (id: string) => {
    if (!window.confirm(t('operationsPage.confirmDelete', 'Delete this activity record?'))) return;
    try {
      await axios.delete(`${API_URL}/operations/activities/${id}`, { headers: authHeaders() });
      setNotice(t('operationsPage.activityDeleted', 'Activity deleted.'));
      await loadData(selectedCtx.field?._id);
    } catch {
      setError(t('operationsPage.deleteError', 'Could not delete activity.'));
    }
  };

  const filteredActivities = useMemo(
    () => (categoryFilter ? activities.filter((a) => a.category === categoryFilter) : activities),
    [activities, categoryFilter]
  );

  const calendarItems = useMemo(() => {
    const items: Array<{ id: string; date: string; title: string; kind: string; status: string }> =
      [];
    for (const a of filteredActivities) {
      items.push({
        id: `act-${a._id}`,
        date: new Date(a.activityDate).toISOString().slice(0, 10),
        title: `${a.activityType} (${prettyLabel(a.category)})`,
        kind: 'activity',
        status: a.status,
      });
    }
    for (const c of cycles) {
      if (c.sowingDate) {
        items.push({
          id: `sow-${c._id}`,
          date: new Date(c.sowingDate).toISOString().slice(0, 10),
          title: `Sowing: ${c.crop}`,
          kind: 'milestone',
          status: 'completed',
        });
      }
      if (c.expectedHarvestDate) {
        items.push({
          id: `harv-${c._id}`,
          date: new Date(c.expectedHarvestDate).toISOString().slice(0, 10),
          title: `Expected harvest: ${c.crop}`,
          kind: 'milestone',
          status: c.actualHarvestDate ? 'completed' : 'planned',
        });
      }
    }
    return items.sort((a, b) => a.date.localeCompare(b.date));
  }, [filteredActivities, cycles]);

  const nowIso = new Date().toISOString().slice(0, 10);
  const weekLimitIso = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);
  const monthPrefix = nowIso.slice(0, 7);

  const visibleCalendarItems = useMemo(() => {
    if (calendarView === 'weekly') {
      return calendarItems.filter((i) => i.date >= nowIso && i.date <= weekLimitIso);
    }
    if (calendarView === 'monthly') {
      return calendarItems.filter((i) => i.date.startsWith(monthPrefix));
    }
    return calendarItems;
  }, [calendarItems, calendarView, nowIso, weekLimitIso, monthPrefix]);

  const stageOptionsForCycle = (crop: string) =>
    crop.toLowerCase().includes('rice') || crop.toLowerCase().includes('paddy')
      ? RICE_STAGES
      : GENERAL_STAGES;

  // Strictly max 4 prominent KPI cards per page (Harvested shown cleanly inside secondary summary strip & Cycles tab)
  const kpis = [
    {
      id: 'ops-active-cycles',
      label: t('operationsPage.kpiActiveCycles', 'Active Cycles'),
      value: formatLocalizedNumber(summary.activeCyclesCount, i18n.language),
      note: t('operationsPage.harvestedInline', '{{count}} harvested cycles recorded', {
        count: summary.harvestedCyclesCount,
      }),
      jewel: 'af-jewel-forest',
      icon: Sprout,
    },
    {
      id: 'ops-fields-active',
      label: t('operationsPage.kpiFieldsActive', 'Fields Active'),
      value: formatLocalizedNumber(summary.fieldsUnderCultivation, i18n.language),
      note: t('operationsPage.fieldsActiveNote', 'Plots currently under cultivation'),
      jewel: 'af-jewel-blue',
      icon: Layers,
    },
    {
      id: 'ops-upcoming',
      label: t('operationsPage.kpiUpcoming', 'Upcoming Tasks'),
      value: formatLocalizedNumber(summary.upcomingActivitiesCount, i18n.language),
      note: t('operationsPage.upcomingNote', 'Planned field operations pending'),
      jewel: 'af-jewel-plum',
      icon: Clock,
    },
    {
      id: 'ops-completed',
      label: t('operationsPage.kpiCompleted', 'Completed'),
      value: formatLocalizedNumber(summary.completedActivitiesCount, i18n.language),
      note: t('operationsPage.completedNote', 'Logged activities finished'),
      jewel: 'af-jewel-burgundy',
      icon: CheckCircle2,
    },
  ];

  return (
    <div className="af-dash space-y-5">
      <SEO
        title={`${t('operationsPage.title', 'Farm Operations & Cultivation')} — AgriFlux`}
        description="Record cultivation cycles, daily farm activities, growth stages, and calendar milestones."
      />

      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="page-header flex items-center gap-2.5">
            <ClipboardList style={{ color: 'var(--af-heading-secondary)' }} size={24} />
            <span>{t('operationsPage.title', 'Farm Operations & Cultivation')}</span>
          </h1>
          <p className="text-sm text-[var(--af-text-secondary)] mt-1">
            {t(
              'operationsPage.subtitle',
              'Track sowing, irrigation, inputs, growth stages, and harvest history for every field.'
            )}
          </p>
        </div>
        <div className="flex flex-nowrap items-center gap-2 w-full lg:w-auto shrink-0">
          <FieldSelector onChange={setSelectedCtx} className="flex-1 min-w-0" />
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadData(selectedCtx.field?._id)}
            title={t('common.refresh', 'Refresh')}
            aria-label={t('common.refresh', 'Refresh')}
            className="af-btn-ghost h-9 w-9 rounded-full flex items-center justify-center shrink-0 disabled:opacity-50"
          >
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="p-3 rounded-xl border text-xs font-semibold"
          style={{
            backgroundColor: 'var(--af-burgundy-soft)',
            borderColor: 'var(--af-burgundy-highlight)',
            color: 'var(--af-text)',
          }}
        >
          {error}
        </div>
      )}
      {notice && (
        <div
          className="p-3 rounded-xl border text-xs font-semibold"
          style={{
            backgroundColor: 'var(--af-emerald-soft)',
            borderColor: 'var(--af-emerald)',
            color: 'var(--af-text)',
          }}
        >
          {notice}
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            ['overview', t('operationsPage.tabOverview', 'Overview')],
            [
              'cycles',
              t('operationsPage.tabCycles', 'Cultivation Cycles ({{count}})', {
                count: cycles.length,
              }),
            ],
            [
              'activities',
              t('operationsPage.tabActivities', 'Activity Log ({{count}})', {
                count: activities.length,
              }),
            ],
            ['calendar', t('operationsPage.tabCalendar', 'Calendar')],
            ['timeline', t('operationsPage.tabTimeline', 'Field Timeline')],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors ${
              tab === k ? 'af-btn-primary' : 'af-btn-ghost'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {loading && cycles.length === 0 && activities.length === 0 ? (
        <div className="af-panel py-10 text-center text-xs text-[var(--af-text-muted)]">
          {t('operationsPage.loading', 'Loading farm operations…')}
        </div>
      ) : (
        <>
          {tab === 'overview' && (
            <div className="space-y-4">
              {/* Strictly 4 Dark Jewel-Tone KPI Cards (2x2 on mobile) */}
              <div className="grid grid-cols-2 xl:grid-cols-4 gap-2.5 sm:gap-3.5">
                {kpis.map((k) => {
                  const Icon = k.icon;
                  return (
                    <div
                      key={k.id}
                      className={`${k.jewel} p-3 sm:p-4 flex flex-col justify-between gap-1.5 sm:gap-2 min-w-0`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="af-jewel-title text-[11px] sm:text-xs truncate">
                          {k.label}
                        </span>
                        <Icon size={15} className="text-[#e9c66e] opacity-90 shrink-0" />
                      </div>
                      <p className="af-jewel-value af-mono text-xl sm:text-2xl leading-none">
                        {k.value}
                      </p>
                      <p className="af-jewel-desc text-[10.5px] sm:text-[11.5px] leading-snug line-clamp-2">
                        {k.note}
                      </p>
                    </div>
                  );
                })}
              </div>

              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setTab('cycles');
                    setShowCycleForm(true);
                  }}
                  className="af-btn-primary px-4 py-2.5 rounded-xl text-xs flex items-center gap-1.5"
                >
                  <Plus size={14} /> {t('operationsPage.newCycleBtn', 'New Cultivation Cycle')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTab('activities');
                    setShowActivityForm(true);
                  }}
                  className="af-btn-ghost px-4 py-2.5 rounded-xl text-xs flex items-center gap-1.5"
                >
                  <Plus size={14} /> {t('operationsPage.logActivityBtn', 'Log Activity')}
                </button>
              </div>
            </div>
          )}

          {tab === 'cycles' && (
            <div className="af-panel p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="section-header text-base text-[var(--af-heading-primary)] flex items-center gap-2">
                    <Sprout size={16} style={{ color: 'var(--af-emerald)' }} />
                    <span>{t('operationsPage.cyclesHeading', 'Cultivation Cycles')}</span>
                  </h2>
                  <p className="text-[11px] text-[var(--af-text-muted)] mt-0.5 af-mono">
                    {t('operationsPage.harvestedSummary', 'Harvested: {{count}}', {
                      count: summary.harvestedCyclesCount,
                    })}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowCycleForm((v) => !v)}
                  className="af-btn-primary px-3 py-1.5 rounded-lg text-xs flex items-center gap-1"
                >
                  <Plus size={13} /> {t('operationsPage.newCycleShort', 'New Cycle')}
                </button>
              </div>

              {showCycleForm && (
                <form
                  onSubmit={handleCreateCycle}
                  className="af-tile p-4 space-y-3 text-xs"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <input
                      required
                      placeholder="Crop (e.g. Rice)"
                      value={cycleForm.crop}
                      onChange={(e) => setCycleForm({ ...cycleForm, crop: e.target.value })}
                      className="af-input px-3 py-2"
                    />
                    <input
                      placeholder="Variety (optional)"
                      value={cycleForm.variety}
                      onChange={(e) => setCycleForm({ ...cycleForm, variety: e.target.value })}
                      className="af-input px-3 py-2"
                    />
                    <input
                      placeholder="Season (e.g. Kuruvai)"
                      value={cycleForm.season}
                      onChange={(e) => setCycleForm({ ...cycleForm, season: e.target.value })}
                      className="af-input px-3 py-2"
                    />
                    <div>
                      <label className="block text-[10px] text-[var(--af-text-muted)] mb-0.5">
                        Sowing date
                      </label>
                      <input
                        type="date"
                        value={cycleForm.sowingDate}
                        onChange={(e) => setCycleForm({ ...cycleForm, sowingDate: e.target.value })}
                        className="af-input w-full px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-[var(--af-text-muted)] mb-0.5">
                        Transplantation (optional)
                      </label>
                      <input
                        type="date"
                        value={cycleForm.transplantationDate}
                        onChange={(e) =>
                          setCycleForm({ ...cycleForm, transplantationDate: e.target.value })
                        }
                        className="af-input w-full px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-[var(--af-text-muted)] mb-0.5">
                        Expected harvest (optional)
                      </label>
                      <input
                        type="date"
                        value={cycleForm.expectedHarvestDate}
                        onChange={(e) =>
                          setCycleForm({ ...cycleForm, expectedHarvestDate: e.target.value })
                        }
                        className="af-input w-full px-3 py-2"
                      />
                    </div>
                  </div>
                  <button type="submit" className="af-btn-primary px-4 py-2 rounded-xl">
                    {t('operationsPage.saveCycle', 'Save Cultivation Cycle')}
                  </button>
                </form>
              )}

              {stageCycleId && (
                <form
                  onSubmit={handleRecordStage}
                  className="p-3.5 rounded-xl border flex flex-wrap items-end gap-2.5 text-xs"
                  style={{
                    backgroundColor: 'var(--af-emerald-soft)',
                    borderColor: 'var(--af-emerald)',
                  }}
                >
                  <div>
                    <label className="block text-[10px] font-bold mb-1">Observed stage</label>
                    <select
                      value={stageForm.stage}
                      onChange={(e) => setStageForm({ ...stageForm, stage: e.target.value })}
                      className="af-input px-3 py-1.5"
                    >
                      {stageOptionsForCycle(
                        cycles.find((c) => c._id === stageCycleId)?.crop || ''
                      ).map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold mb-1">Observed date</label>
                    <input
                      type="date"
                      value={stageForm.observedDate}
                      onChange={(e) => setStageForm({ ...stageForm, observedDate: e.target.value })}
                      className="af-input px-3 py-1.5"
                    />
                  </div>
                  <button type="submit" className="af-btn-primary px-3.5 py-1.5 rounded-lg">
                    Save Stage
                  </button>
                  <button
                    type="button"
                    onClick={() => setStageCycleId(null)}
                    className="af-btn-ghost px-3 py-1.5 rounded-lg"
                  >
                    {t('common.cancel', 'Cancel')}
                  </button>
                </form>
              )}

              {cycles.length === 0 ? (
                <p className="text-xs text-[var(--af-text-muted)] py-4 text-center">
                  {t(
                    'operationsPage.noCycles',
                    'No cultivation cycles recorded yet. Select a field and create a cycle above.'
                  )}
                </p>
              ) : (
                <div className="space-y-2.5">
                  {cycles.map((c) => (
                    <div
                      key={c._id}
                      className="af-tile p-3.5 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div>
                        <p className="font-bold text-[var(--af-text)]">
                          {c.crop}
                          {c.variety ? ` (${c.variety})` : ''} — {prettyLabel(c.status)}
                        </p>
                        <p className="text-[11px] text-[var(--af-text-secondary)] mt-0.5">
                          {c.season ? `${c.season} · ` : ''}Stage:{' '}
                          {c.currentGrowthStage || 'Not recorded yet'}
                          {c.expectedHarvestDate
                            ? ` · Expected harvest: ${formatLocalizedDate(c.expectedHarvestDate, i18n.language)}`
                            : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setStageCycleId(c._id)}
                        className="af-btn-ghost px-3 py-1.5 rounded-lg self-start text-xs"
                      >
                        Record Growth Stage
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'activities' && (
            <div className="af-panel p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="section-header text-base text-[var(--af-heading-primary)] flex items-center gap-2">
                  <Layers size={16} style={{ color: 'var(--af-accent)' }} />
                  <span>{t('operationsPage.activityHeading', 'Activity Log')}</span>
                </h2>
                <div className="flex items-center gap-2">
                  <select
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value)}
                    className="af-input px-2.5 py-1.5 text-xs"
                  >
                    <option value="">All categories</option>
                    {CATEGORIES.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => setShowActivityForm((v) => !v)}
                    className="af-btn-primary px-3 py-1.5 rounded-lg text-xs flex items-center gap-1"
                  >
                    <Plus size={13} /> Add Activity
                  </button>
                </div>
              </div>

              {showActivityForm && (
                <form
                  onSubmit={handleCreateActivity}
                  className="af-tile p-4 space-y-3 text-xs"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <select
                      value={actForm.category}
                      onChange={(e) => setActForm({ ...actForm, category: e.target.value })}
                      className="af-input px-3 py-2"
                    >
                      {CATEGORIES.map((c) => (
                        <option key={c.value} value={c.value}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                    <input
                      required
                      placeholder="Activity (e.g. Irrigation performed)"
                      value={actForm.activityType}
                      onChange={(e) => setActForm({ ...actForm, activityType: e.target.value })}
                      className="af-input px-3 py-2"
                    />
                    <input
                      type="date"
                      required
                      value={actForm.activityDate}
                      onChange={(e) => setActForm({ ...actForm, activityDate: e.target.value })}
                      className="af-input px-3 py-2"
                    />
                    <select
                      value={actForm.status}
                      onChange={(e) =>
                        setActForm({
                          ...actForm,
                          status: e.target.value as 'planned' | 'completed',
                        })
                      }
                      className="af-input px-3 py-2"
                    >
                      <option value="completed">Completed</option>
                      <option value="planned">Planned / Upcoming</option>
                    </select>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      placeholder="Quantity (optional)"
                      value={actForm.quantity}
                      onChange={(e) => setActForm({ ...actForm, quantity: e.target.value })}
                      className="af-input af-mono px-3 py-2"
                    />
                    <input
                      placeholder="Unit (e.g. kg, litres, hours)"
                      value={actForm.unit}
                      onChange={(e) => setActForm({ ...actForm, unit: e.target.value })}
                      className="af-input px-3 py-2"
                    />
                  </div>
                  <button type="submit" className="af-btn-primary px-4 py-2 rounded-xl">
                    Save Activity
                  </button>
                </form>
              )}

              {filteredActivities.length === 0 ? (
                <p className="text-xs text-[var(--af-text-muted)] py-4 text-center">
                  {t('operationsPage.noActivities', 'No activities recorded yet.')}
                </p>
              ) : (
                <div className="space-y-2">
                  {filteredActivities.map((a) => (
                    <div
                      key={a._id}
                      className="af-tile p-3 text-xs flex items-center justify-between gap-2"
                    >
                      <div>
                        <p className="font-bold text-[var(--af-text)] flex flex-wrap items-center gap-2">
                          {a.activityType}
                          <span
                            className={`px-2 py-0.5 rounded-full text-[9px] font-bold uppercase ${
                              a.status === 'completed' ? 'af-badge-gold' : 'af-badge-burgundy'
                            }`}
                          >
                            {a.status}
                          </span>
                        </p>
                        <p className="text-[11px] text-[var(--af-text-secondary)] mt-0.5">
                          {prettyLabel(a.category)} ·{' '}
                          <span className="af-mono">
                            {formatLocalizedDate(a.activityDate, i18n.language)}
                          </span>
                          {a.quantity !== null && a.quantity !== undefined
                            ? ` · ${formatLocalizedNumber(a.quantity, i18n.language)} ${a.unit || ''}`
                            : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleDeleteActivity(a._id)}
                        className="p-1.5 text-[var(--af-text-muted)] hover:text-[var(--af-burgundy-highlight)]"
                        title="Delete activity"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'calendar' && (
            <div className="af-panel p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="section-header text-base text-[var(--af-heading-primary)] flex items-center gap-2">
                  <CalendarIcon size={16} style={{ color: 'var(--af-heading-secondary)' }} />
                  <span>{t('operationsPage.calendarHeading', 'Cultivation Calendar')}</span>
                </h2>
                <div className="flex gap-1.5 text-[11px] font-semibold">
                  {(['list', 'weekly', 'monthly'] as const).map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setCalendarView(v)}
                      className={`px-2.5 py-1 rounded-lg ${
                        calendarView === v ? 'af-btn-primary' : 'af-btn-ghost'
                      }`}
                    >
                      {prettyLabel(v)}
                    </button>
                  ))}
                </div>
              </div>
              {visibleCalendarItems.length === 0 ? (
                <p className="text-xs text-[var(--af-text-muted)] py-4 text-center">
                  No farmer-entered activities or milestones in this view.
                </p>
              ) : (
                <div className="space-y-2">
                  {visibleCalendarItems.map((item) => (
                    <div
                      key={item.id}
                      className="p-3 rounded-xl border text-xs flex items-center justify-between"
                      style={{
                        backgroundColor:
                          item.status === 'planned' ? 'var(--af-gold-soft)' : 'var(--af-emerald-soft)',
                        borderColor:
                          item.status === 'planned' ? 'var(--af-gold)' : 'var(--af-emerald)',
                      }}
                    >
                      <span className="flex items-center gap-2 font-bold text-[var(--af-text)]">
                        {item.status === 'planned' ? (
                          <Clock size={14} style={{ color: 'var(--af-gold)' }} />
                        ) : (
                          <CheckCircle2 size={14} style={{ color: 'var(--af-emerald)' }} />
                        )}
                        {item.title}
                      </span>
                      <span className="af-mono text-[11px] text-[var(--af-text-secondary)]">
                        {formatLocalizedDate(item.date, i18n.language)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'timeline' && (
            <div className="af-panel p-4 sm:p-5 space-y-3">
              <h2 className="section-header text-base text-[var(--af-heading-primary)]">
                {t('operationsPage.timelineHeading', 'Chronological Field Timeline')}
              </h2>
              {calendarItems.length === 0 ? (
                <p className="text-xs text-[var(--af-text-muted)] py-4 text-center">
                  No cultivation history recorded yet.
                </p>
              ) : (
                <div
                  className="border-l-2 pl-4 space-y-3"
                  style={{ borderColor: 'var(--af-gold)' }}
                >
                  {[...calendarItems].reverse().map((item) => (
                    <div key={item.id} className="text-xs">
                      <p className="font-bold text-[var(--af-text)]">{item.title}</p>
                      <p className="text-[11px] text-[var(--af-text-secondary)] af-mono">
                        {formatLocalizedDate(item.date, i18n.language)} · {prettyLabel(item.status)} ·
                        farmer entered
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default FarmOperations;
