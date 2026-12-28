import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle,
  Sprout,
  TrendingDown,
  FileText,
} from 'lucide-react';
import ReportModal from '../components/ReportModal';

const CROPS_DB: Record<
  string,
  {
    waterNeed: string;
    climateResilience: number;
    profitScore: number;
    alternatives: string[];
    switchRules: { condition: string; alternative: string; reason: string }[];
  }
> = {
  Rice: {
    waterNeed: 'Very High',
    climateResilience: 45,
    profitScore: 78,
    alternatives: ['Millet', 'Sorghum', 'Groundnut'],
    switchRules: [
      {
        condition: 'Rainfall decreases >20%',
        alternative: 'Millet',
        reason: 'Millet is drought-tolerant and requires 60% less water than rice.',
      },
      {
        condition: 'Temperature increases >3°C',
        alternative: 'Sorghum',
        reason: 'Sorghum thrives in high heat and is heat-stress resistant.',
      },
      {
        condition: 'Water scarcity (severe)',
        alternative: 'Groundnut',
        reason: 'Groundnut has deep roots and excellent drought tolerance.',
      },
    ],
  },
  Wheat: {
    waterNeed: 'Medium',
    climateResilience: 62,
    profitScore: 72,
    alternatives: ['Barley', 'Chickpea', 'Mustard'],
    switchRules: [
      {
        condition: 'Rainfall decreases >30%',
        alternative: 'Barley',
        reason: 'Barley is more drought-tolerant than wheat with lower water needs.',
      },
      {
        condition: 'Temperature increases >2°C',
        alternative: 'Chickpea',
        reason: 'Chickpea adapts well to warmer conditions and fixes nitrogen.',
      },
    ],
  },
  Corn: {
    waterNeed: 'High',
    climateResilience: 55,
    profitScore: 80,
    alternatives: ['Sorghum', 'Millet', 'Cowpea'],
    switchRules: [
      {
        condition: 'Drought probability >40%',
        alternative: 'Sorghum',
        reason: 'Sorghum yields well under water stress losing only 20% yield vs 50% for corn.',
      },
      {
        condition: 'Rainfall decreases >25%',
        alternative: 'Millet',
        reason: 'Millet completes its lifecycle with minimal water inputs.',
      },
    ],
  },
};

const CropSwitchingAdvisor: React.FC<{ embedded?: boolean }> = ({ embedded = false }) => {
  const { t } = useTranslation();
  const [currentCrop, setCurrentCrop] = useState('Rice');
  const [rainfallRisk, setRainfallRisk] = useState(25);
  const [tempRisk, setTempRisk] = useState(2.5);
  const [analyzed, setAnalyzed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [selectedReport, setSelectedReport] = useState<{
    title: string;
    content: React.ReactNode;
  } | null>(null);
  const [submittedData, setSubmittedData] = useState({ crop: 'Rice', rain: 25, temp: 2.5 });

  const cropInfo = CROPS_DB[submittedData.crop] || CROPS_DB['Rice'];
  const overallRisk = Math.round((submittedData.rain * 0.6 + submittedData.temp * 8) / 2);

  const handleAnalyze = () => {
    setSubmittedData({ crop: currentCrop, rain: rainfallRisk, temp: tempRisk });
    setAnalyzed(true);
    setLoading(false);
  };

  const activeRules = cropInfo.switchRules.filter(
    (_, i) =>
      (i === 0 && submittedData.rain > 20) ||
      (i === 1 && submittedData.temp > 2) ||
      (i === 2 && submittedData.rain > 35)
  );

  return (
    <div className={embedded ? 'space-y-4' : 'af-dash space-y-4'}>
      {!embedded && (
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-4">
          <div>
            <h1 className="page-header flex items-center gap-3">
              <Sprout className="text-primary-600 dark:text-primary-400" />
              {t('switching.title')}
            </h1>
            <p className="text-gray-500 dark:text-gray-400 mt-1 text-sm font-medium">
              {t('switching.subtitle')}
            </p>
          </div>
          <div className="flex items-center justify-center md:justify-start gap-2">
            <span className="badge-gold py-1.5 px-3 shadow-sm border border-gold-200 dark:border-gold-800">
              Static Reference Rules
            </span>
          </div>
        </div>
      )}

      <div className="p-3 rounded-xl bg-[#c58a62]/15 border border-[#c58a62]/35 text-xs text-[var(--af-text-secondary,#78350f)] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <span>
          <strong>Reference heuristics only:</strong> Switch rules below are static agronomic
          guidelines — not live ML yield forecasts or regional weather-model predictions.
        </span>
        {!embedded && (
          <a href="/intelligence" className="font-semibold af-link hover:underline shrink-0">
            Open Predictive Intelligence →
          </a>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Config */}
        <div className="card space-y-3">
          <h2 className="section-header text-gold-700 dark:text-gold-400 mb-2">{t('switching.farmConditions', 'Farm Conditions')}</h2>
          <div className="space-y-3">
            <div>
              <label htmlFor="switch-current-crop" className="label">{t('switching.currentCrop', 'Current Crop')}</label>
              <select
                id="switch-current-crop"
                className="input-field"
                value={currentCrop}
                onChange={(e) => {
                  setCurrentCrop(e.target.value);
                  setAnalyzed(false);
                }}
              >
                {Object.keys(CROPS_DB).map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </div>

            <div>
              <div className="flex justify-between mb-1">
                <label htmlFor="switch-rainfall-risk" className="label mb-0">{t('switching.rainfallDeficitRisk', 'Rainfall Deficit Risk')}</label>
                <span
                  className={`text-sm font-bold ${rainfallRisk > 30 ? 'text-red-700 dark:text-red-300' : rainfallRisk > 15 ? 'text-amber-800 dark:text-amber-300' : 'text-primary-700 dark:text-primary-300'}`}
                >
                  {rainfallRisk}%
                </span>
              </div>
              <input
                id="switch-rainfall-risk"
                type="range"
                min="0"
                max="60"
                value={rainfallRisk}
                onChange={(e) => setRainfallRisk(Number(e.target.value))}
                className="w-full accent-blue-600"
              />
            </div>

            <div>
              <div className="flex justify-between mb-1">
                <label htmlFor="switch-temp-risk" className="label mb-0">{t('switching.temperatureIncrease', 'Temperature Increase')}</label>
                <span
                  className={`text-sm font-bold ${tempRisk > 3 ? 'text-red-700 dark:text-red-300' : 'text-orange-800 dark:text-orange-300'}`}
                >
                  +{tempRisk}°C
                </span>
              </div>
              <input
                id="switch-temp-risk"
                type="range"
                min="0"
                max="6"
                step="0.5"
                value={tempRisk}
                onChange={(e) => setTempRisk(Number(e.target.value))}
                className="w-full accent-orange-600"
              />
            </div>

            <button onClick={handleAnalyze} disabled={loading} className="btn-primary w-full">
              {loading ? (
                <span className="flex items-center justify-center gap-2">
                  <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  {t('switching.analyzing', 'Analyzing...')}
                </span>
              ) : (
                <span className="flex items-center justify-center gap-2">
                  <Sprout size={16} />
                  {t('switching.getRecommendation', 'Get AI Recommendation')}
                </span>
              )}
            </button>

            {/* Crop Profile */}
            <div className="pt-2 space-y-3">
              <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300">
                {currentCrop} Profile
              </h3>
              <div className="flex justify-between text-sm">
                <span className="text-gray-600 dark:text-gray-400">{t('switching.waterNeed', 'Water Need')}</span>
                <span
                  className={`badge ${cropInfo.waterNeed === 'Very High' ? 'badge-red' : cropInfo.waterNeed === 'High' ? 'badge-yellow' : 'badge-green'}`}
                >
                  {cropInfo.waterNeed}
                </span>
              </div>
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-gray-600 dark:text-gray-400">{t('switching.climateResilience', 'Climate Resilience')}</span>
                  <span className="font-semibold text-gray-700 dark:text-gray-300">
                    {cropInfo.climateResilience}%
                  </span>
                </div>
                <div className="w-full bg-gray-100 dark:bg-gray-700 rounded-full h-2">
                  <div
                    className="h-2 bg-primary-500 rounded-full"
                    style={{ width: `${cropInfo.climateResilience}%` }}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Recommendations */}
        <div className="lg:col-span-2 space-y-4">
          {/* Risk Summary — Standardized & Compact */}
          <div
            className={`card overflow-hidden transition-all duration-500 border-l-[6px] ${overallRisk > 40 ? 'border-red-500 bg-red-50/10' : overallRisk > 20 ? 'border-amber-500 bg-amber-50/10' : 'border-primary-500 bg-primary-50/10'}`}
          >
            <div className="flex items-center justify-between p-1">
              <div className="flex items-center gap-6">
                <div>
                  <p className="text-[10px] font-black text-gray-600 dark:text-gray-400 uppercase tracking-widest mb-0.5">
                    {t('switching.riskAssessment', 'Risk Assessment')}
                  </p>
                  <p className="text-sm font-bold text-gray-700 dark:text-gray-300">
                    {t('switching.climateThreat', { crop: submittedData.crop, defaultValue: `Climate Threat for ${submittedData.crop}` })}
                  </p>
                </div>
                <div className="flex items-baseline gap-2">
                  <p
                    className={`text-4xl font-black font-display tracking-tight ${overallRisk > 40 ? 'text-red-700 dark:text-red-300' : overallRisk > 20 ? 'text-amber-800 dark:text-amber-300' : 'text-primary-700 dark:text-primary-300'}`}
                  >
                    {overallRisk}%
                  </p>
                  <p className="text-[10px] font-bold text-gray-600 dark:text-gray-400 uppercase">{t('switching.riskLevel', 'Risk Level')}</p>
                </div>
              </div>
              <div
                className={`w-14 h-14 rounded-xl flex items-center justify-center shadow-lg transform rotate-3 ${overallRisk > 40 ? 'bg-red-100 dark:bg-red-900/40' : overallRisk > 20 ? 'bg-amber-100 dark:bg-amber-900/40' : 'bg-primary-100 dark:bg-primary-900/40'}`}
              >
                {overallRisk > 40 ? (
                  <AlertTriangle size={24} className="text-red-700 dark:text-red-300" />
                ) : (
                  <TrendingDown size={24} className="text-amber-800 dark:text-amber-300" />
                )}
              </div>
            </div>
          </div>

          {/* Switch Recommendations */}
          {(analyzed || activeRules.length > 0) && (
            <div className="space-y-3">
              <h2 className="section-header">{t('switching.aiCropSwitchRecs', 'Crop Switch Guidelines')}</h2>
              {(activeRules.length > 0 ? activeRules : cropInfo.switchRules.slice(0, 1)).map(
                (rule, i) => (
                  <div
                    key={i}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        e.currentTarget.click();
                      }
                    }}
                    onClick={() =>
                      setSelectedReport({
                        title: `AI Recommendation: Switch to ${rule.alternative}`,
                        content: (
                          <div className="space-y-6 text-gray-700 dark:text-gray-300">
                            <div className="p-4 bg-primary-50 dark:bg-primary-900/20 border border-primary-200 dark:border-primary-800 rounded-xl">
                              <h4 className="font-bold text-primary-700 dark:text-primary-400 mb-2 flex items-center gap-2">
                                <Sprout size={18} /> {t('switching.primaryJustification', 'Primary Justification')}
                              </h4>
                              <p className="text-sm font-medium">{rule.reason}</p>
                            </div>
                            <div>
                              <h4 className="font-bold border-b border-gray-200 dark:border-gray-700 pb-2 mb-3">
                                {t('switching.expectedImpactAnalysis', 'Expected Impact Analysis')}
                              </h4>
                              <ul className="space-y-3 text-sm">
                                <li className="flex gap-2">
                                  <CheckCircle
                                    size={16}
                                    className="text-green-500 shrink-0 mt-0.5"
                                  />{' '}
                                  <strong>{t('switching.yieldProtection', 'Yield Protection')}:</strong> Up to 85% higher yield
                                  retention under predicted stress conditions.
                                </li>
                                <li className="flex gap-2">
                                  <CheckCircle
                                    size={16}
                                    className="text-green-500 shrink-0 mt-0.5"
                                  />{' '}
                                  <strong>{t('switching.waterSavings', 'Water Savings')}:</strong> Significant reduction in
                                  irrigation requirements compared to {submittedData.crop}.
                                </li>
                                <li className="flex gap-2">
                                  <CheckCircle
                                    size={16}
                                    className="text-green-500 shrink-0 mt-0.5"
                                  />{' '}
                                  <strong>{t('switching.marketOutlook', 'Market Outlook')}:</strong> {rule.alternative} has a strong
                                  baseline profit score of{' '}
                                  {CROPS_DB[rule.alternative]?.profitScore || 75}/100 with growing
                                  demand.
                                </li>
                              </ul>
                            </div>
                          </div>
                        ),
                      })
                    }
                    className="card p-4 border-l-4 border-primary-500 space-y-3 cursor-pointer hover:shadow-md hover:-translate-y-0.5 transition-all group"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <div className="flex items-center gap-2 mb-1">
                          <AlertTriangle size={14} className="text-amber-700 dark:text-amber-300" />
                          <p className="text-xs font-semibold text-amber-800 dark:text-amber-300">
                            {rule.condition}
                          </p>
                        </div>
                        <div className="flex items-center justify-center md:justify-start gap-2">
                          <span className="font-semibold text-gray-800 dark:text-gray-200">
                            {submittedData.crop}
                          </span>
                          <ArrowRight
                            size={16}
                            className="text-primary-700 dark:text-primary-300 group-hover:translate-x-1 transition-transform"
                          />
                          <span className="font-bold text-primary-700 dark:text-primary-300">
                            {rule.alternative}
                          </span>
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-2">
                        <span className="badge-green whitespace-nowrap">{t('switching.recommended', 'Recommended')}</span>
                        <span className="text-[10px] bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 px-2 py-1 rounded-md flex items-center gap-1 font-bold group-hover:text-primary-700 dark:group-hover:text-primary-300 transition-colors">
                          <FileText size={10} /> {t('switching.viewReport', 'View Report')}
                        </span>
                      </div>
                    </div>
                    <p className="text-sm text-gray-600 dark:text-gray-400 leading-relaxed pr-8">
                      {rule.reason}
                    </p>
                  </div>
                )
              )}
            </div>
          )}

          {/* Alternative Crops Grid */}
          <div className="card">
            <h2 className="section-header mb-4">{t('switching.altCrops', 'Alternative Climate-Resilient Crops')}</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {cropInfo.alternatives.map((alt) => (
                <div
                  key={alt}
                  className="flex items-center gap-3 p-3 bg-white dark:bg-gray-800 rounded-xl border border-gray-100 dark:border-gray-700 shadow-sm"
                >
                  <div className="w-10 h-10 bg-primary-100 dark:bg-primary-900/30 rounded-xl flex items-center justify-center flex-shrink-0">
                    <Sprout size={18} className="text-primary-600 dark:text-primary-400" />
                  </div>
                  <div>
                    <p className="font-semibold text-sm text-gray-800 dark:text-gray-200">{alt}</p>
                    <p className="text-xs text-gray-500 dark:text-gray-400">{t('switching.climateResilient', 'Climate resilient')}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <ReportModal
        isOpen={!!selectedReport}
        onClose={() => setSelectedReport(null)}
        title={selectedReport?.title || ''}
        content={selectedReport?.content}
      />
    </div>
  );
};

export default CropSwitchingAdvisor;
