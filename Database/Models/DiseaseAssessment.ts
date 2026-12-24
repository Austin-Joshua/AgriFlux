import mongoose, { Schema, Document } from 'mongoose';

export type DiseaseAssessmentClassification = 'farmer_assessment' | 'qa_test';

export interface IDiseaseAssessment extends Document {
  userId: string;
  fieldId?: string;
  status: 'ok' | 'inconclusive';
  predictedClass: string | null;
  confidence: number;
  alternatives: { class: string; confidence: number }[];
  modelVersion: string;
  supportedClasses: string[];
  imageMimeType: string;
  imageSizeBytes: number;
  inferenceTimestamp: Date;
  limitations: string[];
  classification?: DiseaseAssessmentClassification;
  classificationReason?: string | null;
  classifiedAt?: Date | null;
  createdAt: Date;
}

const DiseaseAssessmentSchema: Schema = new Schema(
  {
    userId: { type: String, required: true, index: true },
    fieldId: { type: String, trim: true, index: true },
    status: { type: String, enum: ['ok', 'inconclusive'], required: true },
    predictedClass: { type: String, default: null },
    confidence: { type: Number, required: true, min: 0, max: 1 },
    alternatives: [
      {
        class: { type: String, required: true },
        confidence: { type: Number, required: true },
      },
    ],
    modelVersion: { type: String, required: true },
    supportedClasses: [{ type: String }],
    imageMimeType: { type: String, required: true },
    imageSizeBytes: { type: Number, required: true },
    inferenceTimestamp: { type: Date, required: true },
    limitations: [{ type: String }],
    classification: {
      type: String,
      enum: ['farmer_assessment', 'qa_test'],
      default: 'farmer_assessment',
      index: true,
    },
    classificationReason: { type: String, trim: true, maxlength: 400, default: null },
    classifiedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

DiseaseAssessmentSchema.index({ userId: 1, createdAt: -1 });

export default mongoose.models.DiseaseAssessment ||
  mongoose.model<IDiseaseAssessment>('DiseaseAssessment', DiseaseAssessmentSchema);
