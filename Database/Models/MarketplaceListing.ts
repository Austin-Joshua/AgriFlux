import mongoose, { Schema, Document } from 'mongoose';

export type MarketplaceCategory =
  | 'seeds'
  | 'fertilizers'
  | 'organic_manure'
  | 'crop_protection'
  | 'farm_tools'
  | 'agricultural_machinery'
  | 'irrigation_equipment'
  | 'agricultural_services'
  | 'other';

export type MarketplaceListingStatus = 'active' | 'paused' | 'archived';
export type VerificationStatus = 'unverified' | 'verified' | 'rejected';

export interface IMarketplaceListing extends Document {
  ownerId: mongoose.Types.ObjectId;
  sellerDisplayName: string;
  name: string;
  description: string;
  category: MarketplaceCategory;
  brand?: string;
  varietyOrSpec?: string;
  priceInr: number;
  pricingUnit: string;
  availableQuantity: number;
  quantityUnit: string;
  location: string;
  state?: string;
  district?: string;
  imageUrl?: string | null;
  status: MarketplaceListingStatus;
  verificationStatus: VerificationStatus;
  provenance: 'user_submitted';
  createdAt: Date;
  updatedAt: Date;
}

const MarketplaceListingSchema = new Schema<IMarketplaceListing>(
  {
    ownerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    sellerDisplayName: { type: String, required: true, trim: true, maxlength: 100 },
    name: { type: String, required: true, trim: true, maxlength: 140 },
    description: { type: String, required: true, trim: true, maxlength: 2000 },
    category: {
      type: String,
      enum: [
        'seeds',
        'fertilizers',
        'organic_manure',
        'crop_protection',
        'farm_tools',
        'agricultural_machinery',
        'irrigation_equipment',
        'agricultural_services',
        'other',
      ],
      required: true,
    },
    brand: { type: String, trim: true, maxlength: 100 },
    varietyOrSpec: { type: String, trim: true, maxlength: 140 },
    priceInr: { type: Number, required: true, min: 0 },
    pricingUnit: { type: String, required: true, trim: true, maxlength: 40 },
    availableQuantity: { type: Number, required: true, min: 0 },
    quantityUnit: { type: String, required: true, trim: true, maxlength: 40 },
    location: { type: String, required: true, trim: true, maxlength: 180 },
    state: { type: String, trim: true, maxlength: 80 },
    district: { type: String, trim: true, maxlength: 80 },
    imageUrl: { type: String, trim: true, maxlength: 500, default: null },
    status: {
      type: String,
      enum: ['active', 'paused', 'archived'],
      default: 'active',
    },
    verificationStatus: {
      type: String,
      enum: ['unverified', 'verified', 'rejected'],
      default: 'unverified',
    },
    provenance: { type: String, enum: ['user_submitted'], default: 'user_submitted' },
  },
  { timestamps: true }
);

MarketplaceListingSchema.index({ ownerId: 1, createdAt: -1 });
MarketplaceListingSchema.index({ status: 1, category: 1, createdAt: -1 });
MarketplaceListingSchema.index({ status: 1, location: 1, priceInr: 1 });
MarketplaceListingSchema.index({ name: 'text', description: 'text', location: 'text' });

export default mongoose.models.MarketplaceListing ||
  mongoose.model<IMarketplaceListing>('MarketplaceListing', MarketplaceListingSchema);
