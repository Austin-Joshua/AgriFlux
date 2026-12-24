/**
 * Automated Test Suite: Sprint O — Automated Scheduler & Smart Notification System (Suite 34)
 */
import assert from 'assert';
import mongoose from 'mongoose';
import * as dbConfig from '../config/db';
import ScheduledJob from '../../../Database/Models/ScheduledJob';
import SmartAlert from '../../../Database/Models/SmartAlert';
import FarmActivity from '../../../Database/Models/FarmActivity';
import EquipmentRentalRequest from '../../../Database/Models/EquipmentRentalRequest';
import {
  computeNextOccurrence,
  isValidTimeZone,
  zonedLocalToUtc,
} from '../services/scheduler-time';
import {
  computeRetryBackoffMs,
  deliverJobNotification,
  isSourceStillEligible,
  processDueJobsBatch,
  recoverExpiredLeases,
} from '../services/scheduler.service';
import {
  cancelSchedule,
  getSchedulerHealth,
  updateSchedule,
} from '../controllers/scheduler.controller';

const makeRes = () => {
  const res: any = { statusCode: 200, body: null };
  res.status = (code: number) => {
    res.statusCode = code;
    return res;
  };
  res.json = (payload: any) => {
    res.body = payload;
    return res;
  };
  return res;
};

export async function runSprintOSchedulerTests(): Promise<
  { name: string; passed: boolean; error?: string }[]
> {
  const results: { name: string; passed: boolean; error?: string }[] = [];
  const origDbConnected = dbConfig.isDBConnected;

  // 1. IANA timezone & DST boundary conversion
  try {
    assert.strictEqual(isValidTimeZone('Asia/Kolkata'), true);
    assert.strictEqual(isValidTimeZone('Not/A_Zone'), false);

    // IST is UTC+05:30 -> 2026-12-25T10:30 IST === 2026-12-25T05:00:00Z
    const istUtc = zonedLocalToUtc('2026-12-25T10:30', 'Asia/Kolkata');
    assert.strictEqual(istUtc.toISOString(), '2026-12-25T05:00:00.000Z');

    // America/New_York DST: winter EST (UTC-5) vs summer EDT (UTC-4)
    const winter = zonedLocalToUtc('2026-01-15T09:00', 'America/New_York');
    const summer = zonedLocalToUtc('2026-07-15T09:00', 'America/New_York');
    assert.strictEqual(winter.toISOString(), '2026-01-15T14:00:00.000Z');
    assert.strictEqual(summer.toISOString(), '2026-07-15T13:00:00.000Z');

    results.push({
      name: 'Scheduler time: Accurate IANA UTC conversion & DST offset handling',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'Scheduler time: Accurate IANA UTC conversion & DST offset handling',
      passed: false,
      error: e.message,
    });
  }

  // 2. Calendar recurrence: month-end clamping, leap year, weekdays & until cutoff
  try {
    const nonLeap = computeNextOccurrence('2026-01-31T08:00', 'Asia/Kolkata', {
      frequency: 'monthly',
      interval: 1,
    });
    assert.strictEqual(nonLeap?.localDateTime, '2026-02-28T08:00');

    const leap = computeNextOccurrence('2028-01-31T08:00', 'Asia/Kolkata', {
      frequency: 'monthly',
      interval: 1,
    });
    assert.strictEqual(leap?.localDateTime, '2028-02-29T08:00');

    // 2026-12-25 is Friday; next weekday (Mon-Fri) is 2026-12-28
    const weekday = computeNextOccurrence('2026-12-25T07:00', 'Asia/Kolkata', {
      frequency: 'weekdays',
      byWeekdays: [1, 2, 3, 4, 5],
    });
    assert.strictEqual(weekday?.localDateTime, '2026-12-28T07:00');

    const ended = computeNextOccurrence('2026-12-25T07:00', 'Asia/Kolkata', {
      frequency: 'daily',
      interval: 1,
      until: new Date('2026-12-25T23:59:59Z'),
    });
    assert.strictEqual(ended, null);

    results.push({
      name: 'Scheduler recurrence: Handles month-end, leap year, weekdays & until cutoff',
      passed: true,
    });
  } catch (e: any) {
    results.push({
      name: 'Scheduler recurrence: Handles month-end, leap year, weekdays & until cutoff',
      passed: false,
      error: e.message,
    });
  }

  // 3. Expired lease recovery & retry exponential backoff
  {
    const origUpdateMany = ScheduledJob.updateMany;
    try {
      let queryUsed: any = null;
      (ScheduledJob as any).updateMany = async (q: any) => {
        queryUsed = q;
        return { modifiedCount: 2 };
      };
      const recovered = await recoverExpiredLeases(new Date('2026-12-25T00:00:00Z'));
      assert.strictEqual(recovered, 2);
      assert.strictEqual(queryUsed.status, 'processing');
      assert.ok(computeRetryBackoffMs(1) === 30_000);
      assert.ok(computeRetryBackoffMs(2) === 60_000);
      assert.ok(computeRetryBackoffMs(10) <= 3_600_000);
      results.push({
        name: 'Scheduler reliability: Recovers expired leases & bounds exponential backoff',
        passed: true,
      });
    } catch (e: any) {
      results.push({
        name: 'Scheduler reliability: Recovers expired leases & bounds exponential backoff',
        passed: false,
        error: e.message,
      });
    } finally {
      ScheduledJob.updateMany = origUpdateMany;
    }
  }

  // 4. Source eligibility auto-cancels completed FarmActivity & cancelled EquipmentRentalRequest
  {
    const origActFind = FarmActivity.findById;
    const origRentFind = EquipmentRentalRequest.findById;
    try {
      (FarmActivity as any).findById = () => ({
        select: () => ({ lean: async () => ({ status: 'completed' }) }),
      });
      (EquipmentRentalRequest as any).findById = () => ({
        select: () => ({ lean: async () => ({ status: 'cancelled' }) }),
      });

      const actRes = await isSourceStillEligible({
        sourceType: 'FarmActivity',
        sourceId: String(new mongoose.Types.ObjectId()),
      } as any);
      assert.strictEqual(actRes.eligible, false);

      const rentRes = await isSourceStillEligible({
        sourceType: 'EquipmentRentalRequest',
        sourceId: String(new mongoose.Types.ObjectId()),
      } as any);
      assert.strictEqual(rentRes.eligible, false);

      results.push({
        name: 'Scheduler eligibility: Cancels reminders for completed activity or cancelled rental',
        passed: true,
      });
    } catch (e: any) {
      results.push({
        name: 'Scheduler eligibility: Cancels reminders for completed activity or cancelled rental',
        passed: false,
        error: e.message,
      });
    } finally {
      FarmActivity.findById = origActFind;
      EquipmentRentalRequest.findById = origRentFind;
    }
  }

  // 5. Idempotent notification delivery uses deterministic dedupeKey & $setOnInsert
  {
    const origAlertUpdate = SmartAlert.updateOne;
    try {
      let capturedFilter: any = null;
      let capturedUpdate: any = null;
      (SmartAlert as any).updateOne = async (f: any, u: any) => {
        capturedFilter = f;
        capturedUpdate = u;
        return { upsertedCount: 1 };
      };
      const jobId = new mongoose.Types.ObjectId();
      await deliverJobNotification({
        _id: jobId,
        ownerId: new mongoose.Types.ObjectId(),
        title: 'Irrigate Field',
        description: 'Check valve at 6 AM',
        severity: 'info',
        category: 'schedule',
        sourceType: 'ManualReminder',
        sourceRoute: '/schedules',
        localDateTime: '2026-12-25T06:00',
        timezone: 'Asia/Kolkata',
        provenance: 'farmer_entered_schedule',
      } as any);

      assert.strictEqual(capturedFilter.dedupeKey, `sched:${String(jobId)}:2026-12-25T06:00`);
      assert.strictEqual(capturedUpdate.$setOnInsert.deliveryState, 'in_app_available');
      results.push({
        name: 'Scheduler delivery: Idempotent in-app SmartAlert upsert via deterministic dedupeKey',
        passed: true,
      });
    } catch (e: any) {
      results.push({
        name: 'Scheduler delivery: Idempotent in-app SmartAlert upsert via deterministic dedupeKey',
        passed: false,
        error: e.message,
      });
    } finally {
      SmartAlert.updateOne = origAlertUpdate;
    }
  }

  // 6. Batch execution handles one-time completion, recurring rescheduling & retry cap
  {
    const origUpdateMany = ScheduledJob.updateMany;
    const origClaim = ScheduledJob.findOneAndUpdate;
    const origAlertUpdate = SmartAlert.updateOne;
    try {
      (ScheduledJob as any).updateMany = async () => ({ modifiedCount: 0 });
      (SmartAlert as any).updateOne = async () => ({ upsertedCount: 1 });

      const recurringJob: any = {
        _id: new mongoose.Types.ObjectId(),
        ownerId: new mongoose.Types.ObjectId(),
        title: 'Daily Check',
        description: 'Morning inspection',
        sourceType: 'ManualReminder',
        localDateTime: '2026-12-25T06:00',
        timezone: 'Asia/Kolkata',
        advanceMinutes: 0,
        recurrence: { frequency: 'daily', interval: 1 },
        executionCount: 0,
        retryCount: 0,
        maxRetries: 3,
        status: 'processing',
        save: async () => recurringJob,
      };

      const failingJob: any = {
        _id: new mongoose.Types.ObjectId(),
        ownerId: new mongoose.Types.ObjectId(),
        title: 'Failing Job',
        description: 'Triggers max retries',
        sourceType: 'ManualReminder',
        localDateTime: '2026-12-25T07:00',
        timezone: 'Asia/Kolkata',
        advanceMinutes: 0,
        recurrence: { frequency: 'none', interval: 1 },
        executionCount: 0,
        retryCount: 2,
        maxRetries: 3,
        status: 'processing',
        save: async () => failingJob,
      };

      const queue = [recurringJob, failingJob];
      (ScheduledJob as any).findOneAndUpdate = async () => queue.shift() || null;
      let callIdx = 0;
      (SmartAlert as any).updateOne = async () => {
        callIdx++;
        if (callIdx === 2) throw new Error('Simulated transient failure');
        return { upsertedCount: 1 };
      };

      const res = await processDueJobsBatch('test-worker', { maxBatch: 5 });
      assert.strictEqual(res.claimed, 2);
      assert.strictEqual(res.rescheduled, 1);
      assert.strictEqual(res.failed, 1);
      assert.strictEqual(recurringJob.localDateTime, '2026-12-26T06:00');
      assert.strictEqual(recurringJob.status, 'scheduled');
      assert.strictEqual(failingJob.status, 'failed');

      results.push({
        name: 'Scheduler worker: Reschedules recurring jobs & marks permanently failed after maxRetries',
        passed: true,
      });
    } catch (e: any) {
      results.push({
        name: 'Scheduler worker: Reschedules recurring jobs & marks permanently failed after maxRetries',
        passed: false,
        error: e.message,
      });
    } finally {
      ScheduledJob.updateMany = origUpdateMany;
      ScheduledJob.findOneAndUpdate = origClaim;
      SmartAlert.updateOne = origAlertUpdate;
    }
  }

  // 7. Security: Admin-only health endpoint & cross-farmer schedule ownership (403)
  {
    const origFind = ScheduledJob.findById;
    try {
      (dbConfig as any).isDBConnected = true;
      const healthRes = makeRes();
      await getSchedulerHealth({ user: { id: 'u1', role: 'farmer' } } as any, healthRes);
      assert.strictEqual(healthRes.statusCode, 403);

      (ScheduledJob as any).findById = async () => ({
        _id: new mongoose.Types.ObjectId(),
        ownerId: new mongoose.Types.ObjectId(),
        save: async () => undefined,
      });
      const editRes = makeRes();
      await updateSchedule(
        {
          user: { id: String(new mongoose.Types.ObjectId()), role: 'farmer' },
          params: { id: String(new mongoose.Types.ObjectId()) },
          body: { title: 'Tamper' },
        } as any,
        editRes
      );
      assert.strictEqual(editRes.statusCode, 403);

      const cancelRes = makeRes();
      await cancelSchedule(
        {
          user: { id: String(new mongoose.Types.ObjectId()), role: 'farmer' },
          params: { id: String(new mongoose.Types.ObjectId()) },
        } as any,
        cancelRes
      );
      assert.strictEqual(cancelRes.statusCode, 403);

      results.push({
        name: 'Scheduler security: Admin-only /health & cross-farmer update/cancel blocked (403)',
        passed: true,
      });
    } catch (e: any) {
      results.push({
        name: 'Scheduler security: Admin-only /health & cross-farmer update/cancel blocked (403)',
        passed: false,
        error: e.message,
      });
    } finally {
      ScheduledJob.findById = origFind;
      (dbConfig as any).isDBConnected = origDbConnected;
    }
  }

  return results;
}
