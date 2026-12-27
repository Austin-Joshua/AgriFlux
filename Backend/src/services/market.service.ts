import axios from 'axios';
import mongoose from 'mongoose';
import MarketPrice from '../../../Database/Models/MarketPrice';
import { escapeRegExp } from '../middleware/auth';
import { isDBConnected } from '../config/db';

export interface MarketPriceRecord {
  crop: string;
  variety?: string;
  grade?: string;
  state: string;
  district: string;
  market: string;
  date: string;
  minPrice: number;
  maxPrice: number;
  modalPrice: number;
  unit: string;
  currency: string;
  source: string;
  sourceProvider: 'datagov_agmarknet' | 'ceda_agmarknet' | 'persisted_db';
  fetchedAt: string;
  sourceUpdatedAt?: string;
}

export interface MarketProviderStatus {
  datagovConfigured: boolean;
  cedaConfigured: boolean;
  forecastingAvailable: boolean;
  forecastingBlocker: string;
}

export interface MarketQueryResult {
  isDataAvailable: boolean;
  status: 'ok' | 'provider_unconfigured' | 'provider_unavailable' | 'empty';
  source: string;
  attribution: string;
  classification: 'historical' | 'latest_verified' | 'unavailable';
  isStale: boolean;
  message?: string;
  count: number;
  data: MarketPriceRecord[];
  lastUpdatedAt?: string;
  latestObservationDate?: string;
  providers: MarketProviderStatus;
}

const DATA_GOV_AGMARKNET_RESOURCE = '9ef84268-d588-465a-a308-a864a43d0070';
const CEDA_BASE_URL = 'https://api.ceda.ashoka.edu.in/v1/agmarknet';
const CACHE_TTL_MS = 10 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 10000;
const STALE_DAYS_THRESHOLD = 7;

const queryCache = new Map<string, { expiresAt: number; payload: MarketQueryResult }>();
const cedaMetaCache: {
  expiresAt: number;
  commodities: { commodity_id: number; commodity_name: string }[];
  geographies: {
    census_state_id: number;
    census_state_name: string;
    census_district_id: number;
    census_district_name: string;
  }[];
} = { expiresAt: 0, commodities: [], geographies: [] };
let lastSuccessfulSyncAt: string | undefined;

const dedupeKey = (r: MarketPriceRecord): string =>
  [
    r.crop.toLowerCase(),
    (r.variety || '').toLowerCase(),
    (r.grade || '').toLowerCase(),
    r.market.toLowerCase(),
    r.date,
  ].join('|');

export const dedupeMarketRecords = (records: MarketPriceRecord[]): MarketPriceRecord[] => {
  const seen = new Set<string>();
  const out: MarketPriceRecord[] = [];
  for (const r of records) {
    const k = dedupeKey(r);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(r);
  }
  return out;
};

async function loadCedaMetadata(apiKey: string) {
  if (cedaMetaCache.expiresAt > Date.now() && cedaMetaCache.commodities.length > 0) {
    return cedaMetaCache;
  }
  const headers = { Authorization: `Bearer ${apiKey}` };
  const [cRes, gRes] = await Promise.all([
    axios.get(`${CEDA_BASE_URL}/commodities`, { headers, timeout: REQUEST_TIMEOUT_MS }),
    axios.get(`${CEDA_BASE_URL}/geographies`, { headers, timeout: REQUEST_TIMEOUT_MS }),
  ]);
  cedaMetaCache.commodities = Array.isArray(cRes.data?.output?.data) ? cRes.data.output.data : [];
  cedaMetaCache.geographies = Array.isArray(gRes.data?.output?.data) ? gRes.data.output.data : [];
  cedaMetaCache.expiresAt = Date.now() + 24 * 60 * 60 * 1000;
  return cedaMetaCache;
}

export const getMarketProviderStatus = (): MarketProviderStatus => ({
  datagovConfigured: Boolean(process.env.DATA_GOV_IN_API_KEY),
  cedaConfigured: Boolean(process.env.CEDA_API_KEY),
  forecastingAvailable: false,
  forecastingBlocker:
    'Price forecasting requires sufficient verified historical mandi observations in MongoDB.',
});

const isObservationStale = (latestDateStr?: string): boolean => {
  if (!latestDateStr) return true;
  const ts = Date.parse(latestDateStr);
  if (Number.isNaN(ts)) return true;
  const ageDays = (Date.now() - ts) / (1000 * 60 * 60 * 24);
  return ageDays > STALE_DAYS_THRESHOLD;
};

/**
 * Normalizes an official data.gov.in AGMARKNET record into AgriFlux schema.
 */
export function normalizeAgmarknetRecord(raw: Record<string, any>): MarketPriceRecord | null {
  const crop = String(raw.commodity || '').trim();
  const state = String(raw.state || '').trim();
  const district = String(raw.district || '').trim();
  const market = String(raw.market || '').trim();
  const minPrice = Number(raw.min_price);
  const maxPrice = Number(raw.max_price);
  const modalPrice = Number(raw.modal_price);
  const rawDate = String(raw.arrival_date || '').trim();

  if (
    !crop ||
    !state ||
    !district ||
    !market ||
    !rawDate ||
    Number.isNaN(minPrice) ||
    Number.isNaN(maxPrice) ||
    Number.isNaN(modalPrice) ||
    minPrice < 0 ||
    maxPrice < 0 ||
    modalPrice < 0
  ) {
    return null;
  }

  const dmy = rawDate.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  const date = dmy ? `${dmy[3]}-${dmy[2]}-${dmy[1]}` : rawDate;

  return {
    crop,
    variety: raw.variety ? String(raw.variety).trim() : undefined,
    grade: raw.grade ? String(raw.grade).trim() : undefined,
    state,
    district,
    market,
    date,
    minPrice,
    maxPrice,
    modalPrice,
    unit: 'INR/Quintal',
    currency: 'INR',
    source: 'AGMARKNET (data.gov.in)',
    sourceProvider: 'datagov_agmarknet',
    fetchedAt: new Date().toISOString(),
  };
}

/**
 * Normalizes a CEDA Agmarknet price observation without inventing missing fields.
 */
export function normalizeCedaRecord(raw: Record<string, any>): MarketPriceRecord | null {
  const crop = String(raw.commodity_name || raw.commodity || '').trim();
  const state = String(raw.state_name || raw.state || '').trim();
  const district = String(raw.district_name || raw.district || '').trim();
  const market = String(raw.market_name || raw.market || '').trim();
  const date = String(raw.date || '')
    .slice(0, 10)
    .trim();
  const minPrice = Number(raw.min_price);
  const maxPrice = Number(raw.max_price);
  const modalPrice = Number(raw.modal_price);

  if (
    !crop ||
    !state ||
    !district ||
    !market ||
    !date ||
    Number.isNaN(minPrice) ||
    Number.isNaN(maxPrice) ||
    Number.isNaN(modalPrice) ||
    minPrice < 0 ||
    maxPrice < 0 ||
    modalPrice < 0
  ) {
    return null;
  }

  return {
    crop,
    variety: raw.variety ? String(raw.variety).trim() : undefined,
    grade: raw.grade ? String(raw.grade).trim() : undefined,
    state,
    district,
    market,
    date,
    minPrice,
    maxPrice,
    modalPrice,
    unit: 'INR/Quintal',
    currency: 'INR',
    source: 'CEDA Agmarknet API (Ashoka University — non-commercial attribution required)',
    sourceProvider: 'ceda_agmarknet',
    fetchedAt: new Date().toISOString(),
  };
}

async function fetchFromDataGov(params: {
  crop?: string;
  state?: string;
  district?: string;
  limit: number;
}): Promise<MarketPriceRecord[]> {
  const apiKey = process.env.DATA_GOV_IN_API_KEY || '';
  if (!apiKey) return [];
  const filters: Record<string, string> = {};
  if (params.crop) filters['filters[commodity]'] = params.crop;
  if (params.state) filters['filters[state]'] = params.state;
  if (params.district) filters['filters[district]'] = params.district;

  const resp = await axios.get(`https://api.data.gov.in/resource/${DATA_GOV_AGMARKNET_RESOURCE}`, {
    params: { 'api-key': apiKey, format: 'json', limit: params.limit, ...filters },
    timeout: REQUEST_TIMEOUT_MS,
  });
  let rows = Array.isArray(resp.data?.records) ? resp.data.records : [];

  // Transparent alias lookup: AGMARKNET lists Tamil Nadu unmilled rice under 'Paddy(Common)'
  if (rows.length === 0 && params.crop && /^(rice|paddy)$/i.test(params.crop.trim())) {
    const altFilters: Record<string, string> = {
      ...filters,
      'filters[commodity]': 'Paddy(Common)',
    };
    const altResp = await axios.get(
      `https://api.data.gov.in/resource/${DATA_GOV_AGMARKNET_RESOURCE}`,
      {
        params: { 'api-key': apiKey, format: 'json', limit: params.limit, ...altFilters },
        timeout: REQUEST_TIMEOUT_MS,
      }
    );
    rows = Array.isArray(altResp.data?.records) ? altResp.data.records : [];
  }

  return rows
    .map((r: any) => normalizeAgmarknetRecord(r))
    .filter((r: MarketPriceRecord | null): r is MarketPriceRecord => r !== null);
}

async function fetchFromCeda(params: {
  crop?: string;
  state?: string;
  district?: string;
  limit: number;
}): Promise<MarketPriceRecord[]> {
  const apiKey = process.env.CEDA_API_KEY || '';
  if (!apiKey) return [];
  const meta = await loadCedaMetadata(apiKey);

  const cropLower = (params.crop || '').trim().toLowerCase();
  const comm = cropLower
    ? meta.commodities.find((c) => c.commodity_name.toLowerCase() === cropLower) ||
      meta.commodities.find((c) => c.commodity_name.toLowerCase().includes(cropLower))
    : undefined;
  const stateLower = (params.state || '').trim().toLowerCase();
  const distLower = (params.district || '').trim().toLowerCase();
  const geo = meta.geographies.find(
    (g) =>
      (!stateLower || g.census_state_name.toLowerCase() === stateLower) &&
      (!distLower || g.census_district_name.toLowerCase().includes(distLower))
  );

  if (!comm || !geo) return [];

  const end = new Date();
  const start = new Date(end.getTime() - 90 * 24 * 60 * 60 * 1000);
  const resp = await axios.post(
    `${CEDA_BASE_URL}/prices`,
    {
      commodity_id: comm.commodity_id,
      state_id: geo.census_state_id,
      ...(distLower ? { district_id: geo.census_district_id } : {}),
      from_date: start.toISOString().slice(0, 10),
      to_date: end.toISOString().slice(0, 10),
    },
    {
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      timeout: REQUEST_TIMEOUT_MS,
    }
  );
  const rows = Array.isArray(resp.data?.output?.data) ? resp.data.output.data : [];
  return rows
    .slice(0, params.limit)
    .map((r: any) =>
      normalizeCedaRecord({
        ...r,
        commodity_name: r.commodity_name || comm.commodity_name,
        state_name: r.state_name || geo.census_state_name,
        district_name: r.district_name || geo.census_district_name,
      })
    )
    .filter((r: MarketPriceRecord | null): r is MarketPriceRecord => r !== null);
}

/**
 * Queries real market prices from configured providers (data.gov.in AGMARKNET, CEDA)
 * and persisted MongoDB records. Never fabricates prices or fallback charts.
 */
export async function queryMarketPrices(params: {
  crop?: string;
  state?: string;
  district?: string;
  market?: string;
  limit?: number;
  refresh?: boolean;
}): Promise<MarketQueryResult> {
  const limit = Math.min(200, Math.max(1, Number(params.limit) || 50));
  const providers = getMarketProviderStatus();
  const dbReady = isDBConnected || mongoose.connection.readyState === 1;
  const cacheKey = JSON.stringify({
    crop: params.crop || '',
    state: params.state || '',
    district: params.district || '',
    market: params.market || '',
    limit,
  });

  if (params.refresh !== true) {
    const cached = queryCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.payload;
    }
  }

  // 1. Try configured live providers (strictly no silent mock fallback)
  let liveRecords: MarketPriceRecord[] = [];
  let activeSource = 'AGMARKNET (data.gov.in)';
  let attribution = 'Data source: Directorate of Marketing & Inspection (AGMARKNET / data.gov.in).';

  if (params.refresh !== false && providers.datagovConfigured) {
    try {
      liveRecords = await fetchFromDataGov({
        crop: params.crop,
        state: params.state,
        district: params.district,
        limit,
      });
    } catch {
      liveRecords = [];
    }
  }

  if (liveRecords.length === 0 && params.refresh !== false && providers.cedaConfigured) {
    try {
      liveRecords = await fetchFromCeda({
        crop: params.crop,
        state: params.state,
        district: params.district,
        limit,
      });
      if (liveRecords.length > 0) {
        activeSource = 'CEDA Agmarknet API (Ashoka University)';
        attribution =
          'Source: CEDA Agri Market Data API (Ashoka University). Non-commercial attribution; CEDA does not endorse AgriFlux.';
      }
    } catch {
      liveRecords = [];
    }
  }

  if (liveRecords.length > 0) {
    liveRecords = dedupeMarketRecords(liveRecords);
    lastSuccessfulSyncAt = liveRecords[0].fetchedAt;
    if (dbReady) {
      const ops = liveRecords.map((rec) => ({
        updateOne: {
          filter: { crop: rec.crop, market: rec.market, date: rec.date },
          update: { $set: { ...rec, fetchedAt: new Date(rec.fetchedAt) } },
          upsert: true,
        },
      }));
      // Persist asynchronously so reads return immediately without blocking on 150-200 upserts
      void MarketPrice.bulkWrite(ops as any, { ordered: false }).catch(() => {});
    }
    const sortedDates = liveRecords.map((r) => r.date).sort();
    const latestDate = sortedDates[sortedDates.length - 1];
    const result: MarketQueryResult = {
      isDataAvailable: true,
      status: 'ok',
      source: activeSource,
      attribution,
      classification: isObservationStale(latestDate) ? 'historical' : 'latest_verified',
      isStale: isObservationStale(latestDate),
      count: liveRecords.length,
      data: liveRecords,
      lastUpdatedAt: lastSuccessfulSyncAt,
      latestObservationDate: latestDate,
      providers,
    };
    if (queryCache.size >= 100) {
      const oldestKey = queryCache.keys().next().value;
      if (oldestKey) queryCache.delete(oldestKey);
    }
    queryCache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, payload: result });
    return result;
  }

  // 2. Fall back to genuinely persisted MongoDB historical observations (labeled historical)
  if (dbReady) {
    const filter: Record<string, any> = {};
    if (params.crop) filter.crop = new RegExp(`^${escapeRegExp(params.crop.trim())}$`, 'i');
    if (params.state) filter.state = new RegExp(`^${escapeRegExp(params.state.trim())}$`, 'i');
    if (params.district)
      filter.district = new RegExp(`^${escapeRegExp(params.district.trim())}$`, 'i');
    if (params.market) filter.market = new RegExp(escapeRegExp(params.market.trim()), 'i');

    const docs = await MarketPrice.find(filter).sort({ date: -1 }).limit(limit).lean();
    if (docs.length > 0) {
      const latestDate = String((docs[0] as any).date || '');
      const result: MarketQueryResult = {
        isDataAvailable: true,
        status: 'ok',
        source: String((docs[0] as any).source || 'AGMARKNET (persisted)'),
        attribution,
        classification: 'historical',
        isStale: isObservationStale(latestDate),
        message:
          providers.datagovConfigured || providers.cedaConfigured
            ? 'Live provider unavailable; showing latest persisted verified records.'
            : 'Showing persisted verified historical records (no live API key configured).',
        count: docs.length,
        data: docs.map((d: any) => ({
          crop: d.crop,
          variety: d.variety,
          grade: d.grade,
          state: d.state,
          district: d.district,
          market: d.market,
          date: d.date,
          minPrice: d.minPrice,
          maxPrice: d.maxPrice,
          modalPrice: d.modalPrice,
          unit: d.unit,
          currency: d.currency,
          source: d.source,
          sourceProvider: d.sourceProvider || 'persisted_db',
          fetchedAt: new Date(d.fetchedAt).toISOString(),
        })),
        lastUpdatedAt: new Date((docs[0] as any).fetchedAt).toISOString(),
        latestObservationDate: latestDate,
        providers,
      };
      queryCache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, payload: result });
      return result;
    }
  }

  const anyConfigured = providers.datagovConfigured || providers.cedaConfigured;
  return {
    isDataAvailable: false,
    status: anyConfigured ? 'provider_unavailable' : 'provider_unconfigured',
    source: activeSource,
    attribution,
    classification: 'unavailable',
    isStale: true,
    message: anyConfigured
      ? 'Configured market provider returned no verified records and no cached history exists.'
      : 'Live mandi price integration requires DATA_GOV_IN_API_KEY or CEDA_API_KEY in Backend/.env. No fabricated market prices are displayed.',
    count: 0,
    data: [],
    providers,
  };
}
