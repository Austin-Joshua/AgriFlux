import React, { useCallback, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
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
import SEO from '../components/SEO';
import FieldSelector, { SelectedFieldContext } from '../components/FieldSelector';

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

const FarmOperations: React.FC = () => {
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

  const authHeaders = () => ({
    Authorization: `Bearer ${localStorage.getItem('agriflux-token') || ''}`,
  });

  const loadData = useCallback(async (fieldId?: string) => {
    setLoading(true);
    setError(null);
    try {
      const qs = fieldId ? `?fieldId=${encodeURIComponent(fieldId)}` : '';
      const res = await axios.get(`${API_URL}/operations/overview${qs}`, {
        headers: authHeaders(),
        timeout: 10000,
      });
      const d = res.data?.data;
      if (d) {
        setSummary(d.summary);
        setCycles(Array.isArray(d.cycles) ? d.cycles : []);
        setActivities(Array.isArray(d.activities) ? d.activities : []);
      }
    } catch (err: unknown) {
      setError(
        axios.isAxiosError(err)
          ? err.response?.data?.message || err.message
          : 'Failed to load farm operations.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData(selectedCtx.field?._id);
  }, [loadData, selectedCtx.field?._id]);

  const handleCreateCycle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCtx.field?._id) {
      setError('Please select a farm and field first.');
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
      setNotice('Cultivation cycle saved.');
      setShowCycleForm(false);
      await loadData(selectedCtx.field._id);
    } catch (err: unknown) {
      setError(
        axios.isAxiosError(err)
          ? err.response?.data?.message || err.message
          : 'Could not save cultivation cycle.'
      );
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
      setNotice('Growth stage recorded.');
      setStageCycleId(null);
      await loadData(selectedCtx.field?._id);
    } catch (err: unknown) {
      setError(
        axios.isAxiosError(err)
          ? err.response?.data?.message || err.message
          : 'Could not record growth stage.'
      );
    }
  };

  const handleCreateActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCtx.field?._id) {
      setError('Please select a farm and field first.');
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
      setNotice('Activity logged.');
      setShowActivityForm(false);
      await loadData(selectedCtx.field._id);
    } catch (err: unknown) {
      setError(
        axios.isAxiosError(err)
          ? err.response?.data?.message || err.message
          : 'Could not log activity.'
      );
    }
  };

  const handleDeleteActivity = async (id: string) => {
    if (!window.confirm('Delete this activity record?')) return;
    try {
      await axios.delete(`${API_URL}/operations/activities/${id}`, { headers: authHeaders() });
      setNotice('Activity deleted.');
      await loadData(selectedCtx.field?._id);
    } catch {
      setError('Could not delete activity.');
    }
  };

  const filteredActivities = useMemo(
    () =>
      categoryFilter ? activities.filter((a) => a.category === categoryFilter) : activities,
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

  return (
    <div className="space-y-6">
      <SEO
        title="Farm Operations — AgriFlux"
        description="Record cultivation cycles, daily farm activities, growth stages, and calendar milestones."
      />

      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-gray-900 dark:text-white tracking-tight flex items-center gap-2">
            <ClipboardList className="text-primary-600" size={24} /> Farm Operations &amp; Cultivation
          </h1>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            Track sowing, irrigation, inputs, growth stages, and harvest history for every field.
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

      {/* Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-gray-200 dark:border-gray-800 pb-2">
        {(
          [
            ['overview', 'Overview'],
            ['cycles', `Cultivation Cycles (${cycles.length})`],
            ['activities', `Activity Log (${activities.length})`],
            ['calendar', 'Calendar'],
            ['timeline', 'Field Timeline'],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors ${
              tab === k
                ? 'bg-primary-600 text-white'
                : 'text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {loading && cycles.length === 0 && activities.length === 0 ? (
        <div className="card py-10 text-center text-xs text-gray-400">
          Loading farm operations…
        </div>
      ) : (
        <>
          {tab === 'overview' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                <div className="card p-4">
                  <p className="text-[10px] font-bold uppercase text-gray-400">Active Cycles</p>
                  <p className="text-2xl font-black text-primary-600">
                    {summary.activeCyclesCount}
                  </p>
                </div>
                <div className="card p-4">
                  <p className="text-[10px] font-bold uppercase text-gray-400">Fields Active</p>
                  <p className="text-2xl font-black">{summary.fieldsUnderCultivation}</p>
                </div>
                <div className="card p-4">
                  <p className="text-[10px] font-bold uppercase text-gray-400">Upcoming Tasks</p>
                  <p className="text-2xl font-black text-amber-600">
                    {summary.upcomingActivitiesCount}
                  </p>
                </div>
                <div className="card p-4">
                  <p className="text-[10px] font-bold uppercase text-gray-400">Completed</p>
                  <p className="text-2xl font-black text-emerald-600">
                    {summary.completedActivitiesCount}
                  </p>
                </div>
                <div className="card p-4">
                  <p className="text-[10px] font-bold uppercase text-gray-400">Harvested</p>
                  <p className="text-2xl font-black">{summary.harvestedCyclesCount}</p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setTab('cycles');
                    setShowCycleForm(true);
                  }}
                  className="btn-primary px-4 py-2 rounded-xl text-xs font-black flex items-center gap-1.5"
                >
                  <Plus size={14} /> New Cultivation Cycle
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTab('activities');
                    setShowActivityForm(true);
                  }}
                  className="px-4 py-2 rounded-xl border border-gray-200 dark:border-gray-700 text-xs font-bold flex items-center gap-1.5"
                >
                  <Plus size={14} /> Log Activity
                </button>
              </div>
            </div>
          )}

          {tab === 'cycles' && (
            <div className="card space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="section-header flex items-center gap-2">
                  <Sprout size={16} className="text-primary-600" /> Cultivation Cycles
                </h2>
                <button
                  type="button"
                  onClick={() => setShowCycleForm((v) => !v)}
                  className="btn-primary px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1"
                >
                  <Plus size={13} /> New Cycle
                </button>
              </div>

              {showCycleForm && (
                <form
                  onSubmit={handleCreateCycle}
                  className="p-4 rounded-xl bg-gray-50 dark:bg-gray-800/50 space-y-3 text-xs"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <input
                      required
                      placeholder="Crop (e.g. Rice)"
                      value={cycleForm.crop}
                      onChange={(e) => setCycleForm({ ...cycleForm, crop: e.target.value })}
                      className="px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800"
                    />
                    <input
                      placeholder="Variety (optional)"
                      value={cycleForm.variety}
                      onChange={(e) => setCycleForm({ ...cycleForm, variety: e.target.value })}
                      className="px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800"
                    />
                    <input
                      placeholder="Season (e.g. Kuruvai)"
                      value={cycleForm.season}
                      onChange={(e) => setCycleForm({ ...cycleForm, season: e.target.value })}
                      className="px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800"
                    />
                    <div>
                      <label className="block text-[10px] text-gray-500 mb-0.5">Sowing date</label>
                      <input
                        type="date"
                        value={cycleForm.sowingDate}
                        onChange={(e) => setCycleForm({ ...cycleForm, sowingDate: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-gray-500 mb-0.5">
                        Transplantation (optional)
                      </label>
                      <input
                        type="date"
                        value={cycleForm.transplantationDate}
                        onChange={(e) =>
                          setCycleForm({ ...cycleForm, transplantationDate: e.target.value })
                        }
                        className="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-gray-500 mb-0.5">
                        Expected harvest (optional)
                      </label>
                      <input
                        type="date"
                        value={cycleForm.expectedHarvestDate}
                        onChange={(e) =>
                          setCycleForm({ ...cycleForm, expectedHarvestDate: e.target.value })
                        }
                        className="w-full px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800"
                      />
                    </div>
                  </div>
                  <button type="submit" className="btn-primary px-4 py-2 rounded-xl font-black">
                    Save Cultivation Cycle
                  </button>
                </form>
              )}

              {stageCycleId && (
                <form
                  onSubmit={handleRecordStage}
                  className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800 flex flex-wrap items-end gap-2 text-xs"
                >
                  <div>
                    <label className="block text-[10px] font-bold">Observed stage</label>
                    <select
                      value={stageForm.stage}
                      onChange={(e) => setStageForm({ ...stageForm, stage: e.target.value })}
                      className="px-3 py-1.5 rounded-lg border bg-white dark:bg-gray-800"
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
                    <label className="block text-[10px] font-bold">Observed date</label>
                    <input
                      type="date"
                      value={stageForm.observedDate}
                      onChange={(e) => setStageForm({ ...stageForm, observedDate: e.target.value })}
                      className="px-3 py-1.5 rounded-lg border bg-white dark:bg-gray-800"
                    />
                  </div>
                  <button type="submit" className="btn-primary px-3 py-1.5 rounded-lg font-bold">
                    Save Stage
                  </button>
                  <button
                    type="button"
                    onClick={() => setStageCycleId(null)}
                    className="px-3 py-1.5 text-gray-500 font-bold"
                  >
                    Cancel
                  </button>
                </form>
              )}

              {cycles.length === 0 ? (
                <p className="text-xs text-gray-400">
                  No cultivation cycles recorded yet. Select a field and create a cycle above.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {cycles.map((c) => (
                    <div
                      key={c._id}
                      className="p-3 rounded-xl border border-gray-200 dark:border-gray-700 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div>
                        <p className="font-bold text-gray-900 dark:text-white">
                          {c.crop}
                          {c.variety ? ` (${c.variety})` : ''} — {prettyLabel(c.status)}
                        </p>
                        <p className="text-[11px] text-gray-500">
                          {c.season ? `${c.season} • ` : ''}Stage:{' '}
                          {c.currentGrowthStage || 'Not recorded yet'}
                          {c.expectedHarvestDate
                            ? ` • Expected harvest: ${new Date(c.expectedHarvestDate).toISOString().slice(0, 10)}`
                            : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setStageCycleId(c._id)}
                        className="px-3 py-1.5 rounded-lg border border-primary-200 text-primary-700 font-bold self-start"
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
            <div className="card space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="section-header flex items-center gap-2">
                  <Layers size={16} className="text-primary-600" /> Activity Log
                </h2>
                <div className="flex items-center gap-2">
                  <select
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-xs"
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
                    className="btn-primary px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1"
                  >
                    <Plus size={13} /> Add Activity
                  </button>
                </div>
              </div>

              {showActivityForm && (
                <form
                  onSubmit={handleCreateActivity}
                  className="p-4 rounded-xl bg-gray-50 dark:bg-gray-800/50 space-y-3 text-xs"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <select
                      value={actForm.category}
                      onChange={(e) => setActForm({ ...actForm, category: e.target.value })}
                      className="px-3 py-2 rounded-xl border bg-white dark:bg-gray-800"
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
                      className="px-3 py-2 rounded-xl border bg-white dark:bg-gray-800"
                    />
                    <input
                      type="date"
                      required
                      value={actForm.activityDate}
                      onChange={(e) => setActForm({ ...actForm, activityDate: e.target.value })}
                      className="px-3 py-2 rounded-xl border bg-white dark:bg-gray-800"
                    />
                    <select
                      value={actForm.status}
                      onChange={(e) =>
                        setActForm({
                          ...actForm,
                          status: e.target.value as 'planned' | 'completed',
                        })
                      }
                      className="px-3 py-2 rounded-xl border bg-white dark:bg-gray-800"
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
                      className="px-3 py-2 rounded-xl border bg-white dark:bg-gray-800"
                    />
                    <input
                      placeholder="Unit (e.g. kg, litres, hours)"
                      value={actForm.unit}
                      onChange={(e) => setActForm({ ...actForm, unit: e.target.value })}
                      className="px-3 py-2 rounded-xl border bg-white dark:bg-gray-800"
                    />
                  </div>
                  <button type="submit" className="btn-primary px-4 py-2 rounded-xl font-black">
                    Save Activity
                  </button>
                </form>
              )}

              {filteredActivities.length === 0 ? (
                <p className="text-xs text-gray-400">No activities recorded yet.</p>
              ) : (
                <div className="space-y-2">
                  {filteredActivities.map((a) => (
                    <div
                      key={a._id}
                      className="p-3 rounded-xl border border-gray-200 dark:border-gray-700 text-xs flex items-center justify-between gap-2"
                    >
                      <div>
                        <p className="font-bold text-gray-900 dark:text-white flex items-center gap-2">
                          {a.activityType}
                          <span
                            className={`px-2 py-0.5 rounded-full text-[9px] font-bold uppercase ${
                              a.status === 'completed'
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-amber-50 text-amber-700'
                            }`}
                          >
                            {a.status}
                          </span>
                        </p>
                        <p className="text-[11px] text-gray-500">
                          {prettyLabel(a.category)} •{' '}
                          {new Date(a.activityDate).toISOString().slice(0, 10)}
                          {a.quantity !== null && a.quantity !== undefined
                            ? ` • ${a.quantity} ${a.unit || ''}`
                            : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleDeleteActivity(a._id)}
                        className="p-1.5 text-gray-400 hover:text-red-500"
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
            <div className="card space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="section-header flex items-center gap-2">
                  <CalendarIcon size={16} className="text-primary-600" /> Cultivation Calendar
                </h2>
                <div className="flex gap-1 text-[11px] font-bold">
                  {(['list', 'weekly', 'monthly'] as const).map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setCalendarView(v)}
                      className={`px-2.5 py-1 rounded-lg border ${
                        calendarView === v
                          ? 'bg-primary-600 text-white border-primary-600'
                          : 'border-gray-200 dark:border-gray-700'
                      }`}
                    >
                      {prettyLabel(v)}
                    </button>
                  ))}
                </div>
              </div>
              {visibleCalendarItems.length === 0 ? (
                <p className="text-xs text-gray-400">
                  No farmer-entered activities or milestones in this view.
                </p>
              ) : (
                <div className="space-y-2">
                  {visibleCalendarItems.map((item) => (
                    <div
                      key={item.id}
                      className={`p-3 rounded-xl border text-xs flex items-center justify-between ${
                        item.status === 'planned'
                          ? 'bg-amber-50/60 border-amber-200 dark:bg-amber-900/15 dark:border-amber-800'
                          : 'bg-emerald-50/60 border-emerald-200 dark:bg-emerald-900/15 dark:border-emerald-800'
                      }`}
                    >
                      <span className="flex items-center gap-2 font-bold">
                        {item.status === 'planned' ? (
                          <Clock size={14} className="text-amber-600" />
                        ) : (
                          <CheckCircle2 size={14} className="text-emerald-600" />
                        )}
                        {item.title}
                      </span>
                      <span className="text-[11px] font-mono text-gray-600">{item.date}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'timeline' && (
            <div className="card space-y-3">
              <h2 className="section-header">Chronological Field Timeline</h2>
              {calendarItems.length === 0 ? (
                <p className="text-xs text-gray-400">No cultivation history recorded yet.</p>
              ) : (
                <div className="border-l-2 border-primary-200 dark:border-primary-800 pl-4 space-y-3">
                  {[...calendarItems].reverse().map((item) => (
                    <div key={item.id} className="text-xs">
                      <p className="font-bold text-gray-900 dark:text-white">{item.title}</p>
                      <p className="text-[11px] text-gray-500">
                        {item.date} • {prettyLabel(item.status)} • farmer entered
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
