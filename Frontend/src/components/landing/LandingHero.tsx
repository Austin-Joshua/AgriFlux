import React from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowDown, ArrowRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';

const LandingHero: React.FC = () => {
  const { t } = useTranslation();

  return (
    <section className="relative overflow-hidden flex items-start">
      {/* Vivid full-bleed aerial rice paddy photograph */}
      <img
        src="/hero-fields.webp"
        srcSet="/hero-fields-mobile.webp 768w, /hero-fields.webp 1344w"
        sizes="100vw"
        width={1344}
        height={756}
        fetchPriority="high"
        decoding="async"
        alt="Aerial view of terraced green rice fields"
        className="absolute inset-0 w-full h-full object-cover object-center"
      />
      <div className="af-hero-scrim absolute inset-0" aria-hidden="true" />

      <div className="relative z-10 max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 pt-10 pb-14 sm:pt-14 sm:pb-18 lg:pt-16 lg:pb-20">
        <div className="max-w-3xl text-[#f3ebdd]">
          <motion.h1
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
            className="af-display af-hero-headline font-semibold tracking-tight leading-[1.04] text-[#f3ebdd] max-w-full break-words"
          >
            {t('landing.heroTitle1', 'Smarter Farming Decisions.')}
            <span className="block text-[#b8d0a5] mt-1">
              {t('landing.heroTitle2', 'Informed Field Decisions.')}
            </span>
          </motion.h1>

          <motion.p
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
            className="mt-5 max-w-2xl text-base sm:text-lg leading-relaxed text-[#f3ebdd]/90"
          >
            {t(
              'landing.heroSubtitle',
              'Field mapping, Sentinel-2 crop monitoring, paddy leaf disease screening, Open-Meteo weather insights, and daily farm operations — built in one calm platform.'
            )}
          </motion.p>

          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: 0.14, ease: [0.16, 1, 0.3, 1] }}
            className="mt-8 flex flex-col sm:flex-row items-stretch sm:items-center gap-3.5"
          >
            <Link
              to="/register"
              className="af-btn-accent h-12 px-8 rounded-full inline-flex items-center justify-center gap-2 text-sm font-semibold"
            >
              <span>{t('landing.startFreeNow', 'Get Started')}</span>
              <ArrowRight size={16} />
            </Link>
            <a
              href="#gallery"
              className="af-btn-ghost-light h-12 px-7 rounded-full inline-flex items-center justify-center gap-2 text-sm font-semibold"
            >
              <span>{t('landing.exploreModules', 'Explore Modules')}</span>
              <ArrowDown size={15} />
            </a>
          </motion.div>
        </div>
      </div>
    </section>
  );
};

export default LandingHero;
