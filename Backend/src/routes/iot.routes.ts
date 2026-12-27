import { Router, Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import * as iotController from '../controllers/iot.controller';
import { auth, requireRole } from '../middleware/auth';
import { env } from '../config/env';
import { verifyDeviceCredential } from '../services/iot-domain.service';

const router = Router();

/**
 * IoT Device Auth Middleware (Per-Device Credentials + Documented Legacy Transition)
 * 1. If x-device-id and x-iot-api-key are supplied, authenticate against persistent Device registry
 *    using hashed credentials and constant-time comparison (rejects revoked devices, updates lastSeenAt).
 * 2. Legacy shared IOT_API_KEY is accepted ONLY in non-production or when ALLOW_LEGACY_IOT_KEY=true
 *    to support gradual reprovisioning of existing ESP32 nodes.
 * 3. Dashboard users may also authenticate with a valid JWT Bearer token.
 */
const iotDeviceAuth = async (req: Request, res: Response, next: NextFunction) => {
  const apiKey = req.headers['x-iot-api-key'];
  const headerDeviceId = req.headers['x-device-id'];
  const bodyDeviceId = req.body?.deviceId;
  const deviceId =
    typeof headerDeviceId === 'string'
      ? headerDeviceId
      : typeof bodyDeviceId === 'string'
        ? bodyDeviceId
        : '';

  if (typeof apiKey === 'string' && apiKey.length > 0) {
    // Prefer per-device token authentication when deviceId is provided
    if (deviceId) {
      try {
        const result = await verifyDeviceCredential(deviceId, apiKey);
        if (result.authenticated && result.device) {
          (req as any).device = result.device;
          return next();
        }
        // If device is explicitly registered and revoked/invalid, fail closed immediately
        if (
          result.reason &&
          (result.reason.includes('revoked') || result.reason.includes('Invalid device'))
        ) {
          return res.status(401).json({ success: false, message: result.reason });
        }
      } catch {
        // Fall through only if legacy mode is explicitly permitted
      }
    }

    // Legacy shared key transition path (disabled in production unless ALLOW_LEGACY_IOT_KEY=true)
    const allowLegacy =
      env.NODE_ENV !== 'production' || process.env.ALLOW_LEGACY_IOT_KEY === 'true';
    const expectedKey =
      process.env.IOT_API_KEY || (env.NODE_ENV === 'production' ? '' : 'agriflux-iot-key-dev');

    if (allowLegacy && expectedKey) {
      const hashProvided = crypto.createHash('sha256').update(apiKey).digest();
      const hashExpected = crypto.createHash('sha256').update(expectedKey).digest();
      if (crypto.timingSafeEqual(hashProvided, hashExpected)) {
        (req as any).legacyDeviceAuth = true;
        return next();
      }
    }
  }

  // Allow JWT-authenticated dashboard users to push test data
  const bearer = req.headers['authorization'];
  if (bearer) return auth(req, res, next);

  return res.status(401).json({
    success: false,
    message:
      'Unauthorized: valid per-device credential (x-device-id + x-iot-api-key) or JWT token required.',
  });
};

/**
 * POST /api/iot-data
 * Receives real-time sensor data from ESP32 nodes.
 * Requires per-device credential (hardware) or JWT Bearer (test/dashboard).
 */
router.post('/', iotDeviceAuth, iotController.postIoTData);

/**
 * POST /api/iot-data/control
 * Remote pump control from authenticated dashboard users (Farmer/Admin only).
 * Requires JWT Bearer token and records persistent command state machine.
 */
router.post('/control', auth, requireRole('farmer', 'admin'), iotController.controlPump);

/**
 * POST /api/iot-data/actuator-ack
 * Physical acknowledgement from ESP32 hardware or simulator.
 */
router.post('/actuator-ack', iotDeviceAuth, iotController.acknowledgeActuator);

/**
 * GET /api/iot-data/pending-command
 * Polled by the ESP32 to receive pump commands (per-device credential only).
 */
router.get('/pending-command', iotDeviceAuth, iotController.getPendingCommand);

/**
 * GET /api/iot-data/actuator-state
 * Current actuator state machine status (authenticated farmers/specialists only).
 */
router.get('/actuator-state', auth, iotController.getActuatorState);

/**
 * GET /api/iot-data/commands
 * Persistent actuator command history (authenticated, owner-scoped).
 */
router.get('/commands', auth, iotController.getCommandHistory);

/**
 * GET /api/iot-data
 * Latest sensor reading — requires JWT authentication to prevent unauthorized telemetry access.
 */
router.get('/', auth, iotController.getIoTData);
router.get('/history', auth, iotController.getIoTHistory);

export default router;
