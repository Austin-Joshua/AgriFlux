import mongoose, { Schema, Document } from 'mongoose';

export type AlertSeverity = 'info' | 'warning' | 'critical';
export type AlertCategory =
  | 'disease'
  | 'satellite'
  | 'iot'
  | 'market'
  | 'agronomic'
  | 'schedule'
  | 'marketplace'
  | 'equipment'
  | 'finance'
  | 'consultation';
export type AlertDeliveryState = 'pending' | 'in_app_available' | 'failed';

export interface ISmartAlert extends Document {
  ownerId: mongoose.Types.ObjectId;
  dedupeKey: string;
  title: string;
  description: string;
  severity: AlertSeverity;
  category: AlertCategory;
  farmId?: mongoose.Types.ObjectId | null;
  fieldId?: mongoose.Types.ObjectId | null;
  sourceType:
    | 'DiseaseAssessment'
    | 'SatelliteObservation'
    | 'Device'
    | 'MarketPrice'
    | 'FieldRule'
    | 'ScheduledJob'
    | 'FarmActivity'
    | 'CultivationCycle'
    | 'FarmExpense'
    | 'MarketplaceOrderRequest'
    | 'EquipmentRentalRequest'
    | 'Consultation';
  sourceId?: string | null;
  sourceRoute: string;
  provenance: string;
  deliveryState?: AlertDeliveryState;
  read: boolean;
  readAt?: Date | null;
  dismissed: boolean;
  dismissedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const SmartAlertSchema: Schema = new Schema(
  {
    ownerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    dedupeKey: { type: String, required: true, trim: true, maxlength: 200 },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    description: { type: String, required: true, trim: true, maxlength: 600 },
    severity: { type: String, enum: ['info', 'warning', 'critical'], default: 'info' },
    category: {
      type: String,
      enum: [
        'disease',
        'satellite',
        'iot',
        'market',
        'agronomic',
        'schedule',
        'marketplace',
        'equipment',
        'finance',
        'consultation',
      ],
      required: true,
    },
    farmId: { type: Schema.Types.ObjectId, ref: 'Farm', default: null },
    fieldId: { type: Schema.Types.ObjectId, ref: 'Field', default: null },
    sourceType: {
      type: String,
      enum: [
        'DiseaseAssessment',
        'SatelliteObservation',
        'Device',
        'MarketPrice',
        'FieldRule',
        'ScheduledJob',
        'FarmActivity',
        'CultivationCycle',
        'FarmExpense',
        'MarketplaceOrderRequest',
        'EquipmentRentalRequest',
        'Consultation',
      ],
      required: true,
    },
    sourceId: { type: String, default: null },
    sourceRoute: { type: String, required: true, default: '/dashboard' },
    provenance: { type: String, required: true, trim: true, maxlength: 160 },
    deliveryState: {
      type: String,
      enum: ['pending', 'in_app_available', 'failed'],
      default: 'in_app_available',
    },
    read: { type: Boolean, default: false },
    readAt: { type: Date, default: null },
    dismissed: { type: Boolean, default: false },
    dismissedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

SmartAlertSchema.index({ ownerId: 1, dedupeKey: 1 }, { unique: true });
SmartAlertSchema.index({ ownerId: 1, dismissed: 1, read: 1, createdAt: -1 });

export default mongoose.models.SmartAlert ||
  mongoose.model<ISmartAlert>('SmartAlert', SmartAlertSchema);
