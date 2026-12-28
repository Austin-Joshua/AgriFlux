import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  CreditCard,
  Droplets,
  ExternalLink,
  FileText,
  FlaskConical,
  Globe,
  GraduationCap,
  Landmark,
  Search,
  ShieldCheck,
  Sprout,
  Store,
  Tractor,
  X,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import SEO from '../components/SEO';

interface Scheme {
  id: string;
  name: string;
  fullName: string;
  ministry: string;
  level: 'Central Scheme' | 'Centrally Sponsored';
  category: string;
  summary: string;
  objective: string;
  eligibility: string;
  benefitLabel: string;
  state: string;
  url: string;
  statusNote: string;
  officialLogo?: {
    src: string;
    alt: string;
    sourceUrl: string;
    wide?: boolean;
  };
  icon: React.ElementType;
  accentBg: string;
  tags: string[];
}

// Verified official Government of India portals.
// Only visually verified official portal/repository logos are stored locally in /images/schemes/.
// Remaining schemes use neutral category illustrations (clearly distinct from official seals).
const schemes: Scheme[] = [
  {
    id: 'pmkisan',
    name: 'PM-KISAN',
    fullName: 'Pradhan Mantri Kisan Samman Nidhi',
    ministry: 'Ministry of Agriculture & Farmers Welfare',
    level: 'Central Scheme',
    category: 'Income Support',
    summary: 'Direct income support of ₹6,000 per year in three equal instalments to eligible landholding farmer families.',
    objective: 'Supplement financial needs of landholding farmers for procuring agricultural inputs and domestic needs.',
    eligibility: 'Eligible landholding farmer families (subject to e-KYC and portal exclusion criteria).',
    benefitLabel: '₹6,000 / year',
    state: 'All India',
    url: 'https://pmkisan.gov.in',
    statusNote: 'Verify current status & e-KYC on official portal',
    icon: Landmark,
    accentBg: 'rgba(139, 175, 99, 0.25)',
    tags: ['Income Support', 'DBT'],
  },
  {
    id: 'pmfby',
    name: 'PMFBY',
    fullName: 'Pradhan Mantri Fasal Bima Yojana',
    ministry: 'Ministry of Agriculture & Farmers Welfare',
    level: 'Centrally Sponsored',
    category: 'Insurance',
    summary: 'Crop insurance protecting farmers against yield loss caused by natural calamities, pests, and diseases.',
    objective: 'Stabilize farmer income and encourage adoption of innovative practices via the National Crop Insurance Portal.',
    eligibility: 'Farmers growing notified crops in notified areas (seasonal enrollment windows apply).',
    benefitLabel: 'Insured sum coverage',
    state: 'All India',
    url: 'https://pmfby.gov.in',
    statusNote: 'Check seasonal cutoff dates on NCIP / KRPH (14447)',
    officialLogo: {
      src: '/images/schemes/pmfby.png',
      alt: 'Official Pradhan Mantri Fasal Bima Yojana (PMFBY) logo',
      sourceUrl: 'https://www.uxdt.nic.in/wp-content/uploads/2020/06/Pradhanmantri_phasal-Preview.png',
    },
    icon: ShieldCheck,
    accentBg: 'rgba(111, 166, 154, 0.26)',
    tags: ['Insurance', 'Risk Mitigation'],
  },
  {
    id: 'shc',
    name: 'Soil Health Card',
    fullName: 'Soil Health Card Scheme',
    ministry: 'Ministry of Agriculture & Farmers Welfare',
    level: 'Centrally Sponsored',
    category: 'Soil Health',
    summary: 'Periodic soil testing providing crop-wise nutrient status and fertilizer recommendations.',
    objective: 'Help farmers assess soil nutrient deficiencies and apply balanced fertilizers based on lab reports.',
    eligibility: 'All farmers through state soil testing laboratories.',
    benefitLabel: 'Free soil health card',
    state: 'All India',
    url: 'https://soilhealth.dac.gov.in',
    statusNote: 'Check lab availability on official portal',
    icon: FlaskConical,
    accentBg: 'rgba(184, 208, 165, 0.35)',
    tags: ['Soil Testing', 'Nutrients'],
  },
  {
    id: 'kcc',
    name: 'Kisan Credit Card (KCC)',
    fullName: 'Kisan Credit Card via Kisan Rin Portal / JanSamarth',
    ministry: 'Ministry of Agriculture & Farmers Welfare / Dept. of Financial Services',
    level: 'Central Scheme',
    category: 'Credit',
    summary: 'Short-term subsidized institutional credit for crop cultivation, animal husbandry, and allied activities.',
    objective: 'Provide timely, affordable working-capital loans via participating banks and the Kisan Rin Portal.',
    eligibility: 'Eligible farmers, tenant farmers, oral lessees, and SHG/JLG members.',
    benefitLabel: 'Subsidized short-term credit',
    state: 'All India',
    url: 'https://www.jansamarth.in',
    statusNote: 'Verify current limits & interest subvention on JanSamarth / fasalrin.gov.in',
    officialLogo: {
      src: '/images/schemes/kcc.png',
      alt: 'Official Kisan Credit Card / Kisan Rin Portal logo',
      sourceUrl: 'https://fasalrin.gov.in/favicon.ico',
    },
    icon: CreditCard,
    accentBg: 'rgba(197, 138, 98, 0.24)',
    tags: ['Credit', 'Interest Subvention'],
  },
  {
    id: 'enam',
    name: 'eNAM',
    fullName: 'National Agriculture Market',
    ministry: 'Ministry of Agriculture & Farmers Welfare',
    level: 'Central Scheme',
    category: 'Market Access',
    summary: 'Pan-India electronic trading portal networking existing APMC mandis into a unified agricultural market.',
    objective: 'Enable transparent price discovery, online bidding, and wider buyer reach across connected mandis.',
    eligibility: 'Farmers, traders, and FPOs registered at participating APMC mandis.',
    benefitLabel: 'Unified mandi trading',
    state: 'Participating States',
    url: 'https://enam.gov.in',
    statusNote: 'Check connected mandis in your district on enam.gov.in',
    officialLogo: {
      src: '/images/schemes/enam.png',
      alt: 'Official e-NAM National Agriculture Market logo',
      sourceUrl: 'https://enam.gov.in/assest/images/new-theme/enam-logo.png',
      wide: true,
    },
    icon: Store,
    accentBg: 'rgba(139, 175, 99, 0.22)',
    tags: ['APMC', 'Digital Trade'],
  },
  {
    id: 'pmksy',
    name: 'PMKSY — Per Drop More Crop',
    fullName: 'Pradhan Mantri Krishi Sinchayee Yojana (Micro-Irrigation)',
    ministry: 'Ministry of Agriculture & Farmers Welfare / Jal Shakti',
    level: 'Centrally Sponsored',
    category: 'Irrigation',
    summary: 'Financial assistance for farm-level micro-irrigation systems including drip and sprinkler installations.',
    objective: 'Improve water-use efficiency and precision irrigation coverage across cultivated areas.',
    eligibility: 'Individual farmers and groups; state-level subsidy norms apply.',
    benefitLabel: 'Micro-irrigation assistance',
    state: 'All India',
    url: 'https://pmksy.gov.in',
    statusNote: 'Verify state-specific subsidy rates on official portal',
    icon: Droplets,
    accentBg: 'rgba(111, 166, 154, 0.28)',
    tags: ['Drip & Sprinkler', 'Water'],
  },
  {
    id: 'rkvy',
    name: 'PM-RKVY',
    fullName: 'Rashtriya Krishi Vikas Yojana',
    ministry: 'Ministry of Agriculture & Farmers Welfare',
    level: 'Centrally Sponsored',
    category: 'Infrastructure',
    summary: 'Project-based funding supporting agriculture infrastructure, post-harvest handling, and allied sectors.',
    objective: 'Empower states to plan and fund holistic agricultural growth and value-chain investments.',
    eligibility: 'Implemented via State Agriculture Departments and approved project proposals.',
    benefitLabel: 'Project-specific support',
    state: 'State-wise',
    url: 'https://rkvy.nic.in',
    statusNote: 'Check state agriculture calls for active projects',
    icon: Tractor,
    accentBg: 'rgba(197, 138, 98, 0.2)',
    tags: ['Infrastructure', 'Allied Sectors'],
  },
  {
    id: 'midh',
    name: 'MIDH',
    fullName: 'Mission for Integrated Development of Horticulture',
    ministry: 'Ministry of Agriculture & Farmers Welfare',
    level: 'Centrally Sponsored',
    category: 'Horticulture',
    summary: 'Support for fruits, vegetables, spices, plantation crops, nurseries, and post-harvest cold chains.',
    objective: 'Promote holistic horticulture growth via state horticulture missions and farmer producer groups.',
    eligibility: 'Horticulture farmers, FPOs, cooperatives, and eligible enterprises.',
    benefitLabel: 'Horticulture subsidy norms',
    state: 'All India',
    url: 'https://www.midh.gov.in',
    statusNote: 'Verify active components through your State Horticulture Mission',
    officialLogo: {
      src: '/images/schemes/midh.png',
      alt: 'Official MIDH Suraksha logo',
      sourceUrl: 'https://www.midh.gov.in/favicon.ico',
    },
    icon: Sprout,
    accentBg: 'rgba(184, 208, 165, 0.3)',
    tags: ['Horticulture', 'Post-Harvest'],
  },
  {
    id: 'atma',
    name: 'ATMA',
    fullName: 'Agricultural Technology Management Agency',
    ministry: 'Directorate of Extension, MoA&FW & State Departments',
    level: 'Centrally Sponsored',
    category: 'Training & Extension',
    summary: 'District-level farmer field schools, demonstrations, training, and extension support.',
    objective: 'Connect local research, extension officers, and farmers for decentralized agricultural training.',
    eligibility: 'All farmers through district ATMA offices and State Agriculture Departments.',
    benefitLabel: 'Extension & demonstrations',
    state: 'District-wise',
    url: 'https://agricoop.nic.in',
    statusNote: 'Contact your district Agriculture / ATMA office for training calendars',
    icon: GraduationCap,
    accentBg: 'rgba(111, 166, 154, 0.2)',
    tags: ['Training', 'Extension'],
  },
];

const categories = [
  'All',
  'Income Support',
  'Insurance',
  'Soil Health',
  'Credit',
  'Market Access',
  'Irrigation',
  'Infrastructure',
  'Horticulture',
  'Training & Extension',
];

const GovernmentSubsidies: React.FC = () => {
  const { t } = useTranslation();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [selectedScheme, setSelectedScheme] = useState<Scheme | null>(null);
  const [showAllSchemes, setShowAllSchemes] = useState(false);

  useEffect(() => {
    if (!selectedScheme) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedScheme(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedScheme]);

  const filtered = schemes.filter(
    (s) =>
      (category === 'All' || s.category === category) &&
      (search === '' ||
        s.name.toLowerCase().includes(search.toLowerCase()) ||
        s.fullName.toLowerCase().includes(search.toLowerCase()) ||
        s.summary.toLowerCase().includes(search.toLowerCase()) ||
        s.ministry.toLowerCase().includes(search.toLowerCase()))
  );

  return (
    <div className="af-dash space-y-6">
      <SEO
        title="Government Subsidies & Schemes — AgriFlux"
        description="Verified links and neutral summaries for Indian agricultural welfare schemes."
      />

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="page-header flex items-center gap-2.5">
            <Globe size={24} className="shrink-0" style={{ color: 'var(--af-primary)' }} />
            <span>{t('subsidies.title', 'Government Subsidies & Schemes')}</span>
          </h1>
          <p className="text-sm font-normal text-[var(--af-text-secondary)] mt-1">
            {t('subsidies.subtitle', 'Direct references to official Government of India agricultural portals.')}
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 text-xs af-mono font-medium px-3 py-1.5 rounded-xl bg-[var(--af-card-elevated)] border border-[var(--af-border)] text-[var(--af-text)] self-start sm:self-auto">
          {t('subsidiesPage.verifiedPortals', '{{count}} verified portals', {
            count: schemes.length,
          })}
        </span>
      </div>

      {/* Search & Compact Category Dropdown */}
      <section className="af-panel-secondary p-3 sm:p-4">
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1 min-w-0">
            <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--af-text-muted)]" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('subsidies.search', 'Search schemes, ministries, or benefits…')}
              aria-label={t('subsidies.search', 'Search government schemes')}
              className="af-input w-full h-10 pl-10 pr-4 text-sm"
            />
          </div>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            aria-label={t('subsidiesPage.filterCategory', 'Filter schemes by category')}
            className="af-input h-10 px-3 text-sm sm:w-52 shrink-0 cursor-pointer"
          >
            {categories.map((c) => (
              <option key={c} value={c}>
                {t(`subsidiesPage.categories.${c}`, c)}
              </option>
            ))}
          </select>
        </div>
      </section>

      <p className="text-xs af-mono text-[var(--af-text-muted)]">
        {t('subsidiesPage.showingCount', 'Showing {{shown}} of {{total}} schemes', {
          shown: filtered.length,
          total: schemes.length,
        })}
      </p>

      {/* Scheme Grid */}
      {filtered.length === 0 ? (
        <div className="af-panel py-14 text-center space-y-1.5">
          <Globe size={32} className="mx-auto opacity-40 text-[var(--af-text-muted)]" />
          <p className="af-display text-base font-bold text-[var(--af-text)]">
            {t('subsidiesPage.noMatches', 'No matching schemes')}
          </p>
          <p className="text-xs text-[var(--af-text-secondary)]">
            {t('subsidiesPage.noMatchesDesc', 'Try a different keyword or select All.')}
          </p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 sm:gap-4">
            {filtered.map((scheme, idx) => {
              const Icon = scheme.icon;
              const hideOnCompactMobile = !showAllSchemes && search === '' && category === 'All' && idx >= 4;
              return (
                <article
                  key={scheme.id}
                  className={`af-panel p-4 sm:p-5 flex flex-col justify-between gap-3 sm:gap-4 hover:border-[var(--af-primary)] transition-colors ${
                    hideOnCompactMobile ? 'hidden md:flex' : ''
                  }`}
                >
                <div className="space-y-3">
                  <div className="flex items-start gap-3">
                    {scheme.officialLogo ? (
                      <div
                        className={`h-12 rounded-xl bg-[#faf8f1] border border-[var(--af-border)] p-1.5 flex items-center justify-center shrink-0 ${
                          scheme.officialLogo.wide ? 'w-28' : 'w-12'
                        }`}
                      >
                        <img
                          src={scheme.officialLogo.src}
                          alt={scheme.officialLogo.alt}
                          width={scheme.officialLogo.wide ? 100 : 44}
                          height={scheme.officialLogo.wide ? 29 : scheme.id === 'pmfby' ? 33 : 44}
                          loading="lazy"
                          className="max-h-full max-w-full object-contain"
                        />
                      </div>
                    ) : (
                      <div
                        className="w-12 h-12 rounded-xl flex items-center justify-center shrink-0 border border-[var(--af-border)]"
                        style={{ backgroundColor: scheme.accentBg }}
                        aria-hidden="true"
                      >
                        <Icon size={21} style={{ color: 'var(--af-forest)' }} />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <h2 className="af-display text-base font-bold text-[var(--af-text)] leading-snug">
                        {t(`subsidiesPage.items.${scheme.id}.name`, scheme.name)}
                      </h2>
                      <p className="text-[11px] font-medium text-[var(--af-text-secondary)] leading-snug mt-0.5">
                        {t(`subsidiesPage.items.${scheme.id}.ministry`, scheme.ministry)}
                      </p>
                    </div>
                  </div>

                  <p className="text-sm font-normal text-[var(--af-text-secondary)] leading-relaxed">
                    {t(`subsidiesPage.items.${scheme.id}.summary`, scheme.summary)}
                  </p>

                  <div className="space-y-1.5 text-xs">
                    <p className="flex items-start gap-1.5 text-[var(--af-text-secondary)]">
                      <CheckCircle2 size={13} className="shrink-0 mt-0.5" style={{ color: 'var(--af-emerald)' }} />
                      <span>{t(`subsidiesPage.items.${scheme.id}.eligibility`, scheme.eligibility)}</span>
                    </p>
                    <p className="text-[11px] af-mono text-[var(--af-text-muted)]">
                      {t(`subsidiesPage.levels.${scheme.level}`, scheme.level)} · {t(`subsidiesPage.states.${scheme.state}`, scheme.state)}
                    </p>
                    <p className="text-[10px] af-mono text-[var(--af-text-muted)]">
                      {t('subsidiesPage.lastChecked', 'Last checked')}: 2026-12-26
                    </p>
                  </div>
                </div>

                <div className="pt-3 border-t border-[var(--af-border)] flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedScheme(scheme)}
                    className="af-btn-ghost h-9 px-3 rounded-xl text-xs font-semibold flex-1"
                  >
                    {t('subsidiesPage.learnMore', 'Learn More')}
                  </button>
                  <a
                    href={scheme.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="af-btn-primary h-9 px-3 rounded-xl text-xs font-semibold flex-1 inline-flex items-center justify-center gap-1.5"
                  >
                    {t('subsidiesPage.officialPortal', 'Official Portal')} <ExternalLink size={12} />
                  </a>
                </div>
              </article>
            );
          })}
          </div>
          {!showAllSchemes && search === '' && category === 'All' && filtered.length > 4 && (
            <button
              type="button"
              onClick={() => setShowAllSchemes(true)}
              className="md:hidden w-full py-2.5 rounded-xl border border-[var(--af-border-strong)] bg-[var(--af-card-elevated)] text-xs font-semibold text-[var(--af-text)]"
            >
              {t('subsidiesPage.showAll', 'Show all {{count}} schemes', { count: filtered.length })}
            </button>
          )}
        </>
      )}

      {/* Disclaimer */}
      <div className="af-panel-editorial p-4 text-xs text-[var(--af-text-secondary)] flex items-start gap-2.5">
        <FileText size={15} className="shrink-0 mt-0.5" style={{ color: 'var(--af-copper)' }} />
        <p>
          <strong className="text-[var(--af-text)]">{t('subsidiesPage.disclaimerLabel', 'Disclaimer')}:</strong>{' '}
          {t(
            'subsidiesPage.disclaimerText',
            'AgriFlux provides informational links only and does not process, submit, or approve government subsidy applications. Verify active scheme rules and enrollment windows directly on each official portal (external gov.in portals control their own language).'
          )}
        </p>
      </div>

      {/* Dedicated Scheme Detail Modal */}
      {selectedScheme && (
        <div
          className="fixed inset-0 z-[120] bg-black/50 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="scheme-modal-title"
          onClick={() => setSelectedScheme(null)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-[var(--af-border-strong)] bg-[var(--af-surface-popover)] p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                {selectedScheme.officialLogo && (
                  <div
                    className={`h-12 rounded-xl bg-[#faf8f1] border border-[var(--af-border)] p-1.5 flex items-center justify-center shrink-0 ${
                      selectedScheme.officialLogo.wide ? 'w-28' : 'w-12'
                    }`}
                  >
                    <img
                      src={selectedScheme.officialLogo.src}
                      alt={selectedScheme.officialLogo.alt}
                      width={selectedScheme.officialLogo.wide ? 100 : 44}
                      height={selectedScheme.officialLogo.wide ? 29 : selectedScheme.id === 'pmfby' ? 33 : 44}
                      className="max-h-full max-w-full object-contain"
                    />
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-[10px] af-mono uppercase tracking-wider text-[var(--af-text-muted)]">
                    {t(`subsidiesPage.levels.${selectedScheme.level}`, selectedScheme.level)} · {t(`subsidiesPage.categories.${selectedScheme.category}`, selectedScheme.category)}
                  </p>
                  <h2 id="scheme-modal-title" className="section-header text-xl text-[var(--af-heading-primary)] mt-0.5">
                    {t(`subsidiesPage.items.${selectedScheme.id}.fullName`, selectedScheme.fullName)}
                  </h2>
                  <p className="text-xs text-[var(--af-text-secondary)] mt-0.5">
                    {t(`subsidiesPage.items.${selectedScheme.id}.ministry`, selectedScheme.ministry)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedScheme(null)}
                aria-label={t('common.close', 'Close')}
                className="p-1.5 rounded-lg text-[var(--af-text-muted)] hover:text-[var(--af-text)] hover:bg-[var(--af-card-botanical)]"
              >
                <X size={18} />
              </button>
            </div>

            <div className="space-y-3 text-sm text-[var(--af-text-secondary)] leading-relaxed">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--af-text)] mb-1">
                  {t('subsidiesPage.objectiveLabel', 'Objective')}
                </h3>
                <p>{t(`subsidiesPage.items.${selectedScheme.id}.objective`, selectedScheme.objective)}</p>
              </div>
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--af-text)] mb-1">
                  {t('subsidiesPage.eligibilityLabel', 'Eligibility Summary')}
                </h3>
                <p>{t(`subsidiesPage.items.${selectedScheme.id}.eligibility`, selectedScheme.eligibility)}</p>
              </div>
              <div className="p-3 rounded-xl bg-[var(--af-card-botanical)] border border-[var(--af-border)] text-xs">
                <p className="font-semibold text-[var(--af-text)]">
                  {t('subsidiesPage.availabilityLabel', 'Availability Note')}
                </p>
                <p className="mt-0.5">
                  {t(`subsidiesPage.items.${selectedScheme.id}.statusNote`, selectedScheme.statusNote)}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--af-border)]">
              <button
                type="button"
                onClick={() => setSelectedScheme(null)}
                className="af-btn-ghost h-9 px-4 rounded-xl text-xs font-semibold"
              >
                {t('common.close', 'Close')}
              </button>
              <a
                href={selectedScheme.url}
                target="_blank"
                rel="noopener noreferrer"
                className="af-btn-primary h-9 px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5"
              >
                {t('subsidiesPage.openOfficial', 'Open Official Source')} <ExternalLink size={13} />
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default GovernmentSubsidies;
