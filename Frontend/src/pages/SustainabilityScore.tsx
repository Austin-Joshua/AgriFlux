import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Award, FlaskConical, Droplets, Sprout, ArrowRight } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const SustainabilityScore: React.FC = () => {
  const { t } = useTranslation();
  const { user } = useAuth();
  const isAgronomistOnly = user?.role === 'agronomist';

  const metrics = [
    {
      key: 'fert',
      label: t('sustainability.fertilizerBalance', 'Fertilizer Balance'),
      icon: Sprout,
      requirement: t(
        'sustainability.reqFertilizer',
        'Requires laboratory Soil Health Card NPK tests and recorded fertilizer applications.'
      ),
      to: isAgronomistOnly ? '/agronomist?tab=soilReports' : '/soil',
      cta: isAgronomistOnly
        ? t('nav.soilAndAdvisory', 'Soil & Regional Advisory')
        : t('nav.soilAdvisor', 'Soil Intelligence'),
    },
    {
      key: 'water',
      label: t('sustainability.waterEfficiency', 'Water Efficiency'),
      icon: Droplets,
      requirement: t(
        'sustainability.reqWater',
        'Requires a linked irrigation flow meter or verified pump runtime logs.'
      ),
      to: isAgronomistOnly ? '/climate' : '/irrigation',
      cta: isAgronomistOnly
        ? t('nav.climateRisk', 'Climate Risk')
        : t('nav.irrigation', 'Smart Irrigation'),
    },
    {
      key: 'soil',
      label: t('sustainability.soilCarbon', 'Soil Health & Carbon'),
      icon: FlaskConical,
      requirement: t(
        'sustainability.reqSoil',
        'Requires periodic organic carbon and soil chemistry measurements.'
      ),
      to: isAgronomistOnly ? '/agronomist?tab=fieldDecisions' : '/operations',
      cta: isAgronomistOnly
        ? t('nav.decisionReviews', 'Decision Reviews')
        : t('nav.operations', 'Farm Operations'),
    },
  ];

  return (
    <div className="af-dash space-y-4">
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
        <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-amber-100/90 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200 border border-amber-300/70 dark:border-amber-700/60">
          {t('sustainability.notConnectedBadge', 'No Live Score Yet')}
        </span>
      </div>

      <div className="af-panel p-6 sm:p-8 text-center space-y-3">
        <div className="w-12 h-12 rounded-2xl bg-[var(--af-surface-2)] flex items-center justify-center mx-auto">
          <Award size={24} className="text-[var(--af-text-muted)]" />
        </div>
        <h2 className="text-base sm:text-lg font-bold text-[var(--af-text)] af-display">
          {t('sustainability.emptyTitle', 'Sustainability scoring is not available yet')}
        </h2>
        <p className="text-xs sm:text-sm text-[var(--af-text-muted)] max-w-xl mx-auto leading-relaxed">
          {t(
            'sustainability.emptyDesc',
            'We do not display estimated sustainability percentages, CO2 savings, or regional rankings without verified farm input logs, water meter readings, and Soil Health Card measurements.'
          )}
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
        {metrics.map((m) => (
          <div key={m.key} className="af-panel p-4 flex flex-col justify-between gap-3">
            <div className="space-y-2">
              <div className="w-9 h-9 rounded-xl bg-[var(--af-surface-2)] flex items-center justify-center">
                <m.icon size={17} className="text-[var(--af-accent)]" />
              </div>
              <h3 className="text-sm font-bold text-[var(--af-text)] af-display">{m.label}</h3>
              <p className="text-xs text-[var(--af-text-muted)] leading-relaxed">{m.requirement}</p>
            </div>
            <Link
              to={m.to}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--af-accent)] hover:underline"
            >
              <span>{m.cta}</span>
              <ArrowRight size={13} />
            </Link>
          </div>
        ))}
      </div>
    </div>
  );
};

export default SustainabilityScore;
