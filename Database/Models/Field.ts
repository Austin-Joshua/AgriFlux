import mongoose, { Schema, Document } from 'mongoose';

export type FieldVerificationStatus =
  | 'unverified'
  | 'farmer_confirmed'
  | 'externally_verified'
  | 'qa_test';

export interface IField extends Document {
  farmId: mongoose.Types.ObjectId;
  ownerId: mongoose.Types.ObjectId;
  fieldCode: string; // Human-friendly identifier e.g. 'field-01'
  name: string;
  areaHectares: number;
  boundary?: {
    type: 'Polygon';
    coordinates: number[][][];
  };
  cropType?: string;
  cropStage?: string;
  season?: string;
  verificationStatus?: FieldVerificationStatus;
  verificationConfirmedAt?: Date | null;
  verificationNotes?: string | null;
  metadata?: Record<string, any>;
  createdAt: Date;
  updatedAt: Date;
}

const FieldSchema: Schema = new Schema(
  {
    farmId: { type: Schema.Types.ObjectId, ref: 'Farm', required: true, index: true },
    ownerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    fieldCode: { type: String, required: true, trim: true, maxlength: 64 },
    name: { type: String, required: true, trim: true, maxlength: 150 },
    areaHectares: { type: Number, required: true, min: 0.01, max: 100000 },
    boundary: {
      type: {
        type: String,
        enum: ['Polygon'],
      },
      coordinates: {
        type: [[[Number]]],
      },
    },
    cropType: { type: String, trim: true, maxlength: 80 },
    cropStage: { type: String, trim: true, maxlength: 80 },
    season: { type: String, trim: true, maxlength: 80 },
    verificationStatus: {
      type: String,
      enum: ['unverified', 'farmer_confirmed', 'externally_verified', 'qa_test'],
      default: 'unverified',
      index: true,
    },
    verificationConfirmedAt: { type: Date, default: null },
    verificationNotes: { type: String, trim: true, maxlength: 300, default: null },
    metadata: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: true }
);

FieldSchema.index({ farmId: 1, fieldCode: 1 }, { unique: true });
FieldSchema.index({ ownerId: 1, farmId: 1, createdAt: -1 });
FieldSchema.index({ boundary: '2dsphere' }, { sparse: true });

export default mongoose.models.Field || mongoose.model<IField>('Field', FieldSchema);
