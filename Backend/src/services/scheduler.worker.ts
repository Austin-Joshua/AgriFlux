import os from 'os';
import mongoose from 'mongoose';
import ScheduledJob from '../../../Database/Models/ScheduledJob';
import { isDBConnected } from '../config/db';
import { processDueJobsBatch } from './scheduler.service';

export interface SchedulerHealthState {
  running: boolean;
  workerId: string;
  pollIntervalMs: number;
  lastPollAt: Date | null;
  lastSuccessAt: Date | null;
  lastError: string | null;
  totalProcessed: number;
}

class SchedulerWorker {
  private timer: NodeJS.Timeout | null = null;
  private inFlight = false;
  private readonly workerId = `sched-${os.hostname()}-${process.pid}`;
  private pollIntervalMs = parseInt(process.env.SCHEDULER_POLL_MS || '30000', 10);
  private lastPollAt: Date | null = null;
  private lastSuccessAt: Date | null = null;
  private lastError: string | null = null;
  private totalProcessed = 0;

  start(): void {
    if (this.timer) return;
    if (process.env.SCHEDULER_ENABLED === 'false') {
      console.log('⏱️ [SCHEDULER] Disabled via SCHEDULER_ENABLED=false');
      return;
    }
    this.timer = setInterval(() => {
      void this.tick();
    }, this.pollIntervalMs);
    this.timer.unref();
    console.log(
      `⏱️ [SCHEDULER] Background worker started (${this.workerId}, interval=${this.pollIntervalMs}ms)`
    );
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
      console.log(`⏱️ [SCHEDULER] Background worker stopped (${this.workerId})`);
    }
  }

  async tick(): Promise<void> {
    if (this.inFlight) return;
    if (!isDBConnected && mongoose.connection.readyState !== 1) return;

    this.inFlight = true;
    this.lastPollAt = new Date();
    try {
      const result = await processDueJobsBatch(this.workerId, { maxBatch: 20 });
      this.totalProcessed += result.completed + result.rescheduled + result.cancelled;
      this.lastSuccessAt = new Date();
      this.lastError = null;
    } catch (err: any) {
      this.lastError = String(err?.message || 'Scheduler poll error').slice(0, 300);
    } finally {
      this.inFlight = false;
    }
  }

  async getHealthSnapshot(): Promise<
    SchedulerHealthState & {
      pendingCount: number;
      processingCount: number;
      failedCount: number;
      expiredLeaseCount: number;
    }
  > {
    let pendingCount = 0;
    let processingCount = 0;
    let failedCount = 0;
    let expiredLeaseCount = 0;
    if (isDBConnected || mongoose.connection.readyState === 1) {
      const now = new Date();
      [pendingCount, processingCount, failedCount, expiredLeaseCount] = await Promise.all([
        ScheduledJob.countDocuments({ status: 'scheduled' }),
        ScheduledJob.countDocuments({ status: 'processing' }),
        ScheduledJob.countDocuments({ status: 'failed' }),
        ScheduledJob.countDocuments({ status: 'processing', leaseExpiresAt: { $lt: now } }),
      ]);
    }
    return {
      running: Boolean(this.timer),
      workerId: this.workerId,
      pollIntervalMs: this.pollIntervalMs,
      lastPollAt: this.lastPollAt,
      lastSuccessAt: this.lastSuccessAt,
      lastError: this.lastError,
      totalProcessed: this.totalProcessed,
      pendingCount,
      processingCount,
      failedCount,
      expiredLeaseCount,
    };
  }
}

export const schedulerWorker = new SchedulerWorker();
