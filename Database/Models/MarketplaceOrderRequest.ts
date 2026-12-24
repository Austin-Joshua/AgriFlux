import mongoose, { Schema, Document } from 'mongoose';

export type OrderRequestStatus = 'pending' | 'accepted' | 'rejected' | 'cancelled' | 'fulfilled';
export type PaymentStatus = 'unpaid' | 'recorded_in_finance';

export interface IMarketplaceOrderRequest extends Document {
  listingId: mongoose.Types.ObjectId;
  sellerId: mongoose.Types.ObjectId;
  buyerId: mongoose.Types.ObjectId;
  buyerDisplayName: string;
  listingNameSnapshot: string;
  unitPriceInrSnapshot: number;
  pricingUnitSnapshot: string;
  requestedQuantity: number;
  estimatedTotalInr: number;
  message?: string;
  sellerNote?: string;
  status: OrderRequestStatus;
  paymentStatus: PaymentStatus;
  financeExpenseId?: mongoose.Types.ObjectId | null;
  statusUpdatedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const MarketplaceOrderRequestSchema = new Schema<IMarketplaceOrderRequest>(
  {
    listingId: { type: Schema.Types.ObjectId, ref: 'MarketplaceListing', required: true },
    sellerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    buyerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    buyerDisplayName: { type: String, required: true, trim: true, maxlength: 100 },
    listingNameSnapshot: { type: String, required: true, trim: true, maxlength: 140 },
    unitPriceInrSnapshot: { type: Number, required: true, min: 0 },
    pricingUnitSnapshot: { type: String, required: true, trim: true, maxlength: 40 },
    requestedQuantity: { type: Number, required: true, min: 0.01 },
    estimatedTotalInr: { type: Number, required: true, min: 0 },
    message: { type: String, trim: true, maxlength: 1000 },
    sellerNote: { type: String, trim: true, maxlength: 500 },
    status: {
      type: String,
      enum: ['pending', 'accepted', 'rejected', 'cancelled', 'fulfilled'],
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

MarketplaceOrderRequestSchema.index({ buyerId: 1, status: 1, createdAt: -1 });
MarketplaceOrderRequestSchema.index({ sellerId: 1, status: 1, createdAt: -1 });
MarketplaceOrderRequestSchema.index({ listingId: 1, status: 1 });

export default mongoose.models.MarketplaceOrderRequest ||
  mongoose.model<IMarketplaceOrderRequest>(
    'MarketplaceOrderRequest',
    MarketplaceOrderRequestSchema
  );
