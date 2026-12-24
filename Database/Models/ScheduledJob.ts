import mongoose, { Schema, Document } from 'mongoose';

export type ScheduledJobStatus = 'scheduled' | 'processing' | 'completed' | 'failed' | 'cancelled';
export type RecurrenceFrequency = 'none' | 'daily' | 'weekly' | 'weekdays' | 'monthly';
export type JobCategory =
  | 'schedule'
  | 'marketplace'
  | 'equipment'
  | 'finance'
  | 'consultation';
export type JobSourceType =
  | 'ManualReminder'
  | 'FarmActivity'
  | 'CultivationCycle'
  | 'FarmExpense'
  | 'MarketplaceOrderRequest'
  | 'EquipmentRentalRequest'
  | 'Consultation';

export interface IRecurrenceRule {
  frequency: RecurrenceFrequency;
  interval: number;
  byWeekdays?: number[]; // 0 (Sun) - 6 (Sat)
  until?: Date | null;
  paused?: boolean;
}

export interface IScheduledJob extends Document {
  ownerId: mongoose.Types.ObjectId;
  farmId?: mongoose.Types.ObjectId | null;
  fieldId?: mongoose.Types.ObjectId | null;
  sourceType: JobSourceType;
  sourceId?: string | null;
  sourceRoute: string;
  category: JobCategory;
  title: string;
  description: string;
  severity: 'info' | 'warning' | 'critical';
  localDateTime: string; // YYYY-MM-DDTHH:mm in the farmer's IANA timezone
  timezone: string; // IANA timezone e.g. Asia/Kolkata
  advanceMinutes: number;
  recurrence: IRecurrenceRule;
  scheduledAt: Date; // UTC fire time for current occurrence
  nextRunAt: Date | null; // UTC time eligible for worker claim
  status: ScheduledJobStatus;
  workerId?: string | null;
  leaseExpiresAt?: Date | null;
  lastRunAt?: Date | null;
  executionCount: number;
  retryCount: number;
  maxRetries: number;
  lastError?: string | null;
  idempotencyKey: string;
  provenance: string;
  createdAt: Date;
  updatedAt: Date;
}

const RecurrenceRuleSchema = new Schema<IRecurrenceRule>(
  {
    frequency: {
      type: String,
      enum: ['none', 'daily', 'weekly', 'weekdays', 'monthly'],
      default: 'none',
    },
    interval: { type: Number, min: 1, max: 365, default: 1 },
    byWeekdays: { type: [Number], default: [] },
    until: { type: Date, default: null },
    paused: { type: Boolean, default: false },
  },
  { _id: false }
);

const ScheduledJobSchema = new Schema<IScheduledJob>(
  {
    ownerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    farmId: { type: Schema.Types.ObjectId, ref: 'Farm', default: null },
    fieldId: { type: Schema.Types.ObjectId, ref: 'Field', default: null },
    sourceType: {
      type: String,
      enum: [
        'ManualReminder',
        'FarmActivity',
        'CultivationCycle',
        'FarmExpense',
        'MarketplaceOrderRequest',
        'EquipmentRentalRequest',
        'Consultation',
      ],
      default: 'ManualReminder',
    },
    sourceId: { type: String, default: null },
    sourceRoute: { type: String, default: '/operations' },
    category: {
      type: String,
      enum: ['schedule', 'marketplace', 'equipment', 'finance', 'consultation'],
      default: 'schedule',
    },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    description: { type: String, required: true, trim: true, maxlength: 600 },
    severity: { type: String, enum: ['info', 'warning', 'critical'], default: 'info' },
    localDateTime: { type: String, required: true, trim: true, maxlength: 32 },
    timezone: { type: String, required: true, default: 'Asia/Kolkata', maxlength: 64 },
    advanceMinutes: { type: Number, min: 0, max: 43200, default: 0 },
    recurrence: { type: RecurrenceRuleSchema, default: () => ({ frequency: 'none', interval: 1 }) },
    scheduledAt: { type: Date, required: true },
    nextRunAt: { type: Date, default: null },
    status: {
      type: String,
      enum: ['scheduled', 'processing', 'completed', 'failed', 'cancelled'],
      default: 'scheduled',
    },
    workerId: { type: String, default: null },
    leaseExpiresAt: { type: Date, default: null },
    lastRunAt: { type: Date, default: null },
    executionCount: { type: Number, default: 0, min: 0 },
    retryCount: { type: Number, default: 0, min: 0 },
    maxRetries: { type: Number, default: 3, min: 1, max: 10 },
    lastError: { type: String, default: null, maxlength: 500 },
    idempotencyKey: { type: String, required: true, trim: true, maxlength: 220 },
    provenance: { type: String, required: true, default: 'farmer_entered_schedule', maxlength: 160 },
  },
  { timestamps: true }
);

ScheduledJobSchema.index({ ownerId: 1, idempotencyKey: 1 }, { unique: true });
ScheduledJobSchema.index({ status: 1, nextRunAt: 1 });
ScheduledJobSchema.index({ status: 1, leaseExpiresAt: 1 });
ScheduledJobSchema.index({ ownerId: 1, status: 1, nextRunAt: 1 });
ScheduledJobSchema.index({ sourceType: 1, sourceId: 1 });

export default mongoose.models.ScheduledJob ||
  mongoose.model<IScheduledJob>('ScheduledJob', ScheduledJobSchema);
