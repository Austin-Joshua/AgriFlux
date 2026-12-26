import React, { useRef, useState } from 'react';
import {
  BarChart3,
  ChevronLeft,
  ChevronRight,
  CloudRain,
  LucideIcon,
  MapPin,
  Microscope,
  Sprout,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';

interface GalleryModule {
  id: string;
  titleKey: string;
  titleFallback: string;
  eyebrow: string;
  descKey: string;
  descFallback: string;
  routeHint: string;
  icon: LucideIcon;
  highlights: string[];
}

const MODULES: GalleryModule[] = [
  {
    id: 'crop-health',
    eyebrow: 'SATELLITE & DIAGNOSTICS',
    titleKey: 'nav.cropHealth',
    titleFallback: 'Crop Health & Disease',
    descKey: 'landing.cardCropHealthDesc',
    descFallback:
      'Combine Sentinel-2 vegetation monitoring with leaf-image disease classification and grounded TNAU advisory guidance.',
    routeHint: '/disease-diagnosis · /crop-health',
    icon: Microscope,
    highlights: ['Leaf photo screening', 'Owner-scoped NDVI views', 'Guided advisory'],
  },
  {
    id: 'weather',
    eyebrow: 'CLIMATE INTELLIGENCE',
    titleKey: 'nav.climateRisk',
    titleFallback: 'Weather Insights',
    descKey: 'landing.cardClimateDesc',
    descFallback:
      'Track local temperature, rainfall, evapotranspiration, and humidity context to plan irrigation and seasonal operations.',
    routeHint: '/irrigation · /climate',
    icon: CloudRain,
    highlights: ['Open-Meteo weather data', 'FAO-56 irrigation signals', 'Risk alerts'],
  },
  {
    id: 'farms',
    eyebrow: 'FIELD WORKSPACE',
    titleKey: 'nav.farms',
    titleFallback: 'Farm & Field Management',
    descKey: 'landing.f1Desc',
    descFallback:
      'Map fields directly without coordinate jargon, log cultivation cycles, inputs, schedules, and expenses in one place.',
    routeHint: '/farms · /operations',
    icon: MapPin,
    highlights: ['Interactive map picker', 'Cultivation logs', 'Smart reminders'],
  },
  {
    id: 'yield',
    eyebrow: 'DECISION SUPPORT',
    titleKey: 'nav.yieldPrediction',
    titleFallback: 'Yield Intelligence',
    descKey: 'landing.cardYieldDesc',
    descFallback:
      'Structured historical agricultural records, soil advisory workflows, and agronomist review pipelines built without fabricated scores.',
    routeHint: '/intelligence · /yield',
    icon: Sprout,
    highlights: ['District APY foundation', 'Soil NPK advisor', 'Advisory reports'],
  },
  {
    id: 'market',
    eyebrow: 'FARMER ECONOMY',
    titleKey: 'nav.market',
    titleFallback: 'Market Intelligence',
    descKey: 'landing.cardMarketDesc',
    descFallback:
      'Explore commodity trends, agricultural schemes, marketplace listings, and equipment rental workflows.',
    routeHint: '/market · /marketplace',
    icon: BarChart3,
    highlights: ['Market analysis', 'Subsidy discovery', 'Equipment rental'],
  },
];

const PlatformGallery: React.FC = () => {
  const { t } = useTranslation();
  const trackRef = useRef<HTMLDivElement>(null);
  const [activeIndex, setActiveIndex] = useState(0);

  const scrollToCard = (index: number) => {
    const clamped = Math.max(0, Math.min(MODULES.length - 1, index));
    setActiveIndex(clamped);
    const track = trackRef.current;
    if (!track) return;
    const card = track.children[clamped] as HTMLElement | undefined;
    if (card) {
      card.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'start' });
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      scrollToCard(activeIndex + 1);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      scrollToCard(activeIndex - 1);
    }
  };

  return (
    <section
      id="gallery"
      aria-labelledby="gallery-heading"
      className="py-16 sm:py-24 border-t border-[var(--af-border)]"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-6 mb-10">
          <div className="max-w-xl">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--af-accent)] mb-2.5">
              {t('landing.galleryEyebrow', 'Platform Gallery')}
            </p>
            <h2
              id="gallery-heading"
              className="af-display text-3xl sm:text-4xl font-semibold text-[var(--af-text)]"
            >
              {t('landing.galleryTitle', 'Every tool arranged around the growing season.')}
            </h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => scrollToCard(activeIndex - 1)}
              disabled={activeIndex === 0}
              aria-label="Previous module"
              className="af-glass-pill h-10 w-10 rounded-full flex items-center justify-center text-[var(--af-text)] disabled:opacity-40"
            >
              <ChevronLeft size={18} />
            </button>
            <button
              type="button"
              onClick={() => scrollToCard(activeIndex + 1)}
              disabled={activeIndex === MODULES.length - 1}
              aria-label="Next module"
              className="af-glass-pill h-10 w-10 rounded-full flex items-center justify-center text-[var(--af-text)] disabled:opacity-40"
            >
              <ChevronRight size={18} />
            </button>
          </div>
        </div>

        <div
          ref={trackRef}
          tabIndex={0}
          role="region"
          aria-label="AgriFlux platform modules"
          onKeyDown={handleKeyDown}
          onScroll={(e) => {
            const el = e.currentTarget;
            const approxWidth = Math.max(280, el.firstElementChild?.clientWidth || 320);
            const next = Math.round(el.scrollLeft / approxWidth);
            if (next >= 0 && next < MODULES.length && next !== activeIndex) {
              setActiveIndex(next);
            }
          }}
          className="af-gallery-track flex gap-5 overflow-x-auto pb-4 -mx-4 px-4 sm:mx-0 sm:px-0"
        >
          {MODULES.map((mod) => {
            const Icon = mod.icon;
            return (
              <article
                key={mod.id}
                className="af-gallery-card af-glass-card shrink-0 w-[85vw] sm:w-[340px] lg:w-[370px] rounded-3xl p-7 flex flex-col justify-between min-h-[300px]"
              >
                <div>
                  <div className="flex items-center justify-between mb-6">
                    <span className="w-11 h-11 rounded-2xl bg-[var(--af-surface)] border border-[var(--af-border)] flex items-center justify-center text-[var(--af-secondary)]">
                      <Icon size={20} />
                    </span>
                    <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--af-muted)]">
                      {mod.eyebrow}
                    </span>
                  </div>
                  <h3 className="af-display text-xl font-semibold text-[var(--af-text)]">
                    {t(mod.titleKey, mod.titleFallback)}
                  </h3>
                  <p className="mt-3 text-sm leading-relaxed text-[var(--af-muted)]">
                    {t(mod.descKey, mod.descFallback)}
                  </p>
                </div>

                <div className="mt-7 pt-5 border-t border-[var(--af-border)]">
                  <ul className="flex flex-wrap gap-2">
                    {mod.highlights.map((h) => (
                      <li
                        key={h}
                        className="text-[11px] font-medium px-2.5 py-1 rounded-full bg-[var(--af-surface)] text-[var(--af-text)]"
                      >
                        {h}
                      </li>
                    ))}
                  </ul>
                  <p className="mt-3 text-[11px] font-mono text-[var(--af-muted)]/80">
                    {mod.routeHint}
                  </p>
                </div>
              </article>
            );
          })}
        </div>

        <div className="mt-4 flex items-center justify-center gap-2" role="tablist">
          {MODULES.map((mod, idx) => (
            <button
              key={mod.id}
              type="button"
              role="tab"
              aria-selected={activeIndex === idx}
              aria-label={`Show ${mod.titleFallback}`}
              onClick={() => scrollToCard(idx)}
              className={`h-1.5 rounded-full transition-all ${
                activeIndex === idx
                  ? 'w-7 bg-[var(--af-primary)]'
                  : 'w-2 bg-[var(--af-border-strong)]'
              }`}
            />
          ))}
        </div>
      </div>
    </section>
  );
};

export default PlatformGallery;
