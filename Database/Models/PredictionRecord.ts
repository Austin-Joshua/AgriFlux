import mongoose, { Schema, Document } from 'mongoose';

export type RiskStatus = 'assessed' | 'insufficient_data' | 'blocked';
export type RiskLevel = 'low' | 'moderate' | 'high' | null;

export interface IPredictionRecord extends Document {
  ownerId: mongoose.Types.ObjectId;
  fieldId?: mongoose.Types.ObjectId | null;
  category: 'disease' | 'vegetation_change' | 'environmental' | 'yield' | 'irrigation';
  status: RiskStatus;
  riskLevel: RiskLevel;
  confidence: number | null;
  summary: string;
  evidence: string[];
  missingInformation: string[];
  recommendedAction: string | null;
  modelVersion: string;
  provenance: string;
  sourceType: 'observed' | 'model_prediction' | 'rule_assessment' | 'insufficient_data';
  createdAt: Date;
  updatedAt: Date;
}

const PredictionRecordSchema: Schema = new Schema(
  {
    ownerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    fieldId: { type: Schema.Types.ObjectId, ref: 'Field', default: null, index: true },
    category: {
      type: String,
      enum: ['disease', 'vegetation_change', 'environmental', 'yield', 'irrigation'],
      required: true,
    },
    status: {
      type: String,
      enum: ['assessed', 'insufficient_data', 'blocked'],
      required: true,
    },
    riskLevel: {
      type: String,
      enum: ['low', 'moderate', 'high', null],
      default: null,
    },
    confidence: { type: Number, min: 0, max: 1, default: null },
    summary: { type: String, required: true, maxlength: 500 },
    evidence: { type: [String], default: [] },
    missingInformation: { type: [String], default: [] },
    recommendedAction: { type: String, default: null, maxlength: 400 },
    modelVersion: { type: String, required: true, maxlength: 120 },
    provenance: { type: String, required: true, maxlength: 200 },
    sourceType: {
      type: String,
      enum: ['observed', 'model_prediction', 'rule_assessment', 'insufficient_data'],
      required: true,
    },
  },
  { timestamps: true }
);

PredictionRecordSchema.index({ ownerId: 1, fieldId: 1, createdAt: -1 });

export default mongoose.models.PredictionRecord ||
  mongoose.model<IPredictionRecord>('PredictionRecord', PredictionRecordSchema);
