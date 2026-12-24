import mongoose, { Schema, Document } from 'mongoose';

export type EquipmentCategory =
  | 'tractor'
  | 'rotavator'
  | 'harvester'
  | 'seed_drill'
  | 'sprayer'
  | 'water_pump'
  | 'tillage_equipment'
  | 'irrigation_equipment'
  | 'other';

export type RentalPricingUnit = 'hour' | 'day' | 'week';
export type EquipmentAvailabilityStatus = 'available' | 'unavailable';
export type EquipmentListingStatus = 'active' | 'paused' | 'archived';

export interface IEquipmentListing extends Document {
  ownerId: mongoose.Types.ObjectId;
  ownerDisplayName: string;
  name: string;
  description: string;
  category: EquipmentCategory;
  make?: string;
  modelName?: string;
  specifications?: string;
  rentalRateInr: number;
  pricingUnit: RentalPricingUnit;
  location: string;
  state?: string;
  district?: string;
  availabilityStatus: EquipmentAvailabilityStatus;
  unavailableReason?: string;
  reservationVersion: number;
  status: EquipmentListingStatus;
  imageUrl?: string | null;
  verificationStatus: 'unverified' | 'verified' | 'rejected';
  provenance: 'user_submitted';
  createdAt: Date;
  updatedAt: Date;
}

const EquipmentListingSchema = new Schema<IEquipmentListing>(
  {
    ownerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    ownerDisplayName: { type: String, required: true, trim: true, maxlength: 100 },
    name: { type: String, required: true, trim: true, maxlength: 140 },
    description: { type: String, required: true, trim: true, maxlength: 2000 },
    category: {
      type: String,
      enum: [
        'tractor',
        'rotavator',
        'harvester',
        'seed_drill',
        'sprayer',
        'water_pump',
        'tillage_equipment',
        'irrigation_equipment',
        'other',
      ],
      required: true,
    },
    make: { type: String, trim: true, maxlength: 80 },
    modelName: { type: String, trim: true, maxlength: 80 },
    specifications: { type: String, trim: true, maxlength: 1000 },
    rentalRateInr: { type: Number, required: true, min: 0 },
    pricingUnit: { type: String, enum: ['hour', 'day', 'week'], default: 'day' },
    location: { type: String, required: true, trim: true, maxlength: 180 },
    state: { type: String, trim: true, maxlength: 80 },
    district: { type: String, trim: true, maxlength: 80 },
    availabilityStatus: {
      type: String,
      enum: ['available', 'unavailable'],
      default: 'available',
    },
    unavailableReason: { type: String, trim: true, maxlength: 240 },
    reservationVersion: { type: Number, default: 0, min: 0 },
    status: { type: String, enum: ['active', 'paused', 'archived'], default: 'active' },
    imageUrl: { type: String, trim: true, maxlength: 500, default: null },
    verificationStatus: {
      type: String,
      enum: ['unverified', 'verified', 'rejected'],
      default: 'unverified',
    },
    provenance: { type: String, enum: ['user_submitted'], default: 'user_submitted' },
  },
  { timestamps: true }
);

EquipmentListingSchema.index({ ownerId: 1, createdAt: -1 });
EquipmentListingSchema.index({ status: 1, category: 1, availabilityStatus: 1 });
EquipmentListingSchema.index({ status: 1, location: 1, rentalRateInr: 1 });

export default mongoose.models.EquipmentListing ||
  mongoose.model<IEquipmentListing>('EquipmentListing', EquipmentListingSchema);
