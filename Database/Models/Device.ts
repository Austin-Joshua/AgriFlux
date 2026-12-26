import mongoose, { Schema, Document } from 'mongoose';

export type DeviceStatus = 'active' | 'offline' | 'revoked';

export interface IDevice extends Document {
  deviceId: string;
  farmId: mongoose.Types.ObjectId;
  fieldId: mongoose.Types.ObjectId;
  ownerId: mongoose.Types.ObjectId;
  deviceType: string;
  isSimulated?: boolean;
  supportedSensors: string[];
  credentialHash: string;
  status: DeviceStatus;
  lastSeenAt?: Date;
  revokedAt?: Date;
  tokenRotatedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const DeviceSchema: Schema = new Schema(
  {
    deviceId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      match: /^[a-zA-Z0-9_-]{3,64}$/,
    },
    farmId: { type: Schema.Types.ObjectId, ref: 'Farm', required: true, index: true },
    fieldId: { type: Schema.Types.ObjectId, ref: 'Field', required: true, index: true },
    ownerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    deviceType: { type: String, required: true, default: 'esp32_soil_node', maxlength: 80 },
    isSimulated: { type: Boolean, default: false },
    supportedSensors: {
      type: [String],
      default: ['soil_moisture', 'temperature', 'humidity'],
    },
    credentialHash: { type: String, required: true, select: false },
    status: {
      type: String,
      enum: ['active', 'offline', 'revoked'],
      default: 'active',
      index: true,
    },
    lastSeenAt: { type: Date },
    revokedAt: { type: Date },
    tokenRotatedAt: { type: Date },
  },
  { timestamps: true }
);

DeviceSchema.index({ ownerId: 1, farmId: 1, fieldId: 1 });
DeviceSchema.index({ status: 1, lastSeenAt: -1 });

export default mongoose.models.Device || mongoose.model<IDevice>('Device', DeviceSchema);
