import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../context/ThemeContext';
import { API_URL } from '../config';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
  Cell,
} from 'recharts';
import { Play, Wind, Loader2 } from 'lucide-react';
import { getInMemoryToken } from '../lib/authToken';

interface ServerScenario {
  id: string;
  label: string;
  predicted: number;
  change: string;
  impact: string;
}

const CROPS = ['Rice', 'Wheat', 'Corn', 'Sugarcane', 'Millet', 'Sorghum'];

const SCENARIO_COLORS: Record<string, string> = {
  baseline: '#2ea06b',
  rainDrop: '#e9a93b',
  warm: '#f97316',
  drought: '#ef4444',
  elNino: '#8b5cf6',
};

const SCENARIO_KEYS: Record<string, string> = {
  baseline: 'simulator.scenarioBaseline',
  rainDrop: 'simulator.scenarioRainDrop',
  warm: 'simulator.scenarioWarm',
  drought: 'simulator.scenarioDrought',
  elNino: 'simulator.scenarioElNino',
};

const ClimateSimulator: React.FC = () => {
  const { t } = useTranslation();
  const { isDark } = useTheme();
  const [crop, setCrop] = useState('Rice');
  const [rainfallChange, setRainfallChange] = useState(0);
  const [tempChange, setTempChange] = useState(0);
  const [drought, setDrought] = useState(0);
  const [loading, setLoading] = useState(false);
  const [serverResult, setServerResult] = useState<{
    base: number;
    predicted: number;
    change: string;
    impact: string;
    scenarios: ServerScenario[];
  } | null>(null);
  const [apiError, setApiError] = useState<string | null>(null);

  const handleSimulate = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      const token = getInMemoryToken();
      const res = await axios.post(
        `${API_URL}/ai/simulate-climate`,
        { cropType: crop, rainfallChange, tempChange, drought },
        {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          timeout: 15000,
        }
      );
      if (typeof res.data?.predicted === 'number' && Array.isArray(res.data?.scenarios)) {
        setServerResult(res.data);
      } else {
        throw new Error('Invalid simulation response');
      }
    } catch {
      setApiError(
        t('simulator.backendError', 'Backend simulation endpoint unavailable (sign in required).')
      );
      setServerResult(null);
    } finally {
      setLoading(false);
    }
  }, [crop, rainfallChange, tempChange, drought, t]);

  useEffect(() => {
    void handleSimulate();
  }, [handleSimulate]);

  const result = serverResult
    ? { base: serverResult.base, predicted: serverResult.predicted, change: serverResult.change }
    : { base: 0, predicted: 0, change: '0.0' };
  const deltaNum = Number(result.change);
  const backendImpact = serverResult?.impact || null;

  const chartData = serverResult
    ? [
        ...serverResult.scenarios.map((s) => ({
          name: t(SCENARIO_KEYS[s.id] || s.id, s.label),
          yield: s.predicted,
          change: Number(s.change),
          color: SCENARIO_COLORS[s.id] || '#2ea06b',
        })),
        {
          name: t('simulator.scenarioCustom', 'Your Scenario'),
          yield: serverResult.predicted,
          change: Number(serverResult.change),
          color: '#3b82f6',
        },
      ]
    : [];

  const axisColor = isDark ? 'rgba(241,236,227,0.72)' : 'rgba(30,41,59,0.75)';
  const gridColor = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.08)';
  const tooltipStyle = {
    backgroundColor: isDark ? '#1a2234' : '#f8f4ec',
    border: `1px solid ${isDark ? 'rgba(233,198,110,0.28)' : 'rgba(15,23,42,0.14)'}`,
    borderRadius: '12px',
    fontSize: '12px',
    color: isDark ? '#f1ece3' : '#1e293b',
  };

  return (
    <div className="af-dash space-y-3.5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h1 className="page-header flex items-center gap-2">
            <Wind size={20} className="text-[var(--af-accent)] shrink-0" />
            <span>{t('simulator.title', 'Climate Simulator')}</span>
          </h1>
          <p className="text-xs text-[var(--af-text-muted)] mt-0.5">
            {t(
              'simulator.methodologyNote',
              'Illustrative Estimate — simple sensitivity formula for planning, not a validated yield forecast.'
            )}
          </p>
        </div>
        <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-amber-100/90 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200 border border-amber-300/70 dark:border-amber-700/60 self-start sm:self-auto shrink-0">
          {t('simulator.badgeEstimate', 'Illustrative Estimate')}
        </span>
      </div>

      {/* 3 Compact Components in One Balanced Viewport Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-stretch">
        {/* COMPONENT 1: Scenario Controls (4 cols) */}
        <div className="lg:col-span-4 af-panel p-4 flex flex-col justify-between gap-4">
          <div className="space-y-3.5">
            <h2 className="text-sm font-bold text-[var(--af-text)] af-display">
              {t('simulator.scenarioControls', 'Scenario Controls')}
            </h2>

            <div>
              <label htmlFor="sim-crop" className="label text-[11px] mb-1">{t('simulator.crop', 'Crop')}</label>
              <select
                id="sim-crop"
                value={crop}
                onChange={(e) => setCrop(e.target.value)}
                className="input-field py-2 text-xs"
              >
                {CROPS.map((c) => (
                  <option key={c} value={c}>
                    {t(`crops.${c}`, c)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <label htmlFor="sim-rainfall" className="text-[var(--af-text-muted)]">
                  {t('simulator.rainfallChange', 'Rainfall Change')}
                </label>
                <span className="af-mono font-bold text-[var(--af-text)]">
                  {rainfallChange > 0 ? `+${rainfallChange}%` : `${rainfallChange}%`}
                </span>
              </div>
              <input
                type="range"
                min={-50}
                max={40}
                step={5}
                id="sim-rainfall"
                value={rainfallChange}
                onChange={(e) => setRainfallChange(Number(e.target.value))}
                className="w-full accent-emerald-500"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <label htmlFor="sim-temp" className="text-[var(--af-text-muted)]">
                  {t('simulator.tempChange', 'Temperature Shift')}
                </label>
                <span className="af-mono font-bold text-[var(--af-text)]">
                  {tempChange > 0 ? `+${tempChange}°C` : `${tempChange}°C`}
                </span>
              </div>
              <input
                type="range"
                min={-2}
                max={6}
                step={0.5}
                id="sim-temp"
                value={tempChange}
                onChange={(e) => setTempChange(Number(e.target.value))}
                className="w-full accent-amber-500"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <label htmlFor="sim-drought" className="text-[var(--af-text-muted)]">
                  {t('simulator.droughtSeverity', 'Drought Severity')}
                </label>
                <span className="af-mono font-bold text-[var(--af-text)]">{drought}</span>
              </div>
              <input
                type="range"
                min={0}
                max={3}
                step={0.5}
                id="sim-drought"
                value={drought}
                onChange={(e) => setDrought(Number(e.target.value))}
                className="w-full accent-rose-500"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={handleSimulate}
            disabled={loading}
            className="btn-primary w-full py-2.5 text-xs font-bold flex items-center justify-center gap-2"
          >
            {loading ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />}
            <span>{t('simulator.runSimulation', 'Run Simulation')}</span>
          </button>
        </div>

        {/* COMPONENT 2: Predicted Impact Card (3 cols) */}
        <div className="lg:col-span-3 af-panel p-4 flex flex-col justify-between gap-3">
          <div className="space-y-3">
            <h2 className="text-sm font-bold text-[var(--af-text)] af-display">
              {t('simulator.predictedImpact', 'Predicted Impact')}
            </h2>

            <div className="af-jewel-forest p-3.5">
              <p className="text-[11px] font-semibold opacity-80">
                {t('simulator.projectedYield', 'Projected Yield')}
              </p>
              <p className="text-2xl font-bold af-display af-mono mt-0.5">
                {result.predicted.toLocaleString()}{' '}
                <span className="text-xs font-medium opacity-80">kg</span>
              </p>
            </div>

            <div className="af-tile p-3 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-[var(--af-text-muted)]">
                  {t('simulator.scenarioBaseline', 'Baseline')}
                </span>
                <span className="af-mono font-bold text-[var(--af-text)]">
                  {result.base.toLocaleString()} kg
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[var(--af-text-muted)]">
                  {t('simulator.deltaVsBase', 'Delta vs Baseline')}
                </span>
                <span
                  className={`af-mono font-bold ${deltaNum >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}`}
                >
                  {deltaNum > 0 ? '+' : ''}
                  {result.change}%
                </span>
              </div>
            </div>
          </div>

          <div className="space-y-2">
            {backendImpact && (
              <div className="af-tile p-2.5 text-xs text-emerald-800 dark:text-emerald-300 leading-relaxed">
                {backendImpact}
              </div>
            )}
            {apiError && (
              <div className="af-tile p-2.5 text-[11px] text-amber-900 dark:text-amber-200 leading-relaxed">
                {apiError}
              </div>
            )}
          </div>
        </div>

        {/* COMPONENT 3: Scenario Comparison Chart (5 cols) */}
        <div className="lg:col-span-5 af-panel p-4 flex flex-col">
          <h2 className="text-sm font-bold text-[var(--af-text)] af-display mb-2">
            {t('simulator.comparisonTitle', 'Scenario Comparison (kg)')}
          </h2>
          <div className="flex-1 min-h-[260px]" role="img" aria-label={t('simulator.comparisonTitle', 'Scenario Comparison (kg)')}>
            <ResponsiveContainer width="100%" height={280}>
              <BarChart
                data={chartData}
                layout="vertical"
                accessibilityLayer={false}
                margin={{ top: 4, right: 16, left: 10, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} horizontal={false} />
                <XAxis
                  type="number"
                  tick={{ fontSize: 11, fill: axisColor }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={98}
                  tick={{ fontSize: 11, fill: axisColor }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={tooltipStyle}
                  formatter={(v: number) => [`${v.toLocaleString()} kg`, t('simulator.projectedYield', 'Projected Yield')]}
                />
                <ReferenceLine x={result.base} stroke="#e9a93b" strokeDasharray="4 4" />
                <Bar dataKey="yield" radius={[0, 6, 6, 0]} barSize={22}>
                  {chartData.map((entry, idx) => (
                    <Cell key={idx} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="af-panel p-4 space-y-2">
        <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--af-text-muted)]">
          {t('simulator.assumptionsTitle', 'Model Assumptions')}
        </h2>
        <p className="text-xs text-[var(--af-text-muted)] leading-relaxed">
          {t(
            'simulator.assumptionsBody',
            'This estimate multiplies static baseline yields (Rice 4,500 kg/ha, Wheat 3,800, Corn 5,000, Millet 1,800, Sorghum 2,200) by linear sensitivity factors: rainfall (+0.3% per +1% above 0, -0.6% per -1% below 0), heat (-5% per °C above +2°C), and drought (-8% per severity unit). It does not account for local soil, irrigation, or pest pressure.'
          )}
        </p>
      </div>
    </div>
  );
};

export default ClimateSimulator;
