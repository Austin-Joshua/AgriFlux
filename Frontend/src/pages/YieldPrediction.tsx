import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ResponsiveContainer,
  RadarChart,
  Radar,
  PolarGrid,
  PolarAngleAxis,
} from 'recharts';
import { TrendingUp, CheckCircle, Lightbulb, Loader2 } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import ReportModal from '../components/ReportModal';
import axios from 'axios';
import { API_URL } from '../config';
import { toast } from 'react-toastify';

const CROPS = [
  'Rice',
  'Wheat',
  'Corn',
  'Sugarcane',
  'Cotton',
  'Soybean',
  'Millet',
  'Barley',
  'Sorghum',
  'Groundnut',
];

const predictYield = (inputs: Record<string, number | string>) => {
  const baseYields: Record<string, number> = {
    Rice: 4500,
    Wheat: 3800,
    Corn: 5000,
    Sugarcane: 70000,
    Cotton: 1500,
    Soybean: 2800,
    Millet: 1800,
    Barley: 3200,
    Sorghum: 2200,
    Groundnut: 2000,
  };
  const crop = inputs.cropType as string;
  const base = baseYields[crop] || 3000;
  const n = Number(inputs.nitrogen);
  const p = Number(inputs.phosphorus);
  const k = Number(inputs.potassium);
  const rain = Number(inputs.rainfall);
  const temp = Number(inputs.temperature);
  const fert = Number(inputs.fertilizerUsed);
  const hum = Number(inputs.humidity);

  const nutrientScore = Math.min((n / 100 + p / 50 + k / 60) / 3, 1.3);
  const weatherScore = rain > 600 && rain < 1200 ? 1.2 : rain < 300 ? 0.7 : 1.0;
  const tempScore = temp >= 20 && temp <= 30 ? 1.1 : temp < 15 || temp > 38 ? 0.7 : 1.0;
  const fertScore = fert > 200 ? 1.15 : fert < 50 ? 0.85 : 1.0;
  const humidityScore = hum > 85 ? 0.88 : hum < 40 ? 0.92 : 1.0;

  const predicted = Math.round(
    base * nutrientScore * weatherScore * tempScore * fertScore * humidityScore
  );
  const historical = Number(inputs.historicalYield) || base;
  const improvement = (((predicted - historical) / historical) * 100).toFixed(1);
  const risk =
    predicted < historical * 0.85 ? 'High' : predicted < historical * 0.95 ? 'Medium' : 'Low';

  return { predicted, improvement, risk };
};

const YieldPrediction: React.FC = () => {
  const { t } = useTranslation();
  const { isDark } = useTheme();
  const { token } = useAuth();

  const [form, setForm] = useState({
    cropType: 'Rice',
    nitrogen: '80',
    phosphorus: '40',
    potassium: '50',
    rainfall: '800',
    temperature: '26',
    humidity: '65',
    fertilizerUsed: '150',
    historicalYield: '4000',
  });
  const [result, setResult] = useState<{
    predicted: number;
    improvement: string;
    risk: string;
    suggestions?: string[];
  } | null>(null);
  const [loading, setLoading] = useState(false);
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

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }));

  const defaultSuggestions = () => {
    const tips: string[] = [];
    if (Number(form.nitrogen) < 60) {
      tips.push(
        t(
          'yield.suggestionLowN',
          'Split urea application at vegetative & panicle stages to improve nitrogen uptake.'
        )
      );
    }
    if (Number(form.humidity) > 80) {
      tips.push(
        t(
          'yield.suggestionHighHum',
          'High humidity raises fungal blight risk — ensure drainage and canopy airflow.'
        )
      );
    }
    tips.push(
      t(
        'yield.suggestionBalanced',
        'Parameters are balanced against regional baseline yields. Maintain scheduled irrigation.'
      )
    );
    return tips;
  };

  const handlePredict = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setLoading(true);
    const localCalc = predictYield(form);
    try {
      const headers = token ? { Authorization: `Bearer ${token}` } : undefined;
      const res = await axios.post(
        `${API_URL}/ai/yield-predict`,
        {
          cropType: form.cropType,
          nitrogen: Number(form.nitrogen),
          phosphorus: Number(form.phosphorus),
          potassium: Number(form.potassium),
          rainfall: Number(form.rainfall),
          temperature: Number(form.temperature),
          humidity: Number(form.humidity),
          fertilizerUsed: Number(form.fertilizerUsed),
          historicalYield: Number(form.historicalYield),
        },
        { headers, timeout: 8000 }
      );
      if (res.data?.predictedYield) {
        setResult({
          predicted: Math.round(res.data.predictedYield),
          improvement: String(res.data.improvement ?? localCalc.improvement),
          risk: res.data.risk || localCalc.risk,
          suggestions:
            Array.isArray(res.data.suggestions) && res.data.suggestions.length > 0
              ? res.data.suggestions
              : defaultSuggestions(),
        });
      } else {
        setResult({ ...localCalc, suggestions: defaultSuggestions() });
      }
      toast.success(t('yield.predictionComplete', 'Yield projection updated.'));
    } catch {
      setResult({ ...localCalc, suggestions: defaultSuggestions() });
    } finally {
      setLoading(false);
    }
  };

  const openReport = (kind: 'predicted' | 'baseline' | 'risk') => {
    const title =
      kind === 'predicted'
        ? t('yield.predictedYield', 'Predicted Yield')
        : kind === 'baseline'
          ? t('yield.historicalBaseline', 'Historical (kg)')
          : t('yield.riskLabel', 'Yield Risk');
    const content = (
      <div className="space-y-3 text-sm">
        <p>
          {t('yield.methodologyShort', 'Multi-factor NPK, rainfall, temperature & humidity baseline estimator.')}
        </p>
        <div className="af-tile p-3 space-y-1 text-xs af-mono">
          <p>
            {t('yield.predictedYield', 'Predicted Yield')}:{' '}
            <strong>{result ? `${result.predicted} kg` : '—'}</strong>
          </p>
          <p>
            {t('yield.historicalBaseline', 'Historical (kg)')}:{' '}
            <strong>{form.historicalYield} kg</strong>
          </p>
          <p>
            {t('yield.riskLabel', 'Yield Risk')}:{' '}
            <strong>{result ? result.risk : '—'}</strong>
          </p>
        </div>
      </div>
    );
    setReportModal({
      isOpen: true,
      title,
      content,
      type: kind === 'risk' && result?.risk === 'High' ? 'warning' : 'info',
    });
  };

  const radarData = [
    { subject: t('yield.radarN', 'N'), value: Math.min((Number(form.nitrogen) / 140) * 100, 100) },
    { subject: t('yield.radarP', 'P'), value: Math.min((Number(form.phosphorus) / 90) * 100, 100) },
    { subject: t('yield.radarK', 'K'), value: Math.min((Number(form.potassium) / 100) * 100, 100) },
    { subject: t('yield.radarRain', 'Rain'), value: Math.min((Number(form.rainfall) / 1400) * 100, 100) },
    { subject: t('yield.radarTemp', 'Temp'), value: Math.min((Number(form.temperature) / 42) * 100, 100) },
  ];

  const activeResult = result;
  const activeDelta = activeResult ? Number(activeResult.improvement) : 0;
  const riskLabel =
    activeResult?.risk === 'High'
      ? t('agronomist.severityHigh', 'High')
      : activeResult?.risk === 'Medium'
        ? t('agronomist.severityMedium', 'Medium')
        : activeResult?.risk === 'Low'
          ? t('agronomist.levelLow', 'Low')
          : '—';

  const tickColor = isDark ? 'rgba(241,236,227,0.72)' : 'rgba(30,41,59,0.78)';
  const gridColor = isDark ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.12)';

  return (
    <div className="af-dash space-y-3.5">
      <ReportModal
        isOpen={reportModal.isOpen}
        onClose={() => setReportModal((prev) => ({ ...prev, isOpen: false }))}
        title={reportModal.title}
        content={reportModal.content}
        type={reportModal.type}
      />

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h1 className="page-header flex items-center gap-2">
            <TrendingUp size={20} className="text-[var(--af-accent)] shrink-0" />
            <span>{t('yield.title', 'AI Crop Yield Prediction')}</span>
          </h1>
          <p className="text-xs text-[var(--af-text-muted)] mt-0.5">
            {t('yield.methodologyShort', 'Multi-factor NPK, rainfall, temperature & humidity baseline estimator.')}
          </p>
        </div>
        <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-[var(--af-accent)]/15 text-[var(--af-accent)] self-start sm:self-auto shrink-0">
          {t('yield.badgeFormula', 'Calibrated Agronomic Formula')}
        </span>
      </div>

      {/* COMPONENT 1: Compact 4-KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => openReport('predicted')}
          className="af-jewel-forest p-3 text-left transition-transform hover:-translate-y-0.5"
        >
          <p className="text-[11px] font-semibold opacity-80 truncate">
            {t('yield.predictedYield', 'Predicted Yield')}
          </p>
          <p className="text-xl font-bold af-display af-mono mt-0.5">
            {activeResult ? `${activeResult.predicted.toLocaleString()} kg` : '—'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => openReport('baseline')}
          className="af-jewel-blue p-3 text-left transition-transform hover:-translate-y-0.5"
        >
          <p className="text-[11px] font-semibold opacity-80 truncate">
            {t('yield.historicalBaseline', 'Historical (kg)')}
          </p>
          <p className="text-xl font-bold af-display af-mono mt-0.5">
            {Number(form.historicalYield || 0).toLocaleString()} kg
          </p>
        </button>

        <div className="af-jewel-plum p-3">
          <p className="text-[11px] font-semibold opacity-80 truncate">
            {t('yield.vsBaseline', 'vs Baseline')}
          </p>
          <p className="text-xl font-bold af-display af-mono mt-0.5">
            {activeResult ? `${activeDelta > 0 ? '+' : ''}${activeResult.improvement}%` : '—'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => openReport('risk')}
          className="af-jewel-burgundy p-3 text-left transition-transform hover:-translate-y-0.5"
        >
          <p className="text-[11px] font-semibold opacity-80 truncate">
            {t('yield.riskLabel', 'Yield Risk')}
          </p>
          <p className="text-xl font-bold af-display mt-0.5">{riskLabel}</p>
        </button>
      </div>

      {/* Main 12-Col Compact Grid: Fits Components 2–5 cleanly inside viewport height */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-stretch">
        {/* COMPONENT 2: Input Parameters Form (5 cols) */}
        <form onSubmit={handlePredict} className="lg:col-span-5 af-panel p-4 flex flex-col justify-between gap-3">
          <div className="space-y-3">
            <h2 className="text-sm font-bold text-[var(--af-text)] af-display">
              {t('yield.inputParameters', 'Input Parameters')}
            </h2>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="col-span-2">
                <label className="label text-[11px] mb-1">{t('yield.cropType', 'Crop Type')}</label>
                <select
                  name="cropType"
                  value={form.cropType}
                  onChange={handleChange}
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
                <label className="label text-[11px] mb-1">{t('agronomist.nitrogen', 'Nitrogen')} (kg/ha)</label>
                <input
                  type="number"
                  name="nitrogen"
                  value={form.nitrogen}
                  onChange={handleChange}
                  className="input-field py-1.5 text-xs af-mono"
                />
              </div>
              <div>
                <label className="label text-[11px] mb-1">{t('agronomist.phosphorus', 'Phosphorus')} (kg/ha)</label>
                <input
                  type="number"
                  name="phosphorus"
                  value={form.phosphorus}
                  onChange={handleChange}
                  className="input-field py-1.5 text-xs af-mono"
                />
              </div>
              <div>
                <label className="label text-[11px] mb-1">{t('agronomist.potassium', 'Potassium')} (kg/ha)</label>
                <input
                  type="number"
                  name="potassium"
                  value={form.potassium}
                  onChange={handleChange}
                  className="input-field py-1.5 text-xs af-mono"
                />
              </div>
              <div>
                <label className="label text-[11px] mb-1">{t('yield.rainfall', 'Rainfall (mm)')}</label>
                <input
                  type="number"
                  name="rainfall"
                  value={form.rainfall}
                  onChange={handleChange}
                  className="input-field py-1.5 text-xs af-mono"
                />
              </div>
              <div>
                <label className="label text-[11px] mb-1">{t('yield.temperature', 'Temp (°C)')}</label>
                <input
                  type="number"
                  name="temperature"
                  value={form.temperature}
                  onChange={handleChange}
                  className="input-field py-1.5 text-xs af-mono"
                />
              </div>
              <div>
                <label className="label text-[11px] mb-1">{t('yield.humidity', 'Humidity (%)')}</label>
                <input
                  type="number"
                  name="humidity"
                  value={form.humidity}
                  onChange={handleChange}
                  className="input-field py-1.5 text-xs af-mono"
                />
              </div>
              <div>
                <label className="label text-[11px] mb-1">{t('yield.fertilizer', 'Fertilizer (kg)')}</label>
                <input
                  type="number"
                  name="fertilizerUsed"
                  value={form.fertilizerUsed}
                  onChange={handleChange}
                  className="input-field py-1.5 text-xs af-mono"
                />
              </div>
              <div>
                <label className="label text-[11px] mb-1">{t('yield.historicalBaseline', 'Historical (kg)')}</label>
                <input
                  type="number"
                  name="historicalYield"
                  value={form.historicalYield}
                  onChange={handleChange}
                  className="input-field py-1.5 text-xs af-mono"
                />
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="btn-primary w-full py-2.5 text-xs font-bold flex items-center justify-center gap-2"
          >
            {loading ? <Loader2 size={14} className="animate-spin" /> : <TrendingUp size={14} />}
            <span>{t('yield.predictButton', 'Predict Yield')}</span>
          </button>
        </form>

        {/* COMPONENT 3: Nutrient & Weather Profile Radar (4 cols) */}
        <div className="lg:col-span-4 af-panel p-4 flex flex-col">
          <h2 className="text-sm font-bold text-[var(--af-text)] af-display mb-1">
            {t('yield.nutrientProfile', 'Nutrient & Weather Profile')}
          </h2>
          <div className="flex-1 min-h-[250px] flex items-center justify-center">
            <ResponsiveContainer width="100%" height={260}>
              <RadarChart data={radarData} outerRadius="74%">
                <PolarGrid stroke={gridColor} />
                <PolarAngleAxis dataKey="subject" tick={{ fontSize: 11, fill: tickColor }} />
                <Radar
                  dataKey="value"
                  stroke="#2ea06b"
                  fill="#2ea06b"
                  fillOpacity={0.28}
                  strokeWidth={2}
                />
              </RadarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* COMPONENTS 4 & 5: Prediction Result + Actionable Suggestions (3 cols) */}
        <div className="lg:col-span-3 flex flex-col gap-3.5">
          {/* Component 4: Result & Risk Card */}
          <div className="af-panel p-4 flex flex-col justify-between gap-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-[var(--af-text)] af-display">
                {t('yield.predictedYield', 'Predicted Yield')}
              </h2>
              {activeResult && <CheckCircle size={15} className="text-emerald-500 shrink-0" />}
            </div>

            {activeResult ? (
              <div className="space-y-2">
                <p className="text-2xl font-bold af-display af-mono text-[var(--af-text)]">
                  {activeResult.predicted.toLocaleString()}{' '}
                  <span className="text-xs font-medium text-[var(--af-text-muted)]">kg</span>
                </p>
                <div className="flex items-center justify-between text-xs pt-1 border-t border-[var(--af-border)]">
                  <span className="text-[var(--af-text-muted)]">
                    {t('yield.vsBaseline', 'vs Baseline')}
                  </span>
                  <span
                    className={`font-bold af-mono ${activeDelta >= 0 ? 'text-emerald-500' : 'text-rose-500'}`}
                  >
                    {activeDelta > 0 ? '+' : ''}
                    {activeResult.improvement}%
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[var(--af-text-muted)]">
                    {t('yield.riskLabel', 'Yield Risk')}
                  </span>
                  <span
                    className={`font-bold px-2 py-0.5 rounded-full text-[10px] ${
                      activeResult.risk === 'High'
                        ? 'bg-rose-500/15 text-rose-500'
                        : activeResult.risk === 'Medium'
                          ? 'bg-amber-500/15 text-amber-500'
                          : 'bg-emerald-500/15 text-emerald-500'
                    }`}
                  >
                    {riskLabel}
                  </span>
                </div>
              </div>
            ) : (
              <p className="text-xs text-[var(--af-text-muted)] leading-relaxed py-2">
                {t(
                  'yield.runPrompt',
                  'Adjust crop and NPK parameters, then click Predict to see yield projection and risk.'
                )}
              </p>
            )}
          </div>

          {/* Component 5: Actionable Suggestions Card */}
          <div className="af-panel p-4 flex-1 flex flex-col gap-2">
            <h2 className="text-sm font-bold text-[var(--af-text)] af-display flex items-center gap-1.5">
              <Lightbulb size={14} className="text-amber-500 shrink-0" />
              <span>{t('yield.suggestions', 'Recommendations')}</span>
            </h2>
            <ul className="space-y-2 text-xs text-[var(--af-text-muted)] leading-relaxed">
              {(activeResult?.suggestions || defaultSuggestions()).slice(0, 3).map((tip, idx) => (
                <li key={idx} className="af-tile p-2">
                  {tip}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
};

export default YieldPrediction;
