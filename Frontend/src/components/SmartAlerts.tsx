import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Bell,
  CheckCheck,
  ChevronRight,
  Cpu,
  Leaf,
  Satellite,
  TrendingUp,
  X,
  Check,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react';
import { API_URL } from '../config';
import { getFriendlyApiError } from '../utils/apiError';
import { getInMemoryToken } from '../lib/authToken';

interface AlertItem {
  _id: string;
  title: string;
  description: string;
  severity: 'info' | 'warning' | 'critical';
  category: 'disease' | 'satellite' | 'iot' | 'market' | 'agronomic';
  sourceRoute: string;
  provenance: string;
  read: boolean;
  dismissed: boolean;
  createdAt: string;
}

const categoryIcon = (category: AlertItem['category']) => {
  switch (category) {
    case 'disease':
      return <Leaf size={15} />;
    case 'satellite':
      return <Satellite size={15} />;
    case 'iot':
      return <Cpu size={15} />;
    case 'market':
      return <TrendingUp size={15} />;
    default:
      return <AlertTriangle size={15} />;
  }
};

const severityStyles = (severity: AlertItem['severity']) => {
  if (severity === 'critical') {
    return {
      bg: 'bg-red-50/80 dark:bg-red-900/20 border-red-200 dark:border-red-800',
      text: 'text-red-700 dark:text-red-300',
      badge: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300',
    };
  }
  if (severity === 'warning') {
    return {
      bg: 'bg-amber-50/80 dark:bg-amber-900/20 border-amber-200 dark:border-amber-800',
      text: 'text-amber-700 dark:text-amber-300',
      badge: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300',
    };
  }
  return {
    bg: 'bg-gray-50/80 dark:bg-gray-800/50 border-gray-200 dark:border-gray-700',
    text: 'text-primary-700 dark:text-primary-300',
    badge: 'bg-primary-50 text-primary-700 dark:bg-primary-900/30 dark:text-primary-300',
  };
};

interface SmartAlertsProps {
  onUnreadCountChange?: (count: number) => void;
  compact?: boolean;
}

const SmartAlerts: React.FC<SmartAlertsProps> = ({ onUnreadCountChange, compact = false }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [syncNote, setSyncNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const authHeaders = () => ({
    Authorization: `Bearer ${getInMemoryToken() || ''}`,
  });

  const loadAlerts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await axios.get(`${API_URL}/dashboard/alerts`, {
        headers: authHeaders(),
        timeout: 8000,
      });
      const list: AlertItem[] = Array.isArray(res.data?.data) ? res.data.data : [];
      const count = Number(res.data?.unreadCount ?? 0);
      setAlerts(list);
      setUnreadCount(count);
      onUnreadCountChange?.(count);
    } catch (err: unknown) {
      setError(getFriendlyApiError(err, 'Could not load alerts.'));
    } finally {
      setLoading(false);
    }
  }, [onUnreadCountChange]);

  const handleSyncAlerts = async () => {
    if (syncing) return;
    setSyncing(true);
    setError(null);
    setSyncNote(null);
    try {
      const res = await axios.post(
        `${API_URL}/dashboard/alerts/sync`,
        {},
        { headers: authHeaders(), timeout: 10000 }
      );
      const created = Number(res.data?.createdCount ?? 0);
      setSyncNote(
        created > 0
          ? t('smartAlerts.syncedCount', 'Synced: {{count}} new alert(s) added.', { count: created })
          : t('smartAlerts.upToDate', 'Already up to date.')
      );
      await loadAlerts();
    } catch (err: unknown) {
      setError(getFriendlyApiError(err, 'Could not sync alerts.'));
    } finally {
      setSyncing(false);
    }
  };

  useEffect(() => {
    void loadAlerts();
  }, [loadAlerts]);

  const handleMarkRead = async (alertId: string) => {
    try {
      await axios.patch(
        `${API_URL}/dashboard/alerts/${alertId}/read`,
        {},
        { headers: authHeaders() }
      );
      setAlerts((prev) => prev.map((a) => (a._id === alertId ? { ...a, read: true } : a)));
      setUnreadCount((c) => {
        const next = Math.max(0, c - 1);
        onUnreadCountChange?.(next);
        return next;
      });
    } catch {
      setError('Could not mark alert as read.');
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await axios.post(`${API_URL}/dashboard/alerts/read-all`, {}, { headers: authHeaders() });
      setAlerts((prev) => prev.map((a) => ({ ...a, read: true })));
      setUnreadCount(0);
      onUnreadCountChange?.(0);
    } catch {
      setError('Could not update alerts.');
    }
  };

  const handleDismiss = async (alertId: string) => {
    try {
      const target = alerts.find((a) => a._id === alertId);
      await axios.patch(
        `${API_URL}/dashboard/alerts/${alertId}/dismiss`,
        {},
        { headers: authHeaders() }
      );
      setAlerts((prev) => prev.filter((a) => a._id !== alertId));
      if (target && !target.read) {
        setUnreadCount((c) => {
          const next = Math.max(0, c - 1);
          onUnreadCountChange?.(next);
          return next;
        });
      }
    } catch {
      setError('Could not dismiss alert.');
    }
  };

  if (compact) {
    const visibleAlerts = alerts.slice(0, 3);
    return (
      <div className="af-panel p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-[var(--af-sage-soft)] flex items-center justify-center text-[var(--af-primary)] shrink-0">
              <Bell size={14} />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-[var(--af-text)] leading-tight truncate">
                {t('smartAlerts.title', 'Smart Alerts')}
              </h3>
              <p className="text-[11px] text-[var(--af-text-muted)] truncate">
                {t('smartAlerts.subtitle', 'Evidence-backed updates')}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {unreadCount > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-[#c58a62]/20 text-[#c58a62] text-[10px] font-bold">
                {t('smartAlerts.unread', '{{count}} unread', { count: unreadCount })}
              </span>
            )}
            <button
              type="button"
              disabled={syncing}
              onClick={() => void handleSyncAlerts()}
              className="af-btn-ghost px-2.5 py-1 rounded-lg text-[10px] font-semibold flex items-center gap-1 disabled:opacity-50"
              title={t('smartAlerts.sync', 'Sync')}
            >
              <RefreshCw size={11} className={syncing ? 'animate-spin' : ''} />
              {syncing ? t('smartAlerts.syncing', 'Syncing…') : t('smartAlerts.sync', 'Sync')}
            </button>
          </div>
        </div>

        {syncNote && !error && (
          <div className="px-2.5 py-1.5 rounded-lg bg-[var(--af-sage-soft)] text-[11px] text-[var(--af-text)]">
            {syncNote}
          </div>
        )}

        {error && (
          <div className="px-2.5 py-1.5 rounded-lg bg-red-500/10 border border-red-500/30 text-[11px] text-red-600 dark:text-red-300">
            {error}
          </div>
        )}

        {loading ? (
          <p className="text-xs text-[var(--af-text-muted)] py-2">
            {t('smartAlerts.loading', 'Loading alerts…')}
          </p>
        ) : visibleAlerts.length === 0 ? (
          <div className="flex items-center gap-3 px-3 py-2.5 rounded-xl bg-[var(--af-surface-warm)] border border-[var(--af-border)]">
            <Check size={15} className="text-[var(--af-primary)] shrink-0" />
            <p className="text-xs text-[var(--af-text-secondary)] leading-snug">
              {t(
                'smartAlerts.allClear',
                'All clear — no active alerts from your scans, satellite readings, devices, or market records.'
              )}
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {visibleAlerts.map((alert) => {
              const st = severityStyles(alert.severity);
              return (
                <div
                  key={alert._id}
                  className={`p-2.5 rounded-xl border ${st.bg} ${alert.read ? 'opacity-75' : ''}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => navigate(alert.sourceRoute)}
                      className={`text-left text-xs font-semibold ${st.text} hover:underline flex items-center gap-1 min-w-0`}
                    >
                      <span className="truncate">{alert.title}</span>
                      <ChevronRight size={12} className="shrink-0" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDismiss(alert._id)}
                      className="p-0.5 rounded text-[var(--af-text-muted)] hover:text-red-500 shrink-0"
                      aria-label={t('common.close', 'Dismiss')}
                    >
                      <X size={12} />
                    </button>
                  </div>
                  <p className="text-[11px] text-[var(--af-text-secondary)] mt-0.5 line-clamp-2">
                    {alert.description}
                  </p>
                  <div className="flex items-center justify-between gap-2 mt-1.5 text-[10px] text-[var(--af-text-muted)]">
                    <span className="truncate">{alert.provenance}</span>
                    {!alert.read && (
                      <button
                        type="button"
                        onClick={() => void handleMarkRead(alert._id)}
                        className="af-link font-semibold hover:underline shrink-0"
                      >
                        {t('smartAlerts.markRead', 'Mark read')}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
            {alerts.length > 0 && unreadCount > 0 && (
              <button
                type="button"
                onClick={() => void handleMarkAllRead()}
                className="pt-1 w-full text-[11px] font-semibold af-link hover:underline flex items-center justify-center gap-1"
              >
                <CheckCheck size={13} /> {t('smartAlerts.markAllRead', 'Mark all read')}
              </button>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="card h-full flex flex-col">
      <div className="flex items-center justify-between gap-2 mb-4">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-primary-50 dark:bg-primary-900/30 flex items-center justify-center text-primary-600">
            <Bell size={16} />
          </div>
          <div>
            <h3 className="section-header leading-tight">Smart Alerts &amp; Notifications</h3>
            <p className="text-[10px] text-gray-400">
              Evidence-backed updates from your real records
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          {unreadCount > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300 text-[10px] font-bold">
              {unreadCount} unread
            </span>
          )}
          <button
            type="button"
            disabled={syncing}
            onClick={() => void handleSyncAlerts()}
            className="px-2.5 py-1 rounded-lg border border-primary-200 dark:border-primary-800 bg-primary-50/70 dark:bg-primary-900/20 text-primary-700 dark:text-primary-300 text-[10px] font-bold flex items-center gap-1 disabled:opacity-50"
            title="Check records for new alerts"
          >
            <RefreshCw size={11} className={syncing ? 'animate-spin' : ''} />
            {syncing ? 'Syncing…' : 'Sync alerts'}
          </button>
        </div>
      </div>

      {syncNote && !error && (
        <div className="mb-3 p-2 rounded-xl bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800 text-[11px] text-emerald-700 dark:text-emerald-300">
          {syncNote}
        </div>
      )}

      {error && (
        <div className="mb-3 p-2.5 rounded-xl bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-[11px] text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="py-8 text-center text-xs text-gray-400">Loading alerts…</div>
      ) : alerts.length === 0 ? (
        <div className="py-8 text-center space-y-1.5">
          <Bell className="mx-auto text-gray-300" size={24} />
          <p className="text-xs font-bold text-gray-600 dark:text-gray-300">No active alerts</p>
          <p className="text-[11px] text-gray-400">
            Alerts appear here only from verified scans, satellite observations, devices, or market
            data.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5 flex-1 overflow-y-auto max-h-96 pr-1">
          {alerts.map((alert) => {
            const st = severityStyles(alert.severity);
            return (
              <div
                key={alert._id}
                className={`p-3 rounded-xl border transition-all ${st.bg} ${
                  alert.read ? 'opacity-75' : 'ring-1 ring-primary-200 dark:ring-primary-800'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <div
                    className={`mt-0.5 w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0 bg-white dark:bg-gray-900 shadow-sm ${st.text}`}
                  >
                    {categoryIcon(alert.category)}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => navigate(alert.sourceRoute)}
                        className={`text-left text-xs font-bold ${st.text} hover:underline flex items-center gap-1`}
                      >
                        <span className="truncate">{alert.title}</span>
                        <ChevronRight size={12} className="shrink-0" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDismiss(alert._id)}
                        className="p-0.5 rounded text-gray-400 hover:text-red-500 shrink-0"
                        title="Dismiss alert"
                      >
                        <X size={13} />
                      </button>
                    </div>
                    <p className="text-[11px] text-gray-600 dark:text-gray-300 mt-0.5 leading-relaxed">
                      {alert.description}
                    </p>
                    <div className="flex flex-wrap items-center justify-between gap-2 mt-2 text-[10px] text-gray-400">
                      <span className="truncate">
                        {alert.provenance} • {new Date(alert.createdAt).toLocaleDateString()}
                      </span>
                      {!alert.read && (
                        <button
                          type="button"
                          onClick={() => void handleMarkRead(alert._id)}
                          className="text-primary-600 font-bold hover:underline flex items-center gap-0.5"
                        >
                          <Check size={11} /> Mark read
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {alerts.length > 0 && unreadCount > 0 && (
        <button
          type="button"
          onClick={() => void handleMarkAllRead()}
          className="mt-3 pt-2.5 w-full text-xs font-bold text-primary-600 hover:text-primary-700 flex items-center justify-center gap-1.5 border-t border-gray-100 dark:border-gray-800"
        >
          <CheckCheck size={14} /> Mark all as read
        </button>
      )}
    </div>
  );
};

export default SmartAlerts;
