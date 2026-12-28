import mongoose, { Schema, Document } from 'mongoose';

export interface ISoilObservation extends Document {
  ownerId?: string;
  fieldId?: string;
  regionName: string;
  coordinates: {
    latitude: number;
    longitude: number;
  };
  sampleDate: Date;
  samplingDepthCm: {
    top: number;
    bottom: number;
  };
  sampleId?: string;
  testMethod:
    | 'soil_health_card'
    | 'laboratory_wet_chemistry'
    | 'soilgrids_gridded_estimate'
    | 'in_situ_sensor_estimate'
    | 'regional_survey_benchmark'
    | 'farmer_submitted';
  source: string;
  laboratoryName?: string;
  ph: number;
  electricalConductivityDsm?: number;
  organicCarbonPct?: number;
  availableNitrogenKgHa?: number;
  availablePhosphorusKgHa?: number;
  availablePotassiumKgHa?: number;
  soilTexture?: string; // e.g. 'Clay Loam', 'Alluvial Clay'
  secondaryNutrients?: {
    sulfurPpm?: number;
    zincPpm?: number;
    boronPpm?: number;
    ironPpm?: number;
  };
  fertilityRating: 'low' | 'medium' | 'high' | 'optimal';
  dataType:
    | 'soil_health_card_observation'
    | 'laboratory_soil_test'
    | 'gridded_soil_estimate'
    | 'illustrative_regional_benchmark'
    | 'farmer_submitted_soil_record';
  status: 'verified' | 'provisional' | 'estimated' | 'benchmark' | 'unverified';
  notes?: string;
  importedAt: Date;
}

const SoilObservationSchema: Schema = new Schema<ISoilObservation>(
  {
    ownerId: {
      type: String,
      index: true,
    },
    fieldId: {
      type: String,
      index: true,
    },
    regionName: {
      type: String,
      required: true,
      default: 'Thanjavur, Tamil Nadu',
      trim: true,
    },
    coordinates: {
      latitude: { type: Number, required: true },
      longitude: { type: Number, required: true },
    },
    sampleDate: {
      type: Date,
      required: true,
      index: true,
    },
    samplingDepthCm: {
      top: { type: Number, default: 0 },
      bottom: { type: Number, default: 15 },
    },
    sampleId: {
      type: String,
      trim: true,
    },
    testMethod: {
      type: String,
      enum: [
        'soil_health_card',
        'laboratory_wet_chemistry',
        'soilgrids_gridded_estimate',
        'in_situ_sensor_estimate',
        'regional_survey_benchmark',
        'farmer_submitted',
      ],
      default: 'soil_health_card',
    },
    source: {
      type: String,
      required: true,
      default: 'Government of India Soil Health Card (ICAR-TNAU)',
    },
    laboratoryName: {
      type: String,
      default: 'District Soil Testing Laboratory, Thanjavur',
    },
    ph: {
      type: Number,
      required: true,
      min: 3.0,
      max: 11.0,
    },
    electricalConductivityDsm: {
      type: Number,
      min: 0.0,
      max: 20.0,
    },
    organicCarbonPct: {
      type: Number,
      min: 0.01,
      max: 10.0,
    },
    availableNitrogenKgHa: {
      type: Number,
      min: 10.0,
      max: 1000.0,
    },
    availablePhosphorusKgHa: {
      type: Number,
      min: 1.0,
      max: 300.0,
    },
    availablePotassiumKgHa: {
      type: Number,
      min: 10.0,
      max: 1500.0,
    },
    soilTexture: {
      type: String,
      default: 'Clay Loam (Alluvial Delta)',
    },
    secondaryNutrients: {
      sulfurPpm: Number,
      zincPpm: Number,
      boronPpm: Number,
      ironPpm: Number,
    },
    fertilityRating: {
      type: String,
      enum: ['low', 'medium', 'high', 'optimal'],
      default: 'medium',
    },
    dataType: {
      type: String,
      enum: [
        'soil_health_card_observation',
        'laboratory_soil_test',
        'gridded_soil_estimate',
        'illustrative_regional_benchmark',
        'farmer_submitted_soil_record',
      ],
      default: 'soil_health_card_observation',
    },
    status: {
      type: String,
      enum: ['verified', 'provisional', 'estimated', 'benchmark', 'unverified'],
      default: 'verified',
    },
    notes: {
      type: String,
    },
    importedAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
  }
);

// Partial unique index for verified/official/benchmark records (global deduplication)
SoilObservationSchema.index(
  {
    'coordinates.latitude': 1,
    'coordinates.longitude': 1,
    sampleDate: 1,
    'samplingDepthCm.bottom': 1,
  },
  {
    unique: true,
    partialFilterExpression: {
      status: { $in: ['verified', 'provisional', 'estimated', 'benchmark'] },
    },
    name: 'unique_verified_soil_obs_loc_date_depth',
  }
);

// Partial unique index for unverified farmer submissions (scoped per fieldId so farmers cannot block each other)
SoilObservationSchema.index(
  {
    fieldId: 1,
    'coordinates.latitude': 1,
    'coordinates.longitude': 1,
    sampleDate: 1,
    'samplingDepthCm.bottom': 1,
  },
  {
    unique: true,
    partialFilterExpression: { status: 'unverified' },
    name: 'unique_unverified_soil_obs_field_loc_date_depth',
  }
);

export default mongoose.models.SoilObservation ||
  mongoose.model<ISoilObservation>('SoilObservation', SoilObservationSchema);
