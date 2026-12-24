import mongoose, { Schema, Document } from 'mongoose';

export type AggregateGranularity = 'hourly' | 'daily';

export interface IIoTAggregate extends Document {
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
  archivedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const IoTAggregateSchema: Schema = new Schema(
  {
    deviceId: { type: String, required: true, index: true },
    fieldId: { type: String, index: true },
    farmId: { type: String, index: true },
    granularity: { type: String, enum: ['hourly', 'daily'], required: true, index: true },
    bucketStart: { type: Date, required: true, index: true },
    sampleCount: { type: Number, required: true, min: 1 },
    moisture: {
      min: { type: Number, required: true },
      max: { type: Number, required: true },
      avg: { type: Number, required: true },
    },
    temperature: {
      min: { type: Number, required: true },
      max: { type: Number, required: true },
      avg: { type: Number, required: true },
    },
    humidity: {
      min: { type: Number, required: true },
      max: { type: Number, required: true },
      avg: { type: Number, required: true },
    },
    pumpActiveSamples: { type: Number, default: 0 },
    simulatedSamples: { type: Number, default: 0 },
    qualitySummary: {
      healthy: { type: Number, default: 0 },
      warning: { type: Number, default: 0 },
      critical: { type: Number, default: 0 },
      sensorFault: { type: Number, default: 0 },
    },
    archivedAt: { type: Date, required: true, default: Date.now },
  },
  { timestamps: true }
);

// Idempotent uniqueness: re-running archival for the same bucket updates rather than duplicates
IoTAggregateSchema.index(
  { deviceId: 1, fieldId: 1, granularity: 1, bucketStart: 1 },
  { unique: true }
);
IoTAggregateSchema.index({ fieldId: 1, granularity: 1, bucketStart: -1 });

export default mongoose.models.IoTAggregate ||
  mongoose.model<IIoTAggregate>('IoTAggregate', IoTAggregateSchema);
