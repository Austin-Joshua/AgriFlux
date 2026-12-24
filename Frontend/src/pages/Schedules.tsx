import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { Bell, CalendarClock, Pause, Play, Plus, Trash2, X } from 'lucide-react';
import { toast } from 'react-toastify';
import { API_URL } from '../config';
import { useAuth } from '../context/AuthContext';
import SEO from '../components/SEO';

interface ScheduledJobItem {
  _id: string;
  title: string;
  description: string;
  category: 'schedule' | 'marketplace' | 'equipment' | 'finance' | 'consultation';
  severity: 'info' | 'warning' | 'critical';
  localDateTime: string;
  timezone: string;
  advanceMinutes: number;
  recurrence: {
    frequency: 'none' | 'daily' | 'weekly' | 'weekdays' | 'monthly';
    interval: number;
    until?: string | null;
    paused?: boolean;
  };
  nextRunAt: string | null;
  lastRunAt: string | null;
  executionCount: number;
  status: 'scheduled' | 'processing' | 'completed' | 'failed' | 'cancelled';
  sourceType: string;
}

const authHeaders = () => {
  const token = localStorage.getItem('agriflux-token');
  return token ? { Authorization: `Bearer ${token}` } : {};
};

const statusColor = (status: string, paused?: boolean) => {
  if (paused) return 'bg-amber-100 text-amber-700';
  const map: Record<string, string> = {
    scheduled: 'bg-blue-100 text-blue-700',
    processing: 'bg-purple-100 text-purple-700',
    completed: 'bg-green-100 text-green-700',
    failed: 'bg-red-100 text-red-700',
    cancelled: 'bg-gray-100 text-gray-600',
  };
  return map[status] || 'bg-gray-100 text-gray-600';
};

const Schedules: React.FC = () => {
  const { user } = useAuth();
  const [jobs, setJobs] = useState<ScheduledJobItem[]>([]);
  const [filter, setFilter] = useState<'all' | 'scheduled' | 'completed' | 'cancelled'>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showModal, setShowModal] = useState(false);

  const defaultTz =
    typeof Intl !== 'undefined'
      ? Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata'
      : 'Asia/Kolkata';

  const [form, setForm] = useState({
    title: '',
    description: '',
    category: 'schedule',
    severity: 'info',
    localDateTime: '',
    timezone: defaultTz,
    advanceMinutes: '0',
    frequency: 'none',
    interval: '1',
    until: '',
  });

  const loadJobs = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const qs = filter === 'all' ? '' : `?status=${filter}`;
      const res = await axios.get(`${API_URL}/scheduler/jobs${qs}`, {
        headers: authHeaders(),
        timeout: 8000,
      });
      setJobs(Array.isArray(res.data?.data) ? res.data.data : []);
    } catch (err: unknown) {
      const msg = axios.isAxiosError(err) ? err.response?.data?.message : null;
      setError(msg || 'Could not load scheduled reminders.');
    } finally {
      setLoading(false);
    }
  }, [user, filter]);

  useEffect(() => {
    void loadJobs();
  }, [loadJobs]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await axios.post(
        `${API_URL}/scheduler/jobs`,
        {
          title: form.title,
          description: form.description,
          category: form.category,
          severity: form.severity,
          localDateTime: form.localDateTime,
          timezone: form.timezone,
          advanceMinutes: Number(form.advanceMinutes || 0),
          recurrence: {
            frequency: form.frequency,
            interval: Number(form.interval || 1),
            until: form.until || null,
          },
        },
        { headers: authHeaders() }
      );
      toast.success('Reminder scheduled.');
      setShowModal(false);
      setForm({
        title: '',
        description: '',
        category: 'schedule',
        severity: 'info',
        localDateTime: '',
        timezone: defaultTz,
        advanceMinutes: '0',
        frequency: 'none',
        interval: '1',
        until: '',
      });
      void loadJobs();
    } catch (err: unknown) {
      const msg = axios.isAxiosError(err) ? err.response?.data?.message : null;
      toast.error(msg || 'Could not create reminder.');
    }
  };

  const handleTogglePause = async (job: ScheduledJobItem) => {
    try {
      await axios.patch(
        `${API_URL}/scheduler/jobs/${job._id}`,
        { paused: !job.recurrence?.paused },
        { headers: authHeaders() }
      );
      toast.success(job.recurrence?.paused ? 'Schedule resumed.' : 'Schedule paused.');
      void loadJobs();
    } catch {
      toast.error('Could not update schedule.');
    }
  };

  const handleCancel = async (job: ScheduledJobItem) => {
    try {
      await axios.post(
        `${API_URL}/scheduler/jobs/${job._id}/cancel`,
        {},
        { headers: authHeaders() }
      );
      toast.success('Reminder cancelled.');
      void loadJobs();
    } catch {
      toast.error('Could not cancel reminder.');
    }
  };

  return (
    <div className="space-y-6">
      <SEO
        title="Reminders & Schedules — AgriFlux"
        description="Timezone-aware recurring reminders and automated in-app notifications."
      />

      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-gray-900 dark:text-white tracking-tight flex items-center gap-2">
            <CalendarClock className="text-primary-600" size={24} /> Reminders & Schedules
          </h1>
          <p className="text-sm text-gray-500">
            Explicitly scheduled, timezone-aware in-app reminders processed automatically in the
            background.
          </p>
        </div>
        <button
          onClick={() => setShowModal(true)}
          className="btn-primary inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-black"
        >
          <Plus size={15} /> Create Reminder
        </button>
      </div>

      <div className="flex gap-2 flex-wrap">
        {(['all', 'scheduled', 'completed', 'cancelled'] as const).map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold border ${
              filter === f
                ? 'bg-primary-600 text-white border-primary-600'
                : 'border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300'
            }`}
          >
            {f.charAt(0).toUpperCase() + f.slice(1)}
          </button>
        ))}
      </div>

      {error && <div className="p-3 rounded-xl bg-red-50 text-xs text-red-700">{error}</div>}

      {loading ? (
        <div className="card py-10 text-center text-xs text-gray-400">Loading reminders…</div>
      ) : jobs.length === 0 ? (
        <div className="card py-12 text-center space-y-2">
          <Bell className="mx-auto text-gray-300" size={32} />
          <p className="text-sm font-bold text-gray-700 dark:text-gray-200">
            No scheduled reminders yet
          </p>
          <p className="text-xs text-gray-500">
            We never invent farming or payment dates. Create an explicit reminder when you need one.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {jobs.map((job) => (
            <div
              key={job._id}
              className="card flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-sm text-gray-900 dark:text-white">
                    {job.title}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${statusColor(job.status, job.recurrence?.paused)}`}
                  >
                    {job.recurrence?.paused ? 'paused' : job.status}
                  </span>
                  {job.recurrence?.frequency && job.recurrence.frequency !== 'none' && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700">
                      Repeats {job.recurrence.frequency}
                    </span>
                  )}
                </div>
                <p className="text-gray-600 dark:text-gray-300">{job.description}</p>
                <p className="text-[11px] text-gray-500">
                  Local: {job.localDateTime.replace('T', ' ')} ({job.timezone}) · Runs:{' '}
                  {job.executionCount}
                </p>
              </div>
              {job.status === 'scheduled' && (
                <div className="flex gap-2">
                  {job.recurrence?.frequency !== 'none' && (
                    <button
                      onClick={() => void handleTogglePause(job)}
                      className="px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 inline-flex items-center gap-1 font-semibold"
                    >
                      {job.recurrence?.paused ? <Play size={12} /> : <Pause size={12} />}
                      {job.recurrence?.paused ? 'Resume' : 'Pause'}
                    </button>
                  )}
                  <button
                    onClick={() => void handleCancel(job)}
                    className="px-3 py-1.5 rounded-lg border border-red-200 text-red-600 inline-flex items-center gap-1 font-semibold"
                  >
                    <Trash2 size={12} /> Cancel
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleCreate}
            className="bg-white dark:bg-gray-900 rounded-2xl max-w-md w-full p-5 space-y-3 text-xs max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-black">New Reminder</h2>
              <button type="button" onClick={() => setShowModal(false)}>
                <X size={18} />
              </button>
            </div>
            <input
              required
              placeholder="Reminder title (e.g. Inspect irrigation valve)"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border dark:bg-gray-800 dark:border-gray-700"
            />
            <textarea
              required
              rows={2}
              placeholder="Description"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border dark:bg-gray-800 dark:border-gray-700"
            />
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="font-semibold">Date & Local Time</span>
                <input
                  required
                  type="datetime-local"
                  value={form.localDateTime}
                  onChange={(e) => setForm({ ...form, localDateTime: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border dark:bg-gray-800 dark:border-gray-700"
                />
              </label>
              <label className="space-y-1">
                <span className="font-semibold">Timezone (IANA)</span>
                <input
                  required
                  value={form.timezone}
                  onChange={(e) => setForm({ ...form, timezone: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border dark:bg-gray-800 dark:border-gray-700"
                />
              </label>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="font-semibold">Category</span>
                <select
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border dark:bg-gray-800 dark:border-gray-700"
                >
                  <option value="schedule">Farm Activity</option>
                  <option value="finance">Finance Due</option>
                  <option value="marketplace">Marketplace</option>
                  <option value="equipment">Equipment Rental</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-semibold">Advance Notice (min)</span>
                <input
                  type="number"
                  min="0"
                  max="43200"
                  value={form.advanceMinutes}
                  onChange={(e) => setForm({ ...form, advanceMinutes: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border dark:bg-gray-800 dark:border-gray-700"
                />
              </label>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="font-semibold">Repeat</span>
                <select
                  value={form.frequency}
                  onChange={(e) => setForm({ ...form, frequency: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border dark:bg-gray-800 dark:border-gray-700"
                >
                  <option value="none">One-time</option>
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                  <option value="weekdays">Weekdays</option>
                  <option value="monthly">Monthly</option>
                </select>
              </label>
              {form.frequency !== 'none' && (
                <label className="space-y-1">
                  <span className="font-semibold">Repeat Until (optional)</span>
                  <input
                    type="date"
                    value={form.until}
                    onChange={(e) => setForm({ ...form, until: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border dark:bg-gray-800 dark:border-gray-700"
                  />
                </label>
              )}
            </div>
            <p className="text-[11px] text-gray-500">
              Reminders deliver in-app to Smart Alerts. External SMS/email/WhatsApp providers are
              not configured.
            </p>
            <button type="submit" className="btn-primary w-full py-2.5 rounded-xl font-black">
              Save Reminder
            </button>
          </form>
        </div>
      )}
    </div>
  );
};

export default Schedules;
