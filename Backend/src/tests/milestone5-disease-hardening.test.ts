/**
 * Automated Test Suite: Phase 4 Disease Intelligence Production Hardening (Suite 20)
 * Verifies:
 * 1. Route-scoped 15MB JSON parser accepts >50KB uploads while global 50KB limit blocks other routes
 * 2. Unauthorized fieldId is rejected with HTTP 403 before calling ML service
 * 3. Persistence success returns persisted=true and assessmentId
 * 4. Persistence failure after inference returns persisted=false and persistenceWarning
 * 5. AbortError timeout returns HTTP 504 and clears timeout timer
 * 6. Disease assessment history is strictly isolated by farmer userId
 */
import assert from 'assert';
import express from 'express';
import http from 'http';
import mongoose from 'mongoose';
import DiseaseAssessment from '../../../Database/Models/DiseaseAssessment';
import * as dbConfig from '../config/db';
import * as diseaseController from '../controllers/disease.controller';
import * as iotDomain from '../services/iot-domain.service';

export async function runMilestone5DiseaseHardeningTests(): Promise<
  { name: string; passed: boolean; error?: string }[]
> {
  const results: { name: string; passed: boolean; error?: string }[] = [];

  const validJpegBase64 = Buffer.from([
    0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
  ]).toString('base64');

  const createMockRes = () => {
    const res: any = {
      statusCode: 200,
      jsonPayload: null,
      status(code: number) {
        this.statusCode = code;
        return this;
      },
      json(data: any) {
        this.jsonPayload = data;
        return this;
      },
    };
    return res;
  };

  const originalFetch = global.fetch;
  const originalAccess = iotDomain.canUserAccessField;
  const originalCreate = DiseaseAssessment.create;
  const originalFind = DiseaseAssessment.find;
  const originalClearTimeout = global.clearTimeout;
  const origReadyDesc = Object.getOwnPropertyDescriptor(mongoose.connection, 'readyState');

  const restoreAll = () => {
    global.fetch = originalFetch;
    (iotDomain as any).canUserAccessField = originalAccess;
    (DiseaseAssessment as any).create = originalCreate;
    (DiseaseAssessment as any).find = originalFind;
    global.clearTimeout = originalClearTimeout;
    if (origReadyDesc) {
      Object.defineProperty(mongoose.connection, 'readyState', origReadyDesc);
    }
  };

  // 1. Route-scoped 15MB parser vs global 50KB limit
  try {
    const app = express();
    app.use('/api/disease/predict', express.json({ limit: '15mb' }));
    app.use(express.json({ limit: '50kb' }));
    app.post('/api/disease/predict', (req, res) =>
      res.status(200).json({ receivedBytes: String(req.body?.imageBase64 || '').length })
    );
    app.post('/api/other', (_req, res) => res.status(200).json({ ok: true }));

    const server = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    try {
      const addr = server.address() as any;
      const base = `http://127.0.0.1:${addr.port}`;
      const bigBase64 = 'A'.repeat(120 * 1024);

      const okRes = await fetch(`${base}/api/disease/predict`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageBase64: bigBase64, mimeType: 'image/jpeg' }),
      });
      assert.strictEqual(okRes.status, 200);
      const okJson: any = await okRes.json();
      assert.strictEqual(okJson.receivedBytes, 120 * 1024);

      const blockedRes = await fetch(`${base}/api/other`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: bigBase64 }),
      });
      assert.strictEqual(blockedRes.status, 413);
    } finally {
      server.close();
    }
    results.push({
      name: 'Upload Limit: >50KB base64 passes /api/disease/predict while global 50KB remains enforced',
      passed: true,
    });
  } catch (err: any) {
    results.push({
      name: 'Upload Limit: >50KB base64 passes /api/disease/predict while global 50KB remains enforced',
      passed: false,
      error: err.message,
    });
  } finally {
    restoreAll();
  }

  // 2. Unauthorized fieldId rejected with 403 before calling ML service
  try {
    let fetchCalled = false;
    (iotDomain as any).canUserAccessField = async () => false;
    global.fetch = (async () => {
      fetchCalled = true;
      throw new Error('should not be called');
    }) as any;

    const req: any = {
      user: { id: 'farmer-a', role: 'farmer' },
      body: {
        imageBase64: validJpegBase64,
        mimeType: 'image/jpeg',
        fieldId: 'field-of-farmer-b',
      },
    };
    const res = createMockRes();
    await diseaseController.predictDisease(req, res);
    assert.strictEqual(res.statusCode, 403);
    assert.strictEqual(fetchCalled, false);
    results.push({
      name: 'Field Ownership: Cross-farmer fieldId denied (403) before ML inference',
      passed: true,
    });
  } catch (err: any) {
    results.push({
      name: 'Field Ownership: Cross-farmer fieldId denied (403) before ML inference',
      passed: false,
      error: err.message,
    });
  } finally {
    restoreAll();
  }

  // 3. Persistence success returns persisted=true & assessmentId
  try {
    (iotDomain as any).canUserAccessField = async () => true;
    Object.defineProperty(mongoose.connection, 'readyState', { value: 1, configurable: true });
    (DiseaseAssessment as any).create = async () => ({ _id: 'mongo-id-123' });
    global.fetch = (async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        status: 'ok',
        predictedClass: 'normal',
        confidence: 0.91,
        rawConfidence: 0.94,
        temperature: 1.1625,
        alternatives: [{ class: 'normal', confidence: 0.91 }],
        modelVersion: 'efficientnet_b0-paddy-v1',
        supportedClasses: ['normal', 'blast'],
        inferenceTimestamp: new Date().toISOString(),
        limitations: ['test'],
      }),
    })) as any;

    const req: any = {
      user: { id: 'farmer-a', role: 'farmer' },
      body: {
        imageBase64: validJpegBase64,
        mimeType: 'image/jpeg',
        fieldId: 'field-a',
      },
    };
    const res = createMockRes();
    await diseaseController.predictDisease(req, res);
    assert.strictEqual(res.statusCode, 200);
    assert.strictEqual(res.jsonPayload.persisted, true);
    assert.strictEqual(res.jsonPayload.assessmentId, 'mongo-id-123');
    results.push({
      name: 'Persistence: Returns persisted=true and assessmentId on MongoDB write success',
      passed: true,
    });
  } catch (err: any) {
    results.push({
      name: 'Persistence: Returns persisted=true and assessmentId on MongoDB write success',
      passed: false,
      error: err.message,
    });
  } finally {
    restoreAll();
  }

  // 4. Persistence failure after inference returns persisted=false & persistenceWarning
  try {
    Object.defineProperty(mongoose.connection, 'readyState', { value: 1, configurable: true });
    (DiseaseAssessment as any).create = async () => {
      throw new Error('simulated atlas write error');
    };
    global.fetch = (async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        status: 'inconclusive',
        predictedClass: null,
        confidence: 0.55,
        alternatives: [],
        modelVersion: 'efficientnet_b0-paddy-v1',
        supportedClasses: ['normal'],
        inferenceTimestamp: new Date().toISOString(),
        limitations: [],
      }),
    })) as any;

    const origErr = console.error;
    console.error = () => {};
    const req: any = {
      user: { id: 'farmer-a', role: 'farmer' },
      body: {
        imageBase64: validJpegBase64,
        mimeType: 'image/jpeg',
      },
    };
    const res = createMockRes();
    try {
      await diseaseController.predictDisease(req, res);
    } finally {
      console.error = origErr;
    }
    assert.strictEqual(res.statusCode, 200);
    assert.strictEqual(res.jsonPayload.persisted, false);
    assert.strictEqual(res.jsonPayload.assessmentId, null);
    assert.strictEqual(typeof res.jsonPayload.persistenceWarning, 'string');
    results.push({
      name: 'Persistence Failure: Reports persisted=false and warning when DB write fails after inference',
      passed: true,
    });
  } catch (err: any) {
    results.push({
      name: 'Persistence Failure: Reports persisted=false and warning when DB write fails after inference',
      passed: false,
      error: err.message,
    });
  } finally {
    restoreAll();
  }

  // 5. Timeout cleanup returns 504
  try {
    let cleared = false;
    global.clearTimeout = ((t: any) => {
      cleared = true;
      return originalClearTimeout(t);
    }) as any;
    global.fetch = (async () => {
      const e = new Error('aborted');
      e.name = 'AbortError';
      throw e;
    }) as any;

    const req: any = {
      user: { id: 'farmer-a', role: 'farmer' },
      body: {
        imageBase64: validJpegBase64,
        mimeType: 'image/jpeg',
      },
    };
    const res = createMockRes();
    await diseaseController.predictDisease(req, res);
    assert.strictEqual(res.statusCode, 504);
    assert.strictEqual(res.jsonPayload.status, 'ml_service_timeout');
    assert.strictEqual(cleared, true);
    results.push({
      name: 'Timeout Handling: Returns 504 on AbortError and cleans up timer in finally',
      passed: true,
    });
  } catch (err: any) {
    results.push({
      name: 'Timeout Handling: Returns 504 on AbortError and cleans up timer in finally',
      passed: false,
      error: err.message,
    });
  } finally {
    restoreAll();
  }

  // 6. Cross-farmer history isolation
  try {
    let capturedFilter: any = null;
    Object.defineProperty(mongoose.connection, 'readyState', { value: 1, configurable: true });
    (DiseaseAssessment as any).find = (filter: any) => {
      capturedFilter = filter;
      return {
        sort: () => ({
          limit: () => ({
            lean: async () => [{ _id: 'a1', userId: 'farmer-a' }],
          }),
        }),
      };
    };

    const req: any = { user: { id: 'farmer-a', role: 'farmer' } };
    const res = createMockRes();
    await diseaseController.getDiseaseHistory(req, res);
    assert.strictEqual(res.statusCode, 200);
    assert.deepStrictEqual(capturedFilter, { userId: 'farmer-a' });
    assert.strictEqual(res.jsonPayload.count, 1);
    assert.ok(typeof dbConfig.isDBConnected === 'boolean');
    results.push({
      name: 'History Isolation: Queries assessments strictly scoped to authenticated farmer userId',
      passed: true,
    });
  } catch (err: any) {
    results.push({
      name: 'History Isolation: Queries assessments strictly scoped to authenticated farmer userId',
      passed: false,
      error: err.message,
    });
  } finally {
    restoreAll();
  }

  return results;
}
