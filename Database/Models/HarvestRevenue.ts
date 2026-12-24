import mongoose, { Schema, Document } from 'mongoose';

export interface IHarvestRevenue extends Document {
  ownerId: mongoose.Types.ObjectId;
  farmId: mongoose.Types.ObjectId;
  fieldId?: mongoose.Types.ObjectId | null;
  cultivationCycleId?: mongoose.Types.ObjectId | null;
  crop: string;
  quantity: number;
  unit: string;
  pricePerUnit: number;
  totalAmount: number;
  currency: string;
  buyer?: string;
  saleDate: Date;
  status: 'actual' | 'estimated';
  notes?: string;
  provenance: 'farmer_entered';
  createdAt: Date;
  updatedAt: Date;
}

const HarvestRevenueSchema: Schema = new Schema(
  {
    ownerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    farmId: { type: Schema.Types.ObjectId, ref: 'Farm', required: true, index: true },
    fieldId: { type: Schema.Types.ObjectId, ref: 'Field', default: null },
    cultivationCycleId: { type: Schema.Types.ObjectId, ref: 'CultivationCycle', default: null },
    crop: { type: String, required: true, trim: true, maxlength: 80 },
    quantity: { type: Number, required: true, min: 0 },
    unit: { type: String, required: true, trim: true, maxlength: 40 },
    pricePerUnit: { type: Number, required: true, min: 0 },
    totalAmount: { type: Number, required: true, min: 0 },
    currency: { type: String, default: 'INR', trim: true, maxlength: 8 },
    buyer: { type: String, trim: true, maxlength: 120 },
    saleDate: { type: Date, required: true, index: true },
    status: { type: String, enum: ['actual', 'estimated'], default: 'actual' },
    notes: { type: String, trim: true, maxlength: 500 },
    provenance: { type: String, default: 'farmer_entered', immutable: true },
  },
  { timestamps: true }
);

HarvestRevenueSchema.index({ ownerId: 1, farmId: 1, saleDate: -1 });

export default mongoose.models.HarvestRevenue ||
  mongoose.model<IHarvestRevenue>('HarvestRevenue', HarvestRevenueSchema);
