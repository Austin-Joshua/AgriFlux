import axios from 'axios';
import i18n from '../i18n';
import { API_URL } from '../config';
import { formatLocalizedCurrency, formatLocalizedDate } from '../utils/localeFormat';
import {
  localizeCommodity,
  localizeCrop,
  localizePlace,
  matchesGlossaryQuery,
} from '../utils/marketLocale';
import { getInMemoryToken } from '../lib/authToken';

export type SearchCategory =
  | 'pages'
  | 'farms'
  | 'devices'
  | 'market'
  | 'schemes'
  | 'knowledge'
  | 'reports';

export interface SearchResultItem {
  id: string;
  category: SearchCategory;
  title: string;
  subtitle: string;
  route: string;
  meta?: string;
}

export interface GlobalSearchPageItem {
  id: string;
  titleKey?: string;
  title: string;
  subtitle: string;
  route: string;
  roles?: ('farmer' | 'agronomist' | 'admin')[];
  keywords: string[];
}

export const GLOBAL_SEARCH_PAGES: GlobalSearchPageItem[] = [
  { id: 'pg-dashboard', titleKey: 'nav.dashboard', title: 'Dashboard', subtitle: 'Farm overview, weather & alerts', route: '/dashboard', roles: ['farmer', 'admin'], keywords: ['dashboard', 'home', 'overview', 'weather', 'alerts', 'முகப்பு', 'டாஷ்போர்டு', 'वानिकी', 'डैशबोर्ड', 'డాష్‌బోర్డ్', 'ಡ್ಯಾಶ್‌ಬೋರ್ಡ್', 'ഡാഷ്ബോർഡ്'] },
  { id: 'pg-farms', titleKey: 'nav.farms', title: 'My Farms & Devices', subtitle: 'Farms, field boundaries & soil sensors', route: '/farms', roles: ['farmer', 'admin'], keywords: ['farm', 'field', 'boundary', 'polygon', 'iot', 'device', 'land', 'பண்ணை', 'வயல்', 'கருவி', 'खेत', 'फ़ार्म', 'పొలం', 'ಹೊಲ', 'വയൽ'] },
  { id: 'pg-operations', titleKey: 'nav.operations', title: 'Farm Operations', subtitle: 'Cultivation cycles & field activities', route: '/operations', roles: ['farmer', 'admin'], keywords: ['operations', 'activities', 'tasks', 'cultivation', 'logs', 'செயல்பாடுகள்', 'सचाई', 'गतिविधि', 'కార్యకలాపాలు', 'ಕಾರ್ಯಾಚರಣೆ', 'പ്രവർത്തനങ്ങൾ'] },
  { id: 'pg-schedules', titleKey: 'nav.schedules', title: 'Schedules', subtitle: 'Automated schedules & upcoming tasks', route: '/schedules', roles: ['farmer', 'agronomist', 'admin'], keywords: ['schedule', 'calendar', 'tasks', 'reminders', 'அட்டவணை', 'समय सारणी', 'షెడ్యూల్', 'ವೇಳಾಪಟ್ಟಿ', 'ഷെഡ്യൂൾ'] },
  { id: 'pg-finance', titleKey: 'nav.finance', title: 'Expenses & Inventory', subtitle: 'Farm expenses, income & input inventory', route: '/finance', roles: ['farmer', 'admin'], keywords: ['finance', 'expense', 'income', 'inventory', 'ledger', 'cost', 'செலவு', 'வருவாய்', 'खर्च', 'वित्त', 'ఖర్చు', 'ಖರ್ಚು', 'ചെലവ്'] },
  { id: 'pg-crop-health', titleKey: 'nav.cropHealth', title: 'Satellite Crop Health', subtitle: 'Satellite NDVI observations & field vigor', route: '/crop-health', roles: ['farmer', 'admin'], keywords: ['crop', 'health', 'ndvi', 'satellite', 'vigor', 'செயற்கைக்கோள்', 'பசுமை', 'उपग्रह', 'ఉపగ్రహం', 'ಉಪಗ್ರಹ', 'ഉപഗ്രഹം'] },
  { id: 'pg-intelligence', titleKey: 'nav.intelligence', title: 'Predictive Intelligence', subtitle: 'Risk assessments & outlook snapshots', route: '/intelligence', roles: ['farmer', 'admin'], keywords: ['predictive', 'intelligence', 'risk', 'outlook', 'snapshots', 'முன்னறிவிப்பு', 'अनुमान', 'అంచనా', 'ಮುನ್ಸೂಚನೆ', 'പ്രവചനം'] },
  { id: 'pg-crop-switch', title: 'Crop Switching Advisor', subtitle: 'Evaluate crop alternatives & resilience', route: '/intelligence?tab=crop-switching', roles: ['farmer', 'admin'], keywords: ['crop', 'switching', 'resilience', 'alternative', 'advisor', 'பயிர் மாற்றம்'] },
  { id: 'pg-disease', titleKey: 'nav.diseaseDiagnosis', title: 'Crop Disease Diagnosis', subtitle: 'Leaf photograph screening & treatment advice', route: '/disease-diagnosis', roles: ['farmer', 'admin'], keywords: ['disease', 'diagnosis', 'leaf', 'scan', 'blast', 'blight', 'நோய்', 'இலை', 'रोग', 'पत्ती', 'వ్యాధి', 'ರೋಗ', 'രോഗം'] },
  { id: 'pg-soil', titleKey: 'nav.soil', title: 'Soil Intelligence', subtitle: 'Soil chemistry, NPK parameters & recommendations', route: '/soil', roles: ['farmer', 'admin'], keywords: ['soil', 'npk', 'ph', 'nitrogen', 'phosphorus', 'potassium', 'fertilizer', 'மண்', 'உரம்', 'मिट्टी', 'నేల', 'ಮಣ್ಣು', 'മണ്ണ്'] },
  { id: 'pg-irrigation', titleKey: 'nav.irrigation', title: 'Smart Irrigation', subtitle: 'Soil moisture monitoring & pump control', route: '/irrigation', roles: ['farmer', 'admin'], keywords: ['irrigation', 'water', 'pump', 'moisture', 'valve', 'et', 'பாசனம்', 'நீர்', 'सिंचाई', 'पानी', 'నీటిపారుదల', 'ನೀರಾವರಿ', 'ജലസേചനം'] },
  { id: 'pg-live-market', titleKey: 'nav.liveMarket', title: 'Live Market', subtitle: 'Official mandi prices, comparison & trends', route: '/live-market', roles: ['farmer', 'admin'], keywords: ['market', 'mandi', 'price', 'commodity', 'apmc', 'சந்தை', 'விலை', 'मंडी', 'भाव', 'మార్కెట్', 'ಮಾರುಕಟ್ಟೆ', 'വിപണി'] },
  { id: 'pg-knowledge', titleKey: 'nav.knowledge', title: 'Knowledge Centre', subtitle: 'Verified agricultural guides & advisories', route: '/knowledge', roles: ['farmer', 'agronomist', 'admin'], keywords: ['knowledge', 'guide', 'article', 'tnau', 'fao', 'icar', 'library', 'அறிவு', 'வழிகாட்டி', 'ज्ञान', 'విజ్ఞానం', 'ಜ್ಞಾನ', 'അറിവ്'] },
  { id: 'pg-reports', titleKey: 'nav.reports', title: 'Advisory Reports', subtitle: 'Preview, archive & download PDF farm reports', route: '/reports', roles: ['farmer', 'admin'], keywords: ['report', 'advisory', 'pdf', 'dossier', 'summary', 'export', 'அறிக்கை', 'रिपोर्ट', 'నివేదిక', 'ವರದಿ', 'റിപ്പോർട്ട്'] },
  { id: 'pg-consultation', titleKey: 'nav.consultation', title: 'Expert Consultation', subtitle: 'Connect with agronomists & view bookings', route: '/book-consultation', roles: ['farmer', 'admin'], keywords: ['consultation', 'expert', 'agronomist', 'booking', 'advice', 'ஆலோசனை', 'विशेषज्ञ', 'సంప్రదింపు', 'ಸಮಾಲೋಚನೆ', 'കൂടിയാലോചന'] },
  { id: 'pg-subsidies', titleKey: 'nav.subsidies', title: 'Government Subsidies', subtitle: 'PM-KISAN, PMFBY, KCC & welfare schemes', route: '/subsidies', roles: ['farmer', 'admin'], keywords: ['subsidy', 'scheme', 'pm-kisan', 'pmfby', 'kcc', 'government', 'insurance', 'மானியம்', 'திட்டம்', 'योजना', 'सब्सिडी', 'పథకం', 'ಯೋಜನೆ', 'പദ്ധതി'] },
  { id: 'pg-equipment', titleKey: 'nav.equipment', title: 'Equipment Rental', subtitle: 'Farm machinery & rental listings', route: '/equipment-rental', roles: ['farmer', 'admin'], keywords: ['equipment', 'rental', 'tractor', 'machinery', 'tools', 'வாடகை', 'உபகரணம்', 'उपकरण', 'పరికరాలు', 'ಯಂತ್ರೋಪಕರಣ', 'ഉപകരണങ്ങൾ'] },
  { id: 'pg-agronomist', title: 'Agronomist Console', subtitle: 'Regional reviews, consultations & diagnostics', route: '/agronomist', roles: ['agronomist', 'admin'], keywords: ['agronomist', 'console', 'review', 'consultations', 'regional'] },
  { id: 'pg-yield', title: 'Yield Forecasting', subtitle: 'Crop yield estimation & scenarios', route: '/yield', roles: ['agronomist', 'admin'], keywords: ['yield', 'forecast', 'harvest', 'production'] },
  { id: 'pg-climate', title: 'Climate Risk Analysis', subtitle: 'Weather hazards & seasonal risk indicators', route: '/climate', roles: ['agronomist', 'admin'], keywords: ['climate', 'risk', 'weather', 'hazard', 'drought', 'heatwave'] },
  { id: 'pg-simulator', title: 'Climate Simulator', subtitle: 'What-if micro-climate stress scenarios', route: '/simulator', roles: ['agronomist', 'admin'], keywords: ['simulator', 'scenario', 'stress', 'climate'] },
  { id: 'pg-sustainability', title: 'Sustainability Index', subtitle: 'ESG indicators & resource efficiency metrics', route: '/sustainability', roles: ['agronomist', 'admin'], keywords: ['sustainability', 'carbon', 'esg', 'index'] },
  { id: 'pg-admin', title: 'Admin Console', subtitle: 'Users, audit ledger, infrastructure & overrides', route: '/admin', roles: ['admin'], keywords: ['admin', 'users', 'blockchain', 'audit', 'system', 'actuators'] },
  { id: 'pg-about', titleKey: 'nav.about', title: 'About AgriFlux', subtitle: 'Mission, transparency & data overview', route: '/about', keywords: ['about', 'mission', 'transparency', 'sources', 'பற்றி', 'परिचय', 'గురించి', 'ಬಗ್ಗೆ', 'കുറിച്ച്'] },
  { id: 'pg-settings', titleKey: 'nav.settings', title: 'Settings', subtitle: 'Account, theme, language & notification preferences', route: '/settings', keywords: ['settings', 'profile', 'theme', 'language', 'password', 'account', 'அமைப்புகள்', 'सेटिंग्स', 'సెట్టింగ్‌లు', 'ಸೆಟ್ಟಿಂಗ್‌ಗಳು', 'ക്രമീകരണങ്ങൾ'] },
];

const SCHEME_IDS = ['pmkisan', 'pmfby', 'shc', 'kcc', 'enam', 'pmksy', 'rkvy', 'midh', 'atma'] as const;

interface OverviewCacheShape {
  farms: Array<{
    _id: string;
    name: string;
    location?: string;
    region?: string;
    fields?: Array<{
      _id: string;
      name: string;
      fieldCode?: string;
      cropType?: string;
      areaHectares?: number;
    }>;
  }>;
  devices: Array<{
    _id: string;
    deviceId: string;
    deviceType?: string;
    status?: string;
    fieldName?: string | null;
  }>;
}

interface CacheEntry<T> {
  at: number;
  data: T;
}

const CACHE_TTL_MS = 60_000;
let overviewCache: CacheEntry<OverviewCacheShape> | null = null;
let marketCache: CacheEntry<Array<{ crop: string; variety?: string; district: string; state?: string; market: string; modalPrice: number; unit: string; date: string }>> | null = null;
let reportsCache: CacheEntry<Array<{ _id: string; title: string; type: string; createdAt: string }>> | null = null;
let knowledgeCache: CacheEntry<Array<{ id: string; title: string; source: string; category?: string }>> | null = null;

function authHeaders() {
  const token = getInMemoryToken() || '';
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export function clearGlobalSearchCache() {
  overviewCache = null;
  marketCache = null;
  reportsCache = null;
  knowledgeCache = null;
}

export async function runGlobalSearch(
  rawQuery: string,
  role: 'farmer' | 'agronomist' | 'admin',
  signal: AbortSignal
): Promise<{ results: Record<SearchCategory, SearchResultItem[]>; failedSources: string[] }> {
  const lang = i18n.language || 'en';
  const t = i18n.t.bind(i18n);
  const q = rawQuery.trim().toLowerCase();

  const empty: Record<SearchCategory, SearchResultItem[]> = {
    pages: [],
    farms: [],
    devices: [],
    market: [],
    schemes: [],
    knowledge: [],
    reports: [],
  };

  // 1. Pages & Tools (matches English AND active-language labels + synonyms)
  const allowedPages = GLOBAL_SEARCH_PAGES.filter((p) => !p.roles || p.roles.includes(role));
  empty.pages = (
    q
      ? allowedPages.filter((p) => {
          const localizedTitle = p.titleKey ? t(p.titleKey, p.title) : p.title;
          return (
            localizedTitle.toLowerCase().includes(q) ||
            p.title.toLowerCase().includes(q) ||
            p.subtitle.toLowerCase().includes(q) ||
            p.route.toLowerCase().includes(q) ||
            p.keywords.some((k) => k.toLowerCase().includes(q))
          );
        })
      : allowedPages.slice(0, 6)
  )
    .slice(0, 6)
    .map((p) => ({
      id: p.id,
      category: 'pages',
      title: p.titleKey ? t(p.titleKey, p.title) : p.title,
      subtitle: p.subtitle,
      route: p.route,
    }));

  if (!q || q.length < 2) {
    return { results: empty, failedSources: [] };
  }

  // 2. Government Schemes (instant local search in active language + English)
  if (role === 'farmer' || role === 'admin') {
    empty.schemes = SCHEME_IDS.map((id) => {
      const name = t(`subsidiesPage.items.${id}.name`, id.toUpperCase());
      const fullName = t(`subsidiesPage.items.${id}.fullName`, name);
      const ministry = t(`subsidiesPage.items.${id}.ministry`, '');
      const summary = t(`subsidiesPage.items.${id}.summary`, '');
      const hay = `${id} ${name} ${fullName} ${ministry} ${summary}`.toLowerCase();
      return { id, name, fullName, summary, hay };
    })
      .filter((s) => s.hay.includes(q))
      .slice(0, 4)
      .map((s) => ({
        id: `scheme-${s.id}`,
        category: 'schemes',
        title: s.name,
        subtitle: s.fullName || s.summary,
        route: '/subsidies',
        meta: t('search.categories.schemes', 'Scheme'),
      }));
  }

  const now = Date.now();
  const canFarmMarketReport = role === 'farmer' || role === 'admin';
  const failedSources: string[] = [];
  const tasks: Array<Promise<void>> = [];

  // 3. Knowledge Centre guides (matches both backend English AND localized titles/summaries!)
  tasks.push(
    (knowledgeCache && now - knowledgeCache.at < CACHE_TTL_MS
      ? Promise.resolve(knowledgeCache.data)
      : axios
          .get(`${API_URL}/knowledge`, { signal, timeout: 6000 })
          .then((res) => {
            const rows: Array<{ id: string; title: string; source: string; category?: string }> =
              Array.isArray(res.data?.data) ? res.data.data : [];
            knowledgeCache = { at: Date.now(), data: rows };
            return rows;
          })
    )
      .then((rows) => {
        const hits: SearchResultItem[] = [];
        for (const g of rows) {
          const locTitle = t(`knowledgeArticles.${g.id}.title`, g.title);
          const locSummary = t(`knowledgeArticles.${g.id}.summary`, '');
          if (
            g.title?.toLowerCase().includes(q) ||
            g.source?.toLowerCase().includes(q) ||
            (g.category || '').toLowerCase().includes(q) ||
            locTitle.toLowerCase().includes(q) ||
            locSummary.toLowerCase().includes(q)
          ) {
            hits.push({
              id: `kn-${g.id}`,
              category: 'knowledge',
              title: locTitle,
              subtitle: g.source || t('knowledgePage.source', 'Verified guide'),
              route: `/knowledge?q=${encodeURIComponent(g.title)}`,
            });
          }
        }
        empty.knowledge = hits.slice(0, 4);
      })
      .catch((err) => {
        if (!axios.isCancel(err)) failedSources.push('Knowledge');
      })
  );

  if (canFarmMarketReport) {
    // 4. Farms, Fields & IoT Devices (uses /dashboard/overview so .fields & .devices are REAL and populated!)
    tasks.push(
      (overviewCache && now - overviewCache.at < CACHE_TTL_MS
        ? Promise.resolve(overviewCache.data)
        : axios
            .get(`${API_URL}/dashboard/overview`, {
              headers: authHeaders(),
              signal,
              timeout: 7000,
            })
            .then((res) => {
              const d = res.data?.data || {};
              const snap: OverviewCacheShape = {
                farms: Array.isArray(d.farms) ? d.farms : [],
                devices: Array.isArray(d.devices) ? d.devices : [],
              };
              overviewCache = { at: Date.now(), data: snap };
              return snap;
            })
      )
        .then((snap) => {
          const farmHits: SearchResultItem[] = [];
          for (const farm of snap.farms) {
            const locRaw = [farm.location, farm.region].filter(Boolean).join(', ');
            const locDisplay = localizePlace(locRaw, lang);
            if (
              farm.name?.toLowerCase().includes(q) ||
              matchesGlossaryQuery(locRaw, q, 'place')
            ) {
              farmHits.push({
                id: `farm-${farm._id}`,
                category: 'farms',
                title: farm.name,
                subtitle: locDisplay || t('farmsPage.yourFarms', 'Registered farm'),
                route: '/farms',
                meta: t('farmsPage.farms', 'Farm'),
              });
            }
            for (const fl of farm.fields || []) {
              const cropDisp = fl.cropType ? localizeCrop(fl.cropType, lang) : '';
              if (
                fl.name?.toLowerCase().includes(q) ||
                (fl.fieldCode || '').toLowerCase().includes(q) ||
                matchesGlossaryQuery(fl.cropType, q, 'commodity')
              ) {
                farmHits.push({
                  id: `field-${fl._id}`,
                  category: 'farms',
                  title: fl.name,
                  subtitle: `${farm.name}${cropDisp ? ` · ${cropDisp}` : ''}${fl.areaHectares ? ` · ${fl.areaHectares} ${t('fieldSelector.ha', 'ha')}` : ''}`,
                  route: `/farms?fieldId=${encodeURIComponent(fl._id)}`,
                  meta: t('farmsPage.fieldLabel', 'Field'),
                });
              }
            }
          }
          empty.farms = farmHits.slice(0, 6);

          empty.devices = snap.devices
            .filter(
              (dev) =>
                dev.deviceId?.toLowerCase().includes(q) ||
                (dev.deviceType || '').toLowerCase().includes(q) ||
                (dev.fieldName || '').toLowerCase().includes(q) ||
                (dev.status || '').toLowerCase().includes(q)
            )
            .slice(0, 4)
            .map((dev) => ({
              id: `dev-${dev._id}`,
              category: 'devices',
              title: dev.deviceId,
              subtitle: dev.fieldName || t('dashboardPage.unassigned', 'Unassigned'),
              route: '/farms',
              meta: dev.status || 'device',
            }));
        })
        .catch((err) => {
          if (!axios.isCancel(err)) failedSources.push('Farms');
        })
    );

    // 5. Live Market commodities, districts & mandis (matches ALL 6 languages!)
    tasks.push(
      (marketCache && now - marketCache.at < CACHE_TTL_MS
        ? Promise.resolve(marketCache.data)
        : axios
            .get(`${API_URL}/environmental/market/prices`, {
              params: { limit: 250 },
              signal,
              timeout: 7000,
            })
            .then((res) => {
              const rows = Array.isArray(res.data?.data) ? res.data.data : [];
              marketCache = { at: Date.now(), data: rows };
              return rows;
            })
      )
        .then((rows) => {
          const seen = new Set<string>();
          const hits: SearchResultItem[] = [];
          for (const r of rows) {
            const match =
              matchesGlossaryQuery(r.crop, q, 'commodity') ||
              matchesGlossaryQuery(r.variety, q, 'commodity') ||
              matchesGlossaryQuery(r.market, q, 'place') ||
              matchesGlossaryQuery(r.district, q, 'place') ||
              matchesGlossaryQuery(r.state, q, 'place');
            if (!match) continue;
            const key = `${r.crop}|${r.market}|${r.district}`;
            if (seen.has(key)) continue;
            seen.add(key);
            const cropDisp = localizeCommodity(r.crop, lang);
            const varietyDisp =
              r.variety && r.variety !== 'Other' ? ` (${localizeCommodity(r.variety, lang)})` : '';
            hits.push({
              id: `mkt-${key}`,
              category: 'market',
              title: `${cropDisp}${varietyDisp}`,
              subtitle: `${localizePlace(r.market, lang)}, ${localizePlace(r.district || r.state, lang)}`,
              meta: formatLocalizedCurrency(Number(r.modalPrice), lang),
              route: `/live-market?crop=${encodeURIComponent(r.crop)}`,
            });
            if (hits.length >= 6) break;
          }
          empty.market = hits;
        })
        .catch((err) => {
          if (!axios.isCancel(err)) failedSources.push('Market');
        })
    );

    // 6. Saved Reports
    tasks.push(
      (reportsCache && now - reportsCache.at < CACHE_TTL_MS
        ? Promise.resolve(reportsCache.data)
        : axios
            .get(`${API_URL}/reports/history`, { headers: authHeaders(), signal, timeout: 6000 })
            .then((res): Array<{ _id: string; title: string; type: string; createdAt: string }> => {
              const rows: Array<{ _id: string; title: string; type: string; createdAt: string }> =
                Array.isArray(res.data?.data) ? res.data.data : [];
              reportsCache = { at: Date.now(), data: rows };
              return rows;
            })
      )
        .then((rows) => {
          empty.reports = rows
            .filter(
              (r) =>
                r.title?.toLowerCase().includes(q) || r.type?.toLowerCase().includes(q)
            )
            .slice(0, 4)
            .map((r) => ({
              id: `rep-${r._id}`,
              category: 'reports',
              title: r.title,
              subtitle: formatLocalizedDate(r.createdAt, lang),
              meta: 'PDF',
              route: '/reports',
            }));
        })
        .catch((err) => {
          if (!axios.isCancel(err)) failedSources.push('Reports');
        })
    );
  }

  await Promise.allSettled(tasks);
  return { results: empty, failedSources };
}
