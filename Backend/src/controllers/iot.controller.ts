import { Request, Response } from 'express';
import crypto from 'crypto';
import mongoose from 'mongoose';
import { getIO } from '../socket';
import IoTReading from '../../../Database/Models/IoTReading';
import ActuatorCommandModel from '../../../Database/Models/ActuatorCommand';
import Device from '../../../Database/Models/Device';
import Field from '../../../Database/Models/Field';
import { isDBConnected } from '../config/db';
import {
  canUserAccessField,
  getAssignedFarmerIdsForAgronomist,
} from '../services/iot-domain.service';
import { isRealAdmin } from '../middleware/auth';
import { evaluateTelemetryQuality } from '../types/telemetry';
import { safeErr } from '../utils/errors';

const COMMAND_EXPIRY_MS = Math.max(
  5000,
  parseInt(process.env.ACTUATOR_COMMAND_EXPIRY_MS || '15000', 10) || 15000
);

/**
 * AgriFlux IoT Intelligence Controller
 * -----------------------------------
 * Manages real-time data flow from ESP32 nodes to the AgriFlux dashboard.
 * Supports persistent telemetry storage in MongoDB with memory fallback.
 */

export interface IoTReadingData {
  deviceId: string;
  fieldId?: string;
  farmId?: string;
  userId?: string;
  moisture: number;
  temperature: number;
  humidity: number;
  pumpStatus: boolean;
  isSimulated: boolean;
  status: 'healthy' | 'warning' | 'critical' | 'sensor_fault';
  timestamp: string;
  isOnline: boolean;
}

// In-memory buffer for latest readings (retained for demo mode / quick access)
let latestIoTData: IoTReadingData = {
  deviceId: 'esp32-node-01',
  fieldId: 'field-01',
  moisture: 45.0,
  temperature: 24.5,
  humidity: 62.0,
  pumpStatus: false,
  isSimulated: false,
  status: 'healthy',
  timestamp: new Date().toISOString(),
  isOnline: true,
};

// In-memory historical ring buffer (last 50 readings for fallback)
const inMemoryHistory: IoTReadingData[] = [latestIoTData];

/**
 * Field-scoped in-memory reading accessor for memory-mode and unit test environments.
 * Strictly enforces field scoping: returns null if no reading matches the requested field.
 */
export const getInMemoryIoTReading = (
  fieldId?: string,
  deviceId?: string
): IoTReadingData | null => {
  if (!fieldId && !deviceId) return latestIoTData;
  const match = inMemoryHistory.find(
    (r) =>
      (fieldId && (r.fieldId === fieldId || r.deviceId === fieldId)) ||
      (deviceId && r.deviceId === deviceId)
  );
  return match || null;
};

// Actuator command state machine
export interface ActuatorCommand {
  commandId: string;
  deviceId: string;
  action: 'ACTIVATE_PUMP' | 'DEACTIVATE_PUMP';
  targetPumpStatus: boolean;
  issuedAt: string;
  issuedBy: string;
  status: 'requested' | 'accepted' | 'acknowledged' | 'failed' | 'timed_out';
  acknowledgedAt?: string;
  executionMetrics?: {
    flowRateLpm?: number;
    durationSeconds?: number;
  };
  failureReason?: string;
  fieldId?: string;
  userId?: string;
}

let activeActuatorCommand: ActuatorCommand | null = null;
const commandHistory: ActuatorCommand[] = [];

export interface IssueActuatorCommandInput {
  pumpStatus: boolean;
  deviceId?: string;
  fieldId?: string;
  user?: { id?: string; email?: string; role?: string; isDemo?: boolean };
  forceOverride?: boolean;
  bypassSafetyInterlock?: boolean;
  channel?: 'rest' | 'websocket';
}

export interface IssueActuatorCommandResult {
  statusCode: number;
  body: Record<string, any>;
  command?: ActuatorCommand;
}

/**
 * Shared safety-interlock actuator command service used by BOTH REST and WebSocket endpoints.
 * Enforces:
 * - Authorized operator role (farmer/admin)
 * - Fresh root-zone telemetry (<15m) required for pump activation (deactivation always allowed)
 * - forceOverride / bypassSafetyInterlock NEVER permitted for farmer accounts (admin-only with audit log)
 * - Scoped Socket.IO room broadcasts (never global)
 */
export const issueActuatorCommand = async (
  input: IssueActuatorCommandInput
): Promise<IssueActuatorCommandResult> => {
  const callerIsDemo = Boolean(input.user?.isDemo);
  const actorRole = input.user?.role || '';
  if (input.user && actorRole && !['farmer', 'admin'].includes(actorRole)) {
    return {
      statusCode: 403,
      body: {
        success: false,
        message: 'Forbidden: actuator control requires farmer or admin role.',
      },
    };
  }

  const dbReady =
    isDBConnected || mongoose.connection.readyState === 1 || Device.db?.readyState === 1;
  // True once we have verified the target is physical hardware (not a simulator).
  let targetsPhysicalDevice = false;
  const rawDeviceId = input.deviceId ? String(input.deviceId).trim() : '';
  const rawFieldId = input.fieldId ? String(input.fieldId).trim() : '';

  if (dbReady && !isRealAdmin(input.user)) {
    if (!rawFieldId || !rawDeviceId) {
      return {
        statusCode: 400,
        body: {
          success: false,
          message:
            'Both fieldId and deviceId are required for actuator commands. Default device fallback is disabled.',
        },
      };
    }

    const canAccess = await canUserAccessField(input.user, rawFieldId);
    if (!canAccess) {
      return {
        statusCode: 403,
        body: {
          success: false,
          message: 'Forbidden: you do not have access to the target field.',
        },
      };
    }

    const fieldQuery: Record<string, any> = { $or: [{ fieldCode: rawFieldId }] };
    if (mongoose.isValidObjectId(rawFieldId)) fieldQuery.$or.push({ _id: rawFieldId });
    const fieldDoc: any = await Field.findOne(fieldQuery).select('_id ownerId').lean();
    if (!fieldDoc) {
      return {
        statusCode: 404,
        body: { success: false, message: `Field "${rawFieldId}" not found.` },
      };
    }

    const deviceDoc: any = await Device.findOne({ deviceId: rawDeviceId })
      .select('deviceId ownerId fieldId status isSimulated')
      .lean();
    if (!deviceDoc) {
      return {
        statusCode: 404,
        body: { success: false, message: `Device "${rawDeviceId}" not found.` },
      };
    }

    if (String(deviceDoc.ownerId) !== String(input.user?.id)) {
      return {
        statusCode: 403,
        body: {
          success: false,
          message: 'Forbidden: you do not own the target device.',
        },
      };
    }

    if (String(deviceDoc.fieldId) !== String(fieldDoc._id)) {
      return {
        statusCode: 403,
        body: {
          success: false,
          message: 'Forbidden: the specified device does not belong to the target field.',
        },
      };
    }

    if (callerIsDemo && deviceDoc.isSimulated !== true) {
      return {
        statusCode: 403,
        body: {
          success: false,
          message: 'Forbidden: demo accounts may only command simulated demo devices.',
        },
      };
    }

    targetsPhysicalDevice = deviceDoc.isSimulated !== true;
  }

  const targetPumpStatus = Boolean(input.pumpStatus);
  const targetDeviceId = rawDeviceId || 'esp32-node-01';
  const targetFieldId = rawFieldId || (targetDeviceId === 'esp32-node-01' ? 'field-01' : undefined);
  const requestedOverride = input.forceOverride === true || input.bypassSafetyInterlock === true;
  const allowOverride = requestedOverride && isRealAdmin(input.user);

  if (targetPumpStatus === true) {
    let relevantReading: any = null;
    if (
      (isDBConnected || mongoose.connection.readyState === 1 || IoTReading.db?.readyState === 1) &&
      (targetFieldId || targetDeviceId)
    ) {
      try {
        const filter: any = {};
        if (targetFieldId) filter.$or = [{ fieldId: targetFieldId }, { deviceId: targetFieldId }];
        else filter.deviceId = targetDeviceId;
        // Simulated readings must never unlock a physical pump.
        if (targetsPhysicalDevice) filter.isSimulated = { $ne: true };
        relevantReading = await IoTReading.findOne(filter).sort({ createdAt: -1 });
      } catch {
        relevantReading = null;
      }
    }
    if (!relevantReading) {
      relevantReading = inMemoryHistory.find(
        (r: any) =>
          !(targetsPhysicalDevice && r.isSimulated) &&
          ((targetFieldId && (r.fieldId === targetFieldId || r.deviceId === targetFieldId)) ||
            (targetDeviceId && r.deviceId === targetDeviceId))
      );
      if (
        !relevantReading &&
        !targetsPhysicalDevice &&
        (!targetFieldId || targetFieldId === 'field-01')
      ) {
        relevantReading = latestIoTData;
      }
    }

    const quality = evaluateTelemetryQuality(relevantReading);

    // Security rule: farmers/non-owner admins/demo accounts are NEVER allowed to bypass the irrigation safety interlock
    if (requestedOverride && !isRealAdmin(input.user)) {
      return {
        statusCode: 403,
        body: {
          success: false,
          safetyInterlock: 'OVERRIDE_FORBIDDEN_FOR_ROLE',
          message:
            'Forbidden: safety interlock overrides cannot be executed by farmer accounts. Verify fresh sensor telemetry (<15m) or request administrator review.',
        },
      };
    }

    if (
      !allowOverride &&
      (quality.isStale ||
        quality.quality === 'stale' ||
        quality.quality === 'missing' ||
        quality.quality === 'invalid')
    ) {
      return {
        statusCode: 422,
        body: {
          success: false,
          safetyInterlock: 'TRIPPED_STALE_TELEMETRY',
          message: `Actuator Safety Interlock: Pump activation refused. Root-zone telemetry for field "${targetFieldId || targetDeviceId}" is ${quality.quality} (${quality.freshnessMinutes >= 0 ? quality.freshnessMinutes + 'm old' : 'no reading'}). Fresh measurement (<15m) required before initiating irrigation.`,
          telemetryQuality: quality.quality,
          freshnessMinutes: quality.freshnessMinutes,
          requiredAction:
            'Verify field sensors and wait for a fresh reading (<15m). Only administrators may issue audited emergency overrides.',
        },
      };
    }
  }

  const commandId = 'cmd_' + crypto.randomUUID().substring(0, 10);
  const issuedBy = input.user?.email || input.user?.id || 'authenticated_operator';
  const issuedAt = new Date().toISOString();

  const command: ActuatorCommand = {
    commandId,
    deviceId: targetDeviceId,
    action: targetPumpStatus ? 'ACTIVATE_PUMP' : 'DEACTIVATE_PUMP',
    targetPumpStatus,
    issuedAt,
    issuedBy,
    status: 'accepted',
    fieldId: targetFieldId,
    userId: input.user?.id,
  };

  activeActuatorCommand = command;
  commandHistory.unshift(command);
  if (commandHistory.length > 50) commandHistory.pop();

  // Persist command lifecycle to MongoDB when connected (REQUESTED -> VALIDATED -> SENT)
  const expiresAt = new Date(Date.now() + COMMAND_EXPIRY_MS);
  if (isDBConnected || mongoose.connection.readyState === 1) {
    try {
      await ActuatorCommandModel.create({
        commandId,
        deviceId: targetDeviceId,
        fieldId: targetFieldId,
        requestedBy: issuedBy,
        action: command.action,
        targetPumpStatus,
        validationStatus: 'PASSED',
        status: 'SENT',
        channel: input.channel || 'rest',
        issuedAt: new Date(issuedAt),
        expiresAt,
        auditTrail: [
          {
            status: 'REQUESTED',
            at: new Date(issuedAt),
            note: `Issued via ${input.channel || 'rest'}`,
          },
          {
            status: 'VALIDATED',
            at: new Date(issuedAt),
            note: allowOverride
              ? `Admin safety override by ${issuedBy}`
              : 'Safety interlock passed',
          },
          { status: 'SENT', at: new Date(issuedAt), note: 'Dispatched to device room' },
        ],
      });
    } catch (persistErr: any) {
      console.warn(
        `⚠️ [IoT ACTUATOR] Could not persist command ${commandId}: ${persistErr.message}`
      );
    }
  }

  console.log(
    `📡 [IoT ACTUATOR] Command issued (${input.channel || 'rest'}): ${command.action} (${commandId}) by ${issuedBy}. Pending hardware ACK.`
  );

  // Scoped room broadcast: NEVER broadcast actuator commands globally
  const io = getIO();
  if (io) {
    const payload = {
      commandId,
      deviceId: targetDeviceId,
      fieldId: targetFieldId,
      action: command.action,
      targetPumpStatus,
      issuedAt,
      issuedBy: input.user?.id,
    };
    const targets = io.to(`device:${targetDeviceId}`).to('role:admin');
    if (targetFieldId) targets.to(`field:${targetFieldId}`);
    if (input.user?.id) targets.to(`user:${input.user.id}`);
    targets.emit('iot-control', payload);
  }

  return {
    statusCode: 202,
    command,
    body: {
      success: true,
      message: `Actuator command transmitted to field gateway (${command.action}). Physical state pending hardware acknowledgement.`,
      commandId,
      commandState: 'accepted',
      actuatorState: 'pending_acknowledgement',
      targetPumpStatus,
      disclaimer:
        'Safety Protocol: Actuator command has been queued. AgriFlux does NOT assume physical water flow until the ESP32 node confirms switch contact.',
    },
  };
};

/**
 * Broadcast real-time update to scoped Socket.IO rooms only (never globally).
 */
const emitScopedTelemetry = (event: string, payload: Record<string, any>) => {
  const io = getIO();
  if (!io) return;
  // Agronomists only receive data through field rooms they joined after a consultation check.
  let emitter = io.to('role:admin');
  if (payload.deviceId) emitter = emitter.to(`device:${payload.deviceId}`);
  if (payload.fieldId) emitter = emitter.to(`field:${payload.fieldId}`);
  if (payload.userId) emitter = emitter.to(`user:${payload.userId}`);
  emitter.emit(event, payload);
};
export const postIoTData = async (req: Request, res: Response) => {
  try {
    const {
      moisture,
      temperature,
      humidity,
      pumpStatus,
      deviceId,
      fieldId,
      farmId,
      userId,
      isSimulated,
    } = req.body;

    // Strict validation: missing fields must NOT silently coerce to zero
    if (moisture === undefined || moisture === null || isNaN(Number(moisture))) {
      return res.status(400).json({
        success: false,
        message: 'Invalid sensor payload: numeric moisture (0-100%) is required.',
      });
    }

    if (temperature === undefined || temperature === null || isNaN(Number(temperature))) {
      return res.status(400).json({
        success: false,
        message: 'Invalid sensor payload: numeric temperature in Celsius is required.',
      });
    }

    if (humidity === undefined || humidity === null || isNaN(Number(humidity))) {
      return res.status(400).json({
        success: false,
        message: 'Invalid sensor payload: numeric humidity (0-100%) is required.',
      });
    }

    const numMoisture = Number(moisture);
    const numTemp = Number(temperature);
    const numHumidity = Number(humidity);

    // Physical range checks
    if (numMoisture < 0 || numMoisture > 100) {
      return res.status(400).json({
        success: false,
        message: `Soil moisture value ${numMoisture}% out of physical range [0, 100].`,
      });
    }

    if (numTemp < -10 || numTemp > 60) {
      return res.status(400).json({
        success: false,
        message: `Temperature value ${numTemp}°C out of plausible range [-10, 60].`,
      });
    }

    if (numHumidity < 0 || numHumidity > 100) {
      return res.status(400).json({
        success: false,
        message: `Humidity value ${numHumidity}% out of physical range [0, 100].`,
      });
    }

    // A device credential is authoritative: the payload cannot speak for another node or parcel.
    const authDevice = (req as any).device;
    const authUser = (req as any).user;
    if (authDevice && deviceId && String(deviceId) !== String(authDevice.deviceId)) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: device credential does not match the payload deviceId.',
      });
    }

    const targetDeviceId = String(authDevice?.deviceId || deviceId || 'esp32-node-01');
    let targetFieldId = !authDevice && fieldId ? String(fieldId).trim() : undefined;
    let targetFarmId = !authDevice && farmId ? String(farmId).trim() : undefined;
    let deviceOwnerId: string | undefined;
    let targetSimulated = Boolean(isSimulated);
    const dbReady =
      isDBConnected || mongoose.connection.readyState === 1 || Device.db?.readyState === 1;

    if (authDevice) {
      if (authDevice.fieldId) targetFieldId = String(authDevice.fieldId);
      if (authDevice.farmId) targetFarmId = String(authDevice.farmId);
      if (authDevice.ownerId) deviceOwnerId = String(authDevice.ownerId);
    }

    // Identity binding: reject cross-user spoofing before touching the device registry
    if (
      authUser?.role === 'farmer' &&
      !authDevice &&
      userId &&
      String(userId) !== String(authUser.id)
    ) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: Cannot submit IoT telemetry for an unauthorized user ID.',
      });
    }

    // Hand-posted readings (dashboard login, no device credential) are only for your own
    // simulators. Otherwise any account could fake "fresh" data and unlock someone's pump.
    const handPosted = Boolean(authUser) && !authDevice && !isRealAdmin(authUser);
    if (handPosted && !dbReady && process.env.NODE_ENV === 'production') {
      return res.status(503).json({
        success: false,
        message: 'Device registry unavailable; reading cannot be verified.',
      });
    }

    if (!authDevice && dbReady) {
      let devRecord: any = null;
      try {
        devRecord = await Device.findOne({ deviceId: targetDeviceId })
          .select('fieldId farmId ownerId isSimulated')
          .lean();
      } catch {
        devRecord = null;
      }
      if (handPosted) {
        const allowed =
          devRecord &&
          String(devRecord.ownerId) === String(authUser.id) &&
          devRecord.isSimulated === true &&
          (!targetFieldId || targetFieldId === String(devRecord.fieldId));
        if (!allowed) {
          return res.status(403).json({
            success: false,
            message:
              'Forbidden: sensor readings for a physical device must be sent by that device.',
          });
        }
        targetSimulated = true;
      }
      if (devRecord) {
        if (!targetFieldId && devRecord.fieldId) targetFieldId = String(devRecord.fieldId);
        if (!targetFarmId && devRecord.farmId) targetFarmId = String(devRecord.farmId);
        if (devRecord.ownerId) deviceOwnerId = String(devRecord.ownerId);
      }
    }
    if (
      !targetFieldId &&
      targetDeviceId === 'esp32-node-01' &&
      !isDBConnected &&
      Device.db?.readyState !== 1
    ) {
      targetFieldId = 'field-01';
    }
    const targetPumpStatus = Boolean(pumpStatus);
    const targetUserId: string | undefined = authDevice
      ? deviceOwnerId
      : authUser?.id || (userId ? String(userId) : deviceOwnerId);

    let sensorStatus: 'healthy' | 'warning' | 'critical' | 'sensor_fault' = 'healthy';
    if (numMoisture < 25) {
      sensorStatus = 'critical';
    } else if (numMoisture < 40 || numTemp > 38) {
      sensorStatus = 'warning';
    }

    let timestamp = new Date().toISOString();
    if (req.body.timestamp) {
      const parsedTime = new Date(req.body.timestamp).getTime();
      if (isNaN(parsedTime)) {
        return res.status(400).json({
          success: false,
          message: `Malformed sensor timestamp: "${req.body.timestamp}".`,
        });
      }
      if (parsedTime > Date.now() + 60000) {
        return res.status(400).json({
          success: false,
          message: `Future-dated sensor timestamp rejected: "${req.body.timestamp}". Clock skew must not exceed 60 seconds.`,
        });
      }
      timestamp = new Date(parsedTime).toISOString();
    }

    latestIoTData = {
      deviceId: targetDeviceId,
      fieldId: targetFieldId,
      farmId: targetFarmId,
      userId: targetUserId,
      moisture: Math.round(numMoisture * 10) / 10,
      temperature: Math.round(numTemp * 10) / 10,
      humidity: Math.round(numHumidity * 10) / 10,
      pumpStatus: targetPumpStatus,
      isSimulated: targetSimulated,
      status: sensorStatus,
      timestamp,
      isOnline: true,
    };

    inMemoryHistory.unshift(latestIoTData);
    if (inMemoryHistory.length > 50) {
      inMemoryHistory.pop();
    }

    // Persist to MongoDB if connected
    let storageDurable = false;
    if (isDBConnected) {
      try {
        await IoTReading.create({
          deviceId: targetDeviceId,
          fieldId: targetFieldId,
          farmId: targetFarmId,
          userId: targetUserId,
          moisture: latestIoTData.moisture,
          temperature: latestIoTData.temperature,
          humidity: latestIoTData.humidity,
          pumpStatus: targetPumpStatus,
          isSimulated: targetSimulated,
          status: sensorStatus,
          rawTimestamp: new Date(timestamp),
        });
        storageDurable = true;
      } catch (dbErr: any) {
        console.warn(`⚠️ [IoT SYNC] Could not persist reading to MongoDB: ${dbErr.message}`);
        storageDurable = false;
      }
    }

    console.log(
      `📡 [IoT SYNC] Synced: M:${latestIoTData.moisture}% T:${latestIoTData.temperature}°C H:${latestIoTData.humidity}% P:${latestIoTData.pumpStatus} [${targetSimulated ? 'SIMULATOR' : 'HARDWARE'}] [Field: ${targetFieldId || 'unscoped'}] [Durable: ${storageDurable}]`
    );

    // Broadcast real-time update to authorized scoped Socket.IO rooms only
    emitScopedTelemetry('iot-update', { ...latestIoTData, storageDurable });

    return res.status(200).json({
      success: true,
      message: 'Telemetry processed successfully',
      storageDurable,
      storageMode: storageDurable ? 'mongodb_persisted' : 'in_memory_buffer',
      isSimulated: targetSimulated,
      receivedAt: timestamp,
      data: latestIoTData,
    });
  } catch (error: any) {
    console.error('❌ [IoT SYNC ERROR]', error.message);
    return res.status(500).json({
      success: false,
      message: 'Internal server error processing IoT data',
    });
  }
};

/**
 * GET /api/iot-data
 * Sends latest sensor reading to frontend
 */
const authorizeIoTRead = async (
  user: { id?: string; email?: string; role?: string; isDemo?: boolean } | undefined,
  fieldId?: string,
  deviceId?: string
): Promise<{ ok: true } | { ok: false; statusCode: number; message: string }> => {
  const dbReady =
    isDBConnected || mongoose.connection.readyState === 1 || Device.db?.readyState === 1;
  if (!dbReady || isRealAdmin(user)) return { ok: true };
  if (!user?.id) {
    return { ok: false, statusCode: 401, message: 'Authentication required.' };
  }
  if (!fieldId && !deviceId) {
    return {
      ok: false,
      statusCode: 400,
      message: 'Query parameter fieldId or deviceId is required.',
    };
  }
  if (fieldId) {
    const allowed = await canUserAccessField(user, fieldId);
    if (!allowed) {
      return { ok: false, statusCode: 403, message: 'Forbidden: field access denied.' };
    }
  }
  if (deviceId) {
    const dev: any = await Device.findOne({ deviceId }).select('ownerId fieldId').lean();
    if (!dev) {
      return { ok: false, statusCode: 404, message: `Device "${deviceId}" not found.` };
    }
    if (String(dev.ownerId) !== String(user.id)) {
      const canViaField = await canUserAccessField(user, String(dev.fieldId));
      if (!canViaField) {
        return { ok: false, statusCode: 403, message: 'Forbidden: device access denied.' };
      }
    }
  }
  return { ok: true };
};

export const getIoTData = async (req: Request, res: Response) => {
  try {
    const fieldId = req.query?.fieldId ? String(req.query.fieldId) : undefined;
    const deviceId = req.query?.deviceId ? String(req.query.deviceId) : undefined;
    const authCheck = await authorizeIoTRead((req as any).user, fieldId, deviceId);
    if (!authCheck.ok) {
      return res.status(authCheck.statusCode).json({ success: false, message: authCheck.message });
    }

    if (fieldId || deviceId) {
      let dbRec: any = null;
      if (isDBConnected) {
        const filter: any = {};
        if (fieldId) {
          filter.$or = [{ fieldId }, { deviceId: fieldId }];
        } else if (deviceId) {
          filter.deviceId = deviceId;
        }
        dbRec = await IoTReading.findOne(filter).sort({ createdAt: -1 });
      }

      const targetRec = dbRec
        ? {
            deviceId: dbRec.deviceId,
            fieldId: dbRec.fieldId,
            moisture: dbRec.moisture,
            temperature: dbRec.temperature,
            humidity: dbRec.humidity,
            pumpStatus: dbRec.pumpStatus,
            isSimulated: dbRec.isSimulated,
            status: dbRec.status,
            timestamp: new Date(dbRec.createdAt || dbRec.rawTimestamp).toISOString(),
          }
        : inMemoryHistory.find(
            (r: any) =>
              (fieldId && (r.fieldId === fieldId || r.deviceId === fieldId)) ||
              (deviceId && r.deviceId === deviceId)
          );

      if (!targetRec) {
        return res.status(404).json({
          success: false,
          message: `No telemetry reading found for requested field "${fieldId || deviceId}". Cross-field fallback suppressed.`,
          data: null,
        });
      }

      const quality = evaluateTelemetryQuality(targetRec);
      const lastUpdate = new Date(targetRec.timestamp).getTime();
      const isOnline = Date.now() - lastUpdate < 30000;

      return res.status(200).json({
        success: true,
        data: {
          ...targetRec,
          isOnline,
          isStale: quality.isStale,
          telemetryQuality: quality.quality,
          freshnessMinutes: quality.freshnessMinutes,
        },
      });
    }

    // Unscoped request: return latest default node telemetry
    const quality = evaluateTelemetryQuality(latestIoTData);
    const lastUpdate = new Date(latestIoTData.timestamp).getTime();
    const isOnline = Date.now() - lastUpdate < 30000;

    return res.status(200).json({
      success: true,
      data: {
        ...latestIoTData,
        isOnline,
        isStale: quality.isStale,
        telemetryQuality: quality.quality,
        freshnessMinutes: quality.freshnessMinutes,
      },
    });
  } catch (error: any) {
    return res.status(500).json({
      success: false,
      message: 'Error fetching IoT data',
    });
  }
};

/**
 * GET /api/iot-data/history
 * Returns historical sensor readings for real-time charting
 */
export const getIoTHistory = async (req: Request, res: Response) => {
  try {
    const limit = Math.min(100, Math.max(5, Number(req.query?.limit) || 20));
    if (
      (req.query?.fieldId !== undefined && typeof req.query.fieldId !== 'string') ||
      (req.query?.deviceId !== undefined && typeof req.query.deviceId !== 'string')
    ) {
      return res.status(400).json({
        success: false,
        message: 'Invalid query parameters: fieldId and deviceId must be strings.',
      });
    }
    const fieldId =
      typeof req.query?.fieldId === 'string' && req.query.fieldId.trim()
        ? req.query.fieldId.trim()
        : undefined;
    const deviceId =
      typeof req.query?.deviceId === 'string' && req.query.deviceId.trim()
        ? req.query.deviceId.trim()
        : undefined;
    const authCheck = await authorizeIoTRead((req as any).user, fieldId, deviceId);
    if (!authCheck.ok) {
      return res.status(authCheck.statusCode).json({ success: false, message: authCheck.message });
    }

    const filter: any = {};
    if (fieldId) {
      filter.$or = [{ fieldId: { $eq: fieldId } }, { deviceId: { $eq: fieldId } }];
    } else if (deviceId) {
      filter.deviceId = { $eq: deviceId };
    }

    if (isDBConnected) {
      const records = await IoTReading.find(filter).sort({ createdAt: -1 }).limit(limit);
      if (records.length > 0) {
        return res.status(200).json({
          success: true,
          source: 'database',
          data: records.reverse(),
        });
      }
    }

    // Fallback to in-memory history matching requested field/device
    const filteredMem = inMemoryHistory.filter(
      (r: any) =>
        (!fieldId && !deviceId) ||
        (fieldId && (r.fieldId === fieldId || r.deviceId === fieldId)) ||
        (deviceId && r.deviceId === deviceId)
    );
    return res.status(200).json({
      success: true,
      source: 'memory_buffer',
      data: filteredMem.slice(0, limit).reverse(),
    });
  } catch (error: any) {
    return res.status(500).json({
      success: false,
      message: 'Error fetching IoT history',
    });
  }
};

/**
 * POST /api/iot-data/control
 * Allows authenticated dashboard clients to issue actuator commands.
 * Creates an ActuatorCommand with status 'accepted'.
 * DOES NOT falsely claim the pump is physically active until hardware acknowledges.
 */
export const controlPump = async (req: Request, res: Response) => {
  try {
    const { pumpStatus, deviceId, fieldId, forceOverride, bypassSafetyInterlock } = req.body;
    if (pumpStatus === undefined || pumpStatus === null) {
      return res.status(400).json({
        success: false,
        message: 'Missing required boolean parameter: pumpStatus (true = ON, false = OFF)',
      });
    }

    const result = await issueActuatorCommand({
      pumpStatus: Boolean(pumpStatus),
      deviceId: deviceId ? String(deviceId) : undefined,
      fieldId: fieldId ? String(fieldId) : undefined,
      user: (req as any).user,
      forceOverride: forceOverride === true,
      bypassSafetyInterlock: bypassSafetyInterlock === true,
      channel: 'rest',
    });

    return res.status(result.statusCode).json(result.body);
  } catch (error: any) {
    console.error('❌ [IoT CONTROL ERROR]', error.message);
    return res.status(500).json({
      success: false,
      message: 'Error issuing actuator control command',
    });
  }
};

/**
 * POST /api/iot-data/actuator-ack
 * Allows ESP32 or simulator to explicitly confirm physical relay activation.
 */
export const acknowledgeActuator = async (req: Request, res: Response) => {
  try {
    const { commandId, status, failureReason, flowRateLpm, durationSeconds } = req.body;

    if (!commandId) {
      return res.status(400).json({
        success: false,
        message: 'Missing required field: commandId',
      });
    }

    let targetCommand =
      activeActuatorCommand && activeActuatorCommand.commandId === commandId
        ? activeActuatorCommand
        : commandHistory.find((c) => c.commandId === commandId);

    // Restart recovery: look up persistent command record in MongoDB if not in memory
    let persistedDoc: any = null;
    if (isDBConnected || mongoose.connection.readyState === 1) {
      try {
        persistedDoc = await ActuatorCommandModel.findOne({
          commandId: { $eq: String(commandId) },
        });
      } catch {
        persistedDoc = null;
      }
    }

    if (!targetCommand && persistedDoc) {
      targetCommand = {
        commandId: persistedDoc.commandId,
        deviceId: persistedDoc.deviceId,
        action: persistedDoc.action,
        targetPumpStatus: persistedDoc.targetPumpStatus,
        issuedAt: new Date(persistedDoc.issuedAt).toISOString(),
        issuedBy: persistedDoc.requestedBy,
        fieldId: persistedDoc.fieldId,
        status:
          persistedDoc.status === 'ACKNOWLEDGED'
            ? 'acknowledged'
            : persistedDoc.status === 'FAILED'
              ? 'failed'
              : persistedDoc.status === 'EXPIRED'
                ? 'timed_out'
                : 'accepted',
      };
    }

    if (!targetCommand) {
      return res.status(404).json({
        success: false,
        message: `Command ID ${commandId} not found or expired.`,
      });
    }

    // A command superseded by a newer one (e.g. STOP after ON) can no longer be confirmed
    if (persistedDoc?.status === 'EXPIRED' && targetCommand.status === 'accepted') {
      targetCommand.status = 'timed_out';
    }

    // Who may confirm: the targeted device itself. A dashboard login may only confirm
    // for its own simulator (or as admin); it can never vouch for physical hardware.
    const authDevice = (req as any).device;
    const authUser = (req as any).user;
    if (authDevice && String(authDevice.deviceId) !== targetCommand.deviceId) {
      return res.status(403).json({
        success: false,
        message: "Forbidden: this device cannot acknowledge another device's command.",
      });
    }
    if (!authDevice && authUser && !isRealAdmin(authUser)) {
      let ownsSimulator = false;
      if (isDBConnected || mongoose.connection.readyState === 1 || Device.db?.readyState === 1) {
        const dev: any = await Device.findOne({ deviceId: targetCommand.deviceId })
          .select('ownerId isSimulated')
          .lean();
        ownsSimulator = Boolean(
          dev && dev.isSimulated === true && String(dev.ownerId) === String(authUser.id)
        );
      } else {
        ownsSimulator = process.env.NODE_ENV !== 'production';
      }
      if (!ownsSimulator) {
        return res.status(403).json({
          success: false,
          message: 'Forbidden: only the field device can confirm this pump command.',
        });
      }
    }

    // Reject acknowledgements for expired commands
    const issuedMs = new Date(targetCommand.issuedAt).getTime();
    const expiresMs = persistedDoc?.expiresAt
      ? new Date(persistedDoc.expiresAt).getTime()
      : issuedMs + COMMAND_EXPIRY_MS;
    if (targetCommand.status === 'accepted' && Date.now() > expiresMs) {
      targetCommand.status = 'timed_out';
      targetCommand.failureReason = 'Command expired before hardware acknowledgement arrived.';
      if (persistedDoc) {
        persistedDoc.status = 'EXPIRED';
        persistedDoc.failureReason = targetCommand.failureReason;
        persistedDoc.auditTrail.push({
          status: 'EXPIRED',
          at: new Date(),
          note: targetCommand.failureReason,
        });
        await persistedDoc.save().catch(() => {});
      }
      return res.status(410).json({
        success: false,
        message: `Command ${commandId} has expired and can no longer be acknowledged.`,
        command: targetCommand,
      });
    }

    if (
      targetCommand.status === 'acknowledged' ||
      targetCommand.status === 'failed' ||
      targetCommand.status === 'timed_out'
    ) {
      return res.status(409).json({
        success: false,
        message: `Command ${commandId} was already processed with status: ${targetCommand.status}. Duplicate acknowledgements rejected.`,
        command: targetCommand,
      });
    }

    const ackDeviceId = req.body.deviceId
      ? String(req.body.deviceId)
      : typeof req.headers?.['x-device-id'] === 'string'
        ? req.headers['x-device-id']
        : undefined;

    if (ackDeviceId && ackDeviceId !== targetCommand.deviceId) {
      return res.status(403).json({
        success: false,
        message: `Forbidden: Device "${ackDeviceId}" is not authorized to acknowledge command targeted to "${targetCommand.deviceId}".`,
      });
    }

    const ackTime = new Date().toISOString();
    const finalStatus: ActuatorCommand['status'] = status === 'failed' ? 'failed' : 'acknowledged';

    // Update target command (handles both the latest active command and in-flight historical commands)
    targetCommand.status = finalStatus;
    targetCommand.acknowledgedAt = ackTime;
    if (failureReason) targetCommand.failureReason = failureReason;
    if (flowRateLpm !== undefined || durationSeconds !== undefined) {
      targetCommand.executionMetrics = {
        flowRateLpm: Math.max(0, Math.min(1000, Number(flowRateLpm) || 0)),
        durationSeconds: Math.max(0, Math.min(86400, Number(durationSeconds) || 0)),
      };
    }

    if (persistedDoc) {
      persistedDoc.status = finalStatus === 'failed' ? 'FAILED' : 'ACKNOWLEDGED';
      persistedDoc.acknowledgedAt = new Date(ackTime);
      if (failureReason) persistedDoc.failureReason = failureReason;
      if (targetCommand.executionMetrics) {
        persistedDoc.executionMetrics = targetCommand.executionMetrics;
      }
      persistedDoc.auditTrail.push({
        status: persistedDoc.status,
        at: new Date(ackTime),
        note: failureReason || `Confirmed by device ${ackDeviceId || targetCommand.deviceId}`,
      });
      await persistedDoc.save().catch(() => {});
    }

    // Also sync activeActuatorCommand if it matches the acknowledged command
    if (activeActuatorCommand && activeActuatorCommand.commandId === commandId) {
      activeActuatorCommand.status = finalStatus;
      activeActuatorCommand.acknowledgedAt = ackTime;
      if (failureReason) activeActuatorCommand.failureReason = failureReason;
      if (targetCommand.executionMetrics) {
        activeActuatorCommand.executionMetrics = targetCommand.executionMetrics;
      }
    }

    // Scope the confirmation to the commanded device, never to whichever node reported last
    const lastReading = getInMemoryIoTReading(undefined, targetCommand.deviceId);
    const confirmedPumpStatus =
      finalStatus === 'acknowledged'
        ? targetCommand.targetPumpStatus
        : Boolean(lastReading?.pumpStatus);

    // Deliberately keep the reading's timestamp: a pump ACK is not a fresh soil measurement
    if (finalStatus === 'acknowledged' && latestIoTData.deviceId === targetCommand.deviceId) {
      latestIoTData = { ...latestIoTData, pumpStatus: confirmedPumpStatus };
    }

    let ackFieldId = targetCommand.fieldId;
    let ackUserId = targetCommand.userId;
    if (isDBConnected || mongoose.connection.readyState === 1) {
      try {
        const dev: any = await Device.findOne({ deviceId: targetCommand.deviceId })
          .select('fieldId ownerId')
          .lean();
        if (dev) {
          ackFieldId = ackFieldId || String(dev.fieldId);
          ackUserId = String(dev.ownerId);
        }
      } catch {
        /* fall back to the values captured when the command was issued */
      }
    }

    console.log(
      `🔌 [IoT ACTUATOR ACK] Command ${commandId} transitioned to ${finalStatus.toUpperCase()} at ${ackTime}`
    );

    // Broadcast confirmation to authorized scoped rooms only
    emitScopedTelemetry('iot-actuator-ack', {
      commandId,
      deviceId: targetCommand.deviceId,
      fieldId: ackFieldId,
      userId: ackUserId,
      status: finalStatus,
      pumpStatus: confirmedPumpStatus,
      acknowledgedAt: ackTime,
    });

    return res.status(200).json({
      success: true,
      message: `Actuator confirmation received: ${finalStatus}`,
      command: targetCommand,
      currentPumpStatus: confirmedPumpStatus,
    });
  } catch (error: any) {
    return res.status(500).json({
      success: false,
      message: 'Failed to process actuator acknowledgement',
    });
  }
};

/**
 * GET /api/iot-data/pending-command
 * Device-credential only. Hardware behind a farm router cannot be reached from the cloud,
 * so the node polls for its newest unexpired command, executes it, then ACKs.
 */
export const getPendingCommand = async (req: Request, res: Response) => {
  try {
    const device = (req as any).device;
    if (!device) {
      return res.status(401).json({ success: false, message: 'Device credential required.' });
    }

    const open: any[] = await ActuatorCommandModel.find({
      deviceId: device.deviceId,
      status: 'SENT',
      expiresAt: { $gt: new Date() },
    })
      .sort({ issuedAt: -1, _id: -1 })
      .limit(20);

    const [newest, ...superseded] = open;
    for (const old of superseded) {
      old.status = 'EXPIRED';
      old.failureReason = 'Superseded by a newer command.';
      old.auditTrail.push({ status: 'EXPIRED', at: new Date(), note: old.failureReason });
      await old.save();
    }

    return res.status(200).json({
      success: true,
      command: newest
        ? {
            commandId: newest.commandId,
            action: newest.action,
            targetPumpStatus: newest.targetPumpStatus,
          }
        : null,
    });
  } catch (error: any) {
    console.error('❌ [IoT PENDING COMMAND ERROR]', error.message);
    return res.status(500).json({ success: false, message: 'Unable to read pending command.' });
  }
};

/**
 * GET /api/iot-data/actuator-state
 * Returns real-time actuator state machine diagnostic
 */
export const getActuatorState = async (req: Request, res: Response) => {
  try {
    if (
      (req.query?.fieldId !== undefined && typeof req.query.fieldId !== 'string') ||
      (req.query?.deviceId !== undefined && typeof req.query.deviceId !== 'string')
    ) {
      return res.status(400).json({
        success: false,
        message: 'Invalid query parameters: fieldId and deviceId must be strings.',
      });
    }
    const fieldId =
      typeof req.query?.fieldId === 'string' && req.query.fieldId.trim()
        ? req.query.fieldId.trim()
        : undefined;
    const deviceId =
      typeof req.query?.deviceId === 'string' && req.query.deviceId.trim()
        ? req.query.deviceId.trim()
        : undefined;
    const authCheck = await authorizeIoTRead((req as any).user, fieldId, deviceId);
    if (!authCheck.ok) {
      return res.status(authCheck.statusCode).json({ success: false, message: authCheck.message });
    }

    const dbReady =
      isDBConnected ||
      mongoose.connection.readyState === 1 ||
      ActuatorCommandModel.db?.readyState === 1;
    if (dbReady && (fieldId || deviceId)) {
      const cmdFilter: Record<string, any> = {};
      if (fieldId) cmdFilter.fieldId = { $eq: fieldId };
      if (deviceId) cmdFilter.deviceId = { $eq: deviceId };
      const latestCmd: any = await ActuatorCommandModel.findOne(cmdFilter)
        .sort({ issuedAt: -1 })
        .lean();
      const readingFilter: Record<string, any> = {};
      if (fieldId)
        readingFilter.$or = [{ fieldId: { $eq: fieldId } }, { deviceId: { $eq: fieldId } }];
      else if (deviceId) readingFilter.deviceId = { $eq: deviceId };
      const latestRec: any = await IoTReading.findOne(readingFilter).sort({ createdAt: -1 }).lean();
      const lastSeenAt = latestRec
        ? new Date(latestRec.createdAt || latestRec.rawTimestamp).toISOString()
        : null;
      return res.status(200).json({
        success: true,
        actuator: {
          physicalPumpStatus: Boolean(latestRec?.pumpStatus),
          isHardwareOnline: lastSeenAt
            ? Date.now() - new Date(lastSeenAt).getTime() < 30000
            : false,
          lastSeenAt,
          activeCommand: latestCmd || null,
          recentCommandsCount: latestCmd ? 1 : 0,
        },
      });
    }

    const now = Date.now();
    // Auto-timeout check (if command pending > 15s without ack)
    if (
      activeActuatorCommand &&
      activeActuatorCommand.status === 'accepted' &&
      now - new Date(activeActuatorCommand.issuedAt).getTime() > 15000
    ) {
      activeActuatorCommand.status = 'timed_out';
      activeActuatorCommand.failureReason =
        'No acknowledgement received from ESP32 field gateway within 15s timeout window.';
    }

    return res.status(200).json({
      success: true,
      actuator: {
        physicalPumpStatus: latestIoTData.pumpStatus,
        isHardwareOnline: latestIoTData.isOnline,
        lastSeenAt: latestIoTData.timestamp,
        activeCommand: activeActuatorCommand,
        recentCommandsCount: commandHistory.length,
      },
    });
  } catch (error: any) {
    return res.status(500).json({
      success: false,
      message: 'Error fetching actuator state',
    });
  }
};

/**
 * GET /api/iot-data/commands
 * Returns persistent actuator command history scoped to the authenticated user (or all for admin).
 */
export const getCommandHistory = async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const limit = Math.min(100, Math.max(1, Number(req.query?.limit) || 25));
    if (
      (req.query?.fieldId !== undefined && typeof req.query.fieldId !== 'string') ||
      (req.query?.deviceId !== undefined && typeof req.query.deviceId !== 'string')
    ) {
      return res.status(400).json({
        success: false,
        message: 'Invalid query parameters: fieldId and deviceId must be strings.',
      });
    }
    const fieldId =
      typeof req.query?.fieldId === 'string' && req.query.fieldId.trim()
        ? req.query.fieldId.trim()
        : undefined;
    const deviceId =
      typeof req.query?.deviceId === 'string' && req.query.deviceId.trim()
        ? req.query.deviceId.trim()
        : undefined;

    const ownerKeys = [user?.email, user?.id].filter(Boolean).map(String);

    if (isDBConnected || mongoose.connection.readyState === 1) {
      const filter: Record<string, any> = {};
      if (!isRealAdmin(user)) {
        if (user?.role === 'agronomist' && !user?.isDemo) {
          const assignedIds = await getAssignedFarmerIdsForAgronomist(user);
          const allowedFieldKeys: string[] = [];
          if (assignedIds.length > 0) {
            const assignedFields = await Field.find({
              ownerId: { $in: assignedIds },
            })
              .select('_id fieldCode')
              .lean();
            for (const f of assignedFields as any[]) {
              if (f?._id) allowedFieldKeys.push(String(f._id));
              if (f?.fieldCode) allowedFieldKeys.push(String(f.fieldCode));
            }
          }
          filter.$or = [
            { requestedBy: { $in: ownerKeys } },
            ...(allowedFieldKeys.length > 0 ? [{ fieldId: { $in: allowedFieldKeys } }] : []),
          ];
        } else {
          filter.requestedBy = { $in: ownerKeys };
        }
      }
      if (fieldId) filter.fieldId = { $eq: fieldId };
      if (deviceId) filter.deviceId = { $eq: deviceId };

      const records = await ActuatorCommandModel.find(filter)
        .sort({ issuedAt: -1 })
        .limit(limit)
        .lean();

      return res.status(200).json({
        success: true,
        source: 'database',
        count: records.length,
        data: records,
      });
    }

    const filtered = commandHistory.filter((c) => {
      if (!isRealAdmin(user)) {
        if (c.issuedBy !== user?.email && c.issuedBy !== user?.id) return false;
      }
      if (fieldId && c.fieldId !== fieldId) return false;
      if (deviceId && c.deviceId !== deviceId) return false;
      return true;
    });

    return res.status(200).json({
      success: true,
      source: 'memory_buffer',
      count: Math.min(filtered.length, limit),
      data: filtered.slice(0, limit),
    });
  } catch (error: any) {
    return res.status(500).json({
      success: false,
      message: 'Error fetching actuator command history',
      error: safeErr(error, 'Internal server error.', 'iot'),
    });
  }
};
