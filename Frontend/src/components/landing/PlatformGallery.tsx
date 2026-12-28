import React, { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowRight,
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
  index: string;
  eyebrowKey: string;
  eyebrowFallback: string;
  titleKey: string;
  titleFallback: string;
  descKey: string;
  descFallback: string;
  route: string;
  routeLabelKey: string;
  routeLabelFallback: string;
  icon: LucideIcon;
  badgeColor: string;
}

const MODULES: GalleryModule[] = [
  {
    id: 'crop-health',
    index: '01',
    eyebrowKey: 'landing.mod1Eyebrow',
    eyebrowFallback: 'SATELLITE & DIAGNOSTICS',
    titleKey: 'nav.cropHealth',
    titleFallback: 'Crop Diagnostics',
    descKey: 'landing.mod1Desc',
    descFallback: 'Paddy leaf photo screening paired with owner-scoped Sentinel-2 NDVI signals.',
    route: '/disease-diagnosis',
    routeLabelKey: 'landing.mod1Cta',
    routeLabelFallback: 'Open Diagnostics',
    icon: Microscope,
    badgeColor: 'bg-[#244b32] text-[#f3ebdd]',
  },
  {
    id: 'weather',
    index: '02',
    eyebrowKey: 'landing.mod2Eyebrow',
    eyebrowFallback: 'CLIMATE INTELLIGENCE',
    titleKey: 'nav.climateRisk',
    titleFallback: 'Weather Insights',
    descKey: 'landing.mod2Desc',
    descFallback: 'Open-Meteo rainfall, temperature, evapotranspiration, and humidity per field.',
    route: '/irrigation',
    routeLabelKey: 'landing.mod2Cta',
    routeLabelFallback: 'Open Irrigation',
    icon: CloudRain,
    badgeColor: 'bg-[#356343] text-[#f3ebdd]',
  },
  {
    id: 'farms',
    index: '03',
    eyebrowKey: 'landing.mod3Eyebrow',
    eyebrowFallback: 'FIELD OPERATIONS',
    titleKey: 'nav.farms',
    titleFallback: 'Farm & Field',
    descKey: 'landing.mod3Desc',
    descFallback: 'Interactive map boundaries, cultivation cycles, expenses, and smart reminders.',
    route: '/farms',
    routeLabelKey: 'landing.mod3Cta',
    routeLabelFallback: 'Open Farms',
    icon: MapPin,
    badgeColor: 'bg-[#477a46] text-[#f3ebdd]',
  },
  {
    id: 'yield',
    index: '04',
    eyebrowKey: 'landing.mod4Eyebrow',
    eyebrowFallback: 'DECISION SUPPORT',
    titleKey: 'nav.yieldPrediction',
    titleFallback: 'Yield Intelligence',
    descKey: 'landing.mod4Desc',
    descFallback: 'District agricultural records, soil NPK guidance, and downloadable PDF reports.',
    route: '/intelligence',
    routeLabelKey: 'landing.mod4Cta',
    routeLabelFallback: 'Open Intelligence',
    icon: Sprout,
    badgeColor: 'bg-[#2c593b] text-[#f3ebdd]',
  },
  {
    id: 'market',
    index: '05',
    eyebrowKey: 'landing.mod5Eyebrow',
    eyebrowFallback: 'FARMER ECONOMY',
    titleKey: 'nav.market',
    titleFallback: 'Market Intelligence',
    descKey: 'landing.mod5Desc',
    descFallback: 'Commodity analysis, subsidies, marketplace listings, and equipment rental.',
    route: '/market',
    routeLabelKey: 'landing.mod5Cta',
    routeLabelFallback: 'Open Markets',
    icon: BarChart3,
    badgeColor: 'bg-[#4b7041] text-[#f3ebdd]',
  },
];

const PlatformGallery: React.FC = () => {
  const { t } = useTranslation();
  const [activeIndex, setActiveIndex] = useState(0);

  // Two-finger horizontal swipe tracking (touch + trackpad wheel)
  const twoFingerStartX = useRef<number | null>(null);
  const swipeConsumed = useRef(false);
  const wheelCooldown = useRef(0);

  const selectIndex = (next: number) => {
    const wrapped = (next + MODULES.length) % MODULES.length;
    setActiveIndex(wrapped);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      selectIndex(activeIndex + 1);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      selectIndex(activeIndex - 1);
    }
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2) {
      twoFingerStartX.current = (e.touches[0].clientX + e.touches[1].clientX) / 2;
      swipeConsumed.current = false;
    } else {
      twoFingerStartX.current = null;
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 2 || twoFingerStartX.current === null || swipeConsumed.current) {
      return;
    }
    const currentX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
    const dx = currentX - twoFingerStartX.current;
    if (Math.abs(dx) >= 45) {
      swipeConsumed.current = true;
      selectIndex(dx < 0 ? activeIndex + 1 : activeIndex - 1);
    }
  };

  const handleTouchEnd = () => {
    twoFingerStartX.current = null;
    swipeConsumed.current = false;
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    const now = Date.now();
    if (now - wheelCooldown.current < 420) return;
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY) && Math.abs(e.deltaX) > 28) {
      wheelCooldown.current = now;
      selectIndex(e.deltaX > 0 ? activeIndex + 1 : activeIndex - 1);
    }
  };

  return (
    <section
      id="gallery"
      aria-label="Interactive module showcase"
      className="af-stage-bg py-16 sm:py-24 text-[#f3ebdd] overflow-hidden"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-6 mb-10">
          <h2 className="af-display text-3xl sm:text-5xl font-semibold leading-[1.08] text-[#f3ebdd] max-w-xl">
            {t('landing.galleryTitle', 'Five modules, one connected season.')}
          </h2>

          <div className="flex items-center gap-3 shrink-0">
            <span className="text-xs font-mono text-[#d9cbb5] mr-1">
              {MODULES[activeIndex].index} / 0{MODULES.length}
            </span>
            <button
              type="button"
              onClick={() => selectIndex(activeIndex - 1)}
              aria-label="Previous module"
              className="af-glass-pill-dark h-11 w-11 rounded-full flex items-center justify-center text-[#f3ebdd] hover:bg-white/20 transition-colors"
            >
              <ChevronLeft size={19} />
            </button>
            <button
              type="button"
              onClick={() => selectIndex(activeIndex + 1)}
              aria-label="Next module"
              className="af-glass-pill-dark h-11 w-11 rounded-full flex items-center justify-center text-[#f3ebdd] hover:bg-white/20 transition-colors"
            >
              <ChevronRight size={19} />
            </button>
          </div>
        </div>

        {/* Desktop 3D Perspective Showcase (click, arrow keys, two-finger swipe, trackpad) */}
        <div
          tabIndex={0}
          role="region"
          aria-label="Interactive 3D module gallery"
          onKeyDown={handleKeyDown}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onWheel={handleWheel}
          className="af-gallery-stage hidden md:flex items-center justify-center relative h-[360px] mb-8 outline-none select-none"
        >
          {MODULES.map((mod, idx) => {
            const Icon = mod.icon;
            let offset = idx - activeIndex;
            if (offset > MODULES.length / 2) offset -= MODULES.length;
            if (offset < -MODULES.length / 2) offset += MODULES.length;
            const abs = Math.abs(offset);
            const isActive = offset === 0;

            return (
              <motion.div
                key={mod.id}
                data-active={isActive}
                initial={false}
                animate={{
                  x: offset * 245,
                  y: abs * 18,
                  z: -abs * 105,
                  scale: isActive ? 1.06 : abs === 1 ? 0.91 : 0.79,
                  rotateY: offset * -17,
                  rotateX: isActive ? 0 : 4,
                  opacity: abs > 2 ? 0 : isActive ? 1 : abs === 1 ? 0.95 : 0.78,
                }}
                transition={{ type: 'spring', stiffness: 250, damping: 25 }}
                style={{ zIndex: 40 - abs * 10 }}
                onClick={() => setActiveIndex(idx)}
                role="button"
                tabIndex={0}
                aria-pressed={isActive}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setActiveIndex(idx);
                  }
                }}
                className="af-gallery-3d-card absolute w-[310px] lg:w-[345px] min-h-[290px] rounded-[1.85rem] p-7 text-left text-[var(--af-text)]"
              >
                <div className="af-gallery-inner h-full flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-6">
                      <span
                        className={`w-12 h-12 rounded-2xl ${mod.badgeColor} flex items-center justify-center shadow-md`}
                      >
                        <Icon size={22} />
                      </span>
                      <span className="text-[11px] font-mono font-semibold text-[#477a46]">
                        {mod.index}
                      </span>
                    </div>
                    <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[var(--af-muted)]">
                      {t(mod.eyebrowKey, mod.eyebrowFallback)}
                    </p>
                    <h3 className="af-display text-xl font-semibold mt-1.5 text-[var(--af-text)]">
                      {t(mod.titleKey, mod.titleFallback)}
                    </h3>
                    <p className="mt-2.5 text-xs leading-relaxed text-[var(--af-muted)]">
                      {t(mod.descKey, mod.descFallback)}
                    </p>
                  </div>

                  <div className="mt-6 pt-4 border-t border-[var(--af-border)] flex items-center justify-between">
                    {isActive ? (
                      <Link
                        to={mod.route}
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex items-center gap-1.5 min-h-[28px] py-1 text-xs font-semibold text-[#346233] dark:text-[#e9c66e] hover:underline"
                      >
                        <span>{t(mod.routeLabelKey, mod.routeLabelFallback)}</span>
                        <ArrowRight size={13} />
                      </Link>
                    ) : (
                      <span className="text-[11px] font-semibold text-[var(--af-muted)]">
                        {t('landing.clickToSelect', 'Click to select')}
                      </span>
                    )}
                    <span className="text-[10px] font-mono text-[var(--af-muted)]">
                      {mod.route}
                    </span>
                  </div>
                </div>
              </motion.div>
            );
          })}
        </div>

        {/* Mobile Touch-Friendly Card Strip */}
        <div
          role="region"
          aria-label="Platform module selector"
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          className="md:hidden flex gap-3.5 overflow-x-auto pb-4 -mx-4 px-4 mb-6 snap-x snap-mandatory"
        >
          {MODULES.map((mod, idx) => {
            const Icon = mod.icon;
            const isActive = idx === activeIndex;
            return (
              <div
                key={mod.id}
                data-active={isActive}
                role="button"
                tabIndex={0}
                aria-pressed={isActive}
                onClick={() => setActiveIndex(idx)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setActiveIndex(idx);
                  }
                }}
                className="af-gallery-3d-card snap-start shrink-0 w-[82vw] rounded-3xl p-5 text-left text-[var(--af-text)]"
              >
                <div className="flex items-center gap-3 mb-3">
                  <span
                    className={`w-10 h-10 rounded-xl ${mod.badgeColor} flex items-center justify-center shrink-0`}
                  >
                    <Icon size={18} />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--af-muted)] truncate">
                      {t(mod.eyebrowKey, mod.eyebrowFallback)}
                    </p>
                    <h3 className="af-display text-base font-semibold text-[var(--af-text)] truncate">
                      {t(mod.titleKey, mod.titleFallback)}
                    </h3>
                  </div>
                </div>
                <p className="text-xs leading-relaxed text-[var(--af-muted)]">
                  {t(mod.descKey, mod.descFallback)}
                </p>
                <Link
                  to={mod.route}
                  onClick={(e) => e.stopPropagation()}
                  className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[#477a46] dark:text-[#e9c66e]"
                >
                  <span>{t(mod.routeLabelKey, mod.routeLabelFallback)}</span>
                  <ArrowRight size={13} />
                </Link>
              </div>
            );
          })}
        </div>

        {/* Dots Indicator */}
        <div className="flex items-center justify-center gap-1" role="tablist">
          {MODULES.map((mod, idx) => (
            <button
              key={mod.id}
              type="button"
              role="tab"
              aria-selected={activeIndex === idx}
              aria-label={`Select ${mod.titleFallback}`}
              onClick={() => setActiveIndex(idx)}
              className="min-w-[28px] min-h-[28px] flex items-center justify-center rounded-full"
            >
              <span
                className={`block h-2 rounded-full transition-all ${
                  activeIndex === idx ? 'w-10 bg-[#8baf63]' : 'w-2.5 bg-white/40 hover:bg-white/60'
                }`}
              />
            </button>
          ))}
        </div>
      </div>
    </section>
  );
};

export default PlatformGallery;
