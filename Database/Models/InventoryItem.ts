import mongoose, { Schema, Document } from 'mongoose';

export interface IStockMovement {
  type: 'addition' | 'consumption' | 'adjustment';
  quantityDelta: number;
  note?: string;
  recordedAt: Date;
}

export interface IInventoryItem extends Document {
  ownerId: mongoose.Types.ObjectId;
  farmId?: mongoose.Types.ObjectId | null;
  name: string;
  category: 'seed' | 'fertilizer' | 'input' | 'tool' | 'other';
  quantity: number;
  unit: string;
  lowStockThreshold: number;
  movements: IStockMovement[];
  provenance: 'farmer_entered';
  createdAt: Date;
  updatedAt: Date;
}

const StockMovementSchema = new Schema(
  {
    type: { type: String, enum: ['addition', 'consumption', 'adjustment'], required: true },
    quantityDelta: { type: Number, required: true },
    note: { type: String, trim: true, maxlength: 240 },
    recordedAt: { type: Date, default: Date.now },
  },
  { _id: true }
);

const InventoryItemSchema: Schema = new Schema(
  {
    ownerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    farmId: { type: Schema.Types.ObjectId, ref: 'Farm', default: null },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    category: {
      type: String,
      enum: ['seed', 'fertilizer', 'input', 'tool', 'other'],
      default: 'input',
    },
    quantity: { type: Number, required: true, min: 0, default: 0 },
    unit: { type: String, required: true, trim: true, maxlength: 40 },
    lowStockThreshold: { type: Number, min: 0, default: 0 },
    movements: { type: [StockMovementSchema], default: [] },
    provenance: { type: String, default: 'farmer_entered', immutable: true },
  },
  { timestamps: true }
);

InventoryItemSchema.index({ ownerId: 1, name: 1 });

export default mongoose.models.InventoryItem ||
  mongoose.model<IInventoryItem>('InventoryItem', InventoryItemSchema);
