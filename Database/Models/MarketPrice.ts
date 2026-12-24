import mongoose, { Schema, Document } from 'mongoose';

export interface IMarketPrice extends Document {
  crop: string;
  variety?: string;
  state: string;
  district: string;
  market: string;
  date: string; // ISO YYYY-MM-DD
  minPrice: number;
  maxPrice: number;
  modalPrice: number;
  unit: string; // e.g. 'INR/Quintal'
  currency: string;
  source: string;
  fetchedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const MarketPriceSchema: Schema = new Schema(
  {
    crop: { type: String, required: true, trim: true, index: true },
    variety: { type: String, trim: true },
    state: { type: String, required: true, trim: true, index: true },
    district: { type: String, required: true, trim: true, index: true },
    market: { type: String, required: true, trim: true, index: true },
    date: { type: String, required: true, index: true },
    minPrice: { type: Number, required: true, min: 0 },
    maxPrice: { type: Number, required: true, min: 0 },
    modalPrice: { type: Number, required: true, min: 0 },
    unit: { type: String, required: true, default: 'INR/Quintal' },
    currency: { type: String, required: true, default: 'INR' },
    source: { type: String, required: true },
    fetchedAt: { type: Date, required: true, default: Date.now },
  },
  { timestamps: true }
);

MarketPriceSchema.index({ crop: 1, market: 1, date: 1 }, { unique: true });

export default mongoose.models.MarketPrice ||
  mongoose.model<IMarketPrice>('MarketPrice', MarketPriceSchema);
