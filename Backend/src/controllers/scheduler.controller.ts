import { Request, Response } from 'express';
import mongoose from 'mongoose';
import ScheduledJob from '../../../Database/Models/ScheduledJob';
import Farm from '../../../Database/Models/Farm';
import Field from '../../../Database/Models/Field';
import { isDBConnected } from '../config/db';
import { env } from '../config/env';
import { isOwnerOrAdmin, isRealAdmin } from '../middleware/auth';

const safeErr = (err: unknown, fallback: string): string => {
  if (env.NODE_ENV === 'production') {
    console.error('[scheduler.controller]', err instanceof Error ? err.message : err);
    return fallback;
  }
  return err instanceof Error ? err.message : fallback;
};
import {
  createValidatedScheduledJobPayload,
  processDueJobsBatch,
} from '../services/scheduler.service';
import { schedulerWorker } from '../services/scheduler.worker';

const ensureDB = (res: Response): boolean => {
  if (!isDBConnected && mongoose.connection.readyState !== 1) {
    res.status(503).json({ success: false, message: 'Persistent database unavailable.' });
    return false;
  }
  return true;
};

export const listSchedules = async (req: Request, res: Response) => {
  if (!ensureDB(res)) return;
  try {
    const user = (req as any).user;
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const filter: any = { ownerId: new mongoose.Types.ObjectId(String(user.id)) };
    if (['scheduled', 'processing', 'completed', 'failed', 'cancelled'].includes(status)) {
      filter.status = status;
    }
    const jobs = await ScheduledJob.find(filter)
      .sort({ nextRunAt: 1, createdAt: -1 })
      .limit(200)
      .lean();
    return res.status(200).json({ success: true, count: jobs.length, data: jobs });
  } catch (err: unknown) {
    return res
      .status(500)
      .json({ success: false, message: safeErr(err, 'Failed to list schedules.') });
  }
};

export const createSchedule = async (req: Request, res: Response) => {
  if (!ensureDB(res)) return;
  try {
    const user = (req as any).user;
    const {
      title,
      description,
      localDateTime,
      timezone,
      advanceMinutes,
      farmId,
      fieldId,
      category,
      severity,
      sourceType,
      sourceId,
      sourceRoute,
      recurrence,
      idempotencyKey,
    } = req.body || {};

    if (!title || !description || !localDateTime) {
      return res.status(400).json({
        success: false,
        message: 'Title, description, and localDateTime (YYYY-MM-DDTHH:mm) are required.',
      });
    }

    let farmOid: mongoose.Types.ObjectId | null = null;
    if (farmId && mongoose.isValidObjectId(String(farmId))) {
      const farm: any = await Farm.findById(String(farmId)).lean();
      if (!farm || !isOwnerOrAdmin(farm.ownerId, user)) {
        return res.status(403).json({ success: false, message: 'Forbidden: farm access denied.' });
      }
      farmOid = farm._id;
    }

    let fieldOid: mongoose.Types.ObjectId | null = null;
    if (fieldId && mongoose.isValidObjectId(String(fieldId))) {
      const field: any = await Field.findById(String(fieldId)).lean();
      if (!field || !isOwnerOrAdmin(field.ownerId, user)) {
        return res.status(403).json({ success: false, message: 'Forbidden: field access denied.' });
      }
      fieldOid = field._id;
    }

    const payload = createValidatedScheduledJobPayload({
      ownerId: new mongoose.Types.ObjectId(String(user.id)),
      farmId: farmOid,
      fieldId: fieldOid,
      sourceType: sourceType || 'ManualReminder',
      sourceId: sourceId ? String(sourceId) : null,
      sourceRoute: sourceRoute || '/schedules',
      category: category || 'schedule',
      title,
      description,
      severity: severity || 'info',
      localDateTime: String(localDateTime),
      timezone: timezone ? String(timezone) : 'Asia/Kolkata',
      advanceMinutes: Number(advanceMinutes || 0),
      recurrence,
      idempotencyKey: idempotencyKey ? String(idempotencyKey) : undefined,
    });

    const doc = await ScheduledJob.create(payload);
    return res.status(201).json({ success: true, data: doc });
  } catch (err: any) {
    if (err?.code === 11000) {
      return res.status(409).json({
        success: false,
        message: 'A reminder with the same schedule and source already exists.',
      });
    }
    return res.status(400).json({ success: false, message: err.message });
  }
};

export const updateSchedule = async (req: Request, res: Response) => {
  if (!ensureDB(res)) return;
  try {
    const user = (req as any).user;
    const id = String(req.params.id);
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid schedule ID.' });
    }
    const job: any = await ScheduledJob.findById(id);
    if (!job) return res.status(404).json({ success: false, message: 'Schedule not found.' });
    if (!isOwnerOrAdmin(job.ownerId, user)) {
      return res
        .status(403)
        .json({ success: false, message: 'Forbidden: schedule access denied.' });
    }

    const body = req.body || {};
    if (body.title !== undefined) job.title = String(body.title).trim();
    if (body.description !== undefined) job.description = String(body.description).trim();
    if (body.paused !== undefined && job.recurrence) {
      job.recurrence.paused = Boolean(body.paused);
    }
    if (
      body.localDateTime !== undefined ||
      body.timezone !== undefined ||
      body.advanceMinutes !== undefined
    ) {
      const rebuilt = createValidatedScheduledJobPayload({
        ownerId: job.ownerId,
        farmId: job.farmId,
        fieldId: job.fieldId,
        sourceType: job.sourceType,
        sourceId: job.sourceId,
        sourceRoute: job.sourceRoute,
        category: job.category,
        title: job.title,
        description: job.description,
        severity: job.severity,
        localDateTime: String(body.localDateTime ?? job.localDateTime),
        timezone: String(body.timezone ?? job.timezone),
        advanceMinutes: Number(body.advanceMinutes ?? job.advanceMinutes ?? 0),
        recurrence: job.recurrence,
        idempotencyKey: job.idempotencyKey,
        provenance: job.provenance,
      });
      job.localDateTime = rebuilt.localDateTime;
      job.timezone = rebuilt.timezone;
      job.advanceMinutes = rebuilt.advanceMinutes;
      job.scheduledAt = rebuilt.scheduledAt;
      job.nextRunAt = rebuilt.nextRunAt;
      job.status = 'scheduled';
    }
    await job.save();
    return res.status(200).json({ success: true, data: job });
  } catch (err: any) {
    return res.status(400).json({ success: false, message: err.message });
  }
};

export const cancelSchedule = async (req: Request, res: Response) => {
  if (!ensureDB(res)) return;
  try {
    const user = (req as any).user;
    const id = String(req.params.id);
    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ success: false, message: 'Invalid schedule ID.' });
    }
    const job: any = await ScheduledJob.findById(id);
    if (!job) return res.status(404).json({ success: false, message: 'Schedule not found.' });
    if (!isOwnerOrAdmin(job.ownerId, user)) {
      return res
        .status(403)
        .json({ success: false, message: 'Forbidden: schedule access denied.' });
    }
    job.status = 'cancelled';
    job.nextRunAt = null;
    job.workerId = null;
    job.leaseExpiresAt = null;
    await job.save();
    return res.status(200).json({ success: true, data: job });
  } catch (err: any) {
    return res.status(400).json({ success: false, message: err.message });
  }
};

export const getSchedulerHealth = async (req: Request, res: Response) => {
  const user = (req as any).user;
  if (!isRealAdmin(user)) {
    return res.status(403).json({ success: false, message: 'Admin privileges required.' });
  }
  try {
    const snapshot = await schedulerWorker.getHealthSnapshot();
    return res.status(200).json({ success: true, data: snapshot });
  } catch (err: unknown) {
    return res
      .status(500)
      .json({ success: false, message: safeErr(err, 'Failed to fetch scheduler health.') });
  }
};

export const runSchedulerNow = async (req: Request, res: Response) => {
  const user = (req as any).user;
  if (!isRealAdmin(user)) {
    return res.status(403).json({ success: false, message: 'Admin privileges required.' });
  }
  if (!ensureDB(res)) return;
  try {
    const summary = await processDueJobsBatch(`manual-admin-${user.id}`, { maxBatch: 20 });
    return res.status(200).json({ success: true, data: summary });
  } catch (err: unknown) {
    return res
      .status(500)
      .json({ success: false, message: safeErr(err, 'Failed to run scheduler batch.') });
  }
};
