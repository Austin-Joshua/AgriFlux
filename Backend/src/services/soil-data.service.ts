import mongoose from 'mongoose';
import SoilObservation, { ISoilObservation } from '../../../Database/Models/SoilObservation';
import { isDBConnected } from '../config/db';

export interface SoilIngestPayload {
  ownerId?: string;
  fieldId?: string;
  allowOverwrite?: boolean;
  regionName?: string;
  latitude: number;
  longitude: number;
  sampleDate: string;
  samplingDepthTopCm?: number;
  samplingDepthBottomCm?: number;
  sampleId?: string;
  testMethod?:
    | 'soil_health_card'
    | 'laboratory_wet_chemistry'
    | 'soilgrids_gridded_estimate'
    | 'regional_survey_benchmark'
    | 'farmer_submitted';
  source?: string;
  laboratoryName?: string;
  ph: number;
  electricalConductivityDsm?: number;
  organicCarbonPct?: number;
  availableNitrogenKgHa?: number;
  availablePhosphorusKgHa?: number;
  availablePotassiumKgHa?: number;
  soilTexture?: string;
  secondaryNutrients?: {
    sulfurPpm?: number;
    zincPpm?: number;
    boronPpm?: number;
    ironPpm?: number;
  };
  dataType?:
    | 'soil_health_card_observation'
    | 'laboratory_soil_test'
    | 'gridded_soil_estimate'
    | 'illustrative_regional_benchmark'
    | 'farmer_submitted_soil_record';
  status?: 'verified' | 'provisional' | 'estimated' | 'benchmark' | 'unverified';
  notes?: string;
}

// In-memory store for development / demo mode
const memorySoilObservations: Map<string, any> = new Map();

// Illustrative regional agro-ecological benchmark for Thanjavur Cauvery Delta (TNAU/ICAR survey)
// Relabeled: NOT a verified in-situ measurement of an individual farm
const THANJAVUR_BENCHMARK_SOIL = {
  regionName: 'Thanjavur, Tamil Nadu (Cauvery Delta Basin)',
  coordinates: { latitude: 10.790861, longitude: 79.098145 },
  sampleDate: new Date('2024-02-15T00:00:00.000Z'),
  samplingDepthCm: { top: 0, bottom: 15 },
  sampleId: 'BENCHMARK-TN-TAN-ALLUVIAL',
  testMethod: 'regional_survey_benchmark' as const,
  source: 'Regional Soil Survey Reference (ICAR-TNAU Published Survey) [ILLUSTRATIVE BENCHMARK]',
  laboratoryName: 'Regional Cauvery Delta Agro-Ecological Survey Benchmark (TNAU/ICAR)',
  ph: 6.4, // Slightly Acidic - optimal for wetland rice
  electricalConductivityDsm: 0.38, // Non-saline (< 1.0 dS/m)
  organicCarbonPct: 0.62, // Medium (0.50% - 0.75%)
  availableNitrogenKgHa: 195.0, // Low-Medium (< 280 kg/ha requires basal N)
  availablePhosphorusKgHa: 22.4, // Medium (11 - 25 kg/ha)
  availablePotassiumKgHa: 245.0, // Medium-High (110 - 280 kg/ha)
  soilTexture: 'Clay Loam (Alluvial Delta Sediment)',
  secondaryNutrients: {
    zincPpm: 0.82,
    ironPpm: 6.4,
    boronPpm: 0.45,
  },
  fertilityRating: 'medium' as const,
  dataType: 'illustrative_regional_benchmark' as const,
  status: 'benchmark' as const,
  notes:
    'Illustrative regional agro-ecological benchmark for Cauvery Delta alluvial rice soils based on published ICAR-TNAU regional soil surveys. NOT an in-situ certified measurement of an individual farm boundary.',
  importedAt: new Date(),
};

// Seed in-memory store with benchmark
memorySoilObservations.set(
  `10.790861_79.098145_${THANJAVUR_BENCHMARK_SOIL.sampleDate.toISOString()}`,
  THANJAVUR_BENCHMARK_SOIL
);

export class SoilDataService {
  /**
   * Ingests a verified soil test / Soil Health Card record
   */
  static async ingestSoilRecord(payload: SoilIngestPayload) {
    // Range validation
    if (
      !Number.isFinite(payload.latitude) ||
      payload.latitude < -90 ||
      payload.latitude > 90 ||
      !Number.isFinite(payload.longitude) ||
      payload.longitude < -180 ||
      payload.longitude > 180
    ) {
      throw new Error('Latitude must be in [-90, 90] and longitude must be in [-180, 180].');
    }

    if (!Number.isFinite(payload.ph) || payload.ph < 3.5 || payload.ph > 10.5) {
      throw new Error(`Soil pH value ${payload.ph} out of physical range [3.5, 10.5].`);
    }

    if (
      payload.electricalConductivityDsm !== undefined &&
      (!Number.isFinite(payload.electricalConductivityDsm) ||
        payload.electricalConductivityDsm < 0 ||
        payload.electricalConductivityDsm > 15)
    ) {
      throw new Error(
        `Electrical conductivity ${payload.electricalConductivityDsm} dS/m out of range [0, 15].`
      );
    }

    if (
      payload.organicCarbonPct !== undefined &&
      (!Number.isFinite(payload.organicCarbonPct) ||
        payload.organicCarbonPct < 0.01 ||
        payload.organicCarbonPct > 8.0)
    ) {
      throw new Error(`Organic Carbon ${payload.organicCarbonPct}% out of range [0.01, 8.0].`);
    }

    // Determine fertility rating
    let fertilityRating: 'low' | 'medium' | 'high' | 'optimal' = 'medium';
    const oc = payload.organicCarbonPct || 0.6;
    const n = payload.availableNitrogenKgHa || 200;
    if (oc < 0.4 || n < 150) {
      fertilityRating = 'low';
    } else if (oc > 0.75 && n > 280) {
      fertilityRating = 'high';
    }

    const sampleDate = new Date(payload.sampleDate);
    if (Number.isNaN(sampleDate.getTime())) {
      throw new Error('Invalid sampleDate provided.');
    }
    const lat = Number(payload.latitude);
    const lon = Number(payload.longitude);
    const record = {
      ...(payload.ownerId ? { ownerId: payload.ownerId } : {}),
      ...(payload.fieldId ? { fieldId: payload.fieldId } : {}),
      regionName: payload.regionName || 'Thanjavur, Tamil Nadu',
      coordinates: {
        latitude: payload.latitude,
        longitude: payload.longitude,
      },
      sampleDate,
      samplingDepthCm: {
        top: payload.samplingDepthTopCm || 0,
        bottom: payload.samplingDepthBottomCm || 15,
      },
      sampleId: payload.sampleId || `SHC-${Date.now().toString().slice(-6)}`,
      testMethod: payload.testMethod || 'soil_health_card',
      source: payload.source || 'Soil Health Card (ICAR-TNAU)',
      laboratoryName: payload.laboratoryName || 'District Soil Testing Laboratory',
      ph: payload.ph,
      electricalConductivityDsm: payload.electricalConductivityDsm ?? 0.35,
      organicCarbonPct: payload.organicCarbonPct ?? 0.6,
      availableNitrogenKgHa: payload.availableNitrogenKgHa ?? 200,
      availablePhosphorusKgHa: payload.availablePhosphorusKgHa ?? 22,
      availablePotassiumKgHa: payload.availablePotassiumKgHa ?? 240,
      soilTexture: payload.soilTexture || 'Clay Loam',
      secondaryNutrients: payload.secondaryNutrients,
      fertilityRating,
      dataType:
        payload.dataType ||
        (payload.testMethod === 'laboratory_wet_chemistry'
          ? ('laboratory_soil_test' as const)
          : payload.testMethod === 'regional_survey_benchmark'
            ? ('illustrative_regional_benchmark' as const)
            : ('soil_health_card_observation' as const)),
      status:
        payload.status ||
        (payload.testMethod === 'regional_survey_benchmark'
          ? ('benchmark' as const)
          : ('verified' as const)),
      notes:
        payload.notes ||
        (payload.testMethod === 'regional_survey_benchmark'
          ? 'Illustrative regional benchmark. Not an individual farm measurement.'
          : undefined),
      importedAt: new Date(),
    };

    const allowOverwrite = payload.allowOverwrite !== false;
    const key = `${payload.latitude}_${payload.longitude}_${sampleDate.toISOString()}_${Number(record.samplingDepthCm.bottom)}`;
    const dupFilter = {
      'coordinates.latitude': { $eq: lat },
      'coordinates.longitude': { $eq: lon },
      sampleDate: { $eq: sampleDate },
      'samplingDepthCm.bottom': { $eq: Number(record.samplingDepthCm.bottom) },
    };
    const isConnected = isDBConnected || mongoose.connection.readyState === 1;
    if (isConnected) {
      if (!allowOverwrite) {
        const existing = await SoilObservation.findOne(dupFilter).lean();
        if (existing) {
          const conflict = new Error(
            'A soil record already exists for this location, sample date, and depth.'
          );
          (conflict as any).statusCode = 409;
          throw conflict;
        }
        try {
          const created = await SoilObservation.create(record);
          memorySoilObservations.set(key, record);
          return typeof created?.toObject === 'function' ? created.toObject() : record;
        } catch (err: any) {
          if (err?.code === 11000) {
            const conflict = new Error(
              'A soil record already exists for this location, sample date, and depth.'
            );
            (conflict as any).statusCode = 409;
            throw conflict;
          }
          throw err;
        }
      }
      await SoilObservation.findOneAndUpdate(
        dupFilter,
        { $set: record },
        { upsert: true, returnDocument: 'after' }
      );
    } else if (!allowOverwrite && memorySoilObservations.has(key)) {
      const conflict = new Error(
        'A soil record already exists for this location, sample date, and depth.'
      );
      (conflict as any).statusCode = 409;
      throw conflict;
    }

    memorySoilObservations.set(key, record);

    return record;
  }

  /**
   * Retrieves the latest verified soil test profile for a location
   */
  static async getLatestSoilProfile(coordinates?: { latitude: number; longitude: number }) {
    const isConnected = isDBConnected || mongoose.connection.readyState === 1;
    if (isConnected) {
      const query: Record<string, any> = { status: { $ne: 'unverified' } };
      if (coordinates) {
        // Approximate coordinate match (within ~0.05 degrees)
        query['coordinates.latitude'] = {
          $gte: coordinates.latitude - 0.05,
          $lte: coordinates.latitude + 0.05,
        };
        query['coordinates.longitude'] = {
          $gte: coordinates.longitude - 0.05,
          $lte: coordinates.longitude + 0.05,
        };
      }

      const latest = await SoilObservation.findOne(query).sort({ sampleDate: -1 }).lean();
      if (latest) {
        return {
          isAvailable: true,
          isBenchmark: latest.status === 'benchmark',
          data: latest,
        };
      }
    }

    // Check memory store (exclude unverified farmer-submitted records from public lookup)
    const publicMem = Array.from(memorySoilObservations.values()).filter(
      (r) => r.status !== 'unverified'
    );
    if (publicMem.length > 0) {
      publicMem.sort((a, b) => new Date(b.sampleDate).getTime() - new Date(a.sampleDate).getTime());
      const selected = publicMem[0];
      return {
        isAvailable: true,
        isBenchmark: selected.status === 'benchmark',
        data: selected,
      };
    }

    // Default to illustrative regional benchmark
    return {
      isAvailable: true,
      isBenchmark: true,
      data: THANJAVUR_BENCHMARK_SOIL,
      disclaimer:
        'Illustrative regional agro-ecological benchmark for Cauvery Delta alluvial rice soils. NOT an in-situ certified measurement of an individual farm boundary.',
    };
  }
}
