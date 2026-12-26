import React from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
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
  const editorialRows = [
    {
      num: '01',
      tag: 'FIELD & OPERATIONS',
      title: 'Practical farm & field records',
      desc: 'Pin farm locations on an interactive map, track sowing-to-harvest cycles, log inputs and expenses, and receive scheduled reminders tied to each field.',
      points: ['Owner-scoped farms and fields', 'Calendar-based cultivation & alert schedules'],
      icon: Map,
      panelClass: 'bg-[var(--af-botanical)] text-[var(--af-text)] af-editorial-dots border border-[var(--af-border)]',
      iconBoxClass: 'bg-[var(--af-bg)] text-[#244b32] dark:text-[#dcebcf] border border-[var(--af-border)] shadow-sm',
      numClass: 'text-[#244b32] dark:text-[#b8d0a5]',
    },
    {
      num: '02',
      tag: 'INTELLIGENCE & ADVISORY',
      title: 'Evidence-backed crop diagnostics',
      desc: 'Combine paddy leaf disease classification with Sentinel-2 vegetation context, selective confidence thresholds, and downloadable PDF advisory reports.',
      points: [
        'Honest inconclusive & review states',
        'Grounded agricultural guidance in 6 languages',
      ],
      icon: Microscope,
      panelClass: 'bg-[#244b32] text-[#f3ebdd]',
      iconBoxClass: 'bg-[#8baf63]/20 text-[#dcebcf] border border-[#8baf63]/35',
      numClass: 'text-[#dcebcf]',
    },
    {
      num: '03',
      tag: 'CONNECTED ECOSYSTEM',
      title: 'Soil guidance to market access',
      desc: 'Coordinate expert agronomy consultations, discover verified government schemes, inspect market prices, and book equipment rentals.',
      points: ['Expert consultation workflow', 'Database-backed marketplace & rentals'],
      icon: Handshake,
      panelClass: 'bg-[var(--af-surface)] text-[var(--af-text)] af-editorial-dots border border-[var(--af-border)]',
      iconBoxClass: 'bg-[var(--af-bg)] text-[#244b32] dark:text-[#dcebcf] border border-[var(--af-border)] shadow-sm',
      numClass: 'text-[#244b32] dark:text-[#b8d0a5]',
    },
  ];

  const trustPillars = [
    {
      icon: Lock,
      title: 'Role-Based Access',
      desc: 'Protected routes and owner-scoped field records enforce separation across accounts.',
      iconClass:
        'bg-[#244b32] text-[#f3ebdd] dark:bg-[#303a32] dark:text-[#b8d0a5] dark:border dark:border-[#b8d0a5]/25',
    },
    {
      icon: ShieldCheck,
      title: 'Tamper-Evident Audits',
      desc: 'Critical review and governance records are sealed in a versioned, hash-linked ledger.',
      iconClass:
        'bg-[#244b32] text-[#f3ebdd] dark:bg-[#303a32] dark:text-[#c58a62] dark:border dark:border-[#c58a62]/25',
    },
    {
      icon: Globe2,
      title: 'Six Languages',
      desc: 'Full translation key parity across English, Hindi, Tamil, Telugu, Kannada, and Malayalam.',
      iconClass:
        'bg-[#244b32] text-[#f3ebdd] dark:bg-[#303a32] dark:text-[#6fa69a] dark:border dark:border-[#6fa69a]/25',
    },
    {
      icon: UserCheck,
      title: 'Honest Intelligence',
      desc: 'Unavailable services and missing observations are surfaced explicitly — never fabricated.',
      iconClass:
        'bg-[#244b32] text-[#f3ebdd] dark:bg-[#303a32] dark:text-[#8baf63] dark:border dark:border-[#8baf63]/25',
    },
  ];

  return (
    <>
      {/* Warm Ivory Alternating Editorial Capabilities */}
      <section id="capabilities" className="py-16 sm:py-24 bg-[var(--af-bg)]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl mb-14">
            <h2 className="af-display text-3xl sm:text-5xl font-semibold leading-[1.08] text-[var(--af-text)]">
              Designed for Real-World Agricultural Impact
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
                      <span className="af-display text-sm font-semibold text-[#477a46]">
                        {row.num}
                      </span>
                      <span className="h-px w-8 bg-[#b8d0a5]" />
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
                          <Check size={15} className="shrink-0 text-[#477a46]" />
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

      {/* Architecture & Trust — Botanical Surface + Warm Hairline Grid */}
      <section
        id="trust"
        className="py-16 sm:py-24 bg-[var(--af-trust-bg)] border-t border-[var(--af-border)]"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
          <div className="lg:col-span-4">
            <h2 className="af-display text-3xl sm:text-4xl font-semibold leading-tight text-[var(--af-text)]">
              Designed for transparency and data integrity.
            </h2>
            <p className="mt-4 text-sm leading-relaxed text-[var(--af-muted)]">
              Every capability is grounded in verified persistence, explicit error states, and
              strict ownership controls.
            </p>
          </div>

          <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-5">
            {trustPillars.map((p) => {
              const Icon = p.icon;
              return (
                <div
                  key={p.title}
                  className="rounded-[20px] p-7 border border-[var(--af-border)] shadow-[var(--af-shadow-sm)] transition-all duration-200 hover:-translate-y-1 hover:border-[var(--af-border-strong)] dark:hover:bg-[#303a32]"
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
              Modules
            </a>
            <a href="#capabilities" className="hover:text-[#f3ebdd] transition-colors">
              Capabilities
            </a>
            <a href="#trust" className="hover:text-[#f3ebdd] transition-colors">
              Trust
            </a>
            <Link to="/about" className="hover:text-[#f3ebdd] transition-colors">
              About
            </Link>
            <Link to="/login" className="hover:text-[#f3ebdd] transition-colors">
              Sign In
            </Link>
            <Link to="/register" className="hover:text-[#f3ebdd] transition-colors">
              Sign Up
            </Link>
          </div>
        </div>
      </footer>
    </>
  );
};

export default LandingSections;
