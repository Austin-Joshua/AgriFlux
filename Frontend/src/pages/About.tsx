import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  Brain,
  CheckCircle2,
  Compass,
  Database,
  Droplets,
  FileText,
  Globe,
  Languages,
  Layers,
  Leaf,
  Microscope,
  Satellite,
  ShieldCheck,
  Store,
  Target,
  Users,
} from 'lucide-react';
import SEO from '../components/SEO';
import '../styles/dashboard.css';

const SUPPORTED_LANGUAGES = [
  { name: 'English', code: 'en', script: 'Latin' },
  { name: 'हिंदी', code: 'hi', script: 'Devanagari' },
  { name: 'தமிழ்', code: 'ta', script: 'Tamil' },
  { name: 'తెలుగు', code: 'te', script: 'Telugu' },
  { name: 'ಕನ್ನಡ', code: 'kn', script: 'Kannada' },
  { name: 'മലയാളം', code: 'ml', script: 'Malayalam' },
];

const About: React.FC = () => {
  const { t } = useTranslation();

  const challenges = [
    {
      title: t('aboutPage.ch1Title', 'Fragmented Field Signals'),
      desc: t(
        'aboutPage.ch1Desc',
        'Weather, soil status, satellite imagery, and irrigation controls often live in disconnected apps or paper notebooks.'
      ),
    },
    {
      title: t('aboutPage.ch2Title', 'Opaque Market Pricing'),
      desc: t(
        'aboutPage.ch2Desc',
        'Price differences across nearby mandis are hard to compare consistently when units, varieties, and observation dates vary.'
      ),
    },
    {
      title: t('aboutPage.ch3Title', 'Unverified Advice Risks'),
      desc: t(
        'aboutPage.ch3Desc',
        'Generic recommendations that hide missing data or substitute guesswork for lab tests erode trust and risk crop losses.'
      ),
    },
  ];

  const capabilities = [
    {
      icon: Satellite,
      title: t('aboutPage.cap1Title', 'Orbital Crop Monitoring'),
      desc: t(
        'aboutPage.cap1Desc',
        'Field-bounded Sentinel-2 L2A NDVI observations with acquisition date, cloud context, and pixel-coverage reporting.'
      ),
    },
    {
      icon: Droplets,
      title: t('aboutPage.cap2Title', 'Controlled Smart Irrigation'),
      desc: t(
        'aboutPage.cap2Desc',
        'Telemetry-aware scheduling and pump interlock controls enforcing stale-reading safety rules before actuation.'
      ),
    },
    {
      icon: Microscope,
      title: t('aboutPage.cap3Title', 'Crop Disease Screening'),
      desc: t(
        'aboutPage.cap3Desc',
        'EfficientNet-B0 paddy leaf classification workflow paired with TNAU management guidance and clear offline states.'
      ),
    },
    {
      icon: Store,
      title: t('aboutPage.cap4Title', 'Verified Live Market'),
      desc: t(
        'aboutPage.cap4Desc',
        'AGMARKNET primary and CEDA alternative mandi prices with cross-market comparison, CSV export, and stale-data tags.'
      ),
    },
    {
      icon: FileText,
      title: t('aboutPage.cap5Title', 'Evidence-Backed Reports'),
      desc: t(
        'aboutPage.cap5Desc',
        'PDF dossiers assembled strictly from persisted account records, excluding QA test data automatically.'
      ),
    },
    {
      icon: Users,
      title: t('aboutPage.cap6Title', 'Role-Based Collaboration'),
      desc: t(
        'aboutPage.cap6Desc',
        'Separate, permission-enforced consoles for Farmers, Agronomists, and Platform Administrators.'
      ),
    },
  ];

  const dataSources = [
    {
      name: 'Copernicus Sentinel-2 L2A',
      role: t('aboutPage.src1', 'Orbital imagery & field-level NDVI statistics via CDSE / STAC.'),
    },
    {
      name: 'Open-Meteo Archive & Forecast',
      role: t('aboutPage.src2', 'Live weather forecasts and historical Tamil Nadu district weather caches.'),
    },
    {
      name: 'AGMARKNET (data.gov.in)',
      role: t('aboutPage.src3', 'Primary source for daily Indian mandi modal, minimum, and maximum prices.'),
    },
    {
      name: 'CEDA Agmarknet',
      role: t('aboutPage.src4', 'Alternative verified agricultural market reference (Ashoka University).'),
    },
    {
      name: 'TNAU, FAO & ICAR Guides',
      role: t('aboutPage.src5', 'Public agronomy, disease inspection, and soil-health reference material.'),
    },
    {
      name: 'India APY Crop Records',
      role: t('aboutPage.src6', 'District-level rice production and area baselines used for yield-data preparation.'),
    },
  ];

  const roadmapItems = [
    {
      phase: t('aboutPage.phaseNow', 'Now'),
      title: t('aboutPage.rm1Title', 'Jewel-Tone Intelligence Workspace & Live Market Discovery'),
      desc: t(
        'aboutPage.rm1Desc',
        'Unified Manrope/DM Sans/JetBrains Mono typography, global search, cached mandi discovery, and 6-language UI parity.'
      ),
    },
    {
      phase: t('aboutPage.phaseNext', 'Next'),
      title: t('aboutPage.rm2Title', 'Zero-Cost ML Hosting & Full 38-District Weather'),
      desc: t(
        'aboutPage.rm2Desc',
        'Complete the remaining district weather cache and deploy the validated ONNX EfficientNet-B0 container on free-tier infrastructure.'
      ),
    },
    {
      phase: t('aboutPage.phaseLater', 'Later'),
      title: t('aboutPage.rm3Title', 'Validated District Yield Forecasting & Multilingual PDFs'),
      desc: t(
        'aboutPage.rm3Desc',
        'Train rice yield models after full data-integrity gates pass, and embed Indic fonts for localized PDF report generation.'
      ),
    },
  ];

  return (
    <div className="af-dash space-y-8 max-w-5xl mx-auto pb-12">
      <SEO
        title={`${t('nav.about', 'About AgriFlux')} — AgriFlux`}
        description="Learn about AgriFlux mission, agricultural data sources, AI architecture, multilingual support, and responsible AI principles."
      />

      {/* 1. Editorial Hero */}
      <header className="af-jewel-blue p-7 sm:p-10 space-y-4">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 border border-[#e9c66e]/35 text-[#e9c66e] text-xs font-semibold">
          <Globe size={14} />
          <span>{t('aboutPage.badge', 'AgriFlux Intelligence Platform')}</span>
        </div>
        <h1 className="af-display text-3xl sm:text-4xl font-bold text-[#fffcf6] leading-tight max-w-3xl">
          {t(
            'aboutPage.heroTitle',
            'Honest, climate-smart decision support built for smallholder farms.'
          )}
        </h1>
        <p className="text-sm sm:text-base text-[#cdd3df] max-w-3xl leading-relaxed">
          {t(
            'aboutPage.heroDesc',
            'AgriFlux brings field telemetry, satellite crop observations, verified mandi prices, agronomy references, and structured advisory reporting into one accessible platform — without fabricating missing measurements, fake confidence scores, or unverified market claims.'
          )}
        </p>
      </header>

      {/* 2. Challenges */}
      <section className="space-y-3">
        <h2 className="section-header text-xl sm:text-2xl text-[var(--af-heading-primary)]">
          {t('aboutPage.challengesTitle', 'The Challenges Smallholder Farmers Face')}
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {challenges.map((item) => (
            <article key={item.title} className="af-panel p-5 space-y-2">
              <h3 className="text-base font-bold text-[var(--af-heading-secondary)]">{item.title}</h3>
              <p className="text-sm text-[var(--af-text-secondary)] leading-relaxed">{item.desc}</p>
            </article>
          ))}
        </div>
      </section>

      {/* 3 & 4. Mission & Vision — Jewel-Tone Pair */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <article className="af-jewel-forest p-6 space-y-3">
          <div className="w-10 h-10 rounded-xl bg-white/10 border border-[#e9c66e]/30 flex items-center justify-center text-[#e9c66e]">
            <Target size={20} />
          </div>
          <h2 className="af-jewel-title text-xl">{t('aboutPage.missionTitle', 'Our Mission')}</h2>
          <p className="af-jewel-desc text-sm leading-relaxed">
            {t(
              'aboutPage.missionDesc',
              'Give farmers, agronomists, and administrators a single reliable workspace grounded in real observations — turning satellite passes, weather feeds, field records, and public market data into clear, actionable next steps.'
            )}
          </p>
        </article>

        <article className="af-jewel-plum p-6 space-y-3">
          <div className="w-10 h-10 rounded-xl bg-white/10 border border-[#e9c66e]/30 flex items-center justify-center text-[#e9c66e]">
            <Compass size={20} />
          </div>
          <h2 className="af-jewel-title text-xl">{t('aboutPage.visionTitle', 'Our Vision')}</h2>
          <p className="af-jewel-desc text-sm leading-relaxed">
            {t(
              'aboutPage.visionDesc',
              'Accessible, multilingual digital agriculture built on verifiable provenance and free, sustainable public infrastructure — where every farmer can see both what the data shows and what it does not yet cover.'
            )}
          </p>
        </article>
      </section>

      {/* 5. Core Capabilities */}
      <section className="space-y-3">
        <h2 className="section-header text-xl sm:text-2xl text-[var(--af-heading-primary)]">
          {t('aboutPage.capabilitiesTitle', 'Core Platform Capabilities')}
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {capabilities.map((cap) => (
            <article key={cap.title} className="af-panel p-5 space-y-2.5">
              <div
                className="w-9 h-9 rounded-xl flex items-center justify-center"
                style={{ backgroundColor: 'var(--af-gold-soft)', color: 'var(--af-gold)' }}
              >
                <cap.icon size={18} />
              </div>
              <h3 className="text-base font-bold text-[var(--af-text)]">{cap.title}</h3>
              <p className="text-xs sm:text-sm text-[var(--af-text-secondary)] leading-relaxed">
                {cap.desc}
              </p>
            </article>
          ))}
        </div>
      </section>

      {/* 6. AI & Data Architecture */}
      <section className="af-panel p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <Layers size={21} style={{ color: 'var(--af-gold)' }} />
          <h2 className="section-header text-xl text-[var(--af-heading-primary)]">
            {t('aboutPage.archTitle', 'AI & Data Architecture')}
          </h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
          <div className="af-tile p-4 space-y-1.5">
            <p className="font-semibold text-[var(--af-text)] flex items-center gap-1.5">
              <Brain size={16} style={{ color: 'var(--af-gold)' }} />
              {t('aboutPage.arch1Title', 'Decision & Advisory Layer')}
            </p>
            <p className="text-xs text-[var(--af-text-secondary)] leading-relaxed">
              {t(
                'aboutPage.arch1Desc',
                'Backend-only Gemini orchestration and deterministic report compilation keep API keys and credentials completely off browser clients.'
              )}
            </p>
          </div>
          <div className="af-tile p-4 space-y-1.5">
            <p className="font-semibold text-[var(--af-text)] flex items-center gap-1.5">
              <Database size={16} style={{ color: 'var(--af-teal)' }} />
              {t('aboutPage.arch2Title', 'Persistence & Provenance')}
            </p>
            <p className="text-xs text-[var(--af-text-secondary)] leading-relaxed">
              {t(
                'aboutPage.arch2Desc',
                'MongoDB stores farm boundaries, telemetry, reports, and verified market caches. QA entries are isolated from genuine farmer records.'
              )}
            </p>
          </div>
          <div className="af-tile p-4 space-y-1.5">
            <p className="font-semibold text-[var(--af-text)] flex items-center gap-1.5">
              <ShieldCheck size={16} style={{ color: 'var(--af-heading-secondary)' }} />
              {t('aboutPage.arch3Title', 'Integrity & Safety')}
            </p>
            <p className="text-xs text-[var(--af-text-secondary)] leading-relaxed">
              {t(
                'aboutPage.arch3Desc',
                'JWT ownership checks guard every farm route, actuator commands enforce safety interlocks, and audit logs use a SHA-256 hash chain.'
              )}
            </p>
          </div>
        </div>
      </section>

      {/* 7. Multilingual Support */}
      <section className="af-panel p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <Languages size={21} style={{ color: 'var(--af-gold)' }} />
          <div>
            <h2 className="section-header text-xl text-[var(--af-heading-primary)]">
              {t('aboutPage.multilingualTitle', 'Multilingual Support')}
            </h2>
            <p className="text-xs text-[var(--af-text-secondary)]">
              {t(
                'aboutPage.multilingualDesc',
                'Built with react-i18next across six supported Indian and international languages.'
              )}
            </p>
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {SUPPORTED_LANGUAGES.map((lang) => (
            <div key={lang.code} className="af-tile p-3 text-center space-y-0.5">
              <p className="text-sm font-bold text-[var(--af-text)]">{lang.name}</p>
              <p className="text-[10px] af-mono uppercase text-[var(--af-text-muted)]">
                {lang.code} · {lang.script}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* 8. Agricultural Data Sources */}
      <section className="space-y-3">
        <h2 className="section-header text-xl sm:text-2xl text-[var(--af-heading-primary)]">
          {t('aboutPage.sourcesTitle', 'Verified Agricultural Data Sources')}
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {dataSources.map((src) => (
            <div key={src.name} className="af-panel p-4 flex items-start gap-3">
              <CheckCircle2 size={18} className="shrink-0 mt-0.5" style={{ color: 'var(--af-emerald)' }} />
              <div>
                <p className="text-sm font-bold text-[var(--af-text)]">{src.name}</p>
                <p className="text-xs text-[var(--af-text-secondary)] mt-0.5 leading-relaxed">
                  {src.role}
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* 9 & 10. Farmer-First Design & Responsible AI */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <article className="af-panel p-6 space-y-2.5">
          <div className="flex items-center gap-2">
            <Leaf size={19} style={{ color: 'var(--af-emerald)' }} />
            <h2 className="section-header text-lg text-[var(--af-heading-primary)]">
              {t('aboutPage.designTitle', 'Farmer-First Design')}
            </h2>
          </div>
          <p className="text-sm text-[var(--af-text-secondary)] leading-relaxed">
            {t(
              'aboutPage.designDesc',
              'Calm warm ivory and midnight blue themes, crisp hierarchy, keyboard accessibility, and direct links to official subsidy and agronomy portals reduce friction during busy crop cycles.'
            )}
          </p>
        </article>

        <article className="af-panel p-6 space-y-2.5">
          <div className="flex items-center gap-2">
            <ShieldCheck size={19} style={{ color: 'var(--af-heading-secondary)' }} />
            <h2 className="section-header text-lg text-[var(--af-heading-primary)]">
              {t('aboutPage.respAiTitle', 'Responsible AI & Transparency')}
            </h2>
          </div>
          <ul className="space-y-1.5 text-sm text-[var(--af-text-secondary)] list-disc pl-5 leading-relaxed">
            <li>{t('aboutPage.ra1', 'Never fabricates sensor readings, disease predictions, arrival quantities, or prices.')}</li>
            <li>{t('aboutPage.ra2', 'Explicitly marks offline ML services, stale market observations, and unverified fields.')}</li>
            <li>{t('aboutPage.ra3', 'Separates model predictions from confirmed agronomic diagnoses.')}</li>
            <li>{t('aboutPage.ra4', 'Displays provenance timestamps and official external sources on every report.')}</li>
          </ul>
        </article>
      </section>

      {/* 11. Honest Future Roadmap */}
      <section className="af-panel p-6 space-y-4">
        <h2 className="section-header text-xl text-[var(--af-heading-primary)]">
          {t('aboutPage.roadmapTitle', 'Platform Roadmap')}
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {roadmapItems.map((item) => (
            <div key={item.phase} className="af-tile p-4 space-y-1.5">
              <span className="af-badge-gold inline-block text-[10px] af-mono font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full">
                {item.phase}
              </span>
              <h3 className="text-sm font-bold text-[var(--af-text)]">{item.title}</h3>
              <p className="text-xs text-[var(--af-text-secondary)] leading-relaxed">{item.desc}</p>
            </div>
          ))}
        </div>
      </section>

      <footer className="text-center text-[11px] af-mono text-[var(--af-text-muted)] pt-2">
        {t('aboutPage.footer', 'AgriFlux Intelligence Platform · Free-Tier First · Transparent Provenance')}
      </footer>
    </div>
  );
};

export default About;
