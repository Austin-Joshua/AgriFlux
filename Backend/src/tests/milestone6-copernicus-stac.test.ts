/**
 * Automated Test Suite: Copernicus STAC Integration & GeoJSON Field Validation (Suite 21)
 */
import assert from 'assert';
import axios from 'axios';
import {
  areCdseAssetCredentialsConfigured,
  CopernicusStacService,
  getCopernicusStacUrl,
  normalizeStacFeature,
} from '../services/copernicus-stac.service';
import { validateGeoJsonPolygon } from '../controllers/farm.controller';
import { searchCopernicusScenes } from '../controllers/environmental-data.controller';
import * as iotDomain from '../services/iot-domain.service';
import SatelliteObservation from '../../../Database/Models/SatelliteObservation';

export async function runMilestone6CopernicusStacTests(): Promise<
  { name: string; passed: boolean; error?: string }[]
> {
  const results: { name: string; passed: boolean; error?: string }[] = [];

  const mockRes = () => {
    const res: any = {
      statusCode: 200,
      payload: null,
      status(c: number) {
        this.statusCode = c;
        return this;
      },
      json(d: any) {
        this.payload = d;
        return this;
      },
    };
    return res;
  };

  // 1. GeoJSON Polygon validator rejects point, open ring, out-of-bounds
  try {
    assert.strictEqual(
      validateGeoJsonPolygon({ type: 'Point', coordinates: [79.1, 10.7] }).valid,
      false
    );
    assert.strictEqual(
      validateGeoJsonPolygon({
        type: 'Polygon',
        coordinates: [
          [
            [79.1, 10.7],
            [79.2, 10.7],
            [79.2, 10.8],
            [79.1, 10.8],
          ],
        ],
      }).valid,
      false
    );
    assert.strictEqual(
      validateGeoJsonPolygon({
        type: 'Polygon',
        coordinates: [
          [
            [79.1, 10.7],
            [79.2, 10.7],
            [79.2, 10.8],
            [79.1, 10.8],
            [79.1, 10.7],
          ],
        ],
      }).valid,
      true
    );
    results.push({
      name: 'GeoJSON Validation: Accepts closed Polygon, rejects Point and open rings',
      passed: true,
    });
  } catch (err: any) {
    results.push({
      name: 'GeoJSON Validation: Accepts closed Polygon, rejects Point and open rings',
      passed: false,
      error: err.message,
    });
  }

  // 2. STAC URL normalization & scene normalization (Sentinel-2C + T44PKT + s3:// assets)
  try {
    const origUrl = process.env.COPERNICUS_STAC_URL;
    process.env.COPERNICUS_STAC_URL = 'https://stac.opensearch.dataspace.copernicus.eu/v1///';
    assert.strictEqual(
      getCopernicusStacUrl(),
      'https://stac.opensearch.dataspace.copernicus.eu/v1'
    );
    if (origUrl === undefined) delete process.env.COPERNICUS_STAC_URL;
    else process.env.COPERNICUS_STAC_URL = origUrl;

    const scene = normalizeStacFeature({
      id: 'S2C_MSIL2A_20261130T050151_N0513_R119_T44PKT_20261130T094503',
      collection: 'sentinel-2-l2a',
      properties: {
        datetime: '2026-11-30T05:01:51.025000Z',
        platform: 'sentinel-2c',
        'eo:cloud_cover': 19.8,
      },
      assets: {
        B04_10m: { href: 's3://eodata/b04.jp2', type: 'image/jp2' },
        B08_10m: { href: 's3://eodata/b08.jp2', type: 'image/jp2' },
        SCL_20m: { href: 's3://eodata/scl.jp2', type: 'image/jp2' },
      },
    });
    assert.strictEqual(scene.satellite, 'Sentinel-2C');
    assert.strictEqual(scene.tileId, 'T44PKT');
    assert.strictEqual(scene.cloudCoveragePercentage, 19.8);
    assert.strictEqual(scene.assetDownloadAuthRequired, true);
    assert.strictEqual(scene.assets.red_b04_10m?.protocol, 's3');
    results.push({
      name: 'STAC Normalization: Parses Sentinel-2C, MGRS tileId, and S3 asset auth flag',
      passed: true,
    });
  } catch (err: any) {
    results.push({
      name: 'STAC Normalization: Parses Sentinel-2C, MGRS tileId, and S3 asset auth flag',
      passed: false,
      error: err.message,
    });
  }

  // 3. Search caching & honest CDSE credential status
  const origPost = axios.post;
  try {
    let calls = 0;
    (axios as any).post = async () => {
      calls++;
      return {
        status: 200,
        data: {
          features: [
            {
              id: 'S2A_MSIL2A_20261115T050151_N0513_R119_T44NPM_20261115T094503',
              collection: 'sentinel-2-l2a',
              properties: {
                datetime: '2026-11-15T05:01:51Z',
                platform: 'sentinel-2a',
                'eo:cloud_cover': 5.2,
              },
              assets: { B04_10m: { href: 's3://eodata/r.jp2', type: 'image/jp2' } },
            },
          ],
          links: [],
        },
      };
    };
    const geom = {
      type: 'Polygon' as const,
      coordinates: [
        [
          [79.1, 10.7],
          [79.12, 10.7],
          [79.12, 10.72],
          [79.1, 10.72],
          [79.1, 10.7],
        ],
      ],
    };
    const r1 = await CopernicusStacService.searchSentinel2Scenes({
      geometry: geom,
      startDate: '2026-10-01',
      endDate: '2026-12-01',
      maxCloudCover: 20,
      limit: 5,
    });
    const r2 = await CopernicusStacService.searchSentinel2Scenes({
      geometry: geom,
      startDate: '2026-10-01',
      endDate: '2026-12-01',
      maxCloudCover: 20,
      limit: 5,
    });
    assert.strictEqual(calls, 1);
    assert.strictEqual(r1.cached, false);
    assert.strictEqual(r2.cached, true);
    assert.strictEqual(r1.cdseCredentialsConfigured, areCdseAssetCredentialsConfigured());
    results.push({
      name: 'STAC Search: Caches repeated queries and reports honest CDSE auth status',
      passed: true,
    });
  } catch (err: any) {
    results.push({
      name: 'STAC Search: Caches repeated queries and reports honest CDSE auth status',
      passed: false,
      error: err.message,
    });
  } finally {
    axios.post = origPost;
  }

  // 4. Cross-farmer fieldId blocked (403) & SatelliteObservation schema supports Sentinel-2C + dedup index
  const origAccess = iotDomain.canUserAccessField;
  try {
    (iotDomain as any).canUserAccessField = async () => false;
    const req: any = {
      user: { id: 'farmer-b', role: 'farmer' },
      body: { fieldId: 'field-a', startDate: '2026-10-01', endDate: '2026-12-01' },
    };
    const res = mockRes();
    await searchCopernicusScenes(req, res);
    assert.strictEqual(res.statusCode, 403);

    const indexes = SatelliteObservation.schema.indexes();
    assert.ok(
      indexes.some(([fields]: any) => fields.fieldId === 1 && fields.productIdentifier === 1)
    );
    results.push({
      name: 'Satellite Security: Blocks cross-farmer fieldId (403) and enforces fieldId+product dedup index',
      passed: true,
    });
  } catch (err: any) {
    results.push({
      name: 'Satellite Security: Blocks cross-farmer fieldId (403) and enforces fieldId+product dedup index',
      passed: false,
      error: err.message,
    });
  } finally {
    (iotDomain as any).canUserAccessField = origAccess;
  }

  return results;
}
