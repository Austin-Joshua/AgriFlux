/**
 * Automated Test Suite: Sprint E — Farmer-Friendly Farm & Field Management (Suite 24)
 */
import assert from 'assert';
import fs from 'fs';
import path from 'path';
import {
  computeGeodesicAreaHectares,
  hasRingSelfIntersection,
  validateGeoJsonPolygon,
  validateIndiaStateDistrict,
} from '../controllers/farm.controller';
import { projectPolygonToLocalUtm } from '../services/cdse-statistics.service';

export async function runSprintEFarmManagementTests(): Promise<
  { name: string; passed: boolean; error?: string }[]
> {
  const results: { name: string; passed: boolean; error?: string }[] = [];

  // 1. India dataset coverage: 28 states + 8 union territories, no duplicate states/districts, all 38 TN districts
  try {
    const jsonPath = path.resolve(process.cwd(), '../Frontend/src/data/indiaLocations.json');
    const dataset = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
    const states = dataset.states;
    assert.ok(Array.isArray(states));
    const stateCount = states.filter((s: any) => s.type === 'state').length;
    const utCount = states.filter((s: any) => s.type === 'union_territory').length;
    assert.strictEqual(stateCount, 28, `Expected 28 states, got ${stateCount}`);
    assert.strictEqual(utCount, 8, `Expected 8 union territories, got ${utCount}`);
    const stateNames = new Set(states.map((s: any) => s.name));
    assert.strictEqual(stateNames.size, 36, 'All 36 state/UT names must be unique');

    for (const st of states) {
      assert.ok(Array.isArray(st.districts) && st.districts.length >= 1, `${st.name} empty`);
      const uniq = new Set(st.districts);
      assert.strictEqual(uniq.size, st.districts.length, `Duplicate district in ${st.name}`);
    }

    const tn = states.find((s: any) => s.name === 'Tamil Nadu');
    assert.ok(tn);
    assert.strictEqual(tn.districts.length, 38, `Expected 38 Tamil Nadu districts`);
    assert.ok(tn.districts.includes('Thanjavur'));
    assert.ok(tn.districts.includes('Tiruvallur'));
    results.push({
      name: 'India dataset: Covers all 28 states, 8 UTs, 38 Tamil Nadu districts with zero duplicates',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'India dataset: Covers all 28 states, 8 UTs, 38 Tamil Nadu districts with zero duplicates',
      passed: false,
      error: e.message,
    });
  }

  // 2. State/district cross-validation rejects invalid combinations
  try {
    assert.strictEqual(validateIndiaStateDistrict('Tamil Nadu', 'Thanjavur').valid, true);
    assert.strictEqual(validateIndiaStateDistrict('Kerala', 'Wayanad').valid, true);
    assert.strictEqual(validateIndiaStateDistrict('Delhi', 'New Delhi').valid, true);
    assert.strictEqual(validateIndiaStateDistrict('Tamil Nadu', 'Pune').valid, false);
    assert.strictEqual(validateIndiaStateDistrict('FakeState', 'Chennai').valid, false);
    assert.strictEqual(validateIndiaStateDistrict(undefined, 'Chennai').valid, false);
    assert.strictEqual(validateIndiaStateDistrict(undefined, undefined).valid, true);
    results.push({
      name: 'Location validation: Accepts valid pairs and rejects mismatched state/district combinations',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'Location validation: Accepts valid pairs and rejects mismatched state/district combinations',
      passed: false,
      error: e.message,
    });
  }

  // 3. Geodesic area calculation matches Thiruvallur QA polygon (~1.99 ha, never square degrees)
  try {
    const thiruvallur = {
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
    const areaHa = computeGeodesicAreaHectares(thiruvallur);
    assert.ok(areaHa > 1.95 && areaHa < 2.05, `Expected ~1.99 ha, got ${areaHa}`);
    assert.strictEqual(validateGeoJsonPolygon(thiruvallur).valid, true);
    results.push({
      name: 'Geodesic area: Computes accurate WGS84 hectares (~1.99 ha for Thiruvallur test polygon)',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'Geodesic area: Computes accurate WGS84 hectares (~1.99 ha for Thiruvallur test polygon)',
      passed: false,
      error: e.message,
    });
  }

  // 4. Self-intersecting (bowtie) polygon rejected by backend validation
  try {
    const bowtie = {
      type: 'Polygon' as const,
      coordinates: [
        [
          [79.1, 10.7],
          [79.11, 10.71],
          [79.11, 10.7],
          [79.1, 10.71],
          [79.1, 10.7],
        ],
      ],
    };
    assert.strictEqual(hasRingSelfIntersection(bowtie.coordinates[0]), true);
    const res = validateGeoJsonPolygon(bowtie);
    assert.strictEqual(res.valid, false);
    assert.ok(String(res.error).toLowerCase().includes('self-intersect'));
    results.push({
      name: 'Geometry validation: Rejects self-intersecting bowtie polygons cleanly',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'Geometry validation: Rejects self-intersecting bowtie polygons cleanly',
      passed: false,
      error: e.message,
    });
  }

  // 5. Degenerate / fewer than 3 distinct vertices rejected
  try {
    const degenerate = {
      type: 'Polygon' as const,
      coordinates: [
        [
          [79.1, 10.7],
          [79.1, 10.7],
          [79.11, 10.71],
          [79.1, 10.7],
        ],
      ],
    };
    assert.strictEqual(validateGeoJsonPolygon(degenerate).valid, false);
    results.push({
      name: 'Geometry validation: Rejects degenerate polygons with fewer than 3 distinct vertices',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'Geometry validation: Rejects degenerate polygons with fewer than 3 distinct vertices',
      passed: false,
      error: e.message,
    });
  }

  // 6. Sprint D compatibility: validated WGS84 polygon projects cleanly to EPSG:32644 without mutation
  try {
    const poly = {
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
    const snap = JSON.stringify(poly);
    assert.strictEqual(validateGeoJsonPolygon(poly).valid, true);
    const proj = projectPolygonToLocalUtm(poly);
    assert.strictEqual(proj.epsgCode, 32644);
    assert.strictEqual(JSON.stringify(poly), snap);
    results.push({
      name: 'Sprint D compatibility: Validated WGS84 field polygon projects cleanly to EPSG:32644',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'Sprint D compatibility: Validated WGS84 field polygon projects cleanly to EPSG:32644',
      passed: false,
      error: e.message,
    });
  }

  return results;
}
