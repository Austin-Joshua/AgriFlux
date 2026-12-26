import React from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import {
  Check,
  Globe2,
  Handshake,
  Lock,
  Map,
  Microscope,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import logo from '../../assets/logo-icon.png';

const LandingSections: React.FC = () => {
  const { t } = useTranslation();

  const editorialRows = [
    {
      num: '01',
      tag: t('landing.cap1Tag', 'FIELD & OPERATIONS'),
      title: t('landing.cap1Title', 'Practical farm & field records'),
      desc: t(
        'landing.cap1Desc',
        'Pin farm locations on an interactive map, track sowing-to-harvest cycles, log inputs and expenses, and receive scheduled reminders tied to each field.'
      ),
      points: [
        t('landing.cap1Pt1', 'Owner-scoped farms and fields'),
        t('landing.cap1Pt2', 'Calendar-based cultivation & alert schedules'),
      ],
      icon: Map,
      panelClass: 'bg-[var(--af-botanical)] text-[var(--af-text)] af-editorial-dots border border-[var(--af-border)]',
      iconBoxClass: 'bg-[var(--af-bg)] text-[#244b32] dark:text-[#e9c66e] border border-[var(--af-border)] shadow-sm',
      numClass: 'text-[#244b32] dark:text-[#e9c66e]',
    },
    {
      num: '02',
      tag: t('landing.cap2Tag', 'INTELLIGENCE & ADVISORY'),
      title: t('landing.cap2Title', 'Evidence-backed crop diagnostics'),
      desc: t(
        'landing.cap2Desc',
        'Combine paddy leaf disease classification with Sentinel-2 vegetation context, selective confidence thresholds, and downloadable PDF advisory reports.'
      ),
      points: [
        t('landing.cap2Pt1', 'Honest inconclusive & review states'),
        t('landing.cap2Pt2', 'Grounded agricultural guidance in 6 languages'),
      ],
      icon: Microscope,
      panelClass: 'bg-[#244b32] dark:bg-[#261f34] text-[#f3ebdd] dark:border dark:border-[#47556c]',
      iconBoxClass: 'bg-[#8baf63]/20 dark:bg-[#e9c66e]/15 text-[#dcebcf] dark:text-[#e9c66e] border border-[#8baf63]/35 dark:border-[#e9c66e]/35',
      numClass: 'text-[#dcebcf] dark:text-[#e9c66e]',
    },
    {
      num: '03',
      tag: t('landing.cap3Tag', 'CONNECTED ECOSYSTEM'),
      title: t('landing.cap3Title', 'Soil guidance to market access'),
      desc: t(
        'landing.cap3Desc',
        'Coordinate expert agronomy consultations, discover verified government schemes, inspect market prices, and book equipment rentals.'
      ),
      points: [
        t('landing.cap3Pt1', 'Expert consultation workflow'),
        t('landing.cap3Pt2', 'Database-backed marketplace & rentals'),
      ],
      icon: Handshake,
      panelClass: 'bg-[var(--af-surface)] text-[var(--af-text)] af-editorial-dots border border-[var(--af-border)]',
      iconBoxClass: 'bg-[var(--af-bg)] text-[#244b32] dark:text-[#e9c66e] border border-[var(--af-border)] shadow-sm',
      numClass: 'text-[#244b32] dark:text-[#e9c66e]',
    },
  ];

  const trustPillars = [
    {
      icon: Lock,
      title: t('landing.trust1Title', 'Role-Based Access'),
      desc: t(
        'landing.trust1Desc',
        'Protected routes and owner-scoped field records enforce separation across accounts.'
      ),
      iconClass:
        'bg-[#244b32] text-[#f3ebdd] dark:bg-[#37465d] dark:text-[#e9c66e] dark:border dark:border-[#47556c]',
    },
    {
      icon: ShieldCheck,
      title: t('landing.trust2Title', 'Tamper-Evident Audits'),
      desc: t(
        'landing.trust2Desc',
        'Critical review and governance records are sealed in a versioned, hash-linked ledger.'
      ),
      iconClass:
        'bg-[#244b32] text-[#f3ebdd] dark:bg-[#37465d] dark:text-[#d58aa0] dark:border dark:border-[#47556c]',
    },
    {
      icon: Globe2,
      title: t('landing.trust3Title', 'Six Languages'),
      desc: t(
        'landing.trust3Desc',
        'Full translation key parity across English, Hindi, Tamil, Telugu, Kannada, and Malayalam.'
      ),
      iconClass:
        'bg-[#244b32] text-[#f3ebdd] dark:bg-[#37465d] dark:text-[#79c9b8] dark:border dark:border-[#47556c]',
    },
    {
      icon: UserCheck,
      title: t('landing.trust4Title', 'Honest Intelligence'),
      desc: t(
        'landing.trust4Desc',
        'Unavailable services and missing observations are surfaced explicitly — never fabricated.'
      ),
      iconClass:
        'bg-[#244b32] text-[#f3ebdd] dark:bg-[#37465d] dark:text-[#a5b9ec] dark:border dark:border-[#47556c]',
    },
  ];

  return (
    <>
      {/* Alternating Editorial Capabilities */}
      <section id="capabilities" className="py-16 sm:py-24 bg-[var(--af-bg)]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl mb-14">
            <h2 className="af-display text-3xl sm:text-5xl font-semibold leading-[1.08] text-[var(--af-text)]">
              {t('landing.capabilitiesHeading', 'Designed for Real-World Agricultural Impact')}
            </h2>
          </div>

          <div className="space-y-12 sm:space-y-16">
            {editorialRows.map((row, idx) => {
              const Icon = row.icon;
              const reversed = idx % 2 === 1;
              return (
                <motion.div
                  key={row.num}
                  initial={{ opacity: 0, y: 18 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.2 }}
                  transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                  className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center"
                >
                  <div className={`lg:col-span-6 ${reversed ? 'lg:order-2' : ''}`}>
                    <div className="flex items-center gap-3 mb-4">
                      <span className="af-display text-sm font-semibold text-[#477a46] dark:text-[#e9c66e]">
                        {row.num}
                      </span>
                      <span className="h-px w-8 bg-[#b8d0a5] dark:bg-[#e9c66e]/40" />
                      <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--af-muted)]">
                        {row.tag}
                      </span>
                    </div>
                    <h3 className="af-display text-2xl sm:text-4xl font-semibold text-[var(--af-text)] leading-tight">
                      {row.title}
                    </h3>
                    <p className="mt-4 text-sm sm:text-base leading-relaxed text-[var(--af-muted)]">
                      {row.desc}
                    </p>
                    <ul className="mt-6 space-y-2.5">
                      {row.points.map((pt) => (
                        <li
                          key={pt}
                          className="flex items-center gap-2.5 text-sm font-medium text-[var(--af-text)]"
                        >
                          <Check size={15} className="shrink-0 text-[#477a46] dark:text-[#79c9b8]" />
                          <span>{pt}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className={`lg:col-span-6 ${reversed ? 'lg:order-1' : ''}`}>
                    <div
                      className={`relative rounded-[2rem] p-8 sm:p-10 ${row.panelClass} min-h-[230px] flex flex-col justify-between overflow-hidden`}
                    >
                      <div className="flex items-center justify-between">
                        <span
                          className={`w-14 h-14 rounded-2xl flex items-center justify-center ${row.iconBoxClass}`}
                        >
                          <Icon size={26} />
                        </span>
                        <span
                          className={`af-display text-5xl sm:text-6xl font-semibold opacity-20 ${row.numClass}`}
                        >
                          {row.num}
                        </span>
                      </div>
                      <p className="mt-8 af-display text-lg sm:text-xl font-semibold">
                        {row.title}
                      </p>
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Architecture & Trust */}
      <section
        id="trust"
        className="py-16 sm:py-24 bg-[var(--af-trust-bg)] border-t border-[var(--af-border)]"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
          <div className="lg:col-span-4">
            <h2 className="af-display text-3xl sm:text-4xl font-semibold leading-tight text-[var(--af-text)]">
              {t('landing.trustHeading', 'Designed for transparency and data integrity.')}
            </h2>
            <p className="mt-4 text-sm leading-relaxed text-[var(--af-muted)]">
              {t(
                'landing.trustSubtitle',
                'Every capability is grounded in verified persistence, explicit error states, and strict ownership controls.'
              )}
            </p>
          </div>

          <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-5">
            {trustPillars.map((p) => {
              const Icon = p.icon;
              return (
                <div
                  key={p.title}
                  className="rounded-[20px] p-7 border border-[var(--af-border)] shadow-[var(--af-shadow-sm)] transition-all duration-200 hover:-translate-y-1 hover:border-[var(--af-border-strong)] dark:hover:bg-[#37465d]"
                  style={{ backgroundColor: 'var(--af-trust-cell-bg)' }}
                >
                  <span
                    className={`w-11 h-11 rounded-2xl flex items-center justify-center mb-5 ${p.iconClass}`}
                  >
                    <Icon size={19} />
                  </span>
                  <h3 className="af-display text-lg font-semibold text-[var(--af-text)]">
                    {p.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-[var(--af-muted)]">{p.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Compact High-Contrast Footer */}
      <footer
        className="py-6 border-t border-white/10"
        style={{ backgroundColor: 'var(--af-footer-bg)', color: 'var(--af-footer-text)' }}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <img
              src={logo}
              alt="AgriFlux"
              className="w-6 h-6 rounded-md object-cover border border-white/20"
            />
            <span className="af-display text-sm font-semibold text-[#f3ebdd]">AgriFlux</span>
            <span className="text-white/25">·</span>
            <span className="text-xs">© {new Date().getFullYear()} AgriFlux</span>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-5 text-xs font-medium">
            <a href="#gallery" className="hover:text-[#f3ebdd] transition-colors">
              {t('landing.navModules', 'Modules')}
            </a>
            <a href="#capabilities" className="hover:text-[#f3ebdd] transition-colors">
              {t('landing.navCapabilities', 'Capabilities')}
            </a>
            <a href="#trust" className="hover:text-[#f3ebdd] transition-colors">
              {t('landing.navTrust', 'Trust')}
            </a>
            <Link to="/about" className="hover:text-[#f3ebdd] transition-colors">
              {t('landing.navAbout', 'About')}
            </Link>
            <Link to="/login" className="hover:text-[#f3ebdd] transition-colors">
              {t('landing.signIn', 'Sign In')}
            </Link>
            <Link to="/register" className="hover:text-[#f3ebdd] transition-colors">
              {t('landing.signUp', 'Sign Up')}
            </Link>
          </div>
        </div>
      </footer>
    </>
  );
};

export default LandingSections;
