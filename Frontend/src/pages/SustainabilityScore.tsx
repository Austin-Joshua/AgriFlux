import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  RadarChart,
  Radar,
  PolarGrid,
  PolarAngleAxis,
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { Award, TrendingUp, Droplets, Leaf, RefreshCcw } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';
import ReportModal from '../components/ReportModal';

const trendData = [
  { month: 'Aug', score: 85 },
  { month: 'Sep', score: 89 },
  { month: 'Oct', score: 92 },
  { month: 'Nov', score: 94 },
  { month: 'Dec', score: 96 },
  { month: 'Jan', score: 98 },
];

const SustainabilityScore: React.FC = () => {
  const { t } = useTranslation();
  const { isDark } = useTheme();
  const [fertEff] = useState(98);
  const [waterCons] = useState(96);
  const [cropDiv] = useState(94);
  const [soilHealth] = useState(99);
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

  const overall = Math.round((fertEff + waterCons + cropDiv + soilHealth) / 4);

  const metrics = [
    {
      key: 'fert',
      label: t('sustainability.fertilizerBalance', 'Fertilizer Balance'),
      value: fertEff,
      icon: Leaf,
      barClass: 'bg-emerald-500',
      iconClass: 'bg-emerald-500/15 text-emerald-500',
      tip: t(
        'sustainability.tipFertilizer',
        'Shift to Soil Health Card NPK dosing to avoid excess nitrogen runoff.'
      ),
    },
    {
      key: 'water',
      label: t('sustainability.waterEfficiency', 'Water Efficiency'),
      value: waterCons,
      icon: Droplets,
      barClass: 'bg-blue-500',
      iconClass: 'bg-blue-500/15 text-blue-500',
      tip: t(
        'sustainability.tipWater',
        'Adopt drip scheduling and mulch to cut irrigation losses.'
      ),
    },
    {
      key: 'div',
      label: t('sustainability.cropBiodiversity', 'Crop Biodiversity'),
      value: cropDiv,
      icon: RefreshCcw,
      barClass: 'bg-amber-500',
      iconClass: 'bg-amber-500/15 text-amber-500',
      tip: t(
        'sustainability.tipBio',
        'Rotate cereals with pulses to fix nitrogen and break pest cycles.'
      ),
    },
    {
      key: 'soil',
      label: t('sustainability.soilCarbon', 'Soil Health & Carbon'),
      value: soilHealth,
      icon: TrendingUp,
      barClass: 'bg-teal-500',
      iconClass: 'bg-teal-500/15 text-teal-500',
      tip: t(
        'sustainability.tipSoil',
        'Incorporate compost and cover crops to build soil organic matter.'
      ),
    },
  ];

  const openReport = (metric: (typeof metrics)[number]) => {
    setReportModal({
      isOpen: true,
      title: metric.label,
      type: metric.value >= 95 ? 'success' : 'info',
      content: (
        <div className="space-y-3 text-sm">
          <p className="af-mono">
            <strong>{metric.value}/100</strong>
          </p>
          <p>{metric.tip}</p>
        </div>
      ),
    });
  };

  const radarData = [
    { subject: t('sustainability.fertilizerBalance', 'Fertilizer Balance'), value: fertEff },
    { subject: t('sustainability.waterEfficiency', 'Water Efficiency'), value: waterCons },
    { subject: t('sustainability.cropBiodiversity', 'Crop Biodiversity'), value: cropDiv },
    { subject: t('sustainability.soilCarbon', 'Soil Health & Carbon'), value: soilHealth },
    { subject: t('sustainability.energyEfficiency', 'Energy Efficiency'), value: 95 },
  ];

  const scoreColor = overall >= 80 ? '#2ea06b' : overall >= 60 ? '#e9a93b' : '#ef4444';
  const scoreLabel =
    overall >= 80
      ? t('sustainability.scoreExcellent', 'Excellent')
      : overall >= 60
        ? t('sustainability.scoreGood', 'Good')
        : t('sustainability.scoreNeedsImprovement', 'Needs Improvement');

  const axisColor = isDark ? 'rgba(241,236,227,0.72)' : 'rgba(30,41,59,0.78)';
  const gridColor = isDark ? 'rgba(255,255,255,0.1)' : 'rgba(15,23,42,0.1)';
  const tooltipStyle = {
    backgroundColor: isDark ? '#1a2234' : '#f8f4ec',
    border: `1px solid ${isDark ? 'rgba(233,198,110,0.28)' : 'rgba(15,23,42,0.14)'}`,
    borderRadius: '12px',
    fontSize: '12px',
    color: isDark ? '#f1ece3' : '#1e293b',
  };

  return (
    <div className="af-dash space-y-4">
      <ReportModal
        isOpen={reportModal.isOpen}
        onClose={() => setReportModal((prev) => ({ ...prev, isOpen: false }))}
        title={reportModal.title}
        content={reportModal.content}
        type={reportModal.type}
      />

      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2">
        <div>
          <h1 className="page-header flex items-center gap-2.5">
            <Award size={20} className="text-[var(--af-accent)] shrink-0" />
            <span>{t('sustainability.title', 'Sustainability Index')}</span>
          </h1>
          <p className="text-xs text-[var(--af-text-muted)] mt-0.5">
            {t('sustainability.subtitle', 'Resource efficiency, soil vitality, and carbon balance')}
          </p>
        </div>
        <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-[var(--af-accent)]/15 text-[var(--af-accent)]">
          {t('sustainability.premiumFarmScore', 'Farm Sustainability Score')}
        </span>
      </div>

      {/* Preserved 3-Column Layout with Approved Botanical Surfaces */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Main Score Panel */}
        <div className="af-panel p-5 flex flex-col items-center justify-between">
          <h3 className="text-sm font-bold text-[var(--af-text)] af-display mb-3 flex items-center gap-2">
            <Award size={16} className="text-[var(--af-accent)]" />
            <span>{t('sustainability.ourAnalysis', 'Our Analysis')}</span>
          </h3>

          <div className="relative w-40 h-40 my-2">
            <svg className="w-40 h-40 -rotate-90" viewBox="0 0 36 36">
              <path
                d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                fill="none"
                stroke={isDark ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.12)'}
                strokeWidth="2.4"
              />
              <path
                d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                fill="none"
                stroke={scoreColor}
                strokeWidth="2.6"
                strokeDasharray={`${overall}, 100`}
                strokeLinecap="round"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-4xl font-bold af-display af-mono" style={{ color: scoreColor }}>
                {overall}
              </span>
              <span className="text-[11px] text-[var(--af-text-muted)] af-mono">/ 100</span>
            </div>
          </div>

          <p className="text-base font-bold text-[var(--af-text)]">{scoreLabel}</p>
          <p className="text-xs text-[var(--af-text-muted)] mt-1 text-center max-w-[220px]">
            {t(
              'sustainability.performanceSummary',
              'Your farm is performing better than 72% of farms in your region'
            )}
          </p>

          <div className="mt-4 w-full grid grid-cols-2 gap-2">
            {[
              { label: t('sustainability.co2Saved', 'CO₂ Saved'), value: '2.4t', color: 'text-emerald-500' },
              { label: t('dashboard.waterSaved', 'Water Saved'), value: '12kL', color: 'text-blue-500' },
              { label: t('sustainability.chemReduced', 'Chem Reduced'), value: '18%', color: 'text-amber-500' },
              { label: t('sustainability.biodiversity', 'Biodiversity'), value: t('common.good', 'Good'), color: 'text-teal-500' },
            ].map((s) => (
              <div key={s.label} className="af-tile p-2.5 text-center">
                <p className={`font-bold text-sm af-mono ${s.color}`}>{s.value}</p>
                <p className="text-[11px] text-[var(--af-text-muted)] truncate">{s.label}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Radar + Trend */}
        <div className="space-y-4">
          <div className="af-panel p-4">
            <h3 className="text-sm font-bold text-[var(--af-text)] af-display mb-2">
              {t('sustainability.radarTitle', 'Sustainability Radar')}
            </h3>
            <ResponsiveContainer width="100%" height={200}>
              <RadarChart data={radarData} outerRadius="70%">
                <PolarGrid stroke={gridColor} />
                <PolarAngleAxis dataKey="subject" tick={{ fontSize: 10, fill: axisColor }} />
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

          <div className="af-panel p-4">
            <h3 className="text-sm font-bold text-[var(--af-text)] af-display mb-2">
              {t('sustainability.scoreTrendTitle', 'Score Trend (6 Months)')}
            </h3>
            <ResponsiveContainer width="100%" height={135}>
              <LineChart data={trendData}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: axisColor }} axisLine={false} tickLine={false} />
                <YAxis domain={[55, 100]} tick={{ fontSize: 11, fill: axisColor }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={tooltipStyle} />
                <Line
                  type="monotone"
                  dataKey="score"
                  stroke="#2ea06b"
                  strokeWidth={2.4}
                  dot={{ fill: '#2ea06b', r: 3 }}
                  name={t('sustainability.title', 'Sustainability Index')}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Metric Cards */}
        <div className="space-y-3">
          {metrics.map((m) => (
            <button
              key={m.key}
              type="button"
              onClick={() => openReport(m)}
              className="af-panel p-4 w-full text-left group transition-transform hover:-translate-y-0.5"
            >
              <div className="flex items-center gap-3 mb-2">
                <div className={`w-9 h-9 ${m.iconClass} rounded-xl flex items-center justify-center shrink-0`}>
                  <m.icon size={16} />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs text-[var(--af-text)] font-bold truncate">
                      {m.label}
                    </p>
                    <span className="text-[10px] font-semibold text-[var(--af-accent)] opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                      {t('sustainability.fullReport', 'Full Report')}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 mt-1.5">
                    <div className="flex-1 bg-black/10 dark:bg-white/10 rounded-full h-1.5 overflow-hidden">
                      <div className={`h-1.5 rounded-full ${m.barClass}`} style={{ width: `${m.value}%` }} />
                    </div>
                    <span className="text-xs font-bold af-mono text-[var(--af-text)] shrink-0">
                      {m.value}%
                    </span>
                  </div>
                </div>
              </div>
              <p className="text-xs text-[var(--af-text-muted)] ml-12 leading-relaxed">
                {m.tip}
              </p>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

export default SustainabilityScore;
