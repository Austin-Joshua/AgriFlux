import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { useTranslation } from 'react-i18next';
import { Bell, CalendarClock, Pause, Play, Plus, Trash2, X } from 'lucide-react';
import { toast } from 'react-toastify';
import { API_URL } from '../config';
import { useAuth } from '../context/AuthContext';
import SEO from '../components/SEO';
import { formatLocalizedDate, formatLocalizedNumber } from '../utils/localeFormat';
import { getInMemoryToken } from '../lib/authToken';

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
  const token = getInMemoryToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
};

const statusBadgeStyle = (status: string, paused?: boolean): React.CSSProperties => {
  if (paused) {
    return {
      backgroundColor: 'var(--af-gold-soft)',
      color: 'var(--af-text)',
      borderColor: 'var(--af-gold)',
    };
  }
  switch (status) {
    case 'scheduled':
      return {
        backgroundColor: 'var(--af-periwinkle-soft)',
        color: 'var(--af-text)',
        borderColor: 'var(--af-periwinkle)',
      };
    case 'processing':
      return {
        backgroundColor: 'var(--af-gold-soft)',
        color: 'var(--af-text)',
        borderColor: 'var(--af-gold)',
      };
    case 'completed':
      return {
        backgroundColor: 'var(--af-emerald-soft)',
        color: 'var(--af-text)',
        borderColor: 'var(--af-emerald)',
      };
    case 'failed':
      return {
        backgroundColor: 'var(--af-burgundy-soft)',
        color: 'var(--af-text)',
        borderColor: 'var(--af-burgundy-highlight)',
      };
    default:
      return {
        backgroundColor: 'var(--af-card-elevated)',
        color: 'var(--af-text-secondary)',
        borderColor: 'var(--af-border-strong)',
      };
  }
};

const Schedules: React.FC = () => {
  const { t, i18n } = useTranslation();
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
      setError(msg || t('schedulesPage.loadError', 'Could not load scheduled reminders.'));
    } finally {
      setLoading(false);
    }
  }, [user, filter, t]);

  useEffect(() => {
    void loadJobs();
  }, [loadJobs]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && showModal) setShowModal(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showModal]);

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
      toast.success(t('schedulesPage.createdToast', 'Reminder scheduled.'));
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
      toast.error(msg || t('schedulesPage.createError', 'Could not create reminder.'));
    }
  };

  const handleTogglePause = async (job: ScheduledJobItem) => {
    try {
      await axios.patch(
        `${API_URL}/scheduler/jobs/${job._id}`,
        { paused: !job.recurrence?.paused },
        { headers: authHeaders() }
      );
      toast.success(
        job.recurrence?.paused
          ? t('schedulesPage.resumedToast', 'Schedule resumed.')
          : t('schedulesPage.pausedToast', 'Schedule paused.')
      );
      void loadJobs();
    } catch {
      toast.error(t('schedulesPage.updateError', 'Could not update schedule.'));
    }
  };

  const handleCancel = async (job: ScheduledJobItem) => {
    try {
      await axios.post(
        `${API_URL}/scheduler/jobs/${job._id}/cancel`,
        {},
        { headers: authHeaders() }
      );
      toast.success(t('schedulesPage.cancelledToast', 'Reminder cancelled.'));
      void loadJobs();
    } catch {
      toast.error(t('schedulesPage.cancelError', 'Could not cancel reminder.'));
    }
  };

  return (
    <div className="af-dash space-y-5">
      <SEO
        title={`${t('schedulesPage.title', 'Reminders & Schedules')} — AgriFlux`}
        description="Timezone-aware recurring reminders and automated in-app notifications."
      />

      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="page-header flex items-center gap-2.5">
            <CalendarClock style={{ color: 'var(--af-heading-secondary)' }} size={24} />
            <span>{t('schedulesPage.title', 'Reminders & Schedules')}</span>
          </h1>
          <p className="text-sm text-[var(--af-text-secondary)] mt-1">
            {t(
              'schedulesPage.subtitle',
              'Explicitly scheduled, timezone-aware in-app reminders processed automatically in the background.'
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowModal(true)}
          className="af-btn-primary inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs shrink-0"
        >
          <Plus size={15} /> {t('schedulesPage.createBtn', 'Create Reminder')}
        </button>
      </div>

      {/* Filter Chips */}
      <div className="flex gap-2 flex-wrap">
        {(['all', 'scheduled', 'completed', 'cancelled'] as const).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
              filter === f ? 'af-btn-primary' : 'af-btn-ghost'
            }`}
          >
            {t(`schedulesPage.filters.${f}`, f.charAt(0).toUpperCase() + f.slice(1))}
          </button>
        ))}
      </div>

      {error && (
        <div
          role="alert"
          className="p-3.5 rounded-xl border text-xs font-semibold"
          style={{
            backgroundColor: 'var(--af-burgundy-soft)',
            borderColor: 'var(--af-burgundy-highlight)',
            color: 'var(--af-text)',
          }}
        >
          {error}
        </div>
      )}

      {loading ? (
        <div className="af-panel py-10 text-center text-xs text-[var(--af-text-muted)]">
          {t('schedulesPage.loading', 'Loading reminders…')}
        </div>
      ) : jobs.length === 0 ? (
        <div className="af-panel py-12 px-6 text-center space-y-2.5">
          <div
            className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center"
            style={{ backgroundColor: 'var(--af-gold-soft)', color: 'var(--af-gold)' }}
          >
            <Bell size={22} />
          </div>
          <p className="text-sm font-bold text-[var(--af-text)]">
            {t('schedulesPage.emptyTitle', 'No scheduled reminders yet')}
          </p>
          <p className="text-xs text-[var(--af-text-secondary)] max-w-md mx-auto">
            {t(
              'schedulesPage.emptyDesc',
              'We never invent farming or payment dates. Create an explicit reminder when you need one.'
            )}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {jobs.map((job) => (
            <div
              key={job._id}
              className="af-panel p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
            >
              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-sm text-[var(--af-text)]">{job.title}</span>
                  <span
                    className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold border capitalize"
                    style={statusBadgeStyle(job.status, job.recurrence?.paused)}
                  >
                    {job.recurrence?.paused
                      ? t('schedulesPage.paused', 'paused')
                      : t(`schedulesPage.filters.${job.status}`, job.status)}
                  </span>
                  {job.recurrence?.frequency && job.recurrence.frequency !== 'none' && (
                    <span className="af-badge-gold px-2.5 py-0.5 rounded-full text-[10px] font-semibold">
                      {t('schedulesPage.repeats', 'Repeats {{freq}}', {
                        freq: job.recurrence.frequency,
                      })}
                    </span>
                  )}
                </div>
                <p className="text-[var(--af-text-secondary)] leading-relaxed">{job.description}</p>
                <p className="af-mono text-[11px] text-[var(--af-text-muted)]">
                  {formatLocalizedDate(job.localDateTime, i18n.language, {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}{' '}
                  ({job.timezone}) · {t('schedulesPage.runs', 'Runs')}:{' '}
                  {formatLocalizedNumber(job.executionCount, i18n.language)}
                </p>
              </div>
              {job.status === 'scheduled' && (
                <div className="flex gap-2 shrink-0">
                  {job.recurrence?.frequency !== 'none' && (
                    <button
                      type="button"
                      onClick={() => void handleTogglePause(job)}
                      className="af-btn-ghost px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 text-xs"
                    >
                      {job.recurrence?.paused ? <Play size={12} /> : <Pause size={12} />}
                      {job.recurrence?.paused
                        ? t('schedulesPage.resume', 'Resume')
                        : t('schedulesPage.pause', 'Pause')}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleCancel(job)}
                    className="af-badge-burgundy px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 text-xs font-semibold hover:opacity-90 transition-opacity"
                  >
                    <Trash2 size={12} /> {t('common.cancel', 'Cancel')}
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {showModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowModal(false);
          }}
        >
          <form
            onSubmit={handleCreate}
            role="dialog"
            aria-modal="true"
            aria-label={t('schedulesPage.modalTitle', 'New Reminder')}
            className="rounded-2xl max-w-md w-full p-5 space-y-3.5 text-xs max-h-[90vh] overflow-y-auto af-scrollbar border shadow-2xl"
            style={{
              backgroundColor: 'var(--af-surface-popover)',
              borderColor: 'var(--af-border-strong)',
              color: 'var(--af-text)',
            }}
          >
            <div className="flex items-center justify-between pb-2 border-b border-[var(--af-border)]">
              <h2 className="section-header text-base text-[var(--af-heading-primary)]">
                {t('schedulesPage.modalTitle', 'New Reminder')}
              </h2>
              <button
                type="button"
                aria-label={t('common.close', 'Close')}
                onClick={() => setShowModal(false)}
                className="p-1 rounded-lg text-[var(--af-text-muted)] hover:text-[var(--af-text)] hover:bg-[var(--af-card-elevated)]"
              >
                <X size={18} />
              </button>
            </div>
            <input
              required
              placeholder={t(
                'schedulesPage.titlePlaceholder',
                'Reminder title (e.g. Inspect irrigation valve)'
              )}
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              className="af-input w-full px-3 py-2"
            />
            <textarea
              required
              rows={2}
              placeholder={t('schedulesPage.descPlaceholder', 'Description')}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="af-input w-full px-3 py-2"
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label className="space-y-1">
                <span className="font-semibold text-[var(--af-text-secondary)]">
                  {t('schedulesPage.dateTimeLabel', 'Date & Local Time')}
                </span>
                <input
                  required
                  type="datetime-local"
                  value={form.localDateTime}
                  onChange={(e) => setForm({ ...form, localDateTime: e.target.value })}
                  className="af-input w-full px-3 py-2"
                />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-[var(--af-text-secondary)]">
                  {t('schedulesPage.tzLabel', 'Timezone (IANA)')}
                </span>
                <input
                  required
                  value={form.timezone}
                  onChange={(e) => setForm({ ...form, timezone: e.target.value })}
                  className="af-input af-mono w-full px-3 py-2"
                />
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label className="space-y-1">
                <span className="font-semibold text-[var(--af-text-secondary)]">
                  {t('schedulesPage.categoryLabel', 'Category')}
                </span>
                <select
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                  className="af-input w-full px-3 py-2"
                >
                  <option value="schedule">
                    {t('schedulesPage.catSchedule', 'Farm Activity')}
                  </option>
                  <option value="finance">{t('schedulesPage.catFinance', 'Finance Due')}</option>
                  <option value="marketplace">
                    {t('schedulesPage.catMarketplace', 'Marketplace')}
                  </option>
                  <option value="equipment">
                    {t('schedulesPage.catEquipment', 'Equipment Rental')}
                  </option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-[var(--af-text-secondary)]">
                  {t('schedulesPage.advanceLabel', 'Advance Notice (min)')}
                </span>
                <input
                  type="number"
                  min="0"
                  max="43200"
                  value={form.advanceMinutes}
                  onChange={(e) => setForm({ ...form, advanceMinutes: e.target.value })}
                  className="af-input af-mono w-full px-3 py-2"
                />
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label className="space-y-1">
                <span className="font-semibold text-[var(--af-text-secondary)]">
                  {t('schedulesPage.repeatLabel', 'Repeat')}
                </span>
                <select
                  value={form.frequency}
                  onChange={(e) => setForm({ ...form, frequency: e.target.value })}
                  className="af-input w-full px-3 py-2"
                >
                  <option value="none">{t('schedulesPage.freqNone', 'One-time')}</option>
                  <option value="daily">{t('schedulesPage.freqDaily', 'Daily')}</option>
                  <option value="weekly">{t('schedulesPage.freqWeekly', 'Weekly')}</option>
                  <option value="weekdays">{t('schedulesPage.freqWeekdays', 'Weekdays')}</option>
                  <option value="monthly">{t('schedulesPage.freqMonthly', 'Monthly')}</option>
                </select>
              </label>
              {form.frequency !== 'none' && (
                <label className="space-y-1">
                  <span className="font-semibold text-[var(--af-text-secondary)]">
                    {t('schedulesPage.repeatUntilLabel', 'Repeat Until (optional)')}
                  </span>
                  <input
                    type="date"
                    value={form.until}
                    onChange={(e) => setForm({ ...form, until: e.target.value })}
                    className="af-input w-full px-3 py-2"
                  />
                </label>
              )}
            </div>
            <p className="text-[11px] text-[var(--af-text-muted)] leading-relaxed">
              {t(
                'schedulesPage.deliveryNote',
                'Reminders deliver in-app to Smart Alerts. External SMS/email/WhatsApp providers are not configured.'
              )}
            </p>
            <button type="submit" className="af-btn-primary w-full py-2.5 rounded-xl text-xs">
              {t('schedulesPage.saveBtn', 'Save Reminder')}
            </button>
          </form>
        </div>
      )}
    </div>
  );
};

export default Schedules;
