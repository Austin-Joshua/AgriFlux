import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Check,
  Globe2,
  Lock,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import logo from '../../assets/logo-icon.png';

interface LandingSectionsProps {
  isAuthenticated: boolean;
  dashboardRoute: string;
}

const LandingSections: React.FC<LandingSectionsProps> = ({
  isAuthenticated,
  dashboardRoute,
}) => {
  const { t } = useTranslation();
  const [roleTab, setRoleTab] = useState<'farmer' | 'agronomist' | 'admin'>('farmer');

  const capabilities = [
    {
      tag: t('landing.f1Tag', 'FIELD & OPERATIONS'),
      title: t('landing.f1Title', 'Unified farm records without GIS jargon'),
      desc: t(
        'landing.f1Desc',
        'Register farms on an interactive map, track cultivation cycles, inputs, expenses, and scheduled reminders per field.'
      ),
      points: [
        t('landing.f1B1', 'Owner-scoped farms and fields'),
        t('landing.f1B2', 'Calendar-based cultivation & alert schedules'),
      ],
    },
    {
      tag: t('landing.f2Tag', 'INTELLIGENCE & ADVISORY'),
      title: t('landing.f2Title', 'Evidence-backed crop diagnostics'),
      desc: t(
        'landing.f2Desc',
        'Pair paddy leaf disease classification with Sentinel-2 vegetation context and downloadable PDF advisory reports.'
      ),
      points: [
        t('landing.f2B1', 'Selective confidence thresholds & disclaimers'),
        t('landing.f2B2', 'Grounded agricultural guidance in 6 languages'),
      ],
    },
    {
      tag: t('landing.f3Tag', 'CONNECTED ECOSYSTEM'),
      title: t('landing.f3Title', 'From soil advice to market access'),
      desc: t(
        'landing.f3Desc',
        'Coordinate expert consultations, browse verified agricultural schemes, check market prices, and rent farm equipment.'
      ),
      points: [
        t('landing.f3B1', 'Expert agronomy consultation workflow'),
        t('landing.f3B2', 'Database-backed marketplace & rentals'),
      ],
    },
  ];

  const steps = [
    {
      num: '01',
      title: t('landing.step1Title', 'Register your farm'),
      desc: t(
        'landing.step1Desc',
        'Pin your field location and outline boundaries visually — no latitude, longitude, or JSON required.'
      ),
    },
    {
      num: '02',
      title: t('landing.step2Title', 'Monitor & diagnose'),
      desc: t(
        'landing.step2Desc',
        'Review crop health signals, weather context, soil guidance, and leaf disease checks scoped to your fields.'
      ),
    },
    {
      num: '03',
      title: t('landing.step3Title', 'Act with clarity'),
      desc: t(
        'landing.step3Desc',
        'Log field activities, track expenses, export advisory reports, and consult an agronomist whenever needed.'
      ),
    },
  ];

  const roleDetails = {
    farmer: {
      heading: t('landing.tabFarmer', 'Farmer Workspace'),
      desc: 'Focused daily decision support for field management, disease diagnosis, irrigation, finance, reminders, marketplace, and consultations.',
      items: [
        'Dashboard & smart alerts',
        'Farm & field mapping',
        'Disease diagnosis & PDF reports',
        'Expenses, inventory & reminders',
      ],
    },
    agronomist: {
      heading: t('landing.tabAgronomist', 'Agronomist Workspace'),
      desc: 'Dedicated review environment for field recommendations, consultations, soil reports, climate risk, and sustainability assessment.',
      items: [
        'Field decision review queue',
        'Farmer consultation management',
        'Climate risk & simulator tools',
        'Yield & sustainability views',
      ],
    },
    admin: {
      heading: 'Administrator Console',
      desc: 'Operational governance for users, platform health, cryptographic audit verification, and actuator safety controls.',
      items: [
        'Role & user governance',
        'Audit ledger verification',
        'System health visibility',
        'Actuator safety oversight',
      ],
    },
  }[roleTab];

  const trustPillars = [
    {
      icon: Lock,
      title: 'Role-Based Access',
      desc: 'Protected routes and owner-scoped field data enforce strict separation across farmer, agronomist, and admin accounts.',
    },
    {
      icon: ShieldCheck,
      title: 'Tamper-Evident Audits',
      desc: 'Critical review and governance records are sealed in a versioned, hash-linked MongoDB audit ledger.',
    },
    {
      icon: Globe2,
      title: 'Six Languages',
      desc: 'Full translation key parity across English, Hindi, Tamil, Telugu, Kannada, and Malayalam.',
    },
    {
      icon: UserCheck,
      title: 'Honest Intelligence',
      desc: 'Unavailable services and missing observations are surfaced explicitly rather than replaced with fabricated numbers.',
    },
  ];

  return (
    <>
      {/* Capabilities */}
      <section
        id="capabilities"
        className="py-20 sm:py-28 border-t border-[var(--af-border)] bg-[var(--af-surface)]/45"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl mb-14">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--af-accent)] mb-2.5">
              {t('landing.mvpTag', 'Capabilities')}
            </p>
            <h2 className="af-display text-3xl sm:text-4xl font-semibold text-[var(--af-text)]">
              {t('landing.mvpTitle', 'Thoughtful software for real agricultural decisions.')}
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {capabilities.map((cap) => (
              <div key={cap.title} className="af-glass-card rounded-3xl p-7 flex flex-col">
                <span className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[var(--af-olive)]">
                  {cap.tag}
                </span>
                <h3 className="af-display text-xl font-semibold mt-3 text-[var(--af-text)]">
                  {cap.title}
                </h3>
                <p className="mt-3 text-sm leading-relaxed text-[var(--af-muted)] flex-1">
                  {cap.desc}
                </p>
                <ul className="mt-6 pt-5 border-t border-[var(--af-border)] space-y-2.5">
                  {cap.points.map((pt) => (
                    <li key={pt} className="flex items-start gap-2.5 text-xs text-[var(--af-text)]">
                      <Check size={14} className="mt-0.5 shrink-0 text-[var(--af-secondary)]" />
                      <span>{pt}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="py-20 sm:py-28 border-t border-[var(--af-border)]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl mb-14">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--af-accent)] mb-2.5">
              {t('landing.navHowItWorks', 'How It Works')}
            </p>
            <h2 className="af-display text-3xl sm:text-4xl font-semibold text-[var(--af-text)]">
              From field boundary to daily action in three calm steps.
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {steps.map((s) => (
              <div key={s.num} className="border-t-2 border-[var(--af-border-strong)] pt-6">
                <span className="af-display text-sm font-semibold text-[var(--af-accent)]">
                  {s.num}
                </span>
                <h3 className="af-display text-xl font-semibold mt-2 text-[var(--af-text)]">
                  {s.title}
                </h3>
                <p className="mt-2.5 text-sm leading-relaxed text-[var(--af-muted)]">{s.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Role Ecosystem */}
      <section
        id="workspaces"
        className="py-20 sm:py-28 border-t border-[var(--af-border)] bg-[var(--af-surface)]/45"
      >
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto mb-10">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--af-accent)] mb-2.5">
              {t('landing.workspaceTag', 'User Ecosystem')}
            </p>
            <h2 className="af-display text-3xl sm:text-4xl font-semibold text-[var(--af-text)]">
              {t('landing.workspaceTitle', 'One platform, three focused workspaces.')}
            </h2>
          </div>

          <div
            role="tablist"
            aria-label="Workspace roles"
            className="flex flex-wrap justify-center gap-2 mb-8"
          >
            {(['farmer', 'agronomist', 'admin'] as const).map((r) => (
              <button
                key={r}
                type="button"
                role="tab"
                aria-selected={roleTab === r}
                onClick={() => setRoleTab(r)}
                className={`h-10 px-5 rounded-full text-xs font-semibold capitalize transition-all ${
                  roleTab === r ? 'af-btn-primary' : 'af-glass-pill text-[var(--af-text)]'
                }`}
              >
                {r}
              </button>
            ))}
          </div>

          <div className="af-glass-card rounded-3xl p-8 sm:p-10">
            <div className="flex flex-col md:flex-row md:items-start justify-between gap-8">
              <div className="max-w-lg">
                <h3 className="af-display text-2xl font-semibold text-[var(--af-text)]">
                  {roleDetails.heading}
                </h3>
                <p className="mt-3 text-sm sm:text-base leading-relaxed text-[var(--af-muted)]">
                  {roleDetails.desc}
                </p>
              </div>
              <ul className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-1 gap-3 shrink-0">
                {roleDetails.items.map((item) => (
                  <li key={item} className="flex items-center gap-2.5 text-sm text-[var(--af-text)]">
                    <Sparkles size={14} className="text-[var(--af-accent)] shrink-0" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* Trust Pillars (verified architecture only — zero invented stats) */}
      <section className="py-20 sm:py-28 border-t border-[var(--af-border)]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl mb-12">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--af-accent)] mb-2.5">
              {t('landing.securityTag', 'Architecture & Trust')}
            </p>
            <h2 className="af-display text-3xl sm:text-4xl font-semibold text-[var(--af-text)]">
              Designed for transparency and data integrity.
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {trustPillars.map((p) => {
              const Icon = p.icon;
              return (
                <div key={p.title} className="af-glass-card rounded-3xl p-6">
                  <span className="w-10 h-10 rounded-xl bg-[var(--af-surface)] border border-[var(--af-border)] flex items-center justify-center text-[var(--af-secondary)] mb-5">
                    <Icon size={18} />
                  </span>
                  <h3 className="af-display text-base font-semibold text-[var(--af-text)]">
                    {p.title}
                  </h3>
                  <p className="mt-2 text-xs leading-relaxed text-[var(--af-muted)]">{p.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Final CTA */}
      <section className="py-20 sm:py-28 border-t border-[var(--af-border)]">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <div className="af-glass-card rounded-[2rem] p-10 sm:p-14">
            <h2 className="af-display text-3xl sm:text-4xl font-semibold text-[var(--af-text)]">
              Begin with one field. Grow with clarity.
            </h2>
            <p className="mt-4 max-w-xl mx-auto text-sm sm:text-base text-[var(--af-muted)]">
              Create your account to access role-scoped farm management, weather insights, and
              advisory tools in your preferred language.
            </p>
            <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-3">
              <Link
                to={isAuthenticated ? dashboardRoute : '/register'}
                className="af-btn-primary w-full sm:w-auto h-12 px-7 rounded-full inline-flex items-center justify-center gap-2 text-sm font-semibold"
              >
                <span>
                  {isAuthenticated
                    ? t('landing.goToWorkspace', 'Go to Workspace')
                    : t('landing.getStarted', 'Get Started')}
                </span>
                <ArrowRight size={16} />
              </Link>
              {!isAuthenticated && (
                <Link
                  to="/login"
                  className="af-btn-secondary w-full sm:w-auto h-12 px-7 rounded-full inline-flex items-center justify-center text-sm font-semibold"
                >
                  {t('landing.signIn', 'Sign In')}
                </Link>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-[var(--af-border)] py-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <img
              src={logo}
              alt="AgriFlux"
              className="w-7 h-7 rounded-lg object-cover border border-[var(--af-border)]"
            />
            <span className="af-display text-sm font-semibold text-[var(--af-text)]">AgriFlux</span>
            <span className="text-xs text-[var(--af-muted)]">·</span>
            <span className="text-xs text-[var(--af-muted)]">
              {t('landing.brandTagline', 'Climate-Smart Agriculture Platform')}
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-5 text-xs font-medium text-[var(--af-muted)]">
            <a href="#gallery" className="hover:text-[var(--af-text)] transition-colors">
              {t('landing.navPlatform', 'Platform')}
            </a>
            <a href="#capabilities" className="hover:text-[var(--af-text)] transition-colors">
              {t('landing.navFeatures', 'Capabilities')}
            </a>
            <Link to="/about" className="hover:text-[var(--af-text)] transition-colors">
              {t('nav.about', 'About AgriFlux')}
            </Link>
            <Link to="/login" className="hover:text-[var(--af-text)] transition-colors">
              {t('landing.signIn', 'Sign In')}
            </Link>
            <Link to="/register" className="hover:text-[var(--af-text)] transition-colors">
              {t('landing.getStarted', 'Get Started')}
            </Link>
          </div>
        </div>
      </footer>
    </>
  );
};

export default LandingSections;
