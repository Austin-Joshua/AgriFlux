import mongoose, { Schema, Document } from 'mongoose';

export interface IIoTReading extends Document {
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
  rawTimestamp: Date;
  archivedAt?: Date;
  archiveBatchId?: string;
  createdAt: Date;
}

const IoTReadingSchema: Schema = new Schema(
  {
    deviceId: { type: String, required: true, default: 'esp32-node-01' },
    fieldId: { type: String, index: true },
    farmId: { type: String, index: true },
    userId: { type: String, index: true },
    moisture: { type: Number, required: true, min: 0, max: 100 },
    temperature: { type: Number, required: true, min: -10, max: 60 },
    humidity: { type: Number, required: true, min: 0, max: 100 },
    pumpStatus: { type: Boolean, default: false },
    isSimulated: { type: Boolean, default: false },
    status: {
      type: String,
      enum: ['healthy', 'warning', 'critical', 'sensor_fault'],
      default: 'healthy',
    },
    rawTimestamp: { type: Date, default: Date.now },
    archivedAt: { type: Date, index: true },
    archiveBatchId: { type: String },
  },
  { timestamps: true }
);

IoTReadingSchema.index({ deviceId: 1, createdAt: -1 });
IoTReadingSchema.index({ fieldId: 1, createdAt: -1 });
IoTReadingSchema.index({ createdAt: -1 });
// NOTE: Silent 30-day TTL index intentionally removed to prevent destroying seasonal agricultural history.
// Historical data lifecycle is managed explicitly via verified rollup archival into IoTAggregate.

export default mongoose.model<IIoTReading>('IoTReading', IoTReadingSchema);

