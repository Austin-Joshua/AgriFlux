import mongoose, { Schema, Document } from 'mongoose';

export type AdvisoryReportType =
  | 'farm_profile'
  | 'disease_diagnosis'
  | 'satellite_observation'
  | 'market_price'
  | 'action_plan'
  | 'comprehensive';

export interface IReport extends Document {
  userId: mongoose.Types.ObjectId;
  type:
    | 'crop'
    | 'soil'
    | 'irrigation'
    | 'yield'
    | 'sustainability'
    | AdvisoryReportType;
  title: string;
  farmId?: mongoose.Types.ObjectId | null;
  fieldId?: mongoose.Types.ObjectId | null;
  reportVersion?: string;
  includedSections?: string[];
  sourceRecordIds?: string[];
  provenanceSummary?: string;
  status?: 'complete' | 'partial';
  content: {
    metrics?: any;
    analysis?: string;
    recommendations?: string[];
    sections?: any[];
    limitations?: string[];
    sources?: Array<{ title: string; url: string }>;
  };
  createdAt: Date;
}

const ReportSchema: Schema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    type: {
      type: String,
      enum: [
        'crop',
        'soil',
        'irrigation',
        'yield',
        'sustainability',
        'farm_profile',
        'disease_diagnosis',
        'satellite_observation',
        'market_price',
        'action_plan',
        'comprehensive',
      ],
      required: true,
    },
    title: { type: String, required: true },
    farmId: { type: Schema.Types.ObjectId, ref: 'Farm', default: null },
    fieldId: { type: Schema.Types.ObjectId, ref: 'Field', default: null },
    reportVersion: { type: String, default: 'agriflux-report-v1' },
    includedSections: [{ type: String }],
    sourceRecordIds: [{ type: String }],
    provenanceSummary: { type: String, default: '' },
    status: { type: String, enum: ['complete', 'partial'], default: 'complete' },
    content: {
      metrics: { type: Schema.Types.Mixed },
      analysis: { type: String },
      recommendations: [{ type: String }],
      sections: { type: [Schema.Types.Mixed], default: [] },
      limitations: [{ type: String }],
      sources: { type: [Schema.Types.Mixed], default: [] },
    },
    createdAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

// High-performance compound indexes for user report retrieval and metric aggregation
ReportSchema.index({ userId: 1, createdAt: -1 });
ReportSchema.index({ type: 1, createdAt: -1 });

export default mongoose.models.Report || mongoose.model<IReport>('Report', ReportSchema);
