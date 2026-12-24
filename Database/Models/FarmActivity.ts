import mongoose, { Schema, Document } from 'mongoose';

export type ActivityCategory =
  | 'land_preparation'
  | 'nursery_planting'
  | 'irrigation'
  | 'fertilizer_nutrient'
  | 'weed_pest'
  | 'crop_maintenance'
  | 'harvesting';

export type ActivityStatus = 'planned' | 'completed' | 'cancelled';

export interface IFarmActivity extends Document {
  ownerId: mongoose.Types.ObjectId;
  farmId: mongoose.Types.ObjectId;
  fieldId: mongoose.Types.ObjectId;
  cultivationCycleId?: mongoose.Types.ObjectId | null;
  category: ActivityCategory;
  activityType: string;
  activityDate: Date;
  status: ActivityStatus;
  description?: string;
  quantity?: number | null;
  unit?: string | null;
  productName?: string | null;
  growthStage?: string | null;
  notes?: string;
  provenance: 'farmer_entered';
  createdAt: Date;
  updatedAt: Date;
}

const FarmActivitySchema: Schema = new Schema(
  {
    ownerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    farmId: { type: Schema.Types.ObjectId, ref: 'Farm', required: true, index: true },
    fieldId: { type: Schema.Types.ObjectId, ref: 'Field', required: true, index: true },
    cultivationCycleId: {
      type: Schema.Types.ObjectId,
      ref: 'CultivationCycle',
      default: null,
      index: true,
    },
    category: {
      type: String,
      enum: [
        'land_preparation',
        'nursery_planting',
        'irrigation',
        'fertilizer_nutrient',
        'weed_pest',
        'crop_maintenance',
        'harvesting',
      ],
      required: true,
    },
    activityType: { type: String, required: true, trim: true, maxlength: 100 },
    activityDate: { type: Date, required: true, index: true },
    status: {
      type: String,
      enum: ['planned', 'completed', 'cancelled'],
      default: 'completed',
    },
    description: { type: String, trim: true, maxlength: 400 },
    quantity: { type: Number, min: 0, default: null },
    unit: { type: String, trim: true, maxlength: 40, default: null },
    productName: { type: String, trim: true, maxlength: 120, default: null },
    growthStage: { type: String, trim: true, maxlength: 80, default: null },
    notes: { type: String, trim: true, maxlength: 600 },
    provenance: { type: String, default: 'farmer_entered', immutable: true },
  },
  { timestamps: true }
);

FarmActivitySchema.index({ ownerId: 1, farmId: 1, activityDate: -1 });
FarmActivitySchema.index({ ownerId: 1, fieldId: 1, activityDate: -1 });
FarmActivitySchema.index({ cultivationCycleId: 1, activityDate: -1 });
FarmActivitySchema.index({ category: 1, activityDate: -1 });

export default mongoose.models.FarmActivity ||
  mongoose.model<IFarmActivity>('FarmActivity', FarmActivitySchema);
