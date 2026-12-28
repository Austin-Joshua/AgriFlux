/**
 * Automated Test Suite: Sprint D Phase C — CDSE OAuth2 & Sentinel Hub Statistical API (Suite 23)
 */
import assert from 'assert';
import { getOwnerAdminEmail } from '../config/env';
import axios from 'axios';
import {
  CDSE_STATISTICS_URL,
  CDSE_TOKEN_URL,
  classifyVegetationHealth,
  computeBoundaryHash,
  fetchFieldNdviStatistics,
  getCdseAccessToken,
  NDVI_PROCESSING_VERSION,
  normalizeStatisticsInterval,
  projectPolygonToLocalUtm,
  resetCdseTokenCache,
  resolveStatisticsTimeRange,
  S2_L2A_NDVI_EVALSCRIPT,
} from '../services/cdse-statistics.service';
import SatelliteObservation from '../../../Database/Models/SatelliteObservation';
import { getSatelliteNDVI } from '../controllers/environmental-data.controller';
import { SatelliteProcessingService } from '../services/satellite-processing.service';

export async function runMilestone8CdseStatisticsTests(): Promise<
  { name: string; passed: boolean; error?: string }[]
> {
  const results: { name: string; passed: boolean; error?: string }[] = [];
  const origPost = axios.post;
  const origId = process.env.CDSE_CLIENT_ID;
  const origSecret = process.env.CDSE_CLIENT_SECRET;

  const restore = () => {
    axios.post = origPost;
    resetCdseTokenCache();
    if (origId === undefined) delete process.env.CDSE_CLIENT_ID;
    else process.env.CDSE_CLIENT_ID = origId;
    if (origSecret === undefined) delete process.env.CDSE_CLIENT_SECRET;
    else process.env.CDSE_CLIENT_SECRET = origSecret;
  };

  // 1. Missing OAuth credentials fails cleanly with 503
  try {
    resetCdseTokenCache();
    delete process.env.CDSE_CLIENT_ID;
    delete process.env.CDSE_CLIENT_SECRET;
    let err: any = null;
    try {
      await getCdseAccessToken();
    } catch (e) {
      err = e;
    }
    assert.ok(err);
    assert.strictEqual(err.statusCode, 503);
    results.push({
      name: 'CDSE OAuth: Fails cleanly (503) when credentials are missing',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'CDSE OAuth: Fails cleanly (503) when credentials are missing',
      passed: false,
      error: e.message,
    });
  } finally {
    restore();
  }

  // 2. Single-flight concurrent OAuth token caching & expiry refresh
  try {
    resetCdseTokenCache();
    process.env.CDSE_CLIENT_ID = 'test-client';
    process.env.CDSE_CLIENT_SECRET = 'test-secret';
    let tokenCalls = 0;
    (axios as any).post = async (url: string) => {
      assert.strictEqual(url, CDSE_TOKEN_URL);
      tokenCalls++;
      await new Promise((r) => setTimeout(r, 20));
      return { status: 200, data: { access_token: `tok-${tokenCalls}`, expires_in: 600 } };
    };

    const [t1, t2, t3] = await Promise.all([
      getCdseAccessToken(),
      getCdseAccessToken(),
      getCdseAccessToken(),
    ]);
    assert.strictEqual(
      tokenCalls,
      1,
      'Concurrent calls must share one single-flight token request'
    );
    assert.strictEqual(t1, 'tok-1');
    assert.strictEqual(t2, 'tok-1');
    assert.strictEqual(t3, 'tok-1');

    // Simulate near-expiry -> must renew
    const renewed = await getCdseAccessToken(Date.now() + 580_000);
    assert.strictEqual(tokenCalls, 2);
    assert.strictEqual(renewed, 'tok-2');
    results.push({
      name: 'CDSE OAuth: Single-flight token caching and proactive expiry renewal',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'CDSE OAuth: Single-flight token caching and proactive expiry renewal',
      passed: false,
      error: e.message,
    });
  } finally {
    restore();
  }

  // 3. Invalid client credentials mapped to 401 without exposing secret
  try {
    resetCdseTokenCache();
    process.env.CDSE_CLIENT_ID = 'bad-id';
    process.env.CDSE_CLIENT_SECRET = 'super-secret-do-not-leak';
    (axios as any).post = async () => {
      const e: any = new Error('401');
      e.response = { status: 401 };
      throw e;
    };
    let caught: any = null;
    try {
      await getCdseAccessToken();
    } catch (e) {
      caught = e;
    }
    assert.ok(caught);
    assert.strictEqual(caught.statusCode, 401);
    assert.ok(!String(caught.message).includes('super-secret-do-not-leak'));
    results.push({
      name: 'CDSE OAuth: Maps invalid credentials to 401 without secret leak',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'CDSE OAuth: Maps invalid credentials to 401 without secret leak',
      passed: false,
      error: e.message,
    });
  } finally {
    restore();
  }

  // 4. Evalscript invariants (preserves SCL=6 water for paddy, masks clouds/shadows/cirrus, zero denom guard)
  try {
    assert.ok(S2_L2A_NDVI_EVALSCRIPT.includes('dataMask'));
    assert.ok(S2_L2A_NDVI_EVALSCRIPT.includes('s.SCL === 3'));
    assert.ok(S2_L2A_NDVI_EVALSCRIPT.includes('s.SCL === 8'));
    assert.ok(S2_L2A_NDVI_EVALSCRIPT.includes('s.SCL === 9'));
    assert.ok(S2_L2A_NDVI_EVALSCRIPT.includes('s.SCL === 10'));
    assert.ok(
      !S2_L2A_NDVI_EVALSCRIPT.includes('s.SCL === 6'),
      'Must NOT mask SCL=6 water for flooded paddy'
    );
    assert.ok(S2_L2A_NDVI_EVALSCRIPT.includes('denom > 0.0001'));
    results.push({
      name: 'NDVI Evalscript: Masks clouds/shadows, preserves SCL=6 paddy water, guards zero denom',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'NDVI Evalscript: Masks clouds/shadows, preserves SCL=6 paddy water, guards zero denom',
      passed: false,
      error: e.message,
    });
  }

  // 5. Statistics normalization & official /statistics/v1 endpoint verification (projected UTM CRS + 10m res)
  try {
    resetCdseTokenCache();
    process.env.CDSE_CLIENT_ID = 'test-client';
    process.env.CDSE_CLIENT_SECRET = 'test-secret';
    let statsUrlCalled = '';
    let capturedBody: any = null;
    (axios as any).post = async (url: string, body: any) => {
      if (url === CDSE_TOKEN_URL) {
        return { status: 200, data: { access_token: 'tok-stat', expires_in: 600 } };
      }
      statsUrlCalled = url;
      capturedBody = body;
      return {
        status: 200,
        data: {
          geometryPixelCount: 120,
          data: [
            {
              interval: { from: '2026-11-30T00:00:00Z', to: '2026-12-01T00:00:00Z' },
              outputs: {
                ndvi: {
                  bands: {
                    B0: {
                      stats: {
                        min: 0.21,
                        max: 0.78,
                        mean: 0.6234,
                        stDev: 0.0912,
                        sampleCount: 100,
                        noDataCount: 10,
                        percentiles: { '10.0': 0.48, '50.0': 0.64, '90.0': 0.74 },
                      },
                    },
                  },
                },
              },
            },
          ],
        },
      };
    };

    const poly = {
      type: 'Polygon' as const,
      coordinates: [
        [
          [79.1, 10.78],
          [79.11, 10.78],
          [79.11, 10.79],
          [79.1, 10.79],
          [79.1, 10.78],
        ],
      ],
    };
    const origSnapshot = JSON.stringify(poly);
    const out = await fetchFieldNdviStatistics({
      geometry: poly,
      fromDate: '2026-11-29',
      toDate: '2026-12-01',
      maxCloudCoverage: 30,
    });
    assert.strictEqual(statsUrlCalled, CDSE_STATISTICS_URL);
    assert.strictEqual(
      capturedBody?.input?.bounds?.properties?.crs,
      'http://www.opengis.net/def/crs/EPSG/0/32644'
    );
    assert.strictEqual(capturedBody?.aggregation?.resx, 10);
    assert.strictEqual(capturedBody?.aggregation?.resy, 10);
    assert.deepStrictEqual(capturedBody?.aggregation?.aggregationInterval, { of: 'P1D' });
    assert.strictEqual(capturedBody?.aggregation?.timeRange?.from, '2026-11-29T00:00:00Z');
    assert.strictEqual(capturedBody?.aggregation?.timeRange?.to, '2026-12-02T00:00:00Z');
    assert.strictEqual(
      capturedBody?.input?.data?.[0]?.dataFilter?.timeRange?.from,
      '2026-11-29T00:00:00Z'
    );
    assert.strictEqual(
      capturedBody?.input?.data?.[0]?.dataFilter?.timeRange?.to,
      '2026-12-02T00:00:00Z'
    );
    assert.ok(capturedBody.input.bounds.geometry.coordinates[0][0][0] > 100_000);
    assert.strictEqual(JSON.stringify(poly), origSnapshot, 'Input WGS84 geometry must not mutate');
    assert.strictEqual(out.epsgCode, 32644);
    assert.strictEqual(out.crs, 'http://www.opengis.net/def/crs/EPSG/0/32644');
    assert.strictEqual(out.geometryPixelCount, 120);
    assert.strictEqual(out.processingVersion, NDVI_PROCESSING_VERSION);
    assert.strictEqual(out.fieldBoundaryHash, computeBoundaryHash(poly));
    assert.strictEqual(out.intervals.length, 1);
    assert.strictEqual(out.intervals[0].mean, 0.623);
    assert.strictEqual(out.intervals[0].median, 0.64);
    assert.strictEqual(out.intervals[0].p10, 0.48);
    assert.strictEqual(out.intervals[0].p90, 0.74);
    assert.strictEqual(out.intervals[0].validPixelPercentage, 90);
    assert.strictEqual(out.intervals[0].vegetationHealth, classifyVegetationHealth(0.623, 90));
    assert.strictEqual(normalizeStatisticsInterval({}), null);
    results.push({
      name: 'Statistical API: Projects to UTM EPSG:32644 with 10m res and normalizes percentiles',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'Statistical API: Projects to UTM EPSG:32644 with 10m res and normalizes percentiles',
      passed: false,
      error: e.message,
    });
  } finally {
    restore();
  }

  // 6. UTM projection: Thiruvallur test polygon -> EPSG:32644, valid closed metres polygon, immutable input
  try {
    const thiruvallurPoly = {
      type: 'Polygon' as const,
      coordinates: [
        [
          [79.90843, 13.14286],
          [79.90935, 13.14286],
          [79.90935, 13.14466],
          [79.90843, 13.14466],
          [79.90843, 13.14286],
        ],
      ],
    };
    const before = JSON.stringify(thiruvallurPoly);
    const proj = projectPolygonToLocalUtm(thiruvallurPoly);
    assert.strictEqual(JSON.stringify(thiruvallurPoly), before);
    assert.strictEqual(proj.zone, 44);
    assert.strictEqual(proj.epsgCode, 32644);
    assert.strictEqual(proj.crsUrl, 'http://www.opengis.net/def/crs/EPSG/0/32644');
    const ring = proj.geometry.coordinates[0];
    assert.strictEqual(ring.length, 5);
    assert.deepStrictEqual(ring[0], ring[ring.length - 1], 'Projected ring must remain closed');
    const widthM = proj.bounds[2] - proj.bounds[0];
    const heightM = proj.bounds[3] - proj.bounds[1];
    assert.ok(widthM > 90 && widthM < 110, `Expected ~100m width, got ${widthM}`);
    assert.ok(heightM > 190 && heightM < 210, `Expected ~200m height, got ${heightM}`);
    assert.ok(proj.bounds[0] > 380_000 && proj.bounds[0] < 385_000);
    assert.ok(proj.bounds[1] > 1_450_000 && proj.bounds[1] < 1_456_000);
    results.push({
      name: 'UTM projection: Thiruvallur selects EPSG:32644 in metres (~100m x ~200m) without mutating input',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'UTM projection: Thiruvallur selects EPSG:32644 in metres (~100m x ~200m) without mutating input',
      passed: false,
      error: e.message,
    });
  }

  // 7. UTM projection: Other global locations select correct UTM zone & hemisphere
  try {
    const mkBox = (lon: number, lat: number) => ({
      type: 'Polygon' as const,
      coordinates: [
        [
          [lon, lat],
          [lon + 0.01, lat],
          [lon + 0.01, lat + 0.01],
          [lon, lat + 0.01],
          [lon, lat],
        ],
      ],
    });
    assert.strictEqual(projectPolygonToLocalUtm(mkBox(-0.12, 51.5)).epsgCode, 32630); // London
    assert.strictEqual(projectPolygonToLocalUtm(mkBox(-74.0, 40.7)).epsgCode, 32618); // New York
    assert.strictEqual(projectPolygonToLocalUtm(mkBox(151.2, -33.87)).epsgCode, 32756); // Sydney (South)
    results.push({
      name: 'UTM projection: Global locations select accurate northern/southern EPSG UTM codes',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'UTM projection: Global locations select accurate northern/southern EPSG UTM codes',
      passed: false,
      error: e.message,
    });
  }

  // 8. UTM projection: Rejects polar, multi-zone-spanning, equator-crossing & invalid polygons safely
  try {
    const expect400 = (poly: any, label: string) => {
      let caught: any = null;
      try {
        projectPolygonToLocalUtm(poly);
      } catch (e) {
        caught = e;
      }
      assert.ok(caught, `Expected error for ${label}`);
      assert.strictEqual(caught.statusCode, 400, `Expected 400 for ${label}`);
    };
    expect400(
      {
        type: 'Polygon',
        coordinates: [
          [
            [10, 85],
            [11, 85],
            [11, 86],
            [10, 86],
            [10, 85],
          ],
        ],
      },
      'polar latitude > 84'
    );
    expect400(
      {
        type: 'Polygon',
        coordinates: [
          [
            [77.9, 13.0],
            [78.1, 13.0],
            [78.1, 13.1],
            [77.9, 13.1],
            [77.9, 13.0],
          ],
        ],
      },
      'multi-zone spanning polygon'
    );
    expect400(
      {
        type: 'Polygon',
        coordinates: [
          [
            [79.0, -0.01],
            [79.01, -0.01],
            [79.01, 0.01],
            [79.0, 0.01],
            [79.0, -0.01],
          ],
        ],
      },
      'equator-crossing polygon'
    );
    expect400({ type: 'Point', coordinates: [79.9, 13.1] }, 'non-polygon geometry');
    results.push({
      name: 'UTM projection: Rejects polar, multi-zone, equator-crossing, and invalid polygons with 400',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'UTM projection: Rejects polar, multi-zone, equator-crossing, and invalid polygons with 400',
      passed: false,
      error: e.message,
    });
  }

  // 9. Time-range UTC boundaries: single day, multi-day, month, year, leap year, DST, explicit datetime & invalid dates
  try {
    const DAY_MS = 86_400_000;

    // Single inclusive date -> exactly one full UTC day
    const single = resolveStatisticsTimeRange('2026-11-20', '2026-11-20');
    assert.strictEqual(single.fromIso, '2026-11-20T00:00:00Z');
    assert.strictEqual(single.toIso, '2026-11-21T00:00:00Z');
    assert.strictEqual(Date.parse(single.toIso) - Date.parse(single.fromIso), DAY_MS);

    // Multiple inclusive dates -> three complete daily intervals
    const multi = resolveStatisticsTimeRange('2026-11-20', '2026-11-22');
    assert.strictEqual(multi.fromIso, '2026-11-20T00:00:00Z');
    assert.strictEqual(multi.toIso, '2026-11-23T00:00:00Z');
    assert.strictEqual(Date.parse(multi.toIso) - Date.parse(multi.fromIso), 3 * DAY_MS);

    // Month boundary
    const monthEnd = resolveStatisticsTimeRange('2026-11-30', '2026-11-30');
    assert.strictEqual(monthEnd.toIso, '2026-12-01T00:00:00Z');

    // Year boundary
    const yearEnd = resolveStatisticsTimeRange('2026-12-31', '2026-12-31');
    assert.strictEqual(yearEnd.toIso, '2027-01-01T00:00:00Z');

    // Leap-year and non-leap-year boundaries
    assert.strictEqual(
      resolveStatisticsTimeRange('2024-02-28', '2024-02-28').toIso,
      '2024-02-29T00:00:00Z'
    );
    assert.strictEqual(
      resolveStatisticsTimeRange('2024-02-29', '2024-02-29').toIso,
      '2024-03-01T00:00:00Z'
    );
    assert.strictEqual(
      resolveStatisticsTimeRange('2026-02-28', '2026-02-28').toIso,
      '2026-03-01T00:00:00Z'
    );

    // Explicit datetime inputs preserved verbatim (no extra day added)
    const explicit = resolveStatisticsTimeRange('2026-11-20T00:00:00Z', '2026-11-21T00:00:00Z');
    assert.strictEqual(explicit.fromIso, '2026-11-20T00:00:00Z');
    assert.strictEqual(explicit.toIso, '2026-11-21T00:00:00Z');

    // DST transition dates remain strictly 24h UTC (no local timezone dependence)
    const dstSpring = resolveStatisticsTimeRange('2026-03-08', '2026-03-08');
    assert.strictEqual(Date.parse(dstSpring.toIso) - Date.parse(dstSpring.fromIso), DAY_MS);
    const dstFall = resolveStatisticsTimeRange('2026-11-01', '2026-11-01');
    assert.strictEqual(Date.parse(dstFall.toIso) - Date.parse(dstFall.fromIso), DAY_MS);

    // Invalid calendar date rejected with 400
    let badDateErr: any = null;
    try {
      resolveStatisticsTimeRange('2026-02-30', '2026-02-30');
    } catch (e) {
      badDateErr = e;
    }
    assert.ok(badDateErr);
    assert.strictEqual(badDateErr.statusCode, 400);

    results.push({
      name: 'Time range: Inclusive UTC date-only boundaries, month/year/leap/DST & explicit datetimes',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'Time range: Inclusive UTC date-only boundaries, month/year/leap/DST & explicit datetimes',
      passed: false,
      error: e.message,
    });
  }

  // 10. Metadata integrity: No static T44NPM / Thanjavur / 0% cloud defaults on schema, service, or API
  try {
    const schemaTileDefault = (SatelliteObservation.schema.path('tileId') as any)?.defaultValue;
    const schemaCloudDefault = (SatelliteObservation.schema.path('cloudCoveragePercentage') as any)
      ?.defaultValue;
    const schemaRegionDefault = (SatelliteObservation.schema.path('regionName') as any)
      ?.defaultValue;
    assert.strictEqual(schemaTileDefault, null, 'tileId schema default must be null');
    assert.strictEqual(
      schemaCloudDefault,
      null,
      'cloudCoveragePercentage schema default must be null (never 0)'
    );
    assert.strictEqual(
      schemaRegionDefault,
      undefined,
      'regionName must not have a static Thanjavur default'
    );

    const origQuery = SatelliteProcessingService.queryObservations;
    try {
      // Empty state must not leak static Thanjavur / T44NPM
      SatelliteProcessingService.queryObservations = async () =>
        origQuery.call(SatelliteProcessingService, {});
      const mockReq: any = {
        user: { id: 'admin-test', role: 'admin', email: getOwnerAdminEmail(), isDemo: false },
        query: {},
      };
      let statusCode = 0;
      let body: any = null;
      const mockRes: any = {
        status(c: number) {
          statusCode = c;
          return this;
        },
        json(payload: any) {
          body = payload;
          return this;
        },
      };

      // Mock returning an observation with Thiruvallur + T44PLV + 0.05% cloud
      SatelliteProcessingService.queryObservations = async () => ({
        source: 'copernicus_sentinel2_l2a',
        isDataAvailable: true,
        count: 1,
        data: [
          {
            regionName: 'Thiruvallur, Tamil Nadu',
            tileId: 'T44PLV',
            cloudCoveragePercentage: 0.05,
            ndvi: { mean: 0.113, median: 0.093, min: -0.038, max: 0.586, stdDev: 0.102 },
          },
        ] as any,
      });

      await getSatelliteNDVI(mockReq, mockRes);
      assert.strictEqual(statusCode, 200);
      assert.strictEqual(body?.metadata?.region, 'Thiruvallur, Tamil Nadu');
      assert.strictEqual(body?.metadata?.tileId, 'T44PLV');
      assert.strictEqual(body?.data?.[0]?.cloudCoveragePercentage, 0.05);
      assert.ok(!JSON.stringify(body?.metadata).includes('T44NPM'));
      assert.ok(!JSON.stringify(body?.metadata).includes('Thanjavur'));

      // Mock returning an observation with null tileId & null cloudCoveragePercentage
      SatelliteProcessingService.queryObservations = async () => ({
        source: 'copernicus_sentinel2_l2a',
        isDataAvailable: true,
        count: 1,
        data: [
          {
            regionName: 'Unknown Field',
            tileId: null,
            cloudCoveragePercentage: null,
            ndvi: { mean: 0.2, median: 0.2, min: 0.1, max: 0.3, stdDev: 0.05 },
          },
        ] as any,
      });
      await getSatelliteNDVI(mockReq, mockRes);
      assert.strictEqual(body?.metadata?.tileId, null);
      assert.strictEqual(body?.data?.[0]?.cloudCoveragePercentage, null);
    } finally {
      SatelliteProcessingService.queryObservations = origQuery;
    }

    results.push({
      name: 'Metadata integrity: No static T44NPM/Thanjavur/0% cloud defaults in schema or API',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'Metadata integrity: No static T44NPM/Thanjavur/0% cloud defaults in schema or API',
      passed: false,
      error: e.message,
    });
  }

  return results;
}
