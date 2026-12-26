/**
 * Automated Test Suite: Sprint H — Real-World Data Validation & Readiness Gates (Suite 27)
 */
import assert from 'assert';
import fs from 'fs';
import os from 'os';
import path from 'path';
import mongoose from 'mongoose';
import Field from '../../../Database/Models/Field';
import { verifyField } from '../controllers/farm.controller';
import * as dbConfig from '../config/db';
import {
  buildSatelliteAcquisitionPlan,
  getModelAndDataReadiness,
} from '../services/predictive-intelligence.service';
import { computeBoundaryHash } from '../services/cdse-statistics.service';

export async function runSprintHValidationReadinessTests(): Promise<
  { name: string; passed: boolean; error?: string }[]
> {
  const results: { name: string; passed: boolean; error?: string }[] = [];

  // 1. Weather cache audit uses an isolated temp dir (does not couple to local developer dataset)
  {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agriflux-weather-cache-test-'));
    try {
      // Filename-only fixtures (no fabricated weather observations)
      fs.writeFileSync(path.join(tmpDir, 'ariyalur_1997_2023.json'), '{}', 'utf-8');
      fs.writeFileSync(path.join(tmpDir, 'thanjavur_1997_2023.json'), '{}', 'utf-8');
      fs.writeFileSync(path.join(tmpDir, 'partial.json.tmp'), '', 'utf-8');
      fs.writeFileSync(path.join(tmpDir, 'notes.txt'), '', 'utf-8');
      fs.writeFileSync(
        path.join(tmpDir, 'progress_manifest.json'),
        JSON.stringify({
          districts: [
            { district: 'Ariyalur', status: 'valid' },
            { district: 'Thanjavur', status: 'valid' },
            { district: 'Thiruvarur', status: 'missing' },
          ],
        }),
        'utf-8'
      );

      const r = getModelAndDataReadiness({ weatherCacheDir: tmpDir });
      assert.strictEqual(
        r.weatherCacheCount,
        2,
        `Expected 2 district cache files (excluding progress_manifest.json and non-json files), got ${r.weatherCacheCount}`
      );
      assert.strictEqual(r.yieldTrainingReady, false);
      assert.deepStrictEqual(r.missingDistricts, ['Thiruvarur']);
      results.push({
        name: 'Weather audit: Counts valid district cache files in isolated dir (excludes manifest & non-json) and tracks missing',
        passed: true,
      });
    } catch (e: any) {
      results.push({
        name: 'Weather audit: Counts valid district cache files in isolated dir (excludes manifest & non-json) and tracks missing',
        passed: false,
        error: e.message,
      });
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }

  // 2. Satellite acquisition plan blocks qa_test, single observation, and detects boundary hash mismatch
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
    const hash = computeBoundaryHash(poly);

    const qaPlan = buildSatelliteAcquisitionPlan(
      { _id: 'f1', boundary: poly, verificationStatus: 'qa_test' },
      [{ ndvi: { mean: 0.113 }, fieldBoundaryHash: hash }]
    );
    assert.strictEqual(qaPlan.trendEligible, false);
    assert.ok(qaPlan.blockers.some((b) => b.includes('qa_test')));

    const mismatchPlan = buildSatelliteAcquisitionPlan(
      { _id: 'f2', boundary: poly, verificationStatus: 'farmer_confirmed' },
      [
        { ndvi: { mean: 0.3 }, fieldBoundaryHash: hash },
        { ndvi: { mean: 0.4 }, fieldBoundaryHash: 'oldhash000000000' },
      ]
    );
    assert.strictEqual(mismatchPlan.mismatchedBoundaryCount, 1);
    assert.strictEqual(mismatchPlan.comparableObservationCount, 1);
    assert.strictEqual(mismatchPlan.trendEligible, false);

    const readyPlan = buildSatelliteAcquisitionPlan(
      { _id: 'f3', boundary: poly, verificationStatus: 'farmer_confirmed' },
      [
        { ndvi: { mean: 0.3 }, fieldBoundaryHash: hash },
        { ndvi: { mean: 0.45 }, fieldBoundaryHash: hash },
      ]
    );
    assert.strictEqual(readyPlan.trendEligible, true);
    assert.strictEqual(readyPlan.blockers.length, 0);

    results.push({
      name: 'Acquisition plan: Blocks qa_test/single-obs and detects historical boundary hash mismatch',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'Acquisition plan: Blocks qa_test/single-obs and detects historical boundary hash mismatch',
      passed: false,
      error: e.message,
    });
  }

  // 3. Field verification rules: farmers cannot set externally_verified (403); qa_test cannot silently upgrade (409); missing polygon blocks confirm (400)
  {
    const origFind = Field.findById;
    const origConn = (dbConfig as any).isDBConnected;
    const origReady = mongoose.connection.readyState;
    try {
      Object.defineProperty(dbConfig, 'isDBConnected', { value: true, configurable: true });
      Object.defineProperty(mongoose.connection, 'readyState', { value: 1, configurable: true });

      const ownerId = new mongoose.Types.ObjectId();
      const fieldId = String(new mongoose.Types.ObjectId());
      const otherFarmer = new mongoose.Types.ObjectId();
      const callVerify = async (mockField: any, user: any, body: any) => {
        (Field as any).findById = async () => ({
          ...mockField,
          save: async () => {},
        });
        let status = 200;
        const res: any = {
          status(c: number) {
            status = c;
            return this;
          },
          json() {
            return this;
          },
        };
        await verifyField({ params: { fieldId }, user, body } as any, res);
        return status;
      };

      // Cross-farmer -> 403
      assert.strictEqual(
        await callVerify(
          { ownerId, verificationStatus: 'unverified' },
          { id: String(otherFarmer), role: 'farmer' },
          { verificationStatus: 'farmer_confirmed' }
        ),
        403
      );

      // Farmer cannot externally_verified -> 403
      assert.strictEqual(
        await callVerify(
          { ownerId, verificationStatus: 'unverified' },
          { id: String(ownerId), role: 'farmer' },
          { verificationStatus: 'externally_verified' }
        ),
        403
      );

      // qa_test cannot silently upgrade -> 409
      assert.strictEqual(
        await callVerify(
          { ownerId, verificationStatus: 'qa_test' },
          { id: String(ownerId), role: 'farmer' },
          { verificationStatus: 'farmer_confirmed' }
        ),
        409
      );

      // Missing polygon cannot confirm -> 400
      assert.strictEqual(
        await callVerify(
          { ownerId, verificationStatus: 'unverified', boundary: undefined },
          { id: String(ownerId), role: 'farmer' },
          { verificationStatus: 'farmer_confirmed' }
        ),
        400
      );

      // Valid polygon + owner -> 200
      const validPoly = {
        type: 'Polygon',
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
      assert.strictEqual(
        await callVerify(
          { ownerId, verificationStatus: 'unverified', boundary: validPoly },
          { id: String(ownerId), role: 'farmer' },
          { verificationStatus: 'farmer_confirmed' }
        ),
        200
      );

      results.push({
        name: 'Field verification: Enforces RBAC (403), blocks silent QA upgrade (409), requires polygon (400)',
        passed: true,
      });
    } catch (e: any) {
      results.push({
        name: 'Field verification: Enforces RBAC (403), blocks silent QA upgrade (409), requires polygon (400)',
        passed: false,
        error: e.message,
      });
    } finally {
      Field.findById = origFind;
      Object.defineProperty(dbConfig, 'isDBConnected', { value: origConn, configurable: true });
      Object.defineProperty(mongoose.connection, 'readyState', {
        value: origReady,
        configurable: true,
      });
    }
  }

  return results;
}
