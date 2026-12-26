import React from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowRight, Sprout } from 'lucide-react';
import { useTranslation } from 'react-i18next';

interface LandingHeroProps {
  isAuthenticated: boolean;
  dashboardRoute: string;
}

const LandingHero: React.FC<LandingHeroProps> = ({ isAuthenticated, dashboardRoute }) => {
  const { t } = useTranslation();

  return (
    <section className="relative overflow-hidden pt-20 pb-20 sm:pt-28 sm:pb-28 lg:pt-36 lg:pb-32">
      <div className="af-hero-glow absolute inset-0 pointer-events-none" aria-hidden="true" />

      <div className="relative max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
          className="inline-flex items-center gap-2 af-glass-pill px-4 py-1.5 rounded-full text-xs font-semibold tracking-wide text-[var(--af-secondary)] mb-8"
        >
          <Sprout size={14} className="text-[var(--af-accent)]" />
          <span>{t('landing.heroBadge', 'Climate-Smart Agricultural Intelligence')}</span>
        </motion.div>

        <motion.h1
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, delay: 0.06, ease: [0.16, 1, 0.3, 1] }}
          className="af-display text-4xl sm:text-6xl lg:text-[4.5rem] font-semibold tracking-tight leading-[1.06] text-[var(--af-text)]"
        >
          {t('landing.heroTitle1', 'Quiet intelligence for')}
          <br />
          <span className="text-[var(--af-accent)]">
            {t('landing.heroTitle2', 'every acre you tend.')}
          </span>
        </motion.h1>

        <motion.p
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, delay: 0.14, ease: [0.16, 1, 0.3, 1] }}
          className="mt-7 max-w-2xl mx-auto text-base sm:text-lg leading-relaxed text-[var(--af-muted)]"
        >
          {t(
            'landing.heroSubtitle',
            'AgriFlux unites field mapping, satellite crop monitoring, disease diagnostics, weather intelligence, and farm operations in one calm, role-aware platform built for real growers.'
          )}
        </motion.p>

        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.22, ease: [0.16, 1, 0.3, 1] }}
          className="mt-10 flex flex-col sm:flex-row items-center justify-center gap-3.5"
        >
          <Link
            to={isAuthenticated ? dashboardRoute : '/register'}
            className="af-btn-primary w-full sm:w-auto h-12 px-7 rounded-full inline-flex items-center justify-center gap-2 text-sm font-semibold"
          >
            <span>
              {isAuthenticated
                ? t('landing.goToWorkspace', 'Go to Workspace')
                : t('landing.startFreeNow', 'Get Started')}
            </span>
            <ArrowRight size={16} />
          </Link>
          <a
            href="#gallery"
            className="af-btn-secondary w-full sm:w-auto h-12 px-7 rounded-full inline-flex items-center justify-center text-sm font-semibold"
          >
            {t('landing.explorePlatform', 'Explore the Platform')}
          </a>
        </motion.div>

        <p className="mt-10 text-xs uppercase tracking-[0.18em] text-[var(--af-muted)]/80">
          {t(
            'landing.heroMeta',
            'Built for farmers, agronomists & administrators · 6 languages'
          )}
        </p>
      </div>
    </section>
  );
};

export default LandingHero;
