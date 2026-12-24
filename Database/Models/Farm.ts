import mongoose, { Schema, Document } from 'mongoose';

export interface IFarm extends Document {
  ownerId: mongoose.Types.ObjectId;
  name: string;
  location: string;
  coordinates?: {
    latitude: number;
    longitude: number;
  };
  region?: string;
  metadata?: Record<string, any>;
  createdAt: Date;
  updatedAt: Date;
}

const FarmSchema: Schema = new Schema(
  {
    ownerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 150 },
    location: { type: String, required: true, trim: true, maxlength: 250 },
    coordinates: {
      latitude: { type: Number, min: -90, max: 90 },
      longitude: { type: Number, min: -180, max: 180 },
    },
    region: { type: String, trim: true, maxlength: 120 },
    metadata: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: true }
);

FarmSchema.index({ ownerId: 1, name: 1 }, { unique: true });
FarmSchema.index({ ownerId: 1, createdAt: -1 });

export default mongoose.models.Farm || mongoose.model<IFarm>('Farm', FarmSchema);
