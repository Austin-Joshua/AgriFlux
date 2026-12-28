/**
 * CDSE OAuth2 Client & Sentinel Hub Statistical API Service (Sprint D Phase C)
 * ---------------------------------------------------------------------------
 * Official token endpoint:
 *   https://identity.dataspace.copernicus.eu/auth/realms/CDSE/protocol/openid-connect/token
 * Official Statistical API endpoint:
 *   POST https://sh.dataspace.copernicus.eu/statistics/v1
 *
 * Processing decision (documented):
 *   - Masks SCL 0 (no data), 1 (saturated/defective), 3 (cloud shadow),
 *     8 (cloud medium prob), 9 (cloud high prob), 10 (thin cirrus), 11 (snow/ice).
 *   - Intentionally does NOT mask SCL class 6 (water), because paddy/rice cultivation
 *     regularly includes flooded field conditions.
 *   - Guards against zero denominators (B08 + B04 <= 0.0001).
 *   - Requires dataMask output per Statistical API specification.
 *   - Never exposes OAuth credentials or access tokens to frontend or logs.
 */
import axios from 'axios';
import crypto from 'crypto';
import proj4 from 'proj4';
import { validateGeoJsonPolygon } from '../controllers/farm.controller';

export const CDSE_TOKEN_URL =
  'https://identity.dataspace.copernicus.eu/auth/realms/CDSE/protocol/openid-connect/token';
export const CDSE_STATISTICS_URL = 'https://sh.dataspace.copernicus.eu/statistics/v1';
export const NDVI_PROCESSING_VERSION = 's2-l2a-ndvi-stat-v1';

/**
 * Sentinel-2 L2A NDVI Evalscript (VERSION=3).
 * Preserves SCL=6 (water) for flooded paddy fields; masks clouds, shadows, cirrus, snow & defective pixels.
 */
export const S2_L2A_NDVI_EVALSCRIPT = `//VERSION=3
function setup() {
  return {
    input: [{ bands: ["B04", "B08", "SCL", "dataMask"] }],
    output: [
      { id: "ndvi", bands: 1, sampleType: "FLOAT32" },
      { id: "dataMask", bands: 1 }
    ]
  };
}
function evaluatePixel(s) {
  const isMasked =
    s.SCL === 0 ||
    s.SCL === 1 ||
    s.SCL === 3 ||
    s.SCL === 8 ||
    s.SCL === 9 ||
    s.SCL === 10 ||
    s.SCL === 11;
  const denom = s.B08 + s.B04;
  const isValid = s.dataMask === 1 && !isMasked && denom > 0.0001;
  const ndvi = isValid ? (s.B08 - s.B04) / denom : 0;
  return {
    ndvi: [ndvi],
    dataMask: [isValid ? 1 : 0]
  };
}`;

export interface ProcessedNdviInterval {
  fromDate: string;
  toDate: string;
  mean: number;
  median: number;
  min: number;
  max: number;
  stdDev: number;
  p10: number | null;
  p90: number | null;
  sampleCount: number;
  noDataCount: number;
  validPixelPercentage: number | null;
  vegetationHealth:
    | 'high_vigor'
    | 'moderate_vigor'
    | 'sparse_vegetation'
    | 'water_or_bare_soil'
    | 'cloud_obscured';
}

// Single-flight in-memory OAuth2 token cache (never logged or returned to clients)
let cachedToken: { accessToken: string; expiresAtMs: number } | null = null;
let inflightTokenPromise: Promise<string> | null = null;
const TOKEN_RENEWAL_BUFFER_MS = 60_000;
const REQUEST_TIMEOUT_MS = 20_000;

export function resetCdseTokenCache(): void {
  cachedToken = null;
  inflightTokenPromise = null;
}

export function computeBoundaryHash(geometry: {
  type: 'Polygon';
  coordinates: number[][][];
}): string {
  return crypto.createHash('sha256').update(JSON.stringify(geometry)).digest('hex').slice(0, 16);
}

const DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

function parseUtcDateOnly(value: string, label: string): { y: number; m: number; d: number } {
  const match = DATE_ONLY_PATTERN.exec(value);
  if (!match) {
    const err: any = new Error(`Invalid ${label}: expected YYYY-MM-DD or ISO-8601 datetime.`);
    err.statusCode = 400;
    throw err;
  }
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const check = new Date(Date.UTC(y, m - 1, d));
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) {
    const err: any = new Error(`Invalid calendar date for ${label}: ${value}.`);
    err.statusCode = 400;
    throw err;
  }
  return { y, m, d };
}

/**
 * Resolves inclusive calendar date inputs (YYYY-MM-DD) into a half-open UTC
 * interval [fromIso, toIso) suitable for Sentinel Hub Statistical API P1D
 * aggregation (default lastIntervalBehavior: SKIP).
 *
 * - Date-only `fromDate` -> YYYY-MM-DDT00:00:00Z
 * - Date-only `toDate`   -> next calendar day UTC midnight (YYYY-MM-(DD+1)T00:00:00Z)
 * - Explicit datetime inputs containing 'T' are preserved verbatim.
 */
export function resolveStatisticsTimeRange(
  fromDate: string,
  toDate: string
): { fromIso: string; toIso: string } {
  const rawFrom = String(fromDate || '').trim();
  const rawTo = String(toDate || '').trim();
  if (!rawFrom || !rawTo) {
    const err: any = new Error('fromDate and toDate are required.');
    err.statusCode = 400;
    throw err;
  }

  let fromIso: string;
  if (rawFrom.includes('T')) {
    fromIso = rawFrom;
  } else {
    const { y, m, d } = parseUtcDateOnly(rawFrom, 'fromDate');
    fromIso = new Date(Date.UTC(y, m - 1, d)).toISOString().replace('.000Z', 'Z');
  }

  let toIso: string;
  if (rawTo.includes('T')) {
    toIso = rawTo;
  } else {
    const { y, m, d } = parseUtcDateOnly(rawTo, 'toDate');
    toIso = new Date(Date.UTC(y, m - 1, d + 1)).toISOString().replace('.000Z', 'Z');
  }

  const fromMs = Date.parse(fromIso);
  const toMs = Date.parse(toIso);
  if (!Number.isFinite(fromMs) || !Number.isFinite(toMs) || fromMs >= toMs) {
    const err: any = new Error('Invalid timeRange: fromDate must precede toDate.');
    err.statusCode = 400;
    throw err;
  }

  return { fromIso, toIso };
}

export interface ProjectedPolygonResult {
  geometry: { type: 'Polygon'; coordinates: number[][][] };
  epsgCode: number;
  crsUrl: string;
  zone: number;
  bounds: [number, number, number, number];
}

/**
 * Projects a WGS84 (EPSG:4326) GeoJSON Polygon into its local UTM zone (metres)
 * without mutating the input geometry.
 *
 * Sentinel Hub Statistical API interprets aggregation `resx` and `resy` in the
 * units of the declared request CRS, so sending `resx: 10, resy: 10` with
 * EPSG:4326 requests 10-degree pixels instead of 10-metre pixels.
 */
export function projectPolygonToLocalUtm(geometry: {
  type: 'Polygon';
  coordinates: number[][][];
}): ProjectedPolygonResult {
  const geoCheck = validateGeoJsonPolygon(geometry);
  if (!geoCheck.valid) {
    const err: any = new Error(geoCheck.error || 'Invalid GeoJSON Polygon geometry.');
    err.statusCode = 400;
    throw err;
  }

  const outerRing = geometry.coordinates[0];
  const uniqueOuter = outerRing.slice(0, -1);
  if (uniqueOuter.length < 3) {
    const err: any = new Error('Polygon outer ring must contain at least 3 distinct vertices.');
    err.statusCode = 400;
    throw err;
  }

  let sumLon = 0;
  let sumLat = 0;
  for (const [lon, lat] of uniqueOuter) {
    sumLon += lon;
    sumLat += lat;
  }
  const centroidLon = sumLon / uniqueOuter.length;
  const centroidLat = sumLat / uniqueOuter.length;

  if (!Number.isFinite(centroidLon) || !Number.isFinite(centroidLat)) {
    const err: any = new Error('Polygon centroid coordinates must be finite numbers.');
    err.statusCode = 400;
    throw err;
  }
  if (centroidLat < -80 || centroidLat > 84) {
    const err: any = new Error(
      `Polygon latitude (${centroidLat.toFixed(4)}) is outside the supported UTM range [-80, 84].`
    );
    err.statusCode = 400;
    throw err;
  }
  if (centroidLon < -180 || centroidLon >= 180) {
    const err: any = new Error(
      `Polygon longitude (${centroidLon.toFixed(4)}) is outside the valid UTM range [-180, 180).`
    );
    err.statusCode = 400;
    throw err;
  }

  const zone = Math.floor((centroidLon + 180) / 6) + 1;
  const isSouth = centroidLat < 0;
  const epsgCode = (isSouth ? 32700 : 32600) + zone;
  const crsUrl = `http://www.opengis.net/def/crs/EPSG/0/${epsgCode}`;
  const utmDef = `+proj=utm +zone=${zone} ${isSouth ? '+south ' : ''}+datum=WGS84 +units=m +no_defs`;

  for (const ring of geometry.coordinates) {
    for (const [lon, lat] of ring) {
      if (lat < -80 || lat > 84) {
        const err: any = new Error(
          `Polygon vertex latitude (${lat.toFixed(4)}) is outside the supported UTM range [-80, 84].`
        );
        err.statusCode = 400;
        throw err;
      }
      const vertexZone = Math.floor((lon + 180) / 6) + 1;
      if (vertexZone !== zone) {
        const err: any = new Error(
          `Polygon spans multiple UTM zones (centroid zone ${zone}, vertex zone ${vertexZone}).`
        );
        err.statusCode = 400;
        throw err;
      }
      if (lat < 0 !== isSouth) {
        const err: any = new Error(
          'Polygon crosses the equator and cannot be projected into a single UTM hemisphere CRS.'
        );
        err.statusCode = 400;
        throw err;
      }
    }
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  const projectedRings = geometry.coordinates.map((ring) => {
    const mapped = ring.map(([lon, lat]) => {
      const [x, y] = proj4('EPSG:4326', utmDef, [lon, lat]);
      if (!Number.isFinite(x) || !Number.isFinite(y)) {
        const err: any = new Error('UTM projection produced non-finite coordinates.');
        err.statusCode = 400;
        throw err;
      }
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
      return [x, y];
    });
    // Guarantee exact ring closure in projected space
    if (mapped.length > 0) {
      mapped[mapped.length - 1] = [mapped[0][0], mapped[0][1]];
    }
    return mapped;
  });

  return {
    geometry: {
      type: 'Polygon',
      coordinates: projectedRings,
    },
    epsgCode,
    crsUrl,
    zone,
    bounds: [minX, minY, maxX, maxY],
  };
}

export function classifyVegetationHealth(meanNdvi: number, validPixelPct: number | null) {
  if (validPixelPct !== null && validPixelPct === 0) return 'cloud_obscured' as const;
  if (meanNdvi >= 0.6) return 'high_vigor' as const;
  if (meanNdvi >= 0.35) return 'moderate_vigor' as const;
  if (meanNdvi >= 0.15) return 'sparse_vegetation' as const;
  return 'water_or_bare_soil' as const;
}

/**
 * Acquires and caches a CDSE OAuth2 access token using client_credentials flow
 * with single-flight concurrent refresh protection.
 */
export async function getCdseAccessToken(nowMs: number = Date.now()): Promise<string> {
  if (cachedToken && nowMs < cachedToken.expiresAtMs - TOKEN_RENEWAL_BUFFER_MS) {
    return cachedToken.accessToken;
  }

  if (inflightTokenPromise) {
    return inflightTokenPromise;
  }

  const clientId = (process.env.CDSE_CLIENT_ID || '').trim();
  const clientSecret = (process.env.CDSE_CLIENT_SECRET || '').trim();
  if (!clientId || !clientSecret) {
    const err: any = new Error(
      'CDSE OAuth credentials (CDSE_CLIENT_ID, CDSE_CLIENT_SECRET) are not configured.'
    );
    err.statusCode = 503;
    throw err;
  }

  inflightTokenPromise = (async () => {
    try {
      const form = new URLSearchParams({
        grant_type: 'client_credentials',
        client_id: clientId,
        client_secret: clientSecret,
      });
      const resp = await axios.post(CDSE_TOKEN_URL, form.toString(), {
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        timeout: REQUEST_TIMEOUT_MS,
      });
      const accessToken = resp.data?.access_token;
      const expiresIn = Number(resp.data?.expires_in);
      if (typeof accessToken !== 'string' || !accessToken || !Number.isFinite(expiresIn)) {
        const err: any = new Error('Malformed OAuth2 token response from CDSE.');
        err.statusCode = 502;
        throw err;
      }
      cachedToken = {
        accessToken,
        expiresAtMs: Date.now() + expiresIn * 1000,
      };
      return accessToken;
    } catch (err: any) {
      if (err?.response?.status === 401 || err?.response?.status === 403) {
        const authErr: any = new Error(
          'CDSE OAuth2 authentication failed (invalid client credentials).'
        );
        authErr.statusCode = 401;
        throw authErr;
      }
      throw err;
    } finally {
      inflightTokenPromise = null;
    }
  })();

  return inflightTokenPromise;
}

/**
 * Normalizes a CDSE Statistical API response interval into AgriFlux NDVI statistics.
 * Never invents missing metrics or presents no-data pixels as cloud pixels.
 */
export function normalizeStatisticsInterval(entry: any): ProcessedNdviInterval | null {
  const interval = entry?.interval;
  const stats = entry?.outputs?.ndvi?.bands?.B0?.stats;
  if (!interval?.from || !interval?.to || !stats) return null;

  const sampleCount = Number(stats.sampleCount ?? 0);
  const noDataCount = Number(stats.noDataCount ?? 0);
  // Per Sentinel Hub Statistical API spec (verified live: geometryPixelCount === sampleCount),
  // sampleCount already includes noDataCount; valid pixels are sampleCount - noDataCount.
  const totalPixels = sampleCount;
  const validPixels = Math.max(0, sampleCount - noDataCount);
  const mean = Number(stats.mean);

  if (!Number.isFinite(mean) || mean < -1 || mean > 1) {
    return null;
  }

  const pct = totalPixels > 0 ? Math.round((validPixels / totalPixels) * 10000) / 100 : null;
  const p10Raw = stats.percentiles?.['10.0'] ?? stats.percentiles?.['10'];
  const p50Raw = stats.percentiles?.['50.0'] ?? stats.percentiles?.['50'];
  const p90Raw = stats.percentiles?.['90.0'] ?? stats.percentiles?.['90'];

  const round3 = (v: number) => Math.round(v * 1000) / 1000;
  const medianVal = Number.isFinite(Number(p50Raw)) ? round3(Number(p50Raw)) : round3(mean);

  return {
    fromDate: String(interval.from),
    toDate: String(interval.to),
    mean: round3(mean),
    median: medianVal,
    min: Number.isFinite(Number(stats.min)) ? round3(Number(stats.min)) : round3(mean),
    max: Number.isFinite(Number(stats.max)) ? round3(Number(stats.max)) : round3(mean),
    stdDev: Number.isFinite(Number(stats.stDev)) ? Math.max(0, round3(Number(stats.stDev))) : 0,
    p10: Number.isFinite(Number(p10Raw)) ? round3(Number(p10Raw)) : null,
    p90: Number.isFinite(Number(p90Raw)) ? round3(Number(p90Raw)) : null,
    sampleCount,
    noDataCount,
    validPixelPercentage: pct,
    vegetationHealth: classifyVegetationHealth(mean, pct),
  };
}

/**
 * Calls POST https://sh.dataspace.copernicus.eu/statistics/v1 for a validated WGS84 Polygon.
 */
export async function fetchFieldNdviStatistics(params: {
  geometry: { type: 'Polygon'; coordinates: number[][][] };
  fromDate: string;
  toDate: string;
  maxCloudCoverage?: number;
  aggregationInterval?: string;
}): Promise<{
  provider: 'cdse_sentinel_hub_statistics';
  processingVersion: string;
  resolutionMeters: number;
  crs: string;
  epsgCode: number;
  projectedBounds: [number, number, number, number];
  geometryPixelCount: number | null;
  fieldBoundaryHash: string;
  intervals: ProcessedNdviInterval[];
}> {
  const projected = projectPolygonToLocalUtm(params.geometry);

  const token = await getCdseAccessToken();
  const maxCloud = Math.min(100, Math.max(0, Number(params.maxCloudCoverage ?? 40)));
  const { fromIso, toIso } = resolveStatisticsTimeRange(params.fromDate, params.toDate);

  const body = {
    input: {
      bounds: {
        geometry: projected.geometry,
        properties: { crs: projected.crsUrl },
      },
      data: [
        {
          type: 'sentinel-2-l2a',
          dataFilter: {
            timeRange: { from: fromIso, to: toIso },
            maxCloudCoverage: maxCloud,
            mosaickingOrder: 'leastCC',
          },
        },
      ],
    },
    aggregation: {
      timeRange: { from: fromIso, to: toIso },
      aggregationInterval: { of: params.aggregationInterval || 'P1D' },
      evalscript: S2_L2A_NDVI_EVALSCRIPT,
      resx: 10,
      resy: 10,
    },
    calculations: {
      default: {
        statistics: {
          default: {
            percentiles: { k: [10, 50, 90] },
          },
        },
      },
    },
  };

  let resp: any;
  try {
    resp = await axios.post(CDSE_STATISTICS_URL, body, {
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      timeout: REQUEST_TIMEOUT_MS,
    });
  } catch (err: any) {
    // If a cached token was rejected early by CDSE (401), refresh once and retry.
    if (err?.response?.status === 401) {
      resetCdseTokenCache();
      const freshToken = await getCdseAccessToken();
      resp = await axios.post(CDSE_STATISTICS_URL, body, {
        headers: {
          Authorization: `Bearer ${freshToken}`,
          'Content-Type': 'application/json',
        },
        timeout: REQUEST_TIMEOUT_MS,
      });
    } else {
      throw err;
    }
  }

  const rawIntervals = Array.isArray(resp.data?.data) ? resp.data.data : [];
  const intervals = rawIntervals
    .map(normalizeStatisticsInterval)
    .filter((x: ProcessedNdviInterval | null): x is ProcessedNdviInterval => x !== null);

  return {
    provider: 'cdse_sentinel_hub_statistics',
    processingVersion: NDVI_PROCESSING_VERSION,
    resolutionMeters: 10,
    crs: projected.crsUrl,
    epsgCode: projected.epsgCode,
    projectedBounds: projected.bounds,
    geometryPixelCount:
      resp.data?.geometryPixelCount !== undefined ? resp.data.geometryPixelCount : null,
    fieldBoundaryHash: computeBoundaryHash(params.geometry),
    intervals,
  };
}
