import axios from 'axios';
import { env } from '../config/env';
import { validateGeoJsonPolygon } from '../controllers/farm.controller';

export interface StacAssetRef {
  key: string;
  href: string;
  type: string;
  protocol: 's3' | 'https' | 'http' | 'other';
}

export interface StacSceneSummary {
  stacItemId: string;
  productIdentifier: string;
  collection: string;
  acquisitionDate: string;
  satellite: 'Sentinel-2A' | 'Sentinel-2B' | 'Sentinel-2C' | 'Copernicus Sentinel-2';
  tileId: string | null;
  cloudCoveragePercentage: number | null;
  assets: {
    red_b04_10m: StacAssetRef | null;
    nir_b08_10m: StacAssetRef | null;
    scl_20m: StacAssetRef | null;
    thumbnail: StacAssetRef | null;
  };
  assetDownloadAuthRequired: boolean;
}

export interface StacSearchParams {
  geometry: { type: 'Polygon'; coordinates: number[][][] };
  startDate: string;
  endDate: string;
  maxCloudCover?: number;
  limit?: number;
  token?: string;
}

export interface StacSearchResult {
  provider: 'copernicus_stac';
  stacUrl: string;
  collection: string;
  cached: boolean;
  count: number;
  nextToken: string | null;
  cdseCredentialsConfigured: boolean;
  assetDownloadStatus: 'credentials_configured' | 'cdse_credentials_required_for_s3_jp2';
  scenes: StacSceneSummary[];
}

const DEFAULT_COLLECTION = 'sentinel-2-l2a';
const CACHE_TTL_MS = 10 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 15000;
const MAX_RETRIES = 2;

const searchCache = new Map<string, { expiresAt: number; payload: StacSearchResult }>();

export const getCopernicusStacUrl = (): string => {
  const raw = (process.env.COPERNICUS_STAC_URL || env.COPERNICUS_STAC_URL || '').trim();
  const normalized = raw.replace(/\/+$/, '');
  if (!normalized) {
    throw new Error('COPERNICUS_STAC_URL is not configured.');
  }
  const parsed = new URL(normalized);
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('COPERNICUS_STAC_URL must use https:// or http:// protocol.');
  }
  return normalized;
};

export const areCdseAssetCredentialsConfigured = (): boolean => {
  const hasS3 = Boolean(process.env.CDSE_S3_ACCESS_KEY && process.env.CDSE_S3_SECRET_KEY);
  const hasOAuth = Boolean(process.env.CDSE_CLIENT_ID && process.env.CDSE_CLIENT_SECRET);
  return hasS3 || hasOAuth;
};

const toAssetRef = (key: string, asset: any): StacAssetRef | null => {
  if (!asset || typeof asset.href !== 'string') return null;
  const href = asset.href;
  const protocol: StacAssetRef['protocol'] = href.startsWith('s3://')
    ? 's3'
    : href.startsWith('https://')
      ? 'https'
      : href.startsWith('http://')
        ? 'http'
        : 'other';
  return {
    key,
    href,
    type: typeof asset.type === 'string' ? asset.type : 'application/octet-stream',
    protocol,
  };
};

const normalizeSatellite = (
  platform?: string
): 'Sentinel-2A' | 'Sentinel-2B' | 'Sentinel-2C' | 'Copernicus Sentinel-2' => {
  const p = String(platform || '').toLowerCase();
  if (p.includes('2a')) return 'Sentinel-2A';
  if (p.includes('2b')) return 'Sentinel-2B';
  if (p.includes('2c')) return 'Sentinel-2C';
  return 'Copernicus Sentinel-2';
};

const extractTileId = (itemId: string): string | null => {
  const m = itemId.match(/_(T\d{2}[A-Z]{3})_/);
  return m ? m[1] : null;
};

export const normalizeStacFeature = (feature: any): StacSceneSummary => {
  const id = String(feature?.id || '');
  const props = feature?.properties || {};
  const assets = feature?.assets || {};
  const red = toAssetRef('B04_10m', assets.B04_10m || assets.B04);
  const nir = toAssetRef('B08_10m', assets.B08_10m || assets.B08);
  const scl = toAssetRef('SCL_20m', assets.SCL_20m || assets.SCL);
  const thumbnail = toAssetRef('thumbnail', assets.thumbnail);
  const cloudRaw = props['eo:cloud_cover'];

  return {
    stacItemId: id,
    productIdentifier: id,
    collection: String(feature?.collection || DEFAULT_COLLECTION),
    acquisitionDate: String(props.datetime || ''),
    satellite: normalizeSatellite(props.platform),
    tileId: extractTileId(id),
    cloudCoveragePercentage: typeof cloudRaw === 'number' ? Number(cloudRaw.toFixed(2)) : null,
    assets: {
      red_b04_10m: red,
      nir_b08_10m: nir,
      scl_20m: scl,
      thumbnail,
    },
    assetDownloadAuthRequired: Boolean(
      red?.protocol === 's3' || nir?.protocol === 's3' || scl?.protocol === 's3'
    ),
  };
};

async function withRetry<T>(fn: () => Promise<T>): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    try {
      return await fn();
    } catch (err: any) {
      lastErr = err;
      const status = err?.response?.status;
      if (status && status < 500 && status !== 429) throw err;
      if (attempt === MAX_RETRIES) break;
      await new Promise((r) => setTimeout(r, 500 * Math.pow(2, attempt)));
    }
  }
  throw lastErr;
}

export class CopernicusStacService {
  static async checkConnectivity(): Promise<{
    reachable: boolean;
    stacUrl: string;
    title: string | null;
    sentinel2L2AAvailable: boolean;
    cdseCredentialsConfigured: boolean;
    error?: string;
  }> {
    let stacUrl: string;
    try {
      stacUrl = getCopernicusStacUrl();
    } catch (err: any) {
      return {
        reachable: false,
        stacUrl: '',
        title: null,
        sentinel2L2AAvailable: false,
        cdseCredentialsConfigured: areCdseAssetCredentialsConfigured(),
        error: err.message,
      };
    }

    try {
      const [rootRes, colRes] = await Promise.all([
        withRetry(() => axios.get(`${stacUrl}/`, { timeout: REQUEST_TIMEOUT_MS, maxRedirects: 3 })),
        withRetry(() =>
          axios.get(`${stacUrl}/collections/${DEFAULT_COLLECTION}`, {
            timeout: REQUEST_TIMEOUT_MS,
            maxRedirects: 3,
          })
        ),
      ]);
      return {
        reachable: rootRes.status === 200,
        stacUrl,
        title: rootRes.data?.title || null,
        sentinel2L2AAvailable: colRes.status === 200 && colRes.data?.id === DEFAULT_COLLECTION,
        cdseCredentialsConfigured: areCdseAssetCredentialsConfigured(),
      };
    } catch (err: any) {
      return {
        reachable: false,
        stacUrl,
        title: null,
        sentinel2L2AAvailable: false,
        cdseCredentialsConfigured: areCdseAssetCredentialsConfigured(),
        error: err.message || 'Unable to reach Copernicus STAC endpoint.',
      };
    }
  }

  static async searchSentinel2Scenes(params: StacSearchParams): Promise<StacSearchResult> {
    const geoCheck = validateGeoJsonPolygon(params.geometry);
    if (!geoCheck.valid) {
      throw new Error(geoCheck.error || 'Invalid GeoJSON Polygon geometry.');
    }

    const stacUrl = getCopernicusStacUrl();
    const maxCloud = Math.min(100, Math.max(0, Number(params.maxCloudCover ?? 30)));
    const safeLimit = Math.min(25, Math.max(1, Number(params.limit ?? 10)));
    const datetime = `${params.startDate}T00:00:00Z/${params.endDate}T23:59:59Z`;

    const cacheKey = JSON.stringify({
      stacUrl,
      geometry: params.geometry,
      datetime,
      maxCloud,
      safeLimit,
      token: params.token || null,
    });
    const cached = searchCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return { ...cached.payload, cached: true };
    }

    const body: Record<string, any> = {
      collections: [DEFAULT_COLLECTION],
      intersects: params.geometry,
      datetime,
      query: { 'eo:cloud_cover': { lte: maxCloud } },
      limit: safeLimit,
    };
    if (params.token) {
      body.token = params.token;
    }

    const resp = await withRetry(() =>
      axios.post(`${stacUrl}/search`, body, {
        timeout: REQUEST_TIMEOUT_MS,
        headers: { 'Content-Type': 'application/json' },
        maxRedirects: 3,
      })
    );

    const features = Array.isArray(resp.data?.features) ? resp.data.features : [];
    const scenes = features.map(normalizeStacFeature);
    const links = Array.isArray(resp.data?.links) ? resp.data.links : [];
    const nextLink = links.find((l: any) => l?.rel === 'next');
    const nextToken =
      typeof nextLink?.body?.token === 'string'
        ? nextLink.body.token
        : typeof resp.data?.context?.next === 'string'
          ? resp.data.context.next
          : null;

    const credsOk = areCdseAssetCredentialsConfigured();
    const payload: StacSearchResult = {
      provider: 'copernicus_stac',
      stacUrl,
      collection: DEFAULT_COLLECTION,
      cached: false,
      count: scenes.length,
      nextToken,
      cdseCredentialsConfigured: credsOk,
      assetDownloadStatus: credsOk
        ? 'credentials_configured'
        : 'cdse_credentials_required_for_s3_jp2',
      scenes,
    };

    searchCache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, payload });
    return payload;
  }
}
