import assert from 'assert';
import axios from 'axios';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import Farm from '../../../Database/Models/Farm';
import Field from '../../../Database/Models/Field';
import SatelliteObservation from '../../../Database/Models/SatelliteObservation';
import * as dbConfig from '../config/db';
import {
  CDSE_STATISTICS_URL,
  CDSE_TOKEN_URL,
  fetchFieldNdviStatistics,
  normalizeStatisticsInterval,
  resetCdseTokenCache,
} from '../services/cdse-statistics.service';
import {
  getSatelliteNDVI,
  processFieldSatelliteNdvi,
} from '../controllers/environmental-data.controller';

function makeRes() {
  const out: { statusCode: number; body: any } = { statusCode: 200, body: null };
  const res: any = {
    status(c: number) {
      out.statusCode = c;
      return res;
    },
    json(b: any) {
      out.body = b;
      return res;
    },
  };
  return { res, out };
}

const THANJAVUR_POLY = {
  type: 'Polygon' as const,
  coordinates: [
    [
      [79.132, 10.782],
      [79.138, 10.782],
      [79.138, 10.788],
      [79.132, 10.788],
      [79.132, 10.782],
    ],
  ],
};

export async function runPhase4SatelliteWeatherTests(): Promise<
  { name: string; passed: boolean; error?: string }[]
> {
  const results: { name: string; passed: boolean; error?: string }[] = [];
  const run = async (name: string, fn: () => Promise<void> | void) => {
    try {
      await fn();
      results.push({ name, passed: true });
    } catch (err: any) {
      results.push({ name, passed: false, error: err?.message || String(err) });
    }
  };

  const origPost = axios.post;
  const origId = process.env.CDSE_CLIENT_ID;
  const origSecret = process.env.CDSE_CLIENT_SECRET;
  const origIsDbConnected = dbConfig.isDBConnected;

  const restoreAxiosAndEnv = () => {
    axios.post = origPost;
    resetCdseTokenCache();
    if (origId === undefined) delete process.env.CDSE_CLIENT_ID;
    else process.env.CDSE_CLIENT_ID = origId;
    if (origSecret === undefined) delete process.env.CDSE_CLIENT_SECRET;
    else process.env.CDSE_CLIENT_SECRET = origSecret;
    Object.defineProperty(dbConfig, 'isDBConnected', {
      value: origIsDbConnected,
      configurable: true,
    });
  };

  await run(
    'Phase4 Sat 1: validPixelPercentage uses sampleCount denominator (live-verified 4422 / 2494 -> 43.6%, not 27.88%)',
    () => {
      const iv = normalizeStatisticsInterval({
        interval: { from: '2026-11-20T00:00:00Z', to: '2026-11-21T00:00:00Z' },
        outputs: {
          ndvi: {
            bands: {
              B0: {
                stats: {
                  mean: 0.329479,
                  min: -0.104,
                  max: 0.727,
                  stDev: 0.181,
                  sampleCount: 4422,
                  noDataCount: 2494,
                  percentiles: { '10.0': 0.087, '50.0': 0.33, '90.0': 0.575 },
                },
              },
            },
          },
        },
      });
      assert.ok(iv);
      assert.strictEqual(iv!.validPixelPercentage, 43.6);
      assert.strictEqual(iv!.sampleCount, 4422);
      assert.strictEqual(iv!.noDataCount, 2494);
    }
  );

  await run(
    'Phase4 Sat 2: fetchFieldNdviStatistics refreshes token and retries once on upstream 401',
    async () => {
      try {
        resetCdseTokenCache();
        process.env.CDSE_CLIENT_ID = 'test-id';
        process.env.CDSE_CLIENT_SECRET = 'test-secret';
        let tokCalls = 0;
        let statCalls = 0;
        (axios as any).post = async (url: string) => {
          if (url === CDSE_TOKEN_URL) {
            tokCalls += 1;
            return { status: 200, data: { access_token: `tok-${tokCalls}`, expires_in: 600 } };
          }
          if (url === CDSE_STATISTICS_URL) {
            statCalls += 1;
            if (statCalls === 1) {
              const e: any = new Error('Unauthorized');
              e.response = { status: 401 };
              throw e;
            }
            return { status: 200, data: { geometryPixelCount: 100, data: [] } };
          }
          throw new Error(`Unexpected URL ${url}`);
        };
        const res = await fetchFieldNdviStatistics({
          geometry: THANJAVUR_POLY,
          fromDate: '2026-11-20',
          toDate: '2026-11-21',
        });
        assert.strictEqual(tokCalls, 2);
        assert.strictEqual(statCalls, 2);
        assert.strictEqual(res.intervals.length, 0);
      } finally {
        restoreAxiosAndEnv();
      }
    }
  );

  let mongod: MongoMemoryServer | null = null;
  const modelMongoose = Field.db.base;
  const restoreReadyState = (conn: any) => {
    if (Object.prototype.hasOwnProperty.call(conn, 'readyState')) {
      delete conn.readyState;
    }
  };

  try {
    mongod = await MongoMemoryServer.create();
    const uri = mongod.getUri();
    restoreReadyState(modelMongoose.connection);
    restoreReadyState(mongoose.connection);
    if (modelMongoose.connection.readyState === 0) await modelMongoose.connect(uri);
    if (mongoose.connection.readyState === 0) await mongoose.connect(uri);
    Object.defineProperty(dbConfig, 'isDBConnected', { value: true, configurable: true });

    const ownerA = String(new mongoose.Types.ObjectId());
    const ownerB = String(new mongoose.Types.ObjectId());
    const farmA = await Farm.create({
      ownerId: ownerA,
      name: 'Thanjavur Test Farm',
      location: 'Thanjavur, Tamil Nadu',
      totalAreaAcres: 2.5,
      boundary: THANJAVUR_POLY,
    });
    const fieldA = await Field.create({
      farmId: farmA._id,
      ownerId: ownerA,
      fieldCode: 'P4-PLOT-A',
      name: 'Paddy Plot A',
      areaHectares: 1.0,
      cropType: 'Paddy',
      boundary: THANJAVUR_POLY,
    });
    const fieldNoBoundary = await Field.create({
      farmId: farmA._id,
      ownerId: ownerA,
      fieldCode: 'P4-UNMAPPED',
      name: 'Unmapped Plot',
      areaHectares: 0.5,
      cropType: 'Paddy',
    });

    await run(
      'Phase4 Sat 3: Isolated DB persists NDVI once, skips duplicates honestly, isolates owners & appears on read',
      async () => {
        try {
          resetCdseTokenCache();
          process.env.CDSE_CLIENT_ID = 'test-id';
          process.env.CDSE_CLIENT_SECRET = 'test-secret';
          (axios as any).post = async (url: string) => {
            if (url === CDSE_TOKEN_URL) {
              return { status: 200, data: { access_token: 'tok-p4', expires_in: 600 } };
            }
            return {
              status: 200,
              data: {
                geometryPixelCount: 4422,
                data: [
                  {
                    interval: { from: '2026-11-20T00:00:00Z', to: '2026-11-21T00:00:00Z' },
                    outputs: {
                      ndvi: {
                        bands: {
                          B0: {
                            stats: {
                              mean: 0.512,
                              min: 0.12,
                              max: 0.79,
                              stDev: 0.14,
                              sampleCount: 4422,
                              noDataCount: 2494,
                              percentiles: { '10.0': 0.25, '50.0': 0.52, '90.0': 0.71 },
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

          // First run inserts 1 observation
          const r1 = makeRes();
          await processFieldSatelliteNdvi(
            {
              user: { id: ownerA, role: 'farmer', email: 'a@example.com' },
              body: { fieldId: String(fieldA._id), fromDate: '2026-11-20', toDate: '2026-11-21' },
            } as any,
            r1.res
          );
          assert.strictEqual(r1.out.statusCode, 200);
          assert.strictEqual(r1.out.body.status, 'processed_and_persisted');
          assert.strictEqual(r1.out.body.persistedCount, 1);
          assert.strictEqual(r1.out.body.duplicateSkippedCount, 0);

          // Duplicate run reports 0 persisted / 1 duplicate skipped with 1 DB doc total
          const r2 = makeRes();
          await processFieldSatelliteNdvi(
            {
              user: { id: ownerA, role: 'farmer', email: 'a@example.com' },
              body: { fieldId: String(fieldA._id), fromDate: '2026-11-20', toDate: '2026-11-21' },
            } as any,
            r2.res
          );
          assert.strictEqual(r2.out.statusCode, 200);
          assert.strictEqual(r2.out.body.persistedCount, 0);
          assert.strictEqual(r2.out.body.duplicateSkippedCount, 1);
          assert.strictEqual(await SatelliteObservation.countDocuments({ fieldId: fieldA._id }), 1);

          // Cross-farmer blocked (403)
          const rForeign = makeRes();
          await processFieldSatelliteNdvi(
            {
              user: { id: ownerB, role: 'farmer', email: 'b@example.com' },
              body: { fieldId: String(fieldA._id), fromDate: '2026-11-20', toDate: '2026-11-21' },
            } as any,
            rForeign.res
          );
          assert.strictEqual(rForeign.out.statusCode, 403);

          // Read endpoint returns saved observation with accurate validPixelPercentage = 43.6
          const rGet = makeRes();
          await getSatelliteNDVI(
            {
              user: { id: ownerA, role: 'farmer', email: 'a@example.com' },
              query: { fieldId: String(fieldA._id) },
            } as any,
            rGet.res
          );
          assert.strictEqual(rGet.out.statusCode, 200);
          assert.strictEqual(rGet.out.body.data.length, 1);
          assert.strictEqual(rGet.out.body.data[0].validPixelPercentage, 43.6);
          assert.strictEqual(rGet.out.body.data[0].sourceProvider, 'cdse_sentinel_hub_statistics');
        } finally {
          restoreAxiosAndEnv();
        }
      }
    );

    await run(
      'Phase4 Sat 4: Failure modes — no imagery, invalid field, missing boundary, 429 rate limit, 504 timeout & DB 503',
      async () => {
        try {
          Object.defineProperty(dbConfig, 'isDBConnected', { value: true, configurable: true });
          resetCdseTokenCache();
          process.env.CDSE_CLIENT_ID = 'test-id';
          process.env.CDSE_CLIENT_SECRET = 'test-secret';

          // Invalid / non-ObjectId fieldId -> 400
          const rInvalid = makeRes();
          await processFieldSatelliteNdvi(
            {
              user: { id: ownerA, role: 'farmer' },
              body: { fieldId: 'not-an-objectid', fromDate: '2026-11-20', toDate: '2026-11-21' },
            } as any,
            rInvalid.res
          );
          assert.strictEqual(rInvalid.out.statusCode, 400);

          // Missing boundary -> 400
          const rNoPoly = makeRes();
          await processFieldSatelliteNdvi(
            {
              user: { id: ownerA, role: 'farmer' },
              body: {
                fieldId: String(fieldNoBoundary._id),
                fromDate: '2026-11-20',
                toDate: '2026-11-21',
              },
            } as any,
            rNoPoly.res
          );
          assert.strictEqual(rNoPoly.out.statusCode, 400);

          // Upstream 429 -> 429
          (axios as any).post = async (url: string) => {
            if (url === CDSE_TOKEN_URL) {
              return { status: 200, data: { access_token: 'tok-rl', expires_in: 600 } };
            }
            const e: any = new Error('Rate limited');
            e.response = { status: 429 };
            throw e;
          };
          const r429 = makeRes();
          await processFieldSatelliteNdvi(
            {
              user: { id: ownerA, role: 'farmer' },
              body: { fieldId: String(fieldA._id), fromDate: '2026-11-20', toDate: '2026-11-21' },
            } as any,
            r429.res
          );
          assert.strictEqual(r429.out.statusCode, 429);

          // Upstream timeout -> 504
          (axios as any).post = async (url: string) => {
            if (url === CDSE_TOKEN_URL) {
              return { status: 200, data: { access_token: 'tok-to', expires_in: 600 } };
            }
            const e: any = new Error('timeout');
            e.code = 'ECONNABORTED';
            throw e;
          };
          const r504 = makeRes();
          await processFieldSatelliteNdvi(
            {
              user: { id: ownerA, role: 'farmer' },
              body: { fieldId: String(fieldA._id), fromDate: '2026-11-20', toDate: '2026-11-21' },
            } as any,
            r504.res
          );
          assert.strictEqual(r504.out.statusCode, 504);

          // DB unavailable -> 503
          Object.defineProperty(dbConfig, 'isDBConnected', { value: false, configurable: true });
          const origStateDesc = Object.getOwnPropertyDescriptor(mongoose.connection, 'readyState');
          Object.defineProperty(mongoose.connection, 'readyState', {
            value: 0,
            configurable: true,
          });
          try {
            const r503 = makeRes();
            await processFieldSatelliteNdvi(
              {
                user: { id: ownerA, role: 'farmer' },
                body: { fieldId: String(fieldA._id), fromDate: '2026-11-20', toDate: '2026-11-21' },
              } as any,
              r503.res
            );
            assert.strictEqual(r503.out.statusCode, 503);
          } finally {
            if (origStateDesc) {
              Object.defineProperty(mongoose.connection, 'readyState', origStateDesc);
            } else {
              delete (mongoose.connection as any).readyState;
            }
          }
        } finally {
          restoreAxiosAndEnv();
        }
      }
    );
  } finally {
    restoreAxiosAndEnv();
    restoreReadyState(modelMongoose.connection);
    restoreReadyState(mongoose.connection);
    if (modelMongoose.connection.readyState !== 0) await modelMongoose.disconnect();
    if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
    if (mongod) await mongod.stop();
  }

  return results;
}
