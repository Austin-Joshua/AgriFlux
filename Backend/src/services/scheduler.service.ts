import mongoose from 'mongoose';
import ScheduledJob, { IScheduledJob } from '../../../Database/Models/ScheduledJob';
import SmartAlert from '../../../Database/Models/SmartAlert';
import FarmActivity from '../../../Database/Models/FarmActivity';
import CultivationCycle from '../../../Database/Models/CultivationCycle';
import MarketplaceOrderRequest from '../../../Database/Models/MarketplaceOrderRequest';
import EquipmentRentalRequest from '../../../Database/Models/EquipmentRentalRequest';
import Consultation from '../../../Database/Models/Consultation';
import { computeNextOccurrence, isValidTimeZone, zonedLocalToUtc } from './scheduler-time';

export const DEFAULT_LEASE_MS = 60_000;
export const DEFAULT_MAX_BATCH = 20;

export interface ProcessResult {
  recoveredLeases: number;
  claimed: number;
  completed: number;
  rescheduled: number;
  cancelled: number;
  failed: number;
  retried: number;
}

/**
 * Checks whether the underlying source entity is still eligible to emit a reminder.
 * Never invents missing dates or sends alerts for completed/cancelled/rejected records.
 */
export const isSourceStillEligible = async (
  job: IScheduledJob
): Promise<{
  eligible: boolean;
  reason?: string;
}> => {
  if (!job.sourceId || job.sourceType === 'ManualReminder' || job.sourceType === 'FarmExpense') {
    return { eligible: true };
  }
  if (!mongoose.isValidObjectId(job.sourceId)) {
    return { eligible: false, reason: 'Invalid source entity identifier.' };
  }
  try {
    if (job.sourceType === 'FarmActivity') {
      const act: any = await FarmActivity.findById(job.sourceId).select('status').lean();
      if (!act) return { eligible: false, reason: 'Source FarmActivity no longer exists.' };
      if (act.status !== 'planned') {
        return { eligible: false, reason: `FarmActivity is already ${act.status}.` };
      }
      return { eligible: true };
    }
    if (job.sourceType === 'CultivationCycle') {
      const cyc: any = await CultivationCycle.findById(job.sourceId).select('status').lean();
      if (!cyc) return { eligible: false, reason: 'Source CultivationCycle no longer exists.' };
      if (['completed', 'cancelled', 'harvested'].includes(cyc.status)) {
        return { eligible: false, reason: `CultivationCycle is ${cyc.status}.` };
      }
      return { eligible: true };
    }
    if (job.sourceType === 'MarketplaceOrderRequest') {
      const reqDoc: any = await MarketplaceOrderRequest.findById(job.sourceId)
        .select('status')
        .lean();
      if (!reqDoc) return { eligible: false, reason: 'Source MarketplaceOrderRequest removed.' };
      if (['cancelled', 'rejected', 'fulfilled'].includes(reqDoc.status)) {
        return { eligible: false, reason: `Marketplace enquiry is ${reqDoc.status}.` };
      }
      return { eligible: true };
    }
    if (job.sourceType === 'EquipmentRentalRequest') {
      const ren: any = await EquipmentRentalRequest.findById(job.sourceId).select('status').lean();
      if (!ren) return { eligible: false, reason: 'Source EquipmentRentalRequest removed.' };
      if (['cancelled', 'rejected', 'completed'].includes(ren.status)) {
        return { eligible: false, reason: `Equipment rental request is ${ren.status}.` };
      }
      return { eligible: true };
    }
    if (job.sourceType === 'Consultation') {
      const con: any = await Consultation.findById(job.sourceId).select('status').lean();
      if (!con) return { eligible: false, reason: 'Source Consultation removed.' };
      if (con.status === 'cancelled') {
        return { eligible: false, reason: 'Consultation is cancelled.' };
      }
      return { eligible: true };
    }
    return { eligible: true };
  } catch {
    return { eligible: true };
  }
};

export const recoverExpiredLeases = async (now = new Date()): Promise<number> => {
  const res = await ScheduledJob.updateMany(
    { status: 'processing', leaseExpiresAt: { $lt: now } },
    { $set: { status: 'scheduled', workerId: null, leaseExpiresAt: null } }
  );
  return Number((res as any)?.modifiedCount || 0);
};

export const claimNextDueJob = async (
  workerId: string,
  now = new Date(),
  leaseMs = DEFAULT_LEASE_MS
): Promise<IScheduledJob | null> => {
  const leaseExpiresAt = new Date(now.getTime() + leaseMs);
  return (await ScheduledJob.findOneAndUpdate(
    {
      status: 'scheduled',
      nextRunAt: { $lte: now },
      'recurrence.paused': { $ne: true },
    },
    {
      $set: { status: 'processing', workerId, leaseExpiresAt },
    },
    { sort: { nextRunAt: 1 }, new: true }
  )) as IScheduledJob | null;
};

export const deliverJobNotification = async (job: IScheduledJob): Promise<void> => {
  const dedupeKey = `sched:${String(job._id)}:${job.localDateTime}`;
  const sourceTypeMap: Record<string, string> = {
    ManualReminder: 'ScheduledJob',
    FarmActivity: 'FarmActivity',
    CultivationCycle: 'CultivationCycle',
    FarmExpense: 'FarmExpense',
    MarketplaceOrderRequest: 'MarketplaceOrderRequest',
    EquipmentRentalRequest: 'EquipmentRentalRequest',
    Consultation: 'Consultation',
  };
  await SmartAlert.updateOne(
    { ownerId: job.ownerId, dedupeKey },
    {
      $setOnInsert: {
        ownerId: job.ownerId,
        dedupeKey,
        title: job.title,
        description: job.description,
        severity: job.severity || 'info',
        category: job.category || 'schedule',
        farmId: job.farmId || null,
        fieldId: job.fieldId || null,
        sourceType: sourceTypeMap[job.sourceType] || 'ScheduledJob',
        sourceId: job.sourceId || String(job._id),
        sourceRoute: job.sourceRoute || '/schedules',
        provenance: `${job.provenance} (${job.timezone})`,
        deliveryState: 'in_app_available',
        read: false,
        dismissed: false,
      },
    },
    { upsert: true }
  );
};

export const computeRetryBackoffMs = (retryCount: number): number => {
  const baseMs = 30_000;
  const maxMs = 3_600_000;
  return Math.min(maxMs, baseMs * Math.pow(2, Math.max(0, retryCount - 1)));
};

export const processDueJobsBatch = async (
  workerId: string,
  options: { now?: Date; maxBatch?: number; leaseMs?: number } = {}
): Promise<ProcessResult> => {
  const now = options.now || new Date();
  const maxBatch = Math.max(1, options.maxBatch || DEFAULT_MAX_BATCH);
  const leaseMs = options.leaseMs || DEFAULT_LEASE_MS;

  const summary: ProcessResult = {
    recoveredLeases: await recoverExpiredLeases(now),
    claimed: 0,
    completed: 0,
    rescheduled: 0,
    cancelled: 0,
    failed: 0,
    retried: 0,
  };

  for (let i = 0; i < maxBatch; i++) {
    const job = await claimNextDueJob(workerId, now, leaseMs);
    if (!job) break;
    summary.claimed++;

    try {
      const eligibility = await isSourceStillEligible(job);
      if (!eligibility.eligible) {
        job.status = 'cancelled';
        job.nextRunAt = null;
        job.workerId = null;
        job.leaseExpiresAt = null;
        job.lastError = eligibility.reason || 'Source record ineligible.';
        await job.save();
        summary.cancelled++;
        continue;
      }

      await deliverJobNotification(job);

      job.executionCount = (job.executionCount || 0) + 1;
      job.lastRunAt = now;
      job.retryCount = 0;
      job.lastError = null;
      job.workerId = null;
      job.leaseExpiresAt = null;

      const nextOcc = computeNextOccurrence(
        job.localDateTime,
        job.timezone,
        job.recurrence,
        job.advanceMinutes || 0
      );

      if (nextOcc) {
        job.localDateTime = nextOcc.localDateTime;
        job.scheduledAt = nextOcc.scheduledAt;
        job.nextRunAt = nextOcc.nextRunAt;
        job.status = 'scheduled';
        summary.rescheduled++;
      } else {
        job.nextRunAt = null;
        job.status = 'completed';
        summary.completed++;
      }

      await job.save();
    } catch (err: any) {
      const nextRetry = (job.retryCount || 0) + 1;
      const sanitizedError = String(err?.message || 'Processing error').slice(0, 300);
      job.retryCount = nextRetry;
      job.lastError = sanitizedError;
      job.workerId = null;
      job.leaseExpiresAt = null;

      if (nextRetry >= (job.maxRetries || 3)) {
        job.status = 'failed';
        job.nextRunAt = null;
        summary.failed++;
      } else {
        job.status = 'scheduled';
        job.nextRunAt = new Date(now.getTime() + computeRetryBackoffMs(nextRetry));
        summary.retried++;
      }
      await job.save();
    }
  }

  return summary;
};

export const createValidatedScheduledJobPayload = (input: {
  ownerId: mongoose.Types.ObjectId;
  farmId?: mongoose.Types.ObjectId | null;
  fieldId?: mongoose.Types.ObjectId | null;
  sourceType?: IScheduledJob['sourceType'];
  sourceId?: string | null;
  sourceRoute?: string;
  category?: IScheduledJob['category'];
  title: string;
  description: string;
  severity?: 'info' | 'warning' | 'critical';
  localDateTime: string;
  timezone?: string;
  advanceMinutes?: number;
  recurrence?: {
    frequency?: 'none' | 'daily' | 'weekly' | 'weekdays' | 'monthly';
    interval?: number;
    byWeekdays?: number[];
    until?: string | Date | null;
  };
  idempotencyKey?: string;
  provenance?: string;
}) => {
  const timezone =
    input.timezone && isValidTimeZone(input.timezone) ? input.timezone : 'Asia/Kolkata';
  if (input.timezone && !isValidTimeZone(input.timezone)) {
    throw new Error(`Invalid IANA timezone: ${input.timezone}`);
  }
  const advanceMinutes = Math.max(
    0,
    Math.min(43200, Math.floor(Number(input.advanceMinutes || 0)))
  );
  const scheduledAt = zonedLocalToUtc(input.localDateTime, timezone);
  const nextRunAt = new Date(scheduledAt.getTime() - advanceMinutes * 60_000);
  const freq = input.recurrence?.frequency || 'none';
  const until = input.recurrence?.until ? new Date(input.recurrence.until) : null;
  if (until && Number.isNaN(until.getTime())) {
    throw new Error('Invalid recurrence until date.');
  }
  const idempotencyKey =
    input.idempotencyKey ||
    `manual:${input.sourceType || 'ManualReminder'}:${input.sourceId || 'none'}:${input.localDateTime}:${freq}`;

  return {
    ownerId: input.ownerId,
    farmId: input.farmId || null,
    fieldId: input.fieldId || null,
    sourceType: input.sourceType || 'ManualReminder',
    sourceId: input.sourceId || null,
    sourceRoute: input.sourceRoute || '/schedules',
    category: input.category || 'schedule',
    title: String(input.title).trim(),
    description: String(input.description).trim(),
    severity: input.severity || 'info',
    localDateTime: input.localDateTime,
    timezone,
    advanceMinutes,
    recurrence: {
      frequency: freq,
      interval: Math.max(1, Math.floor(Number(input.recurrence?.interval || 1))),
      byWeekdays: Array.isArray(input.recurrence?.byWeekdays) ? input.recurrence.byWeekdays : [],
      until,
      paused: false,
    },
    scheduledAt,
    nextRunAt,
    status: 'scheduled' as const,
    idempotencyKey,
    provenance: input.provenance || 'farmer_entered_schedule',
  };
};
