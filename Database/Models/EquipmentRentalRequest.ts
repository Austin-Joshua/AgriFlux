import mongoose, { Schema, Document } from 'mongoose';

export type RentalRequestStatus = 'pending' | 'approved' | 'rejected' | 'cancelled' | 'completed';

export interface IEquipmentRentalRequest extends Document {
  equipmentId: mongoose.Types.ObjectId;
  ownerId: mongoose.Types.ObjectId;
  renterId: mongoose.Types.ObjectId;
  renterDisplayName: string;
  equipmentNameSnapshot: string;
  rentalRateInrSnapshot: number;
  pricingUnitSnapshot: 'hour' | 'day' | 'week';
  startDate: Date;
  endDate: Date;
  durationDays: number;
  estimatedTotalInr: number;
  purpose?: string;
  ownerNote?: string;
  status: RentalRequestStatus;
  paymentStatus: 'unpaid' | 'recorded_in_finance';
  financeExpenseId?: mongoose.Types.ObjectId | null;
  statusUpdatedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const EquipmentRentalRequestSchema = new Schema<IEquipmentRentalRequest>(
  {
    equipmentId: { type: Schema.Types.ObjectId, ref: 'EquipmentListing', required: true },
    ownerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    renterId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    renterDisplayName: { type: String, required: true, trim: true, maxlength: 100 },
    equipmentNameSnapshot: { type: String, required: true, trim: true, maxlength: 140 },
    rentalRateInrSnapshot: { type: Number, required: true, min: 0 },
    pricingUnitSnapshot: { type: String, enum: ['hour', 'day', 'week'], required: true },
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    durationDays: { type: Number, required: true, min: 1 },
    estimatedTotalInr: { type: Number, required: true, min: 0 },
    purpose: { type: String, trim: true, maxlength: 800 },
    ownerNote: { type: String, trim: true, maxlength: 500 },
    status: {
      type: String,
      enum: ['pending', 'approved', 'rejected', 'cancelled', 'completed'],
      default: 'pending',
    },
    paymentStatus: {
      type: String,
      enum: ['unpaid', 'recorded_in_finance'],
      default: 'unpaid',
    },
    financeExpenseId: { type: Schema.Types.ObjectId, ref: 'FarmExpense', default: null },
    statusUpdatedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

EquipmentRentalRequestSchema.index({ equipmentId: 1, status: 1, startDate: 1, endDate: 1 });
EquipmentRentalRequestSchema.index({ renterId: 1, status: 1, createdAt: -1 });
EquipmentRentalRequestSchema.index({ ownerId: 1, status: 1, createdAt: -1 });

export default mongoose.models.EquipmentRentalRequest ||
  mongoose.model<IEquipmentRentalRequest>('EquipmentRentalRequest', EquipmentRentalRequestSchema);
