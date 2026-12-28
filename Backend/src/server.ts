import express, { Request, Response, NextFunction } from 'express';
import { createServer } from 'http';
import { Server as SocketServer } from 'socket.io';
import cors from 'cors';
import dotenv from 'dotenv';
import helmet from 'helmet';
import morgan from 'morgan';
import compression from 'compression';
import { rateLimit } from 'express-rate-limit';
import hpp from 'hpp';
import crypto from 'crypto';
import { connectDB, isDBConnected } from './config/db';
import { env, getOwnerAdminEmail, validateProductionSecurity } from './config/env';
import { issueActuatorCommand } from './controllers/iot.controller';
import authRoutes from './routes/auth.routes';
import aiRoutes from './routes/ai.routes';
import consultationRoutes from './routes/consultation.routes';
import integrationRoutes from './routes/integration.routes';
import iotRoutes from './routes/iot.routes';
import fieldIntelligenceRoutes from './routes/field-intelligence.routes';
import environmentalDataRoutes from './routes/environmental-data.routes';
import blockchainRoutes from './routes/blockchain.routes';
import farmRoutes from './routes/farm.routes';
import assistantRoutes from './routes/assistant.routes';
import diseaseRoutes from './routes/disease.routes';
import dashboardRoutes from './routes/dashboard.routes';
import intelligenceRoutes from './routes/intelligence.routes';
import reportRoutes from './routes/report.routes';
import operationsRoutes from './routes/operations.routes';
import financeRoutes from './routes/finance.routes';
import knowledgeRoutes from './routes/knowledge.routes';
import marketplaceRoutes from './routes/marketplace.routes';
import equipmentRoutes from './routes/equipment.routes';
import schedulerRoutes from './routes/scheduler.routes';
import { schedulerWorker } from './services/scheduler.worker';
import { blockchain } from './services/blockchain.service';
import {
  extractAuthToken,
  extractCookieToken,
  isRealAdmin,
  isTokenVersionValid,
  registerAllowedOrigins,
  registerSocketRevoker,
} from './middleware/auth';
import { canUserAccessField, verifyDeviceCredential } from './services/iot-domain.service';
import { WeatherIngestionService } from './services/weather-ingestion.service';
import { CropStatisticsService } from './services/crop-statistics.service';
import fs from 'fs';
import path from 'path';

import cluster from 'cluster';
import os from 'os';
import { setIO } from './socket';

console.log(
  `🌱 [INIT] AgriFlux Backend initializing (PID ${process.pid}, Node ${process.version}, ENV=${env.NODE_ENV})...`
);

/**
 * Handle uncaught exceptions and unhandled rejections globally
 * to prevent the entire process from crashing silently.
 */
process.on('uncaughtException', (err) => {
  console.error(`💥 [CRITICAL ERROR] UNCAUGHT EXCEPTION: ${err.name} - ${err.message}`);
  process.exit(1);
});

process.on('unhandledRejection', (err: any) => {
  console.error(`🔥 [CRITICAL ERROR] UNHANDLED REJECTION: ${err.name} - ${err.message}`);
  // Only exit the worker, primary will restart it
  process.exit(1);
});

// Fail fast in production if required security secrets or DB URI are missing/weak
if (env.NODE_ENV === 'production') {
  const securityCheck = validateProductionSecurity();
  if (!securityCheck.valid) {
    console.error('❌ [FATAL SECURITY CONFIG] Production startup aborted:');
    securityCheck.errors.forEach((e) => console.error(`   - ${e}`));
    process.exit(1);
  }
  if (!getOwnerAdminEmail()) {
    console.warn(
      '⚠️  [SECURITY NOTICE] OWNER_ADMIN_EMAIL is not configured; administrator access is disabled for all accounts.'
    );
  }
}

// Connect to Database
connectDB();

// CORS Configuration — exact known origins only (no wildcard subdomains, no dev allow-all)
const allowedOrigins = new Set<string>(
  [
    env.FRONTEND_URL,
    'https://agriflux.vercel.app',
    'https://agri-flux-sandy.vercel.app',
    ...(env.NODE_ENV !== 'production'
      ? [
          'http://localhost:3000',
          'http://127.0.0.1:3000',
          'http://localhost:4173',
          'http://127.0.0.1:4173',
        ]
      : []),
  ].filter((o): o is string => Boolean(o))
);

const app = express();
registerAllowedOrigins(allowedOrigins);
// Client -> Vercel Edge Proxy -> Render Proxy -> Express = 2 hops in production.
app.set('trust proxy', env.NODE_ENV === 'production' ? 2 : 1);
const isAllowedOrigin = (origin?: string): boolean => {
  if (!origin) return true;
  return allowedOrigins.has(origin);
};

app.use(
  cors({
    origin: (origin, callback) => {
      if (isAllowedOrigin(origin)) {
        callback(null, true);
      } else {
        callback(new Error('Not allowed by CORS'));
      }
    },
    credentials: true,
  })
);

import jwt from 'jsonwebtoken';

const httpServer = createServer(app);
const io = new SocketServer(httpServer, {
  cors: {
    origin: (origin, callback) => {
      if (isAllowedOrigin(origin)) {
        callback(null, true);
      } else {
        callback(new Error('Not allowed by CORS'));
      }
    },
    methods: ['GET', 'POST'],
    credentials: true,
  },
});
setIO(io);

/**
 * Socket.IO Handshake Auth Middleware
 * Rejects unauthenticated connections.
 * Accepts either:
 *  - Valid user JWT (HS256) in auth.token or Authorization Bearer header
 *  - Valid hardware device API key (auth.apiKey or x-iot-api-key header) using constant-time compare
 */
registerSocketRevoker((userId: string) => {
  io.in(`user:${userId}`).disconnectSockets(true);
});

io.use(async (socket, next) => {
  const token =
    (socket.handshake.auth?.token as string) ||
    socket.handshake.headers?.authorization?.replace('Bearer ', '') ||
    extractCookieToken(socket.handshake.headers?.cookie);

  if (token) {
    try {
      const decoded: any = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] });
      if (!(await isTokenVersionValid(decoded))) {
        return next(new Error('Unauthorized: session has been revoked. Please sign in again.'));
      }
      if (decoded?.role === 'admin' && !isRealAdmin(decoded)) {
        return next(
          new Error(
            'Forbidden: administrator access is restricted to the designated owner account.'
          )
        );
      }
      (socket as any).user = decoded;
      (socket as any).authType = 'user';
      return next();
    } catch {
      return next(new Error('Unauthorized: invalid or expired JWT token.'));
    }
  }

  const deviceKey =
    (socket.handshake.auth?.apiKey as string) ||
    (socket.handshake.headers?.['x-iot-api-key'] as string);
  const deviceId = String(
    socket.handshake.auth?.deviceId || socket.handshake.headers?.['x-device-id'] || ''
  );

  if (deviceKey && deviceId) {
    const devAuth = await verifyDeviceCredential(deviceId, deviceKey);
    if (devAuth.authenticated && devAuth.device) {
      (socket as any).deviceId = devAuth.device.deviceId;
      (socket as any).authType = 'device';
      return next();
    }
    if (
      devAuth.reason &&
      (devAuth.reason.includes('revoked') || devAuth.reason.includes('Invalid device'))
    ) {
      return next(new Error(`Unauthorized: ${devAuth.reason}`));
    }
  }

  const allowLegacy = env.NODE_ENV !== 'production' || process.env.ALLOW_LEGACY_IOT_KEY === 'true';
  const expectedKey =
    process.env.IOT_API_KEY || (env.NODE_ENV === 'production' ? '' : 'agriflux-iot-key-dev');

  if (allowLegacy && deviceKey && expectedKey) {
    const providedHash = crypto.createHash('sha256').update(deviceKey).digest();
    const expectedHash = crypto.createHash('sha256').update(expectedKey).digest();
    if (crypto.timingSafeEqual(providedHash, expectedHash)) {
      (socket as any).deviceId = deviceId || 'esp32-node-01';
      (socket as any).authType = 'device';
      return next();
    }
  }

  return next(new Error('Unauthorized: valid JWT token or IoT device key required.'));
});

/**
 * Socket.IO Connection Handler (Scoped Rooms + Unified Safety Interlock)
 */
io.on('connection', (socket) => {
  const authType = (socket as any).authType;
  const user = (socket as any).user;
  const deviceId = (socket as any).deviceId;

  if (authType === 'device' && deviceId) {
    socket.join(`device:${deviceId}`);
    console.log(`🔌 [SOCKET] IoT device connected: ${deviceId} (socket: ${socket.id})`);
  } else if (user) {
    socket.join(`user:${user.id}`);
    if (isRealAdmin(user)) {
      socket.join('role:admin');
    } else if (user.role === 'agronomist' && user.isDemo !== true) {
      socket.join('role:agronomist');
    }
    console.log(
      `🔌 [SOCKET] Client connected: ${socket.id} (user: ${user.id}, role: ${user.role})`
    );
  }

  // Validate field room membership against persistent Field ownership
  socket.on('join-field', async (requestedFieldId: unknown) => {
    if (authType !== 'user' || !user) return;
    if (typeof requestedFieldId !== 'string' || !/^[a-zA-Z0-9_-]{1,64}$/.test(requestedFieldId)) {
      return;
    }
    const allowed = await canUserAccessField(user, requestedFieldId);
    if (!allowed) {
      socket.emit('room-error', {
        success: false,
        message: `Forbidden: not authorized to join field room "${requestedFieldId}".`,
      });
      return;
    }
    socket.join(`field:${requestedFieldId}`);
  });

  // Route WebSocket actuator controls through the SAME backend safety interlock as REST
  socket.on('iot-control', async (data) => {
    const socketUser = (socket as any).user;
    if (
      authType !== 'user' ||
      !socketUser ||
      !(socketUser.role === 'farmer' || isRealAdmin(socketUser))
    ) {
      console.warn(`⚠️ [SOCKET] Unauthorized iot-control attempt from socket ${socket.id}`);
      socket.emit('iot-control-error', {
        success: false,
        message: 'Unauthorized: actuator control requires valid farmer/admin token.',
      });
      return;
    }

    if (!(await isTokenVersionValid(socketUser))) {
      socket.emit('iot-control-error', {
        success: false,
        message: 'Session has been revoked. Please sign in again.',
      });
      socket.disconnect(true);
      return;
    }

    const result = await issueActuatorCommand({
      pumpStatus: Boolean(data?.pumpStatus),
      deviceId: typeof data?.deviceId === 'string' ? data.deviceId : undefined,
      fieldId: typeof data?.fieldId === 'string' ? data.fieldId : undefined,
      user: socketUser,
      forceOverride: data?.forceOverride === true,
      bypassSafetyInterlock: data?.bypassSafetyInterlock === true,
      channel: 'websocket',
    });

    if (result.statusCode >= 400) {
      socket.emit('iot-control-error', result.body);
      return;
    }

    // Cryptographically seal socket actuator dispatch into the audit ledger
    if (result.command) {
      blockchain
        .addBlock('ACTUATOR_OVERRIDE', {
          channel: 'websocket',
          action: result.command.action,
          socketId: socket.id,
          userId: socketUser.id,
          role: socketUser.role,
          targetPumpStatus: result.command.targetPumpStatus,
          commandId: result.command.commandId,
          timestamp: result.command.issuedAt,
        })
        .catch((err) => {
          console.warn('⚠️ [SOCKET ACTUATOR AUDIT] Block append notice:', err.message);
        });
    }

    socket.emit('iot-control-accepted', result.body);
  });

  socket.on('disconnect', () => {
    console.log(`🔌 [SOCKET] Client disconnected: ${socket.id}`);
  });
});

/**
 * Export io instance for use in other files
 */
export { io };

const PORT = env.PORT;

// Global Middleware
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'none'"],
        frameAncestors: ["'none'"],
        baseUri: ["'none'"],
        formAction: ["'none'"],
      },
    },
    crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  })
);
app.use(hpp());
app.use(compression());

// Request correlation ID for distributed log tracing & observability (never logs secrets)
app.use((req: Request, res: Response, next: NextFunction) => {
  const incoming = req.header('x-request-id');
  const requestId =
    incoming && /^[a-zA-Z0-9_-]{1,64}$/.test(incoming.trim())
      ? incoming.trim()
      : crypto.randomUUID();
  (req as any).requestId = requestId;
  res.setHeader('X-Request-Id', requestId);
  next();
});

app.use(morgan(env.NODE_ENV === 'production' ? 'combined' : 'dev'));

// Rate Limiting: all /api/* traffic stays on the 500 / 10 min global limiter except the 3
// hardware endpoints below, which apply their 3000 / 10 min bucket ONLY AFTER cryptographic
// device verification inside iot.routes.ts (dummy headers stay capped at 500 / 10 min per IP).
const limiter = rateLimit({
  windowMs: 10 * 60 * 1000, // 10 minutes
  max: 500,
  message: { success: false, message: 'Too many requests, please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
});

const isHardwareDeviceRoute = (req: Request): boolean => {
  const pathOnly = (req.originalUrl || '').split('?')[0];
  return (
    (req.method === 'POST' && pathOnly === '/api/iot-data') ||
    (req.method === 'POST' && pathOnly === '/api/iot-data/actuator-ack') ||
    (req.method === 'GET' && pathOnly === '/api/iot-data/pending-command')
  );
};

app.use('/api/', (req, res, next) =>
  isHardwareDeviceRoute(req) ? next() : limiter(req, res, next)
);

// Route-scoped higher JSON limit for base64 leaf image uploads only (keeps 50kb globally)
app.use('/api/disease/predict', express.json({ limit: '15mb' }));
app.use(express.json({ limit: '50kb' }));
app.use(express.urlencoded({ extended: true, limit: '50kb' }));

/**
 * Strict NoSQL Injection Sanitizer
 * Recursively strips MongoDB operator keys ($gt, $ne, etc.) and dot notation from all requests.
 */
const sanitizeNoSQL = (obj: any): any => {
  if (!obj || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map(sanitizeNoSQL);
  const clean: Record<string, any> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (
      key.startsWith('$') ||
      key.includes('.') ||
      key === '__proto__' ||
      key === 'constructor' ||
      key === 'prototype'
    ) {
      continue;
    }
    clean[key] = sanitizeNoSQL(value);
  }
  return clean;
};

app.use((req: Request, _res: Response, next: NextFunction) => {
  if (req.body) req.body = sanitizeNoSQL(req.body);
  if (req.query) req.query = sanitizeNoSQL(req.query);
  if (req.params) req.params = sanitizeNoSQL(req.params);
  next();
});

// Lightweight Readiness Probe (strictly minimal public status)
app.get(['/ready', '/api/ready'], (_req: Request, res: Response) => {
  const ready = isDBConnected || env.NODE_ENV !== 'production';
  return res.status(ready ? 200 : 503).json({
    ready,
    status: ready ? 'ready' : 'unavailable',
    timestamp: new Date().toISOString(),
  });
});

// Returns true only for an authenticated real owner admin (never throws on health checks)
const isHealthCallerOwnerAdmin = async (req: Request): Promise<boolean> => {
  try {
    const token = extractAuthToken(req);
    if (!token) return false;
    const decoded: any = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] });
    if (decoded?.scope === 'socket') return false;
    if (!(await isTokenVersionValid(decoded))) return false;
    return isRealAdmin(decoded);
  } catch {
    return false;
  }
};

// Public Health Probe: minimal status for anonymous/non-admin callers; full diagnostics for owner admin
app.get(['/health', '/api/health'], async (req: Request, res: Response) => {
  const bHealth = blockchain.getHealthStatus();

  // Determine overall status truthfully:
  // healthy: DB connected AND blockchain healthy
  // degraded: DB connected but blockchain degraded, OR DB disconnected in dev
  // unavailable: DB disconnected in production, OR blockchain unavailable
  let overallStatus: 'healthy' | 'degraded' | 'unavailable' = 'healthy';

  if (!isDBConnected) {
    overallStatus = env.NODE_ENV === 'production' ? 'unavailable' : 'degraded';
  } else if (bHealth.status === 'degraded') {
    overallStatus = 'degraded';
  } else if (bHealth.status === 'unavailable') {
    overallStatus = 'unavailable';
  }

  const httpStatus = overallStatus === 'unavailable' ? 503 : 200;
  const timestamp = new Date().toISOString();

  if (!(await isHealthCallerOwnerAdmin(req))) {
    return res.status(httpStatus).json({
      status: overallStatus,
      timestamp,
    });
  }

  const mem = process.memoryUsage();
  return res.status(httpStatus).json({
    status: overallStatus,
    system: 'AgriFlux Backend API',
    environment: env.NODE_ENV === 'production' ? 'production' : 'development',
    uptimeSeconds: Math.floor(process.uptime()),
    workerPid: process.pid,
    memory: {
      rssMb: Math.round(mem.rss / (1024 * 1024)),
      heapUsedMb: Math.round(mem.heapUsed / (1024 * 1024)),
      heapTotalMb: Math.round(mem.heapTotal / (1024 * 1024)),
    },
    database: {
      status: isDBConnected ? 'connected' : 'disconnected',
      storageMode: isDBConnected ? 'mongodb' : 'volatile_in_memory_demo',
    },
    blockchain: {
      status: bHealth.status,
      chainLength: bHealth.chainLength,
      persistedBlocks: bHealth.persistedBlockCount,
      verifiedBlockCount: bHealth.verifiedBlockCount,
      failedBlockIndices: bHealth.failedBlockIndices,
      keyVersionCounts: bHealth.keyVersionCounts,
      storageMode: bHealth.storageMode,
      keySource: bHealth.keySource,
      lastVerifiedAt: bHealth.lastVerifiedAt,
      lastVerificationValid: bHealth.lastVerificationValid,
      degradedReason: bHealth.degradedReason,
      lastBlockHash: blockchain.getLatestBlock()?.hash || 'NONE',
    },
    timestamp,
  });
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/ai', aiRoutes);
app.use('/api/consultations', consultationRoutes);
app.use('/api/integration', integrationRoutes);
app.use('/api/iot-data', iotRoutes);
app.use('/api/field-intelligence', fieldIntelligenceRoutes);
app.use('/api/environmental', environmentalDataRoutes);
app.use('/api/blockchain', blockchainRoutes);
app.use('/api/farms', farmRoutes);
app.use('/api/assistant', assistantRoutes);
app.use('/api/disease', diseaseRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/intelligence', intelligenceRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/operations', operationsRoutes);
app.use('/api/finance', financeRoutes);
app.use('/api/knowledge', knowledgeRoutes);
app.use('/api/marketplace', marketplaceRoutes);
app.use('/api/equipment', equipmentRoutes);
app.use('/api/scheduler', schedulerRoutes);

// Root platform diagnostic endpoint for cloud health checks
app.get('/', (_req: Request, res: Response) => {
  res.status(200).json({
    status: 'online',
    service: 'AgriFlux Backend API',
    version: '2.0.0',
    documentation: '/api',
    healthCheck: '/health',
    timestamp: new Date().toISOString(),
  });
});

// 404
app.use((_req: Request, res: Response) => {
  res.status(404).json({ message: 'Not found' });
});

// Error handler
app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
  const status = err.status || 500;
  const message = err.message || 'Server error';

  if (env.NODE_ENV === 'production') {
    console.error(`[Error] ${err.name}: ${message}`);
  } else {
    console.error(err);
  }

  // Sanitize internal database/system errors in production to prevent information leakage (CWE-209)
  const safeMessage =
    env.NODE_ENV === 'production' && status >= 500
      ? 'An unexpected internal error occurred. Please contact system support.'
      : message;

  res.status(status).json({
    success: false,
    message: safeMessage,
    stack: env.NODE_ENV === 'production' ? undefined : err.stack,
  });
});

/**
 * Container-Aware Deployment:
 * In containerized environments (Render, Railway, Docker, K8s), os.cpus() reports the virtualized
 * host machine core count (e.g. 8-16 cores) rather than container limits. Spawning N workers
 * causes multiple Node processes to exceed the 512MB RAM tier, triggering OOM restarts.
 * We run as a single lean process by default, or respect WEB_CONCURRENCY when explicitly configured.
 */
const WEB_CONCURRENCY = parseInt(process.env.WEB_CONCURRENCY || '1', 10);

if (cluster.isPrimary && env.NODE_ENV === 'production' && WEB_CONCURRENCY > 1) {
  console.log(
    `🚀 Primary process ${process.pid} is running. Spawning ${WEB_CONCURRENCY} workers...`
  );

  for (let i = 0; i < WEB_CONCURRENCY; i++) {
    cluster.fork();
  }

  cluster.on('exit', (worker, code, signal) => {
    console.warn(
      `⚠️  Worker ${worker.process.pid} died (code: ${code}, signal: ${signal}). Spawning replacement...`
    );
    cluster.fork();
  });
} else {
  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(
      `🚀 AgriFlux API Server listening on 0.0.0.0:${PORT} (PID ${process.pid}) [NODE_ENV=${env.NODE_ENV}]`
    );
    console.log(`📡 WebSocket Gateway: ws://0.0.0.0:${PORT}`);
    console.log(`🩺 Health check ready at http://0.0.0.0:${PORT}/health`);
    schedulerWorker.start();

    // Auto-seed historical weather observations if available (capped to protect heap in 512MB RAM containers)
    const weatherCsvCandidates = [
      path.resolve(process.cwd(), '..', 'Data', 'open-meteo-10.79N79.10E59m.csv'),
      path.resolve(process.cwd(), 'Data', 'open-meteo-10.79N79.10E59m.csv'),
      path.resolve(__dirname, '..', '..', 'Data', 'open-meteo-10.79N79.10E59m.csv'),
    ];
    const foundCsv = weatherCsvCandidates.find((p) => fs.existsSync(p));
    if (foundCsv) {
      WeatherIngestionService.ingestOpenMeteoCSV(foundCsv, {
        maxHourlyRows: 720, // 30 days of hourly observations
        maxDailyRows: 365, // 1 year of daily summaries
      })
        .then((res) => {
          console.log(
            `⛅ [WEATHER SEED] Auto-ingested ${res.dailyRecordsImported} daily and ${res.hourlyRecordsImported} hourly observations.`
          );
        })
        .catch((err) => {
          console.warn(`⚠️ [WEATHER SEED] Ingestion notice: ${err.message}`);
        });
    }

    // Auto-seed Directorate of Economics & Statistics (DES) APY data if available
    const apyCandidates = [
      path.resolve(process.cwd(), '..', 'Data', 'horizontal_crop_vertical_year_report.xls'),
      path.resolve(process.cwd(), 'Data', 'horizontal_crop_vertical_year_report.xls'),
      path.resolve(__dirname, '..', '..', 'Data', 'horizontal_crop_vertical_year_report.xls'),
    ];
    const foundApy = apyCandidates.find((p) => fs.existsSync(p));
    if (foundApy) {
      CropStatisticsService.ingestDESReport(foundApy)
        .then((res) => {
          console.log(
            `🌾 [DES APY SEED] Auto-ingested ${res.totalRecordsImported} official crop statistics records.`
          );
        })
        .catch((err) => {
          console.warn(`⚠️ [DES APY SEED] Ingestion notice: ${err.message}`);
        });
    }
  });

  // Graceful Shutdown Handler (Zero In-Flight Request Loss)
  const shutdown = (signal: string) => {
    console.log(`\n🛑 [SHUTDOWN] Received ${signal}. Initiating graceful termination...`);
    schedulerWorker.stop();

    httpServer.close(async () => {
      console.log('🛑 [SHUTDOWN] HTTP/WebSocket listener closed.');
      try {
        const mongoose = await import('mongoose');
        if (mongoose.default.connection.readyState !== 0) {
          await mongoose.default.connection.close(false);
          console.log('🛑 [SHUTDOWN] MongoDB connection closed cleanly.');
        }
      } catch (err: any) {
        console.warn('⚠️ [SHUTDOWN] MongoDB close warning:', err.message);
      }
      console.log('👋 [SHUTDOWN] Process exited gracefully.');
      process.exit(0);
    });

    // Fallback timeout to prevent hanging worker processes
    setTimeout(() => {
      console.error('⚠️ [SHUTDOWN] Forced exit due to shutdown timeout.');
      process.exit(1);
    }, 10000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}
