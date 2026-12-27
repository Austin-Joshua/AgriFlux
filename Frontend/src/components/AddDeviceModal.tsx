import React, { useState } from 'react';
import axios from 'axios';
import { useTranslation } from 'react-i18next';
import { Cpu, Copy, CheckCircle2, AlertTriangle, X, Loader2 } from 'lucide-react';
import { API_URL } from '../config';

interface AddDeviceModalProps {
  isOpen: boolean;
  farmId: string;
  fieldId: string;
  fieldName?: string;
  onClose: () => void;
  onRegistered: (deviceId: string) => void;
}

const AddDeviceModal: React.FC<AddDeviceModalProps> = ({
  isOpen,
  farmId,
  fieldId,
  fieldName,
  onClose,
  onRegistered,
}) => {
  const { t } = useTranslation();
  const [deviceId, setDeviceId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [provisionedToken, setProvisionedToken] = useState<string | null>(null);
  const [provisionedId, setProvisionedId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  if (!isOpen) return null;

  const handleClose = () => {
    const registered = provisionedId;
    setDeviceId('');
    setError(null);
    setProvisionedToken(null);
    setProvisionedId(null);
    setCopied(false);
    onClose();
    if (registered) {
      onRegistered(registered);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = deviceId.trim();
    if (!/^[a-zA-Z0-9_-]{3,64}$/.test(cleaned)) {
      setError(
        t(
          'irrigation.addDeviceInvalidId',
          'Device ID must be 3–64 characters (letters, numbers, underscore, or hyphen).'
        )
      );
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const token = localStorage.getItem('agriflux-token');
      const res = await axios.post(
        `${API_URL}/farms/${farmId}/devices`,
        {
          deviceId: cleaned,
          fieldId,
          deviceType: 'esp32_soil_node',
        },
        {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          timeout: 15000,
        }
      );
      const oneTimeToken = res.data?.deviceToken;
      if (!oneTimeToken) {
        throw new Error('Server did not return a device token.');
      }
      // Keep the one-time credential strictly in React memory — never persist to browser storage.
      setProvisionedId(cleaned);
      setProvisionedToken(String(oneTimeToken));
    } catch (err) {
      const msg =
        axios.isAxiosError(err) && err.response?.data?.message
          ? String(err.response.data.message)
          : t('irrigation.addDeviceFailed', 'Could not register device. Please try again.');
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopy = async () => {
    if (!provisionedToken) return;
    try {
      await navigator.clipboard.writeText(provisionedToken);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[130] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-device-modal-title"
      onClick={handleClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-[var(--af-border-strong)] bg-[var(--af-surface-popover)] p-6 space-y-4 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 flex items-center justify-center">
              <Cpu size={18} className="text-emerald-600 dark:text-emerald-400" />
            </div>
            <div>
              <h2
                id="add-device-modal-title"
                className="text-base font-bold text-[var(--af-text)]"
              >
                {t('irrigation.addDeviceTitle', 'Add Sensor / Pump Device')}
              </h2>
              {fieldName && (
                <p className="text-xs text-[var(--af-text-secondary)]">{fieldName}</p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label={t('common.close', 'Close')}
            className="p-1.5 rounded-lg text-[var(--af-text-muted)] hover:text-[var(--af-text)]"
          >
            <X size={18} />
          </button>
        </div>

        {provisionedToken && provisionedId ? (
          <div className="space-y-3">
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-start gap-2 text-xs text-amber-800 dark:text-amber-200">
              <AlertTriangle size={16} className="shrink-0 mt-0.5" />
              <p>
                {t(
                  'irrigation.addDeviceTokenOnce',
                  'Copy this token into your ESP32 firmware now. For security, it will never be shown again.'
                )}
              </p>
            </div>

            <div className="space-y-1">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--af-text-muted)]">
                {t('irrigation.deviceIdLabel', 'Device ID')}
              </p>
              <p className="font-mono text-xs px-3 py-2 rounded-lg bg-[var(--af-card-botanical)] border border-[var(--af-border)] text-[var(--af-text)] break-all">
                {provisionedId}
              </p>
            </div>

            <div className="space-y-1">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--af-text-muted)]">
                {t('irrigation.deviceTokenLabel', 'One-time Device Token')}
              </p>
              <div className="flex items-center gap-2">
                <code className="flex-1 font-mono text-[11px] px-3 py-2 rounded-lg bg-[var(--af-card-botanical)] border border-[var(--af-border)] text-[var(--af-text)] break-all select-all">
                  {provisionedToken}
                </code>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="shrink-0 px-3 py-2 rounded-lg border border-[var(--af-border)] bg-[var(--af-card-elevated)] hover:bg-[var(--af-card-interactive)] text-xs font-semibold text-[var(--af-text)] inline-flex items-center gap-1"
                >
                  {copied ? <CheckCircle2 size={14} className="text-emerald-500" /> : <Copy size={14} />}
                  <span>{copied ? t('common.copied', 'Copied') : t('common.copy', 'Copy')}</span>
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={handleClose}
              className="af-btn-primary w-full h-10 rounded-xl text-xs font-semibold"
            >
              {t('irrigation.addDeviceDone', 'I Saved My Token — Done')}
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3">
            <p className="text-xs text-[var(--af-text-secondary)]">
              {t(
                'irrigation.addDeviceDesc',
                'Register an ESP32 node for this field. You will receive a unique token once to configure your device.'
              )}
            </p>

            {error && (
              <p
                role="alert"
                className="text-xs text-rose-600 dark:text-rose-400 bg-rose-500/10 border border-rose-500/30 rounded-lg px-3 py-2"
              >
                {error}
              </p>
            )}

            <div className="space-y-1">
              <label
                htmlFor="add-device-id-input"
                className="text-xs font-semibold text-[var(--af-text)] block"
              >
                {t('irrigation.deviceIdLabel', 'Device ID')}
              </label>
              <input
                id="add-device-id-input"
                type="text"
                value={deviceId}
                onChange={(e) => setDeviceId(e.target.value)}
                placeholder="e.g. esp32-south-paddy-01"
                className="af-input w-full h-10 px-3 text-sm font-mono"
                autoComplete="off"
                required
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={handleClose}
                className="af-btn-ghost h-10 px-4 rounded-xl text-xs font-semibold"
              >
                {t('common.cancel', 'Cancel')}
              </button>
              <button
                id="add-device-submit"
                type="submit"
                disabled={submitting}
                className="af-btn-primary h-10 px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5"
              >
                {submitting && <Loader2 size={14} className="animate-spin" />}
                <span>
                  {submitting
                    ? t('irrigation.addDeviceSaving', 'Registering...')
                    : t('irrigation.addDeviceSubmit', 'Register Device')}
                </span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};

export default AddDeviceModal;
