/**
 * AgriFlux Automated Test Suite: Sentinel-2 L2A Satellite Processing & NDVI
 * Verifies:
 * 1. Pixel-level NDVI calculation: (B08 - B04) / (B08 + B04)
 * 2. Surface reflectance scaling (0-10000 DN to 0.0-1.0)
 * 3. Zero denominator and invalid pixel edge cases
 * 4. Scene Classification (SCL) cloud filtering
 * 5. Spatial summary statistics (mean, median, min, max, stdDev)
 * 6. Agronomic vegetation vigor classification
 * 7. Honest empty state reporting when Copernicus raster is pending
 */
import assert from 'assert';
import mongoose from 'mongoose';
import {
  SatelliteProcessingService,
  Sentinel2BandSample,
} from '../services/satellite-processing.service';
import { getSatelliteNDVI } from '../controllers/environmental-data.controller';
import environmentalRoutes from '../routes/environmental-data.routes';
import { env } from '../config/env';

export async function runSatelliteProcessingTests(): Promise<
  { name: string; passed: boolean; error?: string }[]
> {
  const results: { name: string; passed: boolean; error?: string }[] = [];

  // Test 1: Pixel-level NDVI calculation with 0-10000 DN scaling
  try {
    // Dense healthy paddy canopy: Red reflectance ~0.05 (500 DN), NIR reflectance ~0.45 (4500 DN)
    // Expected NDVI = (0.45 - 0.05) / (0.45 + 0.05) = 0.40 / 0.50 = 0.80
    const pixel = SatelliteProcessingService.calculatePixelNDVI(500, 4500);

    assert.strictEqual(pixel.isValid, true);
    assert.strictEqual(pixel.ndvi, 0.8);
    results.push({
      name: 'Satellite Processing: Correct NDVI calculation with DN scaling (0.80)',
      passed: true,
    });
  } catch (err: any) {
    results.push({
      name: 'Satellite Processing: Correct NDVI calculation with DN scaling (0.80)',
      passed: false,
      error: err.message,
    });
  }

  // Test 2: Edge cases: zero denominator and unphysical reflectance
  try {
    const zeroDenom = SatelliteProcessingService.calculatePixelNDVI(0, 0);
    assert.strictEqual(zeroDenom.isValid, true);
    assert.strictEqual(zeroDenom.ndvi, 0.0, 'Zero reflectance should yield 0.0 without crash');

    const negativeReflectance = SatelliteProcessingService.calculatePixelNDVI(-100, 2000);
    assert.strictEqual(negativeReflectance.isValid, false, 'Negative reflectance must be rejected');

    const nanVal = SatelliteProcessingService.calculatePixelNDVI(NaN, 2000);
    assert.strictEqual(nanVal.isValid, false, 'NaN pixel must be rejected');

    results.push({
      name: 'Satellite Processing: Handles zero denominators and invalid pixels safely',
      passed: true,
    });
  } catch (err: any) {
    results.push({
      name: 'Satellite Processing: Handles zero denominators and invalid pixels safely',
      passed: false,
      error: err.message,
    });
  }

  // Test 3: Matrix aggregation with SCL cloud filtering
  try {
    const sampleMatrix: Sentinel2BandSample[] = [
      { pixelIndex: 1, b04_red: 600, b08_nir: 4200 }, // Healthy crop: ~0.75
      { pixelIndex: 2, b04_red: 800, b08_nir: 3800 }, // Healthy crop: ~0.65
      { pixelIndex: 3, b04_red: 1200, b08_nir: 2400 }, // Moderate crop: ~0.33
      { pixelIndex: 4, b04_red: 2500, b08_nir: 2500 }, // Bare soil: 0.0
      { pixelIndex: 5, b04_red: 5000, b08_nir: 5000, scl_classification: 9 }, // Cloud pixel (SCL=9) -> must be filtered
    ];

    const stats = SatelliteProcessingService.processBandMatrix(sampleMatrix);

    assert.ok(stats.mean > 0.4, 'Mean NDVI should reflect vegetated field');
    assert.strictEqual(stats.validPixelPercentage, 80, '4 out of 5 pixels should be valid');
    assert.strictEqual(stats.cloudCoveragePercentage, 20, '1 out of 5 pixels is cloud (20%)');
    assert.ok(stats.min <= stats.median && stats.median <= stats.max);
    assert.strictEqual(stats.vegetationHealth, 'moderate_vigor');

    results.push({
      name: 'Satellite Processing: Filters cloud mask (SCL) and aggregates spatial statistics',
      passed: true,
    });
  } catch (err: any) {
    results.push({
      name: 'Satellite Processing: Filters cloud mask (SCL) and aggregates spatial statistics',
      passed: false,
      error: err.message,
    });
  }

  // Test 4: Ingestion and retrieval of synthetic Sentinel-2 L2A summary
  try {
    const observation = await SatelliteProcessingService.ingestObservation({
      productIdentifier: 'S2A_MSIL2A_20261014T050721_N0500_R019_T44NPM_TEST_FIXTURE',
      acquisitionDate: '2026-10-14T05:07:21Z',
      satellite: 'Sentinel-2A',
      regionName: 'Thanjavur Pilot Basin',
      tileId: 'T44NPM',
      samples: [
        { pixelIndex: 1, b04_red: 400, b08_nir: 4800 }, // High vigor (~0.85)
        { pixelIndex: 2, b04_red: 500, b08_nir: 4500 }, // High vigor (~0.80)
        { pixelIndex: 3, b04_red: 600, b08_nir: 4200 }, // High vigor (~0.75)
      ],
      reportedCloudCoveragePercentage: 2.5,
    });

    assert.strictEqual(observation.vegetationHealth, 'high_vigor');
    assert.ok(observation.ndvi.mean >= 0.7);
    assert.strictEqual(observation.tileId, 'T44NPM');
    assert.strictEqual(observation.status, 'observed');

    results.push({
      name: 'Satellite Processing: Successfully ingests L2A observation with high-vigor classification',
      passed: true,
    });
  } catch (err: any) {
    results.push({
      name: 'Satellite Processing: Successfully ingests L2A observation with high-vigor classification',
      passed: false,
      error: err.message,
    });
  }

  // Test 5: Honest empty state for unobserved date ranges
  try {
    const unobserved: any = await SatelliteProcessingService.queryObservations({
      startDate: '2020-01-01',
      endDate: '2020-01-02',
    });

    assert.strictEqual(unobserved.isDataAvailable, false);
    assert.ok(
      unobserved.message && unobserved.message.includes('No Copernicus Sentinel-2 Level-2A raster')
    );
    assert.ok(Array.isArray(unobserved.requiredBands) && unobserved.requiredBands.length >= 2);
    results.push({
      name: 'Satellite Processing: Returns honest diagnostic empty state when data is pending',
      passed: true,
    });
  } catch (err: any) {
    results.push({
      name: 'Satellite Processing: Returns honest diagnostic empty state when data is pending',
      passed: false,
      error: err.message,
    });
  }

  // Test 6: Phase 1.3I — Route auth middleware, owner scoping, least-privilege DTO & safe prod errors
  try {
    // 6a. Route /satellite/ndvi must include auth middleware (stack length >= 2)
    const routeLayer: any = (environmentalRoutes as any).stack.find(
      (l: any) => l.route && l.route.path === '/satellite/ndvi' && l.route.methods.get
    );
    assert.ok(routeLayer, 'GET /satellite/ndvi route must exist');
    assert.ok(
      routeLayer.route.stack.length >= 2,
      'GET /satellite/ndvi must enforce auth middleware before controller'
    );

    const makeRes = () => {
      const res: any = { statusCode: 200, body: null };
      res.status = (c: number) => {
        res.statusCode = c;
        return res;
      };
      res.json = (b: any) => {
        res.body = b;
        return res;
      };
      return res;
    };

    // 6b. Unauthenticated request returns 401
    const unauthRes = makeRes();
    await getSatelliteNDVI({ query: {} } as any, unauthRes);
    assert.strictEqual(unauthRes.statusCode, 401);

    // 6c. Invalid fieldId returns 400
    const invalidFieldRes = makeRes();
    await getSatelliteNDVI(
      {
        user: { id: String(new mongoose.Types.ObjectId()), role: 'farmer' },
        query: { fieldId: 'not-an-oid' },
      } as any,
      invalidFieldRes
    );
    assert.strictEqual(invalidFieldRes.statusCode, 400);

    // 6d. Agronomist without explicit fieldId fails closed (403)
    const agroRes = makeRes();
    await getSatelliteNDVI(
      { user: { id: String(new mongoose.Types.ObjectId()), role: 'agronomist' }, query: {} } as any,
      agroRes
    );
    assert.strictEqual(agroRes.statusCode, 403);

    // 6e. DTO strips private ownerId, __v, fieldBoundaryHash, and coordinates
    const dto = SatelliteProcessingService.serializeObservation({
      _id: 'obs1',
      ownerId: 'private-owner',
      fieldId: 'private-field',
      __v: 0,
      fieldBoundaryHash: 'secret-hash',
      coordinates: [13.1, 79.9],
      regionName: 'Thiruvallur, Tamil Nadu',
      tileId: 'T44PLV',
      ndvi: { mean: 0.113 },
    });
    assert.strictEqual((dto as any).ownerId, undefined);
    assert.strictEqual((dto as any).fieldId, undefined);
    assert.strictEqual((dto as any).__v, undefined);
    assert.strictEqual((dto as any).fieldBoundaryHash, undefined);
    assert.strictEqual((dto as any).coordinates, undefined);
    assert.strictEqual(dto.regionName, 'Thiruvallur, Tamil Nadu');

    // 6f. Production 500 error does not expose internal error.message
    const origEnv = env.NODE_ENV;
    const origQuery = SatelliteProcessingService.queryObservations;
    try {
      (env as any).NODE_ENV = 'production';
      (SatelliteProcessingService as any).queryObservations = async () => {
        throw new Error('sensitive internal stack detail');
      };
      const errRes = makeRes();
      await getSatelliteNDVI(
        { user: { id: String(new mongoose.Types.ObjectId()), role: 'farmer' }, query: {} } as any,
        errRes
      );
      assert.strictEqual(errRes.statusCode, 500);
      assert.strictEqual(errRes.body.error, undefined);
    } finally {
      (env as any).NODE_ENV = origEnv;
      SatelliteProcessingService.queryObservations = origQuery;
    }

    results.push({
      name: 'Satellite Privacy (1.3I): Auth middleware, role scoping, least-privilege DTO & safe prod errors',
      passed: true,
    });
  } catch (err: any) {
    results.push({
      name: 'Satellite Privacy (1.3I): Auth middleware, role scoping, least-privilege DTO & safe prod errors',
      passed: false,
      error: err.message,
    });
  }

  return results;
}
