import assert from 'assert';
import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import path from 'path';
import bcrypt from 'bcryptjs';
import express from 'express';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import User from '../../../Database/Models/User';
import Farm from '../../../Database/Models/Farm';
import Field from '../../../Database/Models/Field';
import Consultation from '../../../Database/Models/Consultation';
import FieldRecommendation from '../../../Database/Models/FieldRecommendation';
import SoilObservation from '../../../Database/Models/SoilObservation';
import * as dbConfig from '../config/db';
import { env } from '../config/env';
import authRoutes from '../routes/auth.routes';
import { isTokenVersionValid, registerAllowedOrigins } from '../middleware/auth';
import { recordAgronomistReview } from '../controllers/field-intelligence.controller';
import {
  getLiveWeatherForecast,
  ingestSoilData,
  searchCopernicusScenes,
} from '../controllers/environmental-data.controller';
import { SoilDataService } from '../services/soil-data.service';
import { WeatherIngestionService } from '../services/weather-ingestion.service';
import { CopernicusStacService } from '../services/copernicus-stac.service';

const mockRes = () => {
  const res: any = {
    statusCode: 200,
    body: null,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: any) {
      this.body = payload;
      return this;
    },
    cookie() {
      return this;
    },
  };
  return res;
};

const createServer = async (app: express.Express) =>
  new Promise<{ server: http.Server; base: string }>((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address() as any;
      resolve({ server, base: `http://127.0.0.1:${addr.port}` });
    });
  });

export async function runSmokeSocketSoilTests(): Promise<
  { name: string; passed: boolean; error?: string }[]
> {
  const results: { name: string; passed: boolean; error?: string }[] = [];
  const mongod = await MongoMemoryServer.create();
  const uri = mongod.getUri();
  const modelMongoose = User.db.base;
  const origIsDbConnected = dbConfig.isDBConnected;
  const origNodeEnv = env.NODE_ENV;

  const restoreReadyState = (conn: any) => {
    if (Object.prototype.hasOwnProperty.call(conn, 'readyState')) {
      delete conn.readyState;
    }
  };
  restoreReadyState(modelMongoose.connection);
  restoreReadyState(mongoose.connection);

  if (modelMongoose.connection.readyState === 0) {
    await modelMongoose.connect(uri);
  }
  if (mongoose.connection.readyState === 0) {
    await mongoose.connect(uri);
  }
  await SoilObservation.syncIndexes();
  Object.defineProperty(dbConfig, 'isDBConnected', { value: true, configurable: true });

  const run = async (name: string, fn: () => Promise<void>) => {
    try {
      await fn();
      results.push({ name, passed: true });
    } catch (err: any) {
      results.push({ name, passed: false, error: err?.message || String(err) });
    }
  };

  try {
    const passHash = await bcrypt.hash('ValidPass123', 10);
    const farmerA = await User.create({
      id: crypto.randomUUID(),
      name: 'Farmer A',
      email: 'farmera-s48b@example.com',
      password: passHash,
      role: 'farmer',
      emailVerified: true,
      tokenVersion: 1,
    });
    const farmerB = await User.create({
      id: crypto.randomUUID(),
      name: 'Farmer B',
      email: 'farmerb-s48b@example.com',
      password: passHash,
      role: 'farmer',
      emailVerified: true,
      tokenVersion: 0,
    });
    const demoFarmer = await User.create({
      id: crypto.randomUUID(),
      name: 'Demo Farmer',
      email: 'demo-s48b@example.com',
      password: passHash,
      role: 'farmer',
      emailVerified: true,
      isDemo: true,
      tokenVersion: 0,
    });
    const agro = await User.create({
      id: crypto.randomUUID(),
      name: 'Dr. Priya Sundaram',
      email: 'agro-priya@example.com',
      password: passHash,
      role: 'agronomist',
      emailVerified: true,
      tokenVersion: 0,
    });

    const farmA = await Farm.create({
      ownerId: String(farmerA._id),
      name: 'Delta Farm A',
      location: 'Thanjavur, TN',
      coordinates: { latitude: 10.7905, longitude: 79.1378 },
    });
    const fieldA = await Field.create({
      farmId: farmA._id,
      ownerId: String(farmerA._id),
      fieldCode: 'DA-01',
      name: 'North Paddy',
      areaHectares: 1.5,
      cropType: 'Rice',
      boundary: {
        type: 'Polygon',
        coordinates: [
          [
            [79.136, 10.789],
            [79.139, 10.789],
            [79.139, 10.792],
            [79.136, 10.792],
            [79.136, 10.789],
          ],
        ],
      },
    });

    const farmB = await Farm.create({
      ownerId: String(farmerB._id),
      name: 'Delta Farm B',
      location: 'Thanjavur, TN',
      coordinates: { latitude: 10.7905, longitude: 79.1378 },
    });
    const fieldB = await Field.create({
      farmId: farmB._id,
      ownerId: String(farmerB._id),
      fieldCode: 'DB-01',
      name: 'Adjacent Plot',
      areaHectares: 1.2,
      cropType: 'Rice',
    });

    const farmNoLoc = await Farm.create({
      ownerId: String(farmerA._id),
      name: 'No Loc Farm',
      location: 'Unknown',
    });
    const fieldNoLoc = await Field.create({
      farmId: farmNoLoc._id,
      ownerId: String(farmerA._id),
      fieldCode: 'NL-01',
      name: 'Unmapped Plot',
      areaHectares: 0.8,
      cropType: 'Rice',
    });

    await Consultation.create({
      userId: String(farmerA._id),
      expertId: String(agro.id),
      expertName: agro.name,
      specialization: 'Soil Science',
      date: '2026-12-29',
      time: '09:00',
      query: 'Link farmer A to Dr. Priya for field review test.',
      status: 'confirmed',
    });

    const rec = await FieldRecommendation.create({
      recommendationId: 'rec-priya-001',
      userId: String(farmerA._id),
      farmId: String(farmA._id),
      fieldId: String(fieldA._id),
      fieldName: fieldA.name,
      cropType: 'Rice',
      cropStage: 'Vegetative',
      action: 'IRRIGATE_IMMEDIATE',
      actionLabel: 'Irrigate North Paddy',
      urgency: 'high',
      supportingObservations: { moisture: 32 },
      decisionRules: ['Moisture < 40%'],
      explanation: 'Test recommendation for reviewer name lookup.',
      assumptionsAndLimitations: ['Unit test'],
      alternativeActions: [{ action: 'Postpone', tradeOff: 'Stress' }],
      expectedFollowUpCondition: {
        parameter: 'moisture',
        targetRange: '45-60%',
        timeframeHours: 24,
        description: 'Recover moisture',
      },
    });

    // 1. UI auto-select single field + multi-field pump hint
    await run(
      'Fix 1: FieldSelector autoSelectSingleField & IrrigationIntelligence multi-field STOP PUMP hint',
      async () => {
        const selectorSrc = fs.readFileSync(
          path.resolve(__dirname, '../../../Frontend/src/components/FieldSelector.tsx'),
          'utf8'
        );
        const irrSrc = fs.readFileSync(
          path.resolve(__dirname, '../../../Frontend/src/pages/IrrigationIntelligence.tsx'),
          'utf8'
        );
        assert.ok(selectorSrc.includes('autoSelectSingleField'));
        assert.ok(irrSrc.includes('autoSelectSingleField'));
        assert.ok(irrSrc.includes('chooseFieldToControlPump'));
        assert.ok(irrSrc.includes('Choose a field to control its pump.'));
      }
    );

    // 2. Agronomist review looks up reviewer name in DB by user id
    await run(
      'Fix 2: recordAgronomistReview loads real agronomist name from DB when JWT has no name claim',
      async () => {
        const res = mockRes();
        await recordAgronomistReview(
          {
            user: { id: String(agro._id), role: 'agronomist', email: agro.email, isDemo: false },
            body: {
              recommendationId: rec.recommendationId,
              status: 'endorsed',
              notes: 'Looks accurate.',
            },
          } as any,
          res
        );
        assert.strictEqual(res.statusCode, 200, JSON.stringify(res.body));
        assert.strictEqual(res.body?.data?.agronomistReview?.reviewerName, 'Dr. Priya Sundaram');
        const saved: any = await FieldRecommendation.findOne({
          recommendationId: rec.recommendationId,
        }).lean();
        assert.strictEqual(saved?.agronomistReview?.reviewerName, 'Dr. Priya Sundaram');
      }
    );

    // 3. Short-lived socket-only token endpoint, REST rejection & tokenVersion revocation
    await run(
      'Fix 3: POST /api/auth/socket-token mints short-lived socket-only JWT respecting tokenVersion',
      async () => {
        registerAllowedOrigins(['https://agri-flux-sandy.vercel.app']);
        const app = express();
        app.use(express.json());
        app.use('/api/auth', authRoutes);
        const { server, base } = await createServer(app);
        try {
          // Unauthenticated request rejected
          const rUnauth = await fetch(`${base}/api/auth/socket-token`, { method: 'POST' });
          assert.strictEqual(rUnauth.status, 401);

          // Valid cookie-only request with allowlisted Origin succeeds
          const loginJwt = jwt.sign(
            {
              id: String(farmerA._id),
              role: 'farmer',
              email: farmerA.email,
              isDemo: false,
              tv: 1,
            },
            env.JWT_SECRET,
            { algorithm: 'HS256', expiresIn: '1h' }
          );
          const rOk = await fetch(`${base}/api/auth/socket-token`, {
            method: 'POST',
            headers: {
              Origin: 'https://agri-flux-sandy.vercel.app',
              Cookie: `agriflux_token=${encodeURIComponent(loginJwt)}`,
            },
          });
          assert.strictEqual(rOk.status, 200);
          const okBody: any = await rOk.json();
          assert.strictEqual(okBody.success, true);
          assert.strictEqual(okBody.scope, 'socket');
          assert.strictEqual(okBody.expiresInSeconds, 300);

          const decoded: any = jwt.verify(okBody.token, env.JWT_SECRET, { algorithms: ['HS256'] });
          assert.strictEqual(decoded.scope, 'socket');
          assert.strictEqual(decoded.tv, 1);
          assert.ok(decoded.exp - decoded.iat <= 300, 'Socket token must be short-lived (<= 5m)');

          // Socket-only token MUST be rejected on REST endpoints
          const rRest = await fetch(`${base}/api/auth/me`, {
            headers: { Authorization: `Bearer ${okBody.token}` },
          });
          assert.strictEqual(rRest.status, 401, 'Socket token must not work for REST API');

          // Demo account can mint a socket token for read-only live updates
          const demoJwt = jwt.sign(
            {
              id: String(demoFarmer._id),
              role: 'farmer',
              email: demoFarmer.email,
              isDemo: true,
              tv: 0,
            },
            env.JWT_SECRET,
            { algorithm: 'HS256', expiresIn: '1h' }
          );
          const rDemo = await fetch(`${base}/api/auth/socket-token`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${demoJwt}` },
          });
          assert.strictEqual(rDemo.status, 200);

          // Bumping tokenVersion immediately invalidates the socket token
          assert.strictEqual(await isTokenVersionValid(decoded), true);
          await User.updateOne({ _id: farmerA._id }, { $inc: { tokenVersion: 1 } });
          assert.strictEqual(await isTokenVersionValid(decoded), false);
        } finally {
          await new Promise<void>((resolve) => server.close(() => resolve()));
        }

        // useIoT never stores tokens in browser storage and requests /auth/socket-token
        const useIoTSrc = fs.readFileSync(
          path.resolve(__dirname, '../../../Frontend/src/hooks/useIoT.ts'),
          'utf8'
        );
        assert.ok(useIoTSrc.includes('/auth/socket-token'));
        assert.strictEqual(/\blocalStorage\s*[.[]/.test(useIoTSrc), false);
        assert.strictEqual(/\bsessionStorage\s*[.[]/.test(useIoTSrc), false);
        assert.strictEqual(useIoTSrc.includes('setInMemoryToken'), false);
      }
    );

    // 4. Soil ingest proximity check & fieldId-scoped unverified duplicate index
    await run(
      'Fix 4: Farmer soil ingest requires coordinates near field and scopes unverified duplicates by fieldId',
      async () => {
        // Coordinates ~130km away (Madurai) rejected for Thanjavur fieldA
        const resFar = mockRes();
        await ingestSoilData(
          {
            user: { id: String(farmerA._id), role: 'farmer', isDemo: false },
            body: {
              fieldId: String(fieldA._id),
              latitude: 9.9252,
              longitude: 78.1198,
              ph: 6.5,
              sampleDate: '2026-05-01T00:00:00.000Z',
            },
          } as any,
          resFar
        );
        assert.strictEqual(resFar.statusCode, 400, 'Far-away coordinates must be rejected');

        // Field without boundary or farm coordinates rejected
        const resNoLoc = mockRes();
        await ingestSoilData(
          {
            user: { id: String(farmerA._id), role: 'farmer', isDemo: false },
            body: {
              fieldId: String(fieldNoLoc._id),
              latitude: 10.7905,
              longitude: 79.1378,
              ph: 6.5,
              sampleDate: '2026-05-01T00:00:00.000Z',
            },
          } as any,
          resNoLoc
        );
        assert.strictEqual(resNoLoc.statusCode, 400, 'Locationless field must be rejected');

        // Valid coordinates inside fieldA succeed as unverified
        const sharedLat = 10.7905;
        const sharedLon = 79.1378;
        const sharedDate = '2026-05-01T00:00:00.000Z';
        const resA1 = mockRes();
        await ingestSoilData(
          {
            user: { id: String(farmerA._id), role: 'farmer', isDemo: false },
            body: {
              fieldId: String(fieldA._id),
              latitude: sharedLat,
              longitude: sharedLon,
              ph: 6.6,
              sampleDate: sharedDate,
              samplingDepthBottomCm: 15,
              status: 'verified',
              source: 'Spoofed Lab',
            },
          } as any,
          resA1
        );
        assert.strictEqual(resA1.statusCode, 201, JSON.stringify(resA1.body));
        assert.strictEqual(resA1.body.data.status, 'unverified');
        assert.strictEqual(resA1.body.data.source, 'farmer_submitted');

        // Duplicate submission on SAME fieldA returns 409
        const resA2 = mockRes();
        await ingestSoilData(
          {
            user: { id: String(farmerA._id), role: 'farmer', isDemo: false },
            body: {
              fieldId: String(fieldA._id),
              latitude: sharedLat,
              longitude: sharedLon,
              ph: 7.2,
              sampleDate: sharedDate,
              samplingDepthBottomCm: 15,
            },
          } as any,
          resA2
        );
        assert.strictEqual(resA2.statusCode, 409, 'Same field duplicate must return 409');

        // Farmer B submitting exact same lat/lon/date/depth on fieldB MUST succeed (not blocked by Farmer A)
        const resB = mockRes();
        await ingestSoilData(
          {
            user: { id: String(farmerB._id), role: 'farmer', isDemo: false },
            body: {
              fieldId: String(fieldB._id),
              latitude: sharedLat,
              longitude: sharedLon,
              ph: 6.9,
              sampleDate: sharedDate,
              samplingDepthBottomCm: 15,
            },
          } as any,
          resB
        );
        assert.strictEqual(
          resB.statusCode,
          201,
          `Farmer B must not be blocked by Farmer A unverified record: ${JSON.stringify(resB.body)}`
        );

        const count = await SoilObservation.countDocuments({ status: 'unverified' });
        assert.strictEqual(count, 2);

        const publicProfile = await SoilDataService.getLatestSoilProfile({
          latitude: sharedLat,
          longitude: sharedLon,
        });
        assert.notStrictEqual(publicProfile.data?.status, 'unverified');
      }
    );

    // 5. safeErr masks raw error.message in weather forecast & Copernicus search
    await run(
      'Fix 5: getLiveWeatherForecast and searchCopernicusScenes mask errors via safeErr in production',
      async () => {
        const logged: any[] = [];
        const origConsoleError = console.error;
        const origWeather = WeatherIngestionService.fetchLiveWeatherForecast;
        const origSearch = CopernicusStacService.searchSentinel2Scenes;
        console.error = (...args: any[]) => logged.push(args);
        (env as any).NODE_ENV = 'production';
        (WeatherIngestionService as any).fetchLiveWeatherForecast = async () => {
          throw new Error('SECRET_WEATHER_INTERNAL_ERR');
        };
        (CopernicusStacService as any).searchSentinel2Scenes = async () => {
          throw new Error('SECRET_COPERNICUS_INTERNAL_ERR');
        };
        try {
          const resW = mockRes();
          await getLiveWeatherForecast({ query: { lat: '10.79', lon: '79.10' } } as any, resW);
          assert.strictEqual(resW.statusCode, 400);
          assert.strictEqual(resW.body.message, 'Failed to fetch live weather forecast.');

          const resS = mockRes();
          await searchCopernicusScenes(
            {
              user: { id: String(farmerA._id), role: 'farmer', isDemo: false },
              body: {
                geometry: {
                  type: 'Polygon',
                  coordinates: [
                    [
                      [79, 10],
                      [79.1, 10],
                      [79.1, 10.1],
                      [79, 10.1],
                      [79, 10],
                    ],
                  ],
                },
                startDate: '2026-01-01',
                endDate: '2026-01-10',
              },
            } as any,
            resS
          );
          assert.strictEqual(resS.statusCode, 400);
          assert.strictEqual(resS.body.message, 'Copernicus STAC search failed.');
          assert.ok(logged.some((a) => a.join(' ').includes('SECRET_WEATHER_INTERNAL_ERR')));
          assert.ok(logged.some((a) => a.join(' ').includes('SECRET_COPERNICUS_INTERNAL_ERR')));
        } finally {
          console.error = origConsoleError;
          (env as any).NODE_ENV = origNodeEnv;
          (WeatherIngestionService as any).fetchLiveWeatherForecast = origWeather;
          (CopernicusStacService as any).searchSentinel2Scenes = origSearch;
        }
      }
    );
  } finally {
    (env as any).NODE_ENV = origNodeEnv;
    Object.defineProperty(dbConfig, 'isDBConnected', {
      value: origIsDbConnected,
      configurable: true,
    });
    if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
    if (modelMongoose !== mongoose && modelMongoose.connection.readyState !== 0) {
      await modelMongoose.disconnect();
    }
    await mongod.stop();
  }

  return results;
}
