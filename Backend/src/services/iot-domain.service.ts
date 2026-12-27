import crypto from 'crypto';
import mongoose from 'mongoose';
import Device from '../../../Database/Models/Device';
import Field from '../../../Database/Models/Field';
import Consultation from '../../../Database/Models/Consultation';
import User from '../../../Database/Models/User';
import IoTReading from '../../../Database/Models/IoTReading';
import IoTAggregate, { AggregateGranularity } from '../../../Database/Models/IoTAggregate';
import { isDBConnected } from '../config/db';
import { isRealAdmin } from '../middleware/auth';

export const IOT_RAW_RETENTION_DAYS = Math.max(
  1,
  parseInt(process.env.IOT_RAW_RETENTION_DAYS || '90', 10) || 90
);

export const IOT_AUTO_DELETE_ARCHIVED = process.env.IOT_AUTO_DELETE_ARCHIVED === 'true';

/**
 * Generates a cryptographically random per-device credential token.
 * Returned ONCE during provisioning or rotation; never persisted in plaintext.
 */
export function generateDeviceToken(): string {
  return `afdev_${crypto.randomBytes(32).toString('hex')}`;
}

/**
 * Computes SHA-256 hex digest for storing and constant-time comparing device tokens.
 */
export function hashDeviceToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

/**
 * Constant-time token verification against stored SHA-256 hex digest.
 */
export function verifyTokenHash(rawToken: string, storedHash: string): boolean {
  if (!rawToken || !storedHash) return false;
  const candidateBuf = Buffer.from(hashDeviceToken(rawToken), 'hex');
  const storedBuf = Buffer.from(storedHash, 'hex');
  if (candidateBuf.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(candidateBuf, storedBuf);
}

export interface DeviceAuthResult {
  authenticated: boolean;
  reason?: string;
  device?: {
    deviceId: string;
    farmId: string;
    fieldId: string;
    ownerId: string;
    status: string;
  };
}

/**
 * Authenticates a device using per-device credentials stored as hashes in MongoDB.
 * Rejects revoked devices and updates lastSeenAt on valid authentication.
 */
export async function verifyDeviceCredential(
  deviceId: string,
  rawToken: string
): Promise<DeviceAuthResult> {
  if (
    typeof deviceId !== 'string' ||
    typeof rawToken !== 'string' ||
    !deviceId.trim() ||
    !rawToken
  ) {
    return { authenticated: false, reason: 'Missing deviceId or device credential token.' };
  }

  if (!isDBConnected && mongoose.connection.readyState !== 1) {
    return { authenticated: false, reason: 'Persistent device registry unavailable.' };
  }

  const device = await Device.findOne({ deviceId: { $eq: deviceId.trim() } }).select(
    '+credentialHash'
  );
  if (!device) {
    return { authenticated: false, reason: 'Device is not registered.' };
  }

  if (device.status === 'revoked') {
    return { authenticated: false, reason: 'Device credential has been revoked.' };
  }

  if (!verifyTokenHash(rawToken, device.credentialHash)) {
    return { authenticated: false, reason: 'Invalid device credential token.' };
  }

  device.lastSeenAt = new Date();
  if (device.status === 'offline') {
    device.status = 'active';
  }
  await device.save();

  return {
    authenticated: true,
    device: {
      deviceId: device.deviceId,
      farmId: String(device.farmId),
      fieldId: String(device.fieldId),
      ownerId: String(device.ownerId),
      status: device.status,
    },
  };
}

/**
 * Every identifier a consultation may use for this expert. Login tokens carry the Mongo _id,
 * while the expert directory (and therefore bookings) uses the public `id`.
 */
export async function getExpertKeys(user: { id?: string; email?: string }): Promise<string[]> {
  const keys = [String(user.id || ''), user.email || ''];
  if (user.id && mongoose.isValidObjectId(user.id)) {
    const account: any = await User.findById(user.id).select('id email').lean();
    if (account?.id) keys.push(String(account.id));
    if (account?.email) keys.push(String(account.email));
  }
  return Array.from(new Set(keys.filter(Boolean)));
}

/**
 * Returns farmer userId strings that have an active (non-cancelled) consultation assigned to this agronomist.
 */
export async function getAssignedFarmerIdsForAgronomist(user: {
  id?: string;
  email?: string;
}): Promise<string[]> {
  if (!user?.id) return [];
  if (!isDBConnected && mongoose.connection.readyState !== 1 && Consultation.db?.readyState !== 1) {
    return [];
  }
  const expertKeys = await getExpertKeys(user);
  const rows = await Consultation.find({
    expertId: { $in: expertKeys },
    status: { $ne: 'cancelled' },
  })
    .select('userId')
    .lean();
  const ids = new Set<string>();
  for (const row of rows as any[]) {
    if (row?.userId) ids.add(String(row.userId));
  }
  return Array.from(ids);
}

/**
 * Checks whether an authenticated user may access a given field room or record.
 */
export async function canUserAccessField(
  user: { id?: string; email?: string; role?: string; isDemo?: boolean } | undefined,
  fieldIdentifier: string
): Promise<boolean> {
  if (!user?.id) return false;
  const callerIsDemo = Boolean(user.isDemo);
  if (isRealAdmin(user)) return true;
  if (!fieldIdentifier || !/^[a-zA-Z0-9_-]{1,64}$/.test(fieldIdentifier)) return false;

  if (!isDBConnected && mongoose.connection.readyState !== 1 && Field.db?.readyState !== 1) {
    // Allow default pilot field in offline dev/test mode only
    return fieldIdentifier === 'field-01';
  }

  const query: Record<string, any> = {
    $or: [{ fieldCode: fieldIdentifier }],
  };
  if (mongoose.isValidObjectId(fieldIdentifier)) {
    query.$or.push({ _id: fieldIdentifier });
  }

  const field = await Field.findOne(query).select('ownerId').lean();
  if (!field) return false;
  const ownerStr = String((field as any).ownerId);
  if (ownerStr === String(user.id)) return true;

  if (callerIsDemo) {
    // Demo users may never access real users' fields.
    return false;
  }

  if (user.role === 'agronomist') {
    const expertKeys = await getExpertKeys(user);
    const assigned = await Consultation.findOne({
      userId: { $in: [ownerStr, (field as any).ownerId] },
      expertId: { $in: expertKeys },
      status: { $ne: 'cancelled' },
    })
      .select('_id')
      .lean();
    return Boolean(assigned);
  }

  return false;
}

export interface RawTelemetrySample {
  deviceId: string;
  fieldId?: string;
  farmId?: string;
  moisture: number;
  temperature: number;
  humidity: number;
  pumpStatus?: boolean;
  isSimulated?: boolean;
  status?: 'healthy' | 'warning' | 'critical' | 'sensor_fault';
  rawTimestamp?: Date;
  createdAt?: Date;
}

export interface ComputedAggregateBucket {
  deviceId: string;
  fieldId?: string;
  farmId?: string;
  granularity: AggregateGranularity;
  bucketStart: Date;
  sampleCount: number;
  moisture: { min: number; max: number; avg: number };
  temperature: { min: number; max: number; avg: number };
  humidity: { min: number; max: number; avg: number };
  pumpActiveSamples: number;
  simulatedSamples: number;
  qualitySummary: {
    healthy: number;
    warning: number;
    critical: number;
    sensorFault: number;
  };
}

const round2 = (n: number) => Math.round(n * 100) / 100;

function toBucketStart(ts: Date, granularity: AggregateGranularity): Date {
  const d = new Date(ts.getTime());
  d.setUTCMinutes(0, 0, 0);
  if (granularity === 'daily') {
    d.setUTCHours(0);
  }
  return d;
}

/**
 * Pure deterministic rollup function used by both persistent archival and unit tests.
 * Idempotent: identical input samples always yield identical bucket summaries.
 */
export function computeTelemetryAggregates(
  samples: RawTelemetrySample[],
  granularity: AggregateGranularity
): ComputedAggregateBucket[] {
  const buckets = new Map<
    string,
    {
      deviceId: string;
      fieldId?: string;
      farmId?: string;
      bucketStart: Date;
      moistures: number[];
      temps: number[];
      humidities: number[];
      pumpActiveSamples: number;
      simulatedSamples: number;
      qualitySummary: { healthy: number; warning: number; critical: number; sensorFault: number };
    }
  >();

  for (const s of samples) {
    const tsRaw = s.rawTimestamp || s.createdAt;
    if (!tsRaw) continue;
    const ts = new Date(tsRaw);
    if (isNaN(ts.getTime())) continue;

    const bucketStart = toBucketStart(ts, granularity);
    const key = `${s.deviceId}|${s.fieldId || ''}|${granularity}|${bucketStart.toISOString()}`;

    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        deviceId: s.deviceId,
        fieldId: s.fieldId,
        farmId: s.farmId,
        bucketStart,
        moistures: [],
        temps: [],
        humidities: [],
        pumpActiveSamples: 0,
        simulatedSamples: 0,
        qualitySummary: { healthy: 0, warning: 0, critical: 0, sensorFault: 0 },
      };
      buckets.set(key, bucket);
    }

    bucket.moistures.push(Number(s.moisture));
    bucket.temps.push(Number(s.temperature));
    bucket.humidities.push(Number(s.humidity));
    if (s.pumpStatus) bucket.pumpActiveSamples++;
    if (s.isSimulated) bucket.simulatedSamples++;
    if (s.status === 'warning') bucket.qualitySummary.warning++;
    else if (s.status === 'critical') bucket.qualitySummary.critical++;
    else if (s.status === 'sensor_fault') bucket.qualitySummary.sensorFault++;
    else bucket.qualitySummary.healthy++;
  }

  const stats = (arr: number[]) => ({
    min: round2(Math.min(...arr)),
    max: round2(Math.max(...arr)),
    avg: round2(arr.reduce((a, b) => a + b, 0) / arr.length),
  });

  return Array.from(buckets.values()).map((b) => ({
    deviceId: b.deviceId,
    fieldId: b.fieldId,
    farmId: b.farmId,
    granularity,
    bucketStart: b.bucketStart,
    sampleCount: b.moistures.length,
    moisture: stats(b.moistures),
    temperature: stats(b.temps),
    humidity: stats(b.humidities),
    pumpActiveSamples: b.pumpActiveSamples,
    simulatedSamples: b.simulatedSamples,
    qualitySummary: b.qualitySummary,
  }));
}

export interface ArchiveOptions {
  granularity: AggregateGranularity;
  olderThanDays?: number;
  deleteAfterVerify?: boolean;
  /** Injectable writer hook for unit testing failed-archival safety */
  writeAggregates?: (buckets: ComputedAggregateBucket[]) => Promise<number>;
  deleteSourceIds?: (ids: string[]) => Promise<number>;
}

export interface ArchiveResult {
  success: boolean;
  batchId: string;
  sourceCount: number;
  bucketsComputed: number;
  bucketsPersisted: number;
  deletedCount: number;
  error?: string;
}

/**
 * Safely aggregates and archives historical IoT readings.
 * Guarantee: Source readings are NEVER marked/deleted if aggregation persistence fails or mismatches.
 */
export async function archiveHistoricalReadings(options: ArchiveOptions): Promise<ArchiveResult> {
  const batchId = `arch_${crypto.randomUUID().slice(0, 12)}`;
  const cutoffDays = options.olderThanDays ?? IOT_RAW_RETENTION_DAYS;
  const cutoffDate = new Date(Date.now() - cutoffDays * 24 * 60 * 60 * 1000);
  const shouldDelete = options.deleteAfterVerify ?? IOT_AUTO_DELETE_ARCHIVED;

  if (!isDBConnected && mongoose.connection.readyState !== 1 && !options.writeAggregates) {
    return {
      success: false,
      batchId,
      sourceCount: 0,
      bucketsComputed: 0,
      bucketsPersisted: 0,
      deletedCount: 0,
      error: 'Database unavailable: archival aborted without modifying records.',
    };
  }

  const rawRecords = await IoTReading.find({
    createdAt: { $lte: cutoffDate },
    archivedAt: { $exists: false },
  }).lean();

  if (rawRecords.length === 0) {
    return {
      success: true,
      batchId,
      sourceCount: 0,
      bucketsComputed: 0,
      bucketsPersisted: 0,
      deletedCount: 0,
    };
  }

  const buckets = computeTelemetryAggregates(rawRecords as any[], options.granularity);

  let bucketsPersisted: number;
  try {
    if (options.writeAggregates) {
      bucketsPersisted = await options.writeAggregates(buckets);
    } else {
      const ops = buckets.map((b) => ({
        updateOne: {
          filter: {
            deviceId: b.deviceId,
            fieldId: b.fieldId,
            granularity: b.granularity,
            bucketStart: b.bucketStart,
          },
          update: { $set: { ...b, archivedAt: new Date() } },
          upsert: true,
        },
      }));
      const res = await IoTAggregate.bulkWrite(ops as any, { ordered: true });
      bucketsPersisted = (res.upsertedCount || 0) + (res.matchedCount || 0);
    }
  } catch (err: any) {
    // Hard safety guarantee: do NOT delete or mark source readings on write failure
    return {
      success: false,
      batchId,
      sourceCount: rawRecords.length,
      bucketsComputed: buckets.length,
      bucketsPersisted: 0,
      deletedCount: 0,
      error: `Archival write failed; source readings preserved: ${err.message}`,
    };
  }

  if (bucketsPersisted < buckets.length) {
    return {
      success: false,
      batchId,
      sourceCount: rawRecords.length,
      bucketsComputed: buckets.length,
      bucketsPersisted,
      deletedCount: 0,
      error: `Archival verification mismatch (${bucketsPersisted}/${buckets.length} buckets persisted); source readings preserved.`,
    };
  }

  const ids = rawRecords.map((r: any) => String(r._id));
  await IoTReading.updateMany(
    { _id: { $in: rawRecords.map((r: any) => r._id) } },
    { $set: { archivedAt: new Date(), archiveBatchId: batchId } }
  );

  let deletedCount = 0;
  if (shouldDelete) {
    if (options.deleteSourceIds) {
      deletedCount = await options.deleteSourceIds(ids);
    } else {
      const delRes = await IoTReading.deleteMany({
        _id: { $in: rawRecords.map((r: any) => r._id) },
        archiveBatchId: batchId,
      });
      deletedCount = delRes.deletedCount || 0;
    }
  }

  return {
    success: true,
    batchId,
    sourceCount: rawRecords.length,
    bucketsComputed: buckets.length,
    bucketsPersisted,
    deletedCount,
  };
}
