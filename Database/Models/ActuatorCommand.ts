import mongoose, { Schema, Document } from 'mongoose';

export type ActuatorCommandStatus =
  | 'REQUESTED'
  | 'VALIDATED'
  | 'SENT'
  | 'ACKNOWLEDGED'
  | 'REJECTED'
  | 'EXPIRED'
  | 'FAILED';

export type ActuatorValidationStatus = 'PENDING' | 'PASSED' | 'REJECTED';

export interface IActuatorCommand extends Document {
  commandId: string;
  deviceId: string;
  farmId?: mongoose.Types.ObjectId;
  fieldId?: string;
  requestedBy: string;
  action: 'ACTIVATE_PUMP' | 'DEACTIVATE_PUMP';
  targetPumpStatus: boolean;
  validationStatus: ActuatorValidationStatus;
  status: ActuatorCommandStatus;
  channel: 'rest' | 'websocket';
  issuedAt: Date;
  expiresAt: Date;
  acknowledgedAt?: Date;
  failureReason?: string;
  executionMetrics?: {
    flowRateLpm?: number;
    durationSeconds?: number;
  };
  auditTrail: {
    status: ActuatorCommandStatus;
    at: Date;
    note?: string;
  }[];
  createdAt: Date;
  updatedAt: Date;
}

const ActuatorCommandSchema: Schema = new Schema(
  {
    commandId: { type: String, required: true, unique: true, trim: true },
    deviceId: { type: String, required: true, index: true },
    farmId: { type: Schema.Types.ObjectId, ref: 'Farm', index: true },
    fieldId: { type: String, index: true },
    requestedBy: { type: String, required: true, index: true },
    action: { type: String, enum: ['ACTIVATE_PUMP', 'DEACTIVATE_PUMP'], required: true },
    targetPumpStatus: { type: Boolean, required: true },
    validationStatus: {
      type: String,
      enum: ['PENDING', 'PASSED', 'REJECTED'],
      default: 'PENDING',
    },
    status: {
      type: String,
      enum: ['REQUESTED', 'VALIDATED', 'SENT', 'ACKNOWLEDGED', 'REJECTED', 'EXPIRED', 'FAILED'],
      default: 'REQUESTED',
      index: true,
    },
    channel: { type: String, enum: ['rest', 'websocket'], default: 'rest' },
    issuedAt: { type: Date, required: true, default: Date.now },
    expiresAt: { type: Date, required: true },
    acknowledgedAt: { type: Date },
    failureReason: { type: String, maxlength: 500 },
    executionMetrics: {
      flowRateLpm: { type: Number, min: 0, max: 1000 },
      durationSeconds: { type: Number, min: 0, max: 86400 },
    },
    auditTrail: [
      {
        status: { type: String, required: true },
        at: { type: Date, required: true, default: Date.now },
        note: { type: String },
      },
    ],
  },
  { timestamps: true }
);

ActuatorCommandSchema.index({ deviceId: 1, issuedAt: -1 });
ActuatorCommandSchema.index({ fieldId: 1, issuedAt: -1 });
ActuatorCommandSchema.index({ requestedBy: 1, issuedAt: -1 });
ActuatorCommandSchema.index({ status: 1, expiresAt: 1 });

export default mongoose.models.ActuatorCommand ||
  mongoose.model<IActuatorCommand>('ActuatorCommand', ActuatorCommandSchema);
