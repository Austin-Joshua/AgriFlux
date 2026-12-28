import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { useTranslation } from 'react-i18next';
import { API_URL } from '../config';
import {
  Droplets,
  AlertTriangle,
  Zap,
  Activity,
  Wifi,
  WifiOff,
  Thermometer,
  Cloud,
  CheckCircle2,
  ArrowUpRight,
  ArrowRight,
  Plus,
} from 'lucide-react';
import { motion } from 'framer-motion';
import ReportModal from '../components/ReportModal';
import AddDeviceModal from '../components/AddDeviceModal';
import { useIoT } from '../hooks/useIoT';
import FieldSelector, { SelectedFieldContext } from '../components/FieldSelector';
import { toast } from 'react-toastify';
import { localizeCrop } from '../utils/marketLocale';
import { getInMemoryToken } from '../lib/authToken';

const IrrigationIntelligence: React.FC = () => {
  const { t, i18n } = useTranslation();
  const [isToggling, setIsToggling] = useState(false);
  const [selectedFieldCtx, setSelectedFieldCtx] = useState<SelectedFieldContext>({
    farm: null,
    field: null,
    coordinates: null,
  });
  const [linkedDeviceId, setLinkedDeviceId] = useState<string | undefined>(undefined);
  const [deviceLookupError, setDeviceLookupError] = useState<string | null>(null);
  const [showAddDevice, setShowAddDevice] = useState(false);

  useEffect(() => {
    let active = true;
    const farmId = selectedFieldCtx.farm?._id;
    const fieldId = selectedFieldCtx.field?._id;
    if (!farmId || !fieldId) {
      setLinkedDeviceId(undefined);
      setDeviceLookupError(null);
      return;
    }
    const loadDevices = async () => {
      try {
        const token = getInMemoryToken();
        const res = await axios.get(`${API_URL}/farms/${farmId}/devices`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          timeout: 8000,
        });
        if (!active) return;
        const list = Array.isArray(res.data?.data) ? res.data.data : [];
        const match = list.find(
          (d: { fieldId?: string; deviceId?: string; status?: string }) =>
            String(d.fieldId) === String(fieldId) && d.status !== 'revoked'
        );
        setLinkedDeviceId(match?.deviceId);
        setDeviceLookupError(null);
      } catch {
        if (!active) return;
        setLinkedDeviceId(undefined);
        setDeviceLookupError(
          t('irrigation.deviceLookupFailed', 'Could not check linked IoT devices for this field.')
        );
      }
    };
    loadDevices();
    return () => {
      active = false;
    };
  }, [selectedFieldCtx.farm?._id, selectedFieldCtx.field?._id, t]);

  const {
    moisture,
    temperature,
    humidity,
    pumpActive,
    pumpStatus,
    pumpStateUnknown,
    lateAckNotice,
    lateAckNoticeMeta,
    controlErrorNotice,
    togglePump,
    stopPump,
    lastSync,
    isLiveMode,
    isOnline,
    isStale,
    pendingAck,
    controlError,
    isLoading,
    socketConnected,
    canControl,
    canStopPump,
    noDeviceReason,
  } = useIoT({
    fieldId: selectedFieldCtx.field?._id,
    deviceId: linkedDeviceId,
  });

  const [reportModal, setReportModal] = useState<{
    isOpen: boolean;
    title: string;
    content: React.ReactNode;
    type: 'success' | 'warning' | 'info';
  }>({
    isOpen: false,
    title: '',
    content: null,
    type: 'info',
  });

  const [cropType, setCropType] = useState('Rice');
  const [soilType, setSoilType] = useState('Sandy Loam');

  // Derived Status Indicators
  const getMoistureStatus = () => {
    if (moisture === null)
      return {
        label: t('irrigation.noReading', 'No Live Reading'),
        color: 'text-[var(--af-text-muted)]',
        badge: 'badge-gray',
      };
    if (isStale)
      return {
        label: t('irrigation.staleTelemetry', 'Stale Sensor Reading (>15m) — Verification Required'),
        color: 'text-amber-600 dark:text-amber-400',
        badge: 'badge-yellow',
      };
    if (moisture < 30)
      return {
        label: t('irrigation.statusDry', 'Dry Soil — Irrigation Active'),
        color: 'text-red-600',
        badge: 'badge-red',
      };
    if (moisture < 60)
      return {
        label: t('irrigation.statusOptimal', 'Optimal Moisture — Pump Off'),
        color: 'text-primary-600',
        badge: 'badge-green',
      };
    return {
      label: t('irrigation.statusSaturated', 'Saturated Soil — Drainage Mode'),
      color: 'text-blue-600',
      badge: 'badge-blue',
    };
  };

  const status = getMoistureStatus();

  const openReport = (label: string) => {
    let content: React.ReactNode = null;
    let type: 'success' | 'warning' | 'info' = 'info';

    if (label === 'Water Efficiency') {
      content = (
        <div className="space-y-4">
          <p>
            {t(
              'irrigation.efficiencyUnavailable',
              'No irrigation flow meter or historical water log is linked to this field, so efficiency and liters saved cannot be computed yet.'
            )}
          </p>
        </div>
      );
      type = 'info';
    } else if (label === 'Soil Moisture') {
      content = (
        <div className="space-y-4">
          <p>
            {t('irrigation.currentMoistureLevel', 'Current moisture level:')}{' '}
            <strong>
              {moisture === null
                ? '—'
                : `${moisture}% (${moisture > 40 ? t('irrigation.optimal', 'Optimal') : t('irrigation.low', 'Low')})`}
            </strong>
          </p>
          <p>
            {t('irrigation.madExplanation', 'Maintaining soil moisture within the "Management Allowed Depletion" (MAD) range ensures plants never reach the permanent wilting point.')}
          </p>
        </div>
      );
      type = 'info';
    }

    setReportModal({ isOpen: true, title: label, content, type });
  };

  return (
    <div className="space-y-6">
      <ReportModal
        isOpen={reportModal.isOpen}
        onClose={() => setReportModal((prev) => ({ ...prev, isOpen: false }))}
        title={reportModal.title}
        content={reportModal.content}
        type={reportModal.type}
      />
      {/* Header — Compact responsive header with Field Selector integrated top-right */}
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-3 mb-4">
        <div className="min-w-0">
          <h1 className="page-header flex items-center gap-2.5">
            <Droplets size={24} className="shrink-0" style={{ color: 'var(--af-primary)' }} />
            <span>{t('irrigation.title')}</span>
          </h1>
          <p className="text-[var(--af-text-secondary)] text-sm font-medium mt-1">
            {t('irrigation.subtitle')}
          </p>
          {isLiveMode && (
            <div className="flex flex-wrap items-center gap-2 mt-2">
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold tracking-tight whitespace-nowrap ${socketConnected ? 'bg-[var(--af-sage-soft)] text-[var(--af-text)] border border-[var(--af-border)]' : 'bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-700'}`}
              >
                {socketConnected ? <Wifi size={12} style={{ color: 'var(--af-primary)' }} /> : <WifiOff size={12} className="text-amber-600 dark:text-amber-400" />}
                {socketConnected ? t('irrigation.liveConnected', 'Live Connected') : t('irrigation.reconnecting', 'Reconnecting...')}
              </span>
              {!isOnline && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold tracking-tight whitespace-nowrap bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
                  <AlertTriangle size={12} className="text-rose-600 dark:text-rose-400" /> {t('irrigation.deviceOffline', 'Device Offline')}
                </span>
              )}
            </div>
          )}
        </div>

        {/* Display-only field selector relocated to top-right (never executes pump commands) */}
        <div className="w-full lg:w-auto lg:min-w-[260px] shrink-0">
          <FieldSelector
            value={selectedFieldCtx.field?._id || ''}
            onChange={setSelectedFieldCtx}
            autoSelectSingleField
          />
          {selectedFieldCtx.field && (
            <p className="mt-1 text-[11px] font-mono text-[var(--af-text-muted)] lg:text-right">
              {selectedFieldCtx.field.areaHectares} {t('fieldSelector.ha', 'ha')}
              {selectedFieldCtx.field.cropType
                ? ` · ${localizeCrop(selectedFieldCtx.field.cropType, i18n.language)}`
                : ''}
            </p>
          )}
        </div>
      </div>

      {/* Performance Banner for Offline state */}
      {isLiveMode && !isOnline && !isLoading && (
        <motion.div
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          className="p-3 bg-amber-50/80 dark:bg-amber-950/20 border border-amber-200/80 dark:border-amber-800/40 rounded-xl flex items-center gap-3"
        >
          <AlertTriangle className="text-amber-500 flex-shrink-0" size={18} />
          <p className="text-xs font-semibold text-amber-800 dark:text-amber-300">
            {t(
              'irrigation.deviceOfflineNotice',
              'No live telemetry available for the selected field. Connect and register an ESP32 sensor node to receive real measurements.'
            )}
          </p>
        </motion.div>
      )}

      {/* Status Cards — Symmetrical 4-Column Layout like Dashboard */}
      <div
        className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4 animate-slide-up-fade"
        style={{ animationDelay: '100ms' }}
      >
        <div
          onClick={() => openReport('Soil Moisture')}
          className="card-clickable group border-b-2 border-transparent hover:border-blue-500 p-3 sm:p-4 md:p-5"
          role="button"
          tabIndex={0}
        >
          <div className="flex items-start justify-between gap-1 mb-2">
            <div className="w-8 h-8 sm:w-10 sm:h-10 md:w-12 md:h-12 bg-blue-100 dark:bg-blue-900/30 rounded-lg sm:rounded-xl flex items-center justify-center shadow-sm flex-shrink-0 group-hover:scale-110 transition-transform duration-300 [&>svg]:w-4 [&>svg]:h-4 sm:[&>svg]:w-5 sm:[&>svg]:h-5 md:[&>svg]:w-[22px] md:[&>svg]:h-[22px]">
              <Droplets className="text-blue-600 dark:text-blue-400" />
            </div>
            <div className="flex flex-col items-end gap-0.5 min-w-0">
              <span className={`flex items-center justify-end gap-0.5 text-[11px] sm:text-xs md:text-sm font-bold tracking-tight text-right ${status.color}`}>
                <ArrowUpRight className="w-3 h-3 sm:w-3.5 sm:h-3.5 md:w-4 md:h-4 flex-shrink-0" />
                <span className="truncate">
                  {moisture === null
                    ? t('irrigation.noReading', 'No data')
                    : moisture >= 30 && moisture <= 60
                      ? t('irrigation.optimal', 'Optimal')
                      : t('irrigation.active', 'Active')}
                </span>
              </span>
              <span className="hidden sm:flex text-[9px] md:text-[10px] text-gray-400 group-hover:text-blue-500 items-center gap-0.5 transition-colors duration-200">
                {t('common.viewDetails', 'View details')} <ArrowRight size={9} className="group-hover:translate-x-0.5 transition-transform" />
              </span>
            </div>
          </div>
          <p className="text-gray-500 dark:text-gray-400 text-xs sm:text-sm font-medium mb-0.5 sm:mb-1 truncate">
            {t('irrigation.soilMoisture', 'Soil Moisture')}
          </p>
          <p className="text-lg sm:text-xl md:text-2xl font-bold text-blue-600 dark:text-blue-400 font-display truncate">
            {moisture === null ? '—' : `${moisture}%`}
          </p>
        </div>

        <div
          className="card-clickable group border-b-2 border-transparent hover:border-orange-500 p-3 sm:p-4 md:p-5"
          role="button"
          tabIndex={0}
        >
          <div className="flex items-start justify-between gap-1 mb-2">
            <div className="w-8 h-8 sm:w-10 sm:h-10 md:w-12 md:h-12 bg-orange-100 dark:bg-orange-900/30 rounded-lg sm:rounded-xl flex items-center justify-center shadow-sm flex-shrink-0 group-hover:scale-110 transition-transform duration-300 [&>svg]:w-4 [&>svg]:h-4 sm:[&>svg]:w-5 sm:[&>svg]:h-5 md:[&>svg]:w-[22px] md:[&>svg]:h-[22px]">
              <Thermometer className="text-orange-600 dark:text-orange-400" />
            </div>
            <div className="flex flex-col items-end gap-0.5 min-w-0">
              <span className="flex items-center justify-end gap-0.5 text-[11px] sm:text-xs md:text-sm font-bold tracking-tight text-right text-orange-600 dark:text-orange-400">
                <ArrowUpRight className="w-3 h-3 sm:w-3.5 sm:h-3.5 md:w-4 md:h-4 flex-shrink-0" />
                <span className="truncate">{t('irrigation.stable', 'Stable')}</span>
              </span>
              <span className="hidden sm:flex text-[9px] md:text-[10px] text-gray-400 group-hover:text-orange-500 items-center gap-0.5 transition-colors duration-200">
                {t('common.viewDetails', 'View details')} <ArrowRight size={9} className="group-hover:translate-x-0.5 transition-transform" />
              </span>
            </div>
          </div>
          <p className="text-gray-500 dark:text-gray-400 text-xs sm:text-sm font-medium mb-0.5 sm:mb-1 truncate">
            {t('irrigation.ambientTemp', 'Ambient Temp')}
          </p>
          <p className="text-lg sm:text-xl md:text-2xl font-bold text-orange-600 dark:text-orange-400 font-display truncate">
            {temperature === null ? '—' : `${temperature}°C`}
          </p>
        </div>

        <div
          className="card-clickable group border-b-2 border-transparent hover:border-teal-500 p-3 sm:p-4 md:p-5"
          role="button"
          tabIndex={0}
        >
          <div className="flex items-start justify-between gap-1 mb-2">
            <div className="w-8 h-8 sm:w-10 sm:h-10 md:w-12 md:h-12 bg-teal-100 dark:bg-teal-900/30 rounded-lg sm:rounded-xl flex items-center justify-center shadow-sm flex-shrink-0 group-hover:scale-110 transition-transform duration-300 [&>svg]:w-4 [&>svg]:h-4 sm:[&>svg]:w-5 sm:[&>svg]:h-5 md:[&>svg]:w-[22px] md:[&>svg]:h-[22px]">
              <Cloud className="text-teal-600 dark:text-teal-400" />
            </div>
            <div className="flex flex-col items-end gap-0.5 min-w-0">
              <span className="flex items-center justify-end gap-0.5 text-[11px] sm:text-xs md:text-sm font-bold tracking-tight text-right text-teal-600 dark:text-teal-400">
                <ArrowUpRight className="w-3 h-3 sm:w-3.5 sm:h-3.5 md:w-4 md:h-4 flex-shrink-0" />
                <span className="truncate">{t('irrigation.normal', 'Normal')}</span>
              </span>
              <span className="hidden sm:flex text-[9px] md:text-[10px] text-gray-400 group-hover:text-teal-500 items-center gap-0.5 transition-colors duration-200">
                {t('common.viewDetails', 'View details')} <ArrowRight size={9} className="group-hover:translate-x-0.5 transition-transform" />
              </span>
            </div>
          </div>
          <p className="text-gray-500 dark:text-gray-400 text-xs sm:text-sm font-medium mb-0.5 sm:mb-1 truncate">
            {t('irrigation.canopyHumidity', 'Canopy Humidity')}
          </p>
          <p className="text-lg sm:text-xl md:text-2xl font-bold text-teal-600 dark:text-teal-400 font-display truncate">
            {humidity === null ? '—' : `${humidity}%`}
          </p>
        </div>

        <div
          onClick={() => openReport('Water Efficiency')}
          className="card-clickable group border-b-2 border-transparent hover:border-emerald-500 p-3 sm:p-4 md:p-5"
          role="button"
          tabIndex={0}
        >
          <div className="flex items-start justify-between gap-1 mb-2">
            <div className="w-8 h-8 sm:w-10 sm:h-10 md:w-12 md:h-12 bg-emerald-100 dark:bg-emerald-900/30 rounded-lg sm:rounded-xl flex items-center justify-center shadow-sm flex-shrink-0 group-hover:scale-110 transition-transform duration-300 [&>svg]:w-4 [&>svg]:h-4 sm:[&>svg]:w-5 sm:[&>svg]:h-5 md:[&>svg]:w-[22px] md:[&>svg]:h-[22px]">
              <CheckCircle2 className="text-emerald-600 dark:text-emerald-400" />
            </div>
            <div className="flex flex-col items-end gap-0.5 min-w-0">
              <span className="flex items-center justify-end gap-0.5 text-[11px] sm:text-xs md:text-sm font-bold tracking-tight text-right text-emerald-600 dark:text-emerald-400">
                <ArrowUpRight className="w-3 h-3 sm:w-3.5 sm:h-3.5 md:w-4 md:h-4 flex-shrink-0" />
                <span className="truncate">{t('irrigation.noMeter', 'No meter')}</span>
              </span>
              <span className="hidden sm:flex text-[9px] md:text-[10px] text-gray-400 group-hover:text-emerald-500 items-center gap-0.5 transition-colors duration-200">
                {t('common.viewDetails', 'View details')} <ArrowRight size={9} className="group-hover:translate-x-0.5 transition-transform" />
              </span>
            </div>
          </div>
          <p className="text-gray-500 dark:text-gray-400 text-xs sm:text-sm font-medium mb-0.5 sm:mb-1 truncate">
            {t('irrigation.waterSaved', 'Water Conserved')}
          </p>
          <p className="text-lg sm:text-xl md:text-2xl font-bold text-emerald-600 dark:text-emerald-400 font-display truncate">
            —
          </p>
        </div>
      </div>

      {/* Rest of the UI remains standardized... (I will keep the Relay Control card as it is vital) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Config Form (Minified for space) */}
        <div className="card">
          <h2 className="section-header mb-4">{t('irrigation.farmConfig', 'Farm Config')}</h2>
          <div className="space-y-4">
            <div>
              <label htmlFor="irrigation-crop-type" className="label">{t('irrigation.cropType', 'Crop Type')}</label>
              <select
                className="input-field"
                id="irrigation-crop-type" value={cropType}
                onChange={(e) => setCropType(e.target.value)}
              >
                {[
                  { value: 'Rice', label: t('crops.rice', 'Rice') },
                  { value: 'Wheat', label: t('crops.wheat', 'Wheat') },
                  { value: 'Corn', label: t('crops.corn', 'Corn') },
                  { value: 'Cotton', label: t('crops.cotton', 'Cotton') },
                  { value: 'Sugarcane', label: t('crops.sugarcane', 'Sugarcane') },
                ].map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="irrigation-soil-type" className="label">{t('irrigation.soilType', 'Soil Type')}</label>
              <select
                className="input-field"
                id="irrigation-soil-type" value={soilType}
                onChange={(e) => setSoilType(e.target.value)}
              >
                {[
                  { value: 'Sandy Loam', label: t('soils.sandyLoam', 'Sandy Loam') },
                  { value: 'Clay Loam', label: t('soils.clayLoam', 'Clay Loam') },
                  { value: 'Silt Loam', label: t('soils.siltLoam', 'Silt Loam') },
                  { value: 'Sandy Clay', label: t('soils.sandyClay', 'Sandy Clay') },
                ].map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Relay Control Card */}
        <div className="card glass-gold border-gold-300 relative overflow-hidden flex flex-col justify-between h-full">
          <div className="relative z-10">
            <div className="flex items-center justify-between mb-4">
              <h2 className="section-header text-amber-900 dark:text-amber-200">{t('irrigation.relayControl', 'Relay Control')}</h2>
              <div
                className={`w-2.5 h-2.5 rounded-full ${pumpActive ? 'bg-green-500 shadow-glow-green animate-pulse' : 'bg-red-500'}`}
              />
            </div>
            <div className="space-y-4">
              <div className="p-4 bg-white/40 dark:bg-black/20 rounded-2xl border border-gold-200/50">
                <p className="text-[10px] font-bold uppercase tracking-widest text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                  <Zap size={10} />{' '}
                  {pendingAck
                    ? t('irrigation.pendingAck', 'Pending Hardware ACK')
                    : pumpStateUnknown
                      ? t('irrigation.pumpUnknown', 'Pump State UNKNOWN — Check Physically')
                      : pumpActive
                        ? t('irrigation.pumpActive', 'Pump Active')
                        : t('irrigation.pumpInactive', 'Pump Standby')}
                </p>
                <p
                  className={`text-4xl font-black font-display tracking-tight mt-1 ${
                    pumpStateUnknown
                      ? 'text-amber-700 dark:text-amber-300'
                      : pumpActive
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-red-700 dark:text-red-400'
                  }`}
                >
                  {pumpStateUnknown
                    ? t('irrigation.relayUnknown', 'UNKNOWN')
                    : String(pumpStatus).toUpperCase() === 'ON'
                      ? t('irrigation.relayOn', 'ON')
                      : String(pumpStatus).toUpperCase() === 'OFF'
                        ? t('irrigation.relayOff', 'OFF')
                        : pumpStatus}
                </p>
                <p className="text-[10px] text-amber-900 dark:text-amber-200 mt-1 font-medium">
                  {t('irrigation.lastSync', 'Last sync')}:{' '}
                  {lastSync ? lastSync.toLocaleTimeString() : t('irrigation.never', 'No reading yet')}
                </p>
                {lateAckNotice && (
                  <p className="text-[11px] text-emerald-700 dark:text-emerald-300 mt-1.5 font-semibold">
                    {lateAckNoticeMeta
                      ? t(
                          lateAckNoticeMeta.key,
                          lateAckNoticeMeta.fallback,
                          lateAckNoticeMeta.params ?? {}
                        )
                      : lateAckNotice}
                  </p>
                )}
                {(controlError || deviceLookupError || noDeviceReason) && (
                  <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-1.5 font-semibold">
                    {controlErrorNotice
                      ? t(
                          controlErrorNotice.key,
                          controlErrorNotice.fallback,
                          controlErrorNotice.params ?? {}
                        )
                      : controlError || deviceLookupError || noDeviceReason}
                  </p>
                )}
              </div>
            </div>
          </div>

          <div className="space-y-2 relative z-10 mt-3">
            <button
              onClick={async () => {
                setIsToggling(true);
                try {
                  const target = await togglePump();
                  toast.info(
                    target
                      ? t('irrigation.cmdSentOn', 'Command transmitted to turn pump ON. Awaiting hardware acknowledgement.')
                      : t('irrigation.cmdSentOff', 'Command transmitted to turn pump OFF. Awaiting hardware acknowledgement.')
                  );
                } catch (err) {
                  toast.error(
                    err instanceof Error
                      ? err.message
                      : t('irrigation.cmdRejected', 'Pump command rejected by safety interlock.')
                  );
                } finally {
                  setIsToggling(false);
                }
              }}
              disabled={isToggling || !canControl}
              title={!canControl ? noDeviceReason || deviceLookupError || undefined : undefined}
              className={`w-full py-4 rounded-xl font-black uppercase tracking-widest text-xs transition-all duration-300 shadow-lg ${
                !canControl
                  ? 'bg-gray-400 cursor-not-allowed'
                  : pumpActive
                    ? 'bg-red-500 hover:bg-red-600 text-white shadow-red-500/20'
                    : 'bg-green-600 hover:bg-green-700 text-white shadow-green-600/20'
              }`}
              aria-label={pumpActive ? t('irrigation.turnPumpOff', 'Stop Irrigation Pump') : t('irrigation.turnPumpOn', 'Start Irrigation Pump')}
              aria-pressed={pumpActive}
            >
              {isLoading
                ? t('irrigation.connecting', 'Connecting...')
                : isToggling
                  ? t('irrigation.syncing', 'Syncing...')
                  : pumpActive
                    ? t('irrigation.turnPumpOff', 'Turn Pump OFF')
                    : t('irrigation.turnPumpOn', 'Turn Pump ON')}
            </button>

            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
              <button
                id="emergency-stop-pump"
                type="button"
                onClick={async () => {
                  setIsToggling(true);
                  try {
                    await stopPump();
                    toast.warning(
                      t(
                        'irrigation.stopSentAwaitConfirm',
                        'STOP command sent. The pump is NOT confirmed stopped until hardware acknowledges — check physically if unsure.'
                      )
                    );
                  } catch (err) {
                    toast.error(
                      err instanceof Error
                        ? err.message
                        : t('irrigation.cmdRejected', 'Pump command rejected by safety interlock.')
                    );
                  } finally {
                    setIsToggling(false);
                  }
                }}
                disabled={isToggling || !canStopPump}
                title={
                  !selectedFieldCtx.field
                    ? t('irrigation.chooseFieldToControlPump', 'Choose a field to control its pump.')
                    : !canStopPump
                      ? t(
                          'irrigation.stopPumpNoDevice',
                          'Link an IoT device to this field to send a remote STOP command.'
                        )
                      : t(
                          'irrigation.stopPumpHint',
                          'Always sends pumpStatus:false, even when state is UNKNOWN or offline.'
                        )
                }
                className="w-full sm:flex-1 py-3 rounded-xl font-black uppercase tracking-widest text-xs bg-rose-700 hover:bg-rose-800 disabled:bg-gray-400 disabled:cursor-not-allowed text-white border border-rose-500/60 transition-colors"
              >
                {t('irrigation.stopPumpEmergency', 'STOP PUMP')}
              </button>
              {!selectedFieldCtx.field && (
                <p
                  id="choose-field-pump-hint"
                  className="text-[11px] font-semibold text-amber-800 dark:text-amber-300 sm:max-w-[160px] leading-snug"
                >
                  {t('irrigation.chooseFieldToControlPump', 'Choose a field to control its pump.')}
                </p>
              )}
            </div>

            {selectedFieldCtx.farm?._id && selectedFieldCtx.field?._id && (
              <button
                id="open-add-device-modal"
                type="button"
                onClick={() => setShowAddDevice(true)}
                className="w-full py-2.5 rounded-xl font-semibold text-xs border border-[var(--af-border)] bg-[var(--af-card-elevated)] hover:bg-[var(--af-card-interactive)] text-[var(--af-text)] inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <Plus size={14} />
                <span>{t('irrigation.addDeviceButton', 'Add Sensor / Pump Device')}</span>
              </button>
            )}
          </div>

          <div className="absolute -right-4 -bottom-4 opacity-5 pointer-events-none">
            <Activity size={120} className="text-gold-600 rotate-12" />
          </div>
        </div>

        {/* Resource Metrics */}
        <div className="card flex flex-col justify-between h-full">
          <h2 className="section-header mb-4">{t('irrigation.resourceMetrics', 'Resource Metrics')}</h2>
          <div className="space-y-4">
            <div className="p-3 bg-blue-50 dark:bg-blue-900/20 rounded-xl text-center">
              <p className="text-2xl font-bold text-blue-800 dark:text-blue-300 font-display">—</p>
              <p className="text-xs text-blue-800 dark:text-blue-300 mt-0.5">
                {t('irrigation.litersSavedNoMeter', 'Liters Saved (no flow meter linked)')}
              </p>
            </div>
            <div className="p-3 bg-primary-50 dark:bg-primary-900/20 rounded-xl text-center">
              <p className="text-2xl font-bold text-emerald-800 dark:text-emerald-300 font-display">—</p>
              <p className="text-xs text-emerald-800 dark:text-emerald-300 mt-0.5">
                {t('irrigation.efficiencyNoData', 'Efficiency Score (awaiting logs)')}
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="card">
          <h2 className="section-header mb-2">{t('irrigation.weeklySchedule', 'Weekly Schedule')}</h2>
          <p className="text-xs text-[var(--af-text-muted)] py-10 text-center leading-relaxed">
            {t(
              'irrigation.scheduleEmpty',
              'No measured irrigation schedule logged for this field yet. Real scheduled events will appear here once recorded.'
            )}
          </p>
        </div>

        <div className="card">
          <h2 className="section-header mb-2">
            {t('irrigation.evapotranspirationToday', 'Evapotranspiration Today')}
          </h2>
          <p className="text-xs text-[var(--af-text-muted)] py-10 text-center leading-relaxed">
            {t(
              'irrigation.etEmpty',
              'No live ET telemetry series connected for this field yet.'
            )}
          </p>
        </div>
      </div>

      {selectedFieldCtx.farm?._id && selectedFieldCtx.field?._id && (
        <AddDeviceModal
          isOpen={showAddDevice}
          farmId={selectedFieldCtx.farm._id}
          fieldId={selectedFieldCtx.field._id}
          fieldName={selectedFieldCtx.field.name}
          onClose={() => setShowAddDevice(false)}
          onRegistered={(newId) => {
            setLinkedDeviceId(newId);
            setDeviceLookupError(null);
            toast.success(
              t('irrigation.addDeviceLinked', 'Device linked. Configure your ESP32 with the saved token.')
            );
          }}
        />
      )}
    </div>
  );
};

export default IrrigationIntelligence;
