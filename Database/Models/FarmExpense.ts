import mongoose, { Schema, Document } from 'mongoose';

export type ExpenseCategory =
  | 'seeds'
  | 'fertilizer'
  | 'crop_protection'
  | 'labour'
  | 'irrigation'
  | 'machinery'
  | 'equipment_rental'
  | 'transport'
  | 'other';

export interface IFarmExpense extends Document {
  ownerId: mongoose.Types.ObjectId;
  farmId: mongoose.Types.ObjectId;
  fieldId?: mongoose.Types.ObjectId | null;
  cultivationCycleId?: mongoose.Types.ObjectId | null;
  category: ExpenseCategory;
  description: string;
  amount: number;
  currency: string;
  transactionDate: Date;
  dueDate?: Date | null;
  supplier?: string;
  quantity?: number | null;
  unit?: string | null;
  paymentMethod?: string;
  notes?: string;
  sourceType?: 'manual' | 'marketplace_order' | 'equipment_rental';
  sourceId?: mongoose.Types.ObjectId | null;
  provenance: 'farmer_entered';
  createdAt: Date;
  updatedAt: Date;
}

const FarmExpenseSchema: Schema = new Schema(
  {
    ownerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    farmId: { type: Schema.Types.ObjectId, ref: 'Farm', required: true, index: true },
    fieldId: { type: Schema.Types.ObjectId, ref: 'Field', default: null },
    cultivationCycleId: { type: Schema.Types.ObjectId, ref: 'CultivationCycle', default: null },
    category: {
      type: String,
      enum: [
        'seeds',
        'fertilizer',
        'crop_protection',
        'labour',
        'irrigation',
        'machinery',
        'equipment_rental',
        'transport',
        'other',
      ],
      required: true,
    },
    description: { type: String, required: true, trim: true, maxlength: 240 },
    amount: { type: Number, required: true, min: 0 },
    currency: { type: String, default: 'INR', trim: true, maxlength: 8 },
    transactionDate: { type: Date, required: true, index: true },
    dueDate: { type: Date, default: null },
    supplier: { type: String, trim: true, maxlength: 120 },
    quantity: { type: Number, min: 0, default: null },
    unit: { type: String, trim: true, maxlength: 40, default: null },
    paymentMethod: { type: String, trim: true, maxlength: 40 },
    notes: { type: String, trim: true, maxlength: 500 },
    sourceType: {
      type: String,
      enum: ['manual', 'marketplace_order', 'equipment_rental'],
      default: 'manual',
    },
    sourceId: { type: Schema.Types.ObjectId, default: null },
    provenance: { type: String, default: 'farmer_entered', immutable: true },
  },
  { timestamps: true }
);

FarmExpenseSchema.index({ ownerId: 1, farmId: 1, transactionDate: -1 });

export default mongoose.models.FarmExpense ||
  mongoose.model<IFarmExpense>('FarmExpense', FarmExpenseSchema);
