import mongoose, { Schema, Document } from 'mongoose';

export type CycleStatus =
  | 'planned'
  | 'active'
  | 'growing'
  | 'ready_for_harvest'
  | 'harvested'
  | 'completed'
  | 'cancelled';

export interface IGrowthStageEntry {
  stage: string;
  observedDate: Date;
  notes?: string;
}

export interface ICultivationCycle extends Document {
  ownerId: mongoose.Types.ObjectId;
  farmId: mongoose.Types.ObjectId;
  fieldId: mongoose.Types.ObjectId;
  crop: string;
  variety?: string;
  season?: string;
  plantingMethod?: string;
  nurseryDate?: Date | null;
  sowingDate?: Date | null;
  transplantationDate?: Date | null;
  expectedHarvestDate?: Date | null;
  actualHarvestDate?: Date | null;
  currentGrowthStage?: string | null;
  growthStageHistory: IGrowthStageEntry[];
  status: CycleStatus;
  notes?: string;
  provenance: 'farmer_entered';
  createdAt: Date;
  updatedAt: Date;
}

const GrowthStageEntrySchema = new Schema(
  {
    stage: { type: String, required: true, trim: true, maxlength: 80 },
    observedDate: { type: Date, required: true },
    notes: { type: String, trim: true, maxlength: 300 },
  },
  { _id: true }
);

const CultivationCycleSchema: Schema = new Schema(
  {
    ownerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    farmId: { type: Schema.Types.ObjectId, ref: 'Farm', required: true, index: true },
    fieldId: { type: Schema.Types.ObjectId, ref: 'Field', required: true, index: true },
    crop: { type: String, required: true, trim: true, maxlength: 80 },
    variety: { type: String, trim: true, maxlength: 80 },
    season: { type: String, trim: true, maxlength: 80 },
    plantingMethod: { type: String, trim: true, maxlength: 80 },
    nurseryDate: { type: Date, default: null },
    sowingDate: { type: Date, default: null },
    transplantationDate: { type: Date, default: null },
    expectedHarvestDate: { type: Date, default: null },
    actualHarvestDate: { type: Date, default: null },
    currentGrowthStage: { type: String, trim: true, maxlength: 80, default: null },
    growthStageHistory: { type: [GrowthStageEntrySchema], default: [] },
    status: {
      type: String,
      enum: [
        'planned',
        'active',
        'growing',
        'ready_for_harvest',
        'harvested',
        'completed',
        'cancelled',
      ],
      default: 'planned',
    },
    notes: { type: String, trim: true, maxlength: 600 },
    provenance: { type: String, default: 'farmer_entered', immutable: true },
  },
  { timestamps: true }
);

CultivationCycleSchema.index({ ownerId: 1, fieldId: 1, createdAt: -1 });
CultivationCycleSchema.index({ ownerId: 1, farmId: 1, status: 1 });

export default mongoose.models.CultivationCycle ||
  mongoose.model<ICultivationCycle>('CultivationCycle', CultivationCycleSchema);
