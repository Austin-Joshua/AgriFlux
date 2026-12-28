import { Request, Response } from 'express';
import path from 'path';
import fs from 'fs';
import mongoose from 'mongoose';
import { env } from '../config/env';
import { isDBConnected } from '../config/db';
import { WeatherIngestionService } from '../services/weather-ingestion.service';
import { SatelliteProcessingService } from '../services/satellite-processing.service';
import { CopernicusStacService } from '../services/copernicus-stac.service';
import { fetchFieldNdviStatistics } from '../services/cdse-statistics.service';
import { canUserAccessField } from '../services/iot-domain.service';
import { isRealAdmin } from '../middleware/auth';
import Field from '../../../Database/Models/Field';
import Farm from '../../../Database/Models/Farm';
import SatelliteObservation from '../../../Database/Models/SatelliteObservation';
import { SoilDataService, validateCoordinatesNearField } from '../services/soil-data.service';
import { CropStatisticsService } from '../services/crop-statistics.service';
import { queryMarketPrices } from '../services/market.service';
import { ENVIRONMENTAL_VARIABLE_REGISTRY } from '../config/environmental-registry';
import { safeErr } from '../utils/errors';

/**
 * GET /api/environmental/registry
 * Returns authoritative typed definitions and validation bounds for all environmental variables
 */
export const getEnvironmentalRegistry = (_req: Request, res: Response) => {
  return res.status(200).json({
    success: true,
    version: '1.0.0',
    totalVariables: Object.keys(ENVIRONMENTAL_VARIABLE_REGISTRY).length,
    registry: ENVIRONMENTAL_VARIABLE_REGISTRY,
  });
};

/**
 * GET /api/environmental/weather
 * Retrieves historical weather observations for Thanjavur, Tamil Nadu
 */
export const getHistoricalWeather = async (req: Request, res: Response) => {
  try {
    const { granularity, startDate, endDate, limit } = req.query;

    const rawLimit = limit ? parseInt(limit as string, 10) : 60;
    const safeLimit = Math.min(365, Math.max(1, isNaN(rawLimit) ? 60 : rawLimit));

    const result = await WeatherIngestionService.queryObservations({
      granularity: (granularity as 'hourly' | 'daily') || 'daily',
      startDate: startDate as string,
      endDate: endDate as string,
      limit: safeLimit,
    });

    return res.status(200).json({
      success: true,
      metadata: {
        location: 'Thanjavur, Tamil Nadu',
        coordinates: { latitude: 10.790861, longitude: 79.098145 },
        elevation: '59m',
        source: 'Open-Meteo Historical Weather Reanalysis',
        dataType: 'historical_reanalysis_estimate',
        disclaimer:
          'Data represents historical atmospheric reanalysis model estimates, distinct from physical on-farm IoT sensors.',
      },
      ...result,
    });
  } catch (error: any) {
    return res.status(500).json({
      success: false,
      message: 'Failed to retrieve historical weather observations.',
      error: safeErr(error, 'Internal server error.', 'environmental-data'),
    });
  }
};

/**
 * GET /api/environmental/weather/live?lat=...&lon=...
 * Fetches real current weather and 7-day forecast from Open-Meteo for explicit coordinates.
 * Never silently hardcodes a default location.
 */
export const getLiveWeatherForecast = async (req: Request, res: Response) => {
  try {
    const rawLat = req.query.lat;
    const rawLon = req.query.lon;
    if (rawLat === undefined || rawLon === undefined || rawLat === '' || rawLon === '') {
      return res.status(400).json({
        success: false,
        message: 'Query parameters lat and lon are required for live weather forecasts.',
      });
    }

    const lat = Number(rawLat);
    const lon = Number(rawLon);
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lon) ||
      lat < -90 ||
      lat > 90 ||
      lon < -180 ||
      lon > 180
    ) {
      return res.status(400).json({
        success: false,
        message: 'Invalid coordinates: lat must be [-90, 90] and lon must be [-180, 180].',
      });
    }

    const result = await WeatherIngestionService.fetchLiveWeatherForecast(lat, lon);
    if (!result.success) {
      return res.status(503).json(result);
    }
    return res.status(200).json(result);
  } catch (error: any) {
    return res.status(400).json({
      success: false,
      message: safeErr(error, 'Failed to fetch live weather forecast.', 'environmental-data'),
    });
  }
};

/**
 * GET /api/environmental/market/prices
 * Returns verified AGMARKNET / persisted mandi prices or an honest unavailable state (zero fake prices).
 */
export const getMarketPrices = async (req: Request, res: Response) => {
  try {
    const result = await queryMarketPrices({
      crop: typeof req.query.crop === 'string' ? req.query.crop : undefined,
      state: typeof req.query.state === 'string' ? req.query.state : undefined,
      district: typeof req.query.district === 'string' ? req.query.district : undefined,
      market: typeof req.query.market === 'string' ? req.query.market : undefined,
      limit: req.query.limit ? Number(req.query.limit) : 50,
      refresh: req.query.refresh === 'true',
    });
    return res.status(200).json({ success: true, ...result });
  } catch (error: any) {
    return res.status(500).json({
      success: false,
      message: 'Failed to retrieve market prices.',
      error: safeErr(error, 'Internal server error.', 'environmental-data'),
    });
  }
};

/**
 * GET /api/environmental/satellite/ndvi
 * Retrieves Sentinel-2 L2A satellite-derived NDVI observations
 */
export const getSatelliteNDVI = async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    if (!user || !user.id || !user.role) {
      return res.status(401).json({ success: false, message: 'Authentication required.' });
    }

    const { startDate, endDate, limit, fieldId } = req.query;
    const rawLimit = limit ? parseInt(limit as string, 10) : 20;
    const safeLimit = Math.min(100, Math.max(1, isNaN(rawLimit) ? 20 : rawLimit));

    const role = String(user.role);
    let scopedOwnerId: string | undefined;
    let scopedFieldId: string | undefined;

    if (fieldId !== undefined && fieldId !== '') {
      const candidateFieldId = String(fieldId).trim();
      if (!mongoose.isValidObjectId(candidateFieldId)) {
        return res.status(400).json({ success: false, message: 'Invalid fieldId.' });
      }
      const allowed = await canUserAccessField(user, candidateFieldId);
      if (!allowed) {
        return res.status(403).json({
          success: false,
          message: 'Forbidden: you do not have access to this field.',
        });
      }
      scopedFieldId = candidateFieldId;
    }

    if (role === 'farmer') {
      scopedOwnerId = String(user.id);
    } else if (isRealAdmin(user)) {
      // Admin may view all observations or filter by validated fieldId
    } else if (role === 'agronomist') {
      if (!scopedFieldId) {
        return res.status(403).json({
          success: false,
          message: 'Agronomist access requires an explicitly authorized fieldId.',
        });
      }
    } else {
      return res.status(403).json({ success: false, message: 'Forbidden: role not permitted.' });
    }

    const result = await SatelliteProcessingService.queryObservations({
      startDate: startDate as string,
      endDate: endDate as string,
      limit: safeLimit,
      ownerId: scopedOwnerId,
      fieldId: scopedFieldId,
    });

    const observations = Array.isArray(result.data) ? result.data : [];
    const uniqueRegions = Array.from(
      new Set(observations.map((o: any) => o.regionName).filter(Boolean))
    );
    const uniqueTiles = Array.from(new Set(observations.map((o: any) => o.tileId).filter(Boolean)));

    return res.status(200).json({
      success: true,
      metadata: {
        region: uniqueRegions.length === 1 ? uniqueRegions[0] : null,
        tileId: uniqueTiles.length === 1 ? uniqueTiles[0] : null,
        constellation: 'Copernicus Sentinel-2',
        instrument: 'MSI (Multi-Spectral Instrument)',
        processingLevel: 'Level-2A (Surface Reflectance)',
        formula: 'NDVI = (B08 - B04) / (B08 + B04)',
        spectralBands: {
          red: 'B04 (665 nm)',
          nir: 'B08 (842 nm)',
        },
        dataType: 'satellite_derived_spectral_index',
        disclaimer:
          'Satellite NDVI reflects canopy chlorophyll absorption at 10m spatial resolution. It is distinct from direct capacitive soil moisture measurements.',
      },
      ...result,
    });
  } catch (error: any) {
    const safeMessage = safeErr(error, 'Internal server error.', 'environmental-data');
    return res.status(500).json({
      success: false,
      message: 'Failed to retrieve satellite NDVI observations.',
      ...(env.NODE_ENV === 'production' ? {} : { error: safeMessage }),
    });
  }
};

/**
 * GET /api/environmental/soil
 * Retrieves latest verified soil test profile for region
 */
export const getSoilProfile = async (req: Request, res: Response) => {
  try {
    const lat = req.query.lat ? parseFloat(req.query.lat as string) : undefined;
    const lon = req.query.lon ? parseFloat(req.query.lon as string) : undefined;

    const coords = lat && lon ? { latitude: lat, longitude: lon } : undefined;
    const profile = await SoilDataService.getLatestSoilProfile(coords);

    return res.status(200).json({
      success: true,
      metadata: {
        disclaimer:
          'Soil test profile reflects laboratory or Soil Health Card chemistry (0-15cm sampling depth), distinct from surface moisture readings.',
      },
      ...profile,
    });
  } catch (error: any) {
    return res.status(500).json({
      success: false,
      message: 'Failed to retrieve soil profile.',
      error: safeErr(error, 'Internal server error.', 'environmental-data'),
    });
  }
};

/**
 * POST /api/environmental/soil/ingest
 * Ingests a verified Soil Health Card or laboratory record
 */
export const ingestSoilData = async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    if (!user?.id) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required to ingest soil observations.',
      });
    }

    const payload = req.body;
    const adminCaller = isRealAdmin(user);
    let ownedFieldId: string | undefined;

    if (!adminCaller) {
      const rawFieldId = payload?.fieldId;
      if (user.role !== 'farmer' || typeof rawFieldId !== 'string' || !rawFieldId.trim()) {
        return res.status(403).json({
          success: false,
          message: 'Forbidden: farmers may only submit soil records for a field they own.',
        });
      }
      ownedFieldId = rawFieldId.trim();
      const canAccess = await canUserAccessField(user, ownedFieldId);
      if (!canAccess) {
        return res.status(403).json({
          success: false,
          message: 'Forbidden: you do not own the specified field.',
        });
      }
    }

    const lat = Number(payload?.latitude);
    const lon = Number(payload?.longitude);
    const ph = Number(payload?.ph);
    if (
      !payload ||
      typeof payload !== 'object' ||
      !Number.isFinite(lat) ||
      lat < -90 ||
      lat > 90 ||
      !Number.isFinite(lon) ||
      lon < -180 ||
      lon > 180 ||
      payload.ph === undefined ||
      !Number.isFinite(ph) ||
      ph < 3.5 ||
      ph > 10.5
    ) {
      return res.status(400).json({
        success: false,
        message:
          'Invalid soil payload: valid finite latitude [-90, 90], longitude [-180, 180], and ph [3.5, 10.5] are required.',
      });
    }
    const sampleDateStr = typeof payload.sampleDate === 'string' ? payload.sampleDate : '';
    const sampleDate = sampleDateStr ? new Date(sampleDateStr) : new Date(NaN);
    if (Number.isNaN(sampleDate.getTime())) {
      return res.status(400).json({
        success: false,
        message: 'Invalid soil payload: valid sampleDate is required.',
      });
    }

    if (!adminCaller && ownedFieldId) {
      const fieldDoc: any = mongoose.isValidObjectId(ownedFieldId)
        ? await Field.findById(ownedFieldId).select('boundary farmId').lean()
        : null;
      const farmDoc: any =
        fieldDoc?.farmId && mongoose.isValidObjectId(String(fieldDoc.farmId))
          ? await Farm.findById(fieldDoc.farmId).select('coordinates').lean()
          : null;
      const proxCheck = validateCoordinatesNearField(lat, lon, fieldDoc, farmDoc);
      if (!proxCheck.ok) {
        return res.status(400).json({
          success: false,
          message: proxCheck.message || 'Submitted coordinates must be near the selected field.',
        });
      }
    }
    // Never accept provenance/status overrides from non-admins; save farmer entries as unverified & non-overwriting.
    const {
      status: _ignoredStatus,
      source: _ignoredSource,
      dataType: _ignoredDataType,
      ownerId: _ignoredOwnerId,
      fieldId: _ignoredFieldId,
      testMethod: _ignoredTestMethod,
      allowOverwrite: _ignoredOverwrite,
      ...safeFarmerPayload
    } = payload;
    void _ignoredStatus;
    void _ignoredSource;
    void _ignoredDataType;
    void _ignoredOwnerId;
    void _ignoredFieldId;
    void _ignoredTestMethod;
    void _ignoredOverwrite;

    const observation = await SoilDataService.ingestSoilRecord(
      adminCaller
        ? {
            ...payload,
            latitude: lat,
            longitude: lon,
            ph,
            sampleDate: sampleDate.toISOString(),
            allowOverwrite: true,
          }
        : {
            ...safeFarmerPayload,
            ownerId: String(user.id),
            fieldId: ownedFieldId,
            latitude: lat,
            longitude: lon,
            ph,
            sampleDate: sampleDate.toISOString(),
            testMethod: 'farmer_submitted',
            source: 'farmer_submitted',
            dataType: 'farmer_submitted_soil_record',
            status: 'unverified',
            allowOverwrite: false,
          }
    );

    return res.status(201).json({
      success: true,
      message: adminCaller
        ? 'Soil Health Card observation ingested successfully.'
        : 'Soil record saved as unverified.',
      data: observation,
    });
  } catch (error: any) {
    if (error?.statusCode === 409 || error?.code === 11000) {
      return res.status(409).json({
        success: false,
        message: 'A soil record already exists for this field, location, sample date, and depth.',
      });
    }
    return res.status(400).json({
      success: false,
      message: 'Failed to ingest soil record.',
      error: safeErr(error, 'Invalid soil record payload.', 'environmental-data'),
    });
  }
};

/**
 * GET /api/environmental/crop-statistics
 * Queries official DES APY historical production statistics
 */
export const getCropStatistics = async (req: Request, res: Response) => {
  try {
    const { district, crop, year } = req.query;

    const result = await CropStatisticsService.queryStatistics({
      district: district as string,
      crop: crop as string,
      agriculturalYear: year as string,
    });

    const baseline = await CropStatisticsService.getDistrictYieldBaseline(
      district as string,
      crop as string
    );

    return res.status(200).json({
      success: true,
      baseline,
      ...result,
    });
  } catch (error: any) {
    return res.status(500).json({
      success: false,
      message: 'Failed to retrieve crop production statistics.',
      error: safeErr(error, 'Internal server error.', 'environmental-data'),
    });
  }
};

const getAuthorizedDataDirs = (): string[] => {
  const candidates = [
    path.resolve(process.cwd(), 'Data'),
    path.resolve(process.cwd(), '..', 'Data'),
    path.resolve(__dirname, '..', '..', '..', 'Data'),
  ];
  const resolved: string[] = [];
  for (const dir of candidates) {
    if (fs.existsSync(dir)) {
      try {
        resolved.push(fs.realpathSync(dir));
      } catch {
        // skip unreadable candidate
      }
    }
  }
  return Array.from(new Set(resolved));
};

const resolveAuthorizedDataPath = (filePath: unknown): string | null => {
  if (typeof filePath !== 'string' || !filePath.trim()) return null;
  if (filePath.includes('\0')) return null;

  const allowedExt = /\.(csv|xls|xlsx|json)$/i;
  const resolvedCandidate = path.resolve(filePath);
  if (!allowedExt.test(resolvedCandidate)) return null;

  const dataDirs = getAuthorizedDataDirs();
  let realTarget: string;
  try {
    realTarget = fs.realpathSync(resolvedCandidate);
  } catch {
    return null;
  }
  if (!allowedExt.test(realTarget)) return null;

  const isInsideDataDir = dataDirs.some((dir) => realTarget.startsWith(dir + path.sep));
  return isInsideDataDir ? realTarget : null;
};

/**
 * POST /api/environmental/crop-statistics/ingest
 * Triggers ingestion of official DES APY report file
 */
export const ingestCropStatistics = async (req: Request, res: Response) => {
  try {
    const customPath = req.body?.filePath;
    let targetFile: string | null = null;
    if (customPath !== undefined && customPath !== null && customPath !== '') {
      targetFile = resolveAuthorizedDataPath(customPath);
      if (!targetFile) {
        return res.status(400).json({
          success: false,
          message:
            'Security error: File path must be an existing .csv/.xls/.xlsx/.json file inside the authorized Data directory.',
        });
      }
    } else {
      const candidatePaths = [
        path.resolve(process.cwd(), '..', 'Data', 'horizontal_crop_vertical_year_report.xls'),
        path.resolve(process.cwd(), 'Data', 'horizontal_crop_vertical_year_report.xls'),
        path.resolve(
          __dirname,
          '..',
          '..',
          '..',
          'Data',
          'horizontal_crop_vertical_year_report.xls'
        ),
      ];
      targetFile = candidatePaths.find((p) => fs.existsSync(p)) || candidatePaths[0];
    }

    const summary = await CropStatisticsService.ingestDESReport(targetFile);

    return res.status(200).json({
      success: true,
      message: 'DES crop production statistics report ingested successfully.',
      summary,
    });
  } catch (error: any) {
    return res.status(500).json({
      success: false,
      message: 'Failed to ingest crop statistics report.',
      error: safeErr(error, 'Internal server error.', 'environmental-data'),
    });
  }
};

/**
 * POST /api/environmental/ingest/weather
 * Triggers ingestion of Open-Meteo CSV file
 */
export const triggerWeatherIngestion = async (req: Request, res: Response) => {
  try {
    const customPath = req.body?.filePath;
    let targetFile: string | null = null;
    if (customPath !== undefined && customPath !== null && customPath !== '') {
      targetFile = resolveAuthorizedDataPath(customPath);
      if (!targetFile) {
        return res.status(400).json({
          success: false,
          message:
            'Security error: File path must be an existing .csv/.xls/.xlsx/.json file inside the authorized Data directory.',
        });
      }
    } else {
      const candidatePaths = [
        path.resolve(process.cwd(), '..', 'Data', 'open-meteo-10.79N79.10E59m.csv'),
        path.resolve(process.cwd(), 'Data', 'open-meteo-10.79N79.10E59m.csv'),
        path.resolve(__dirname, '..', '..', '..', 'Data', 'open-meteo-10.79N79.10E59m.csv'),
      ];
      targetFile = candidatePaths.find((p) => fs.existsSync(p)) || candidatePaths[0];
    }

    const maxHourly = req.body?.maxHourlyRows ? Number(req.body.maxHourlyRows) : undefined;
    const maxDaily = req.body?.maxDailyRows ? Number(req.body.maxDailyRows) : undefined;

    const summary = await WeatherIngestionService.ingestOpenMeteoCSV(targetFile, {
      maxHourlyRows: maxHourly,
      maxDailyRows: maxDaily,
    });

    return res.status(200).json({
      success: true,
      message: 'Open-Meteo historical weather CSV ingested successfully.',
      summary,
    });
  } catch (error: any) {
    return res.status(500).json({
      success: false,
      message: 'Failed to ingest weather CSV.',
      error: safeErr(error, 'Internal server error.', 'environmental-data'),
    });
  }
};

/**
 * POST /api/environmental/ingest/satellite
 * Ingests a verified Sentinel-2 L2A band matrix for Thanjavur
 */
export const ingestSatelliteData = async (req: Request, res: Response) => {
  try {
    const payload = req.body;
    if (!payload?.productIdentifier || !payload?.acquisitionDate || !payload?.samples) {
      return res.status(400).json({
        success: false,
        message:
          'Invalid Sentinel-2 payload: productIdentifier, acquisitionDate, and samples array are required.',
      });
    }

    const observation = await SatelliteProcessingService.ingestObservation(payload);

    return res.status(201).json({
      success: true,
      message: 'Sentinel-2 L2A observation processed and persisted successfully.',
      data: observation,
    });
  } catch (error: any) {
    return res.status(500).json({
      success: false,
      message: 'Failed to process Sentinel-2 observation.',
      error: safeErr(error, 'Internal server error.', 'environmental-data'),
    });
  }
};

/**
 * GET /api/environmental/satellite/stac/status
 * Reports live Copernicus STAC endpoint connectivity, sentinel-2-l2a availability,
 * and whether CDSE asset download credentials are configured (zero secrets exposed).
 */
export const getCopernicusStacStatus = async (_req: Request, res: Response) => {
  try {
    const status = await CopernicusStacService.checkConnectivity();
    return res.status(200).json({ success: true, ...status });
  } catch (error: any) {
    return res.status(503).json({
      success: false,
      reachable: false,
      message: safeErr(error, 'Copernicus STAC status check failed.', 'environmental-data'),
    });
  }
};

/**
 * POST /api/environmental/satellite/stac/search
 * Searches Copernicus STAC sentinel-2-l2a scenes by owner-verified fieldId boundary
 * OR an explicit valid GeoJSON Polygon. Never downloads large rasters or fabricates NDVI.
 */
export const searchCopernicusScenes = async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const { fieldId, geometry, startDate, endDate, maxCloudCover, limit, token } = req.body || {};

    if (!startDate || !endDate) {
      return res.status(400).json({
        success: false,
        message: 'startDate and endDate (YYYY-MM-DD) are required.',
      });
    }

    let searchGeometry = geometry;
    if (fieldId) {
      const allowed = await canUserAccessField(
        {
          id: String(user.id),
          email: user.email,
          role: user.role,
          isDemo: Boolean(user.isDemo),
        },
        String(fieldId)
      );
      if (!allowed) {
        return res.status(403).json({
          success: false,
          message: 'Forbidden: you do not have access to the specified field.',
        });
      }
      const field: any = await Field.findById(String(fieldId)).lean();
      if (!field?.boundary || field.boundary.type !== 'Polygon') {
        return res.status(400).json({
          success: false,
          message:
            'Field has no GeoJSON Polygon boundary saved. Save a real field boundary in My Farms before searching satellite scenes.',
        });
      }
      searchGeometry = field.boundary;
    }

    if (!searchGeometry) {
      return res.status(400).json({
        success: false,
        message:
          'Either a fieldId with a saved GeoJSON Polygon boundary or an explicit GeoJSON Polygon geometry is required.',
      });
    }

    const result = await CopernicusStacService.searchSentinel2Scenes({
      geometry: searchGeometry,
      startDate: String(startDate),
      endDate: String(endDate),
      maxCloudCover: maxCloudCover !== undefined ? Number(maxCloudCover) : 30,
      limit: limit !== undefined ? Number(limit) : 10,
      token: typeof token === 'string' ? token : undefined,
    });
    return res.status(200).json({ success: true, ...result });
  } catch (error: any) {
    return res.status(400).json({
      success: false,
      message: safeErr(error, 'Copernicus STAC search failed.', 'environmental-data'),
    });
  }
};

/**
 * POST /api/environmental/satellite/ndvi/process
 * Runs CDSE Sentinel Hub Statistical API (OAuth2) for an owner-verified field Polygon
 * and idempotently persists real NDVI intervals into SatelliteObservation.
 */
export async function processAndPersistFieldNdvi(opts: {
  field: any;
  fromDate: string;
  toDate: string;
  maxCloudCoverage?: number;
  tileId?: string | null;
  cloudCoveragePercentage?: number | null;
}) {
  const { field, fromDate, toDate, maxCloudCoverage = 40 } = opts;
  const statResult = await fetchFieldNdviStatistics({
    geometry: field.boundary,
    fromDate,
    toDate,
    maxCloudCoverage,
  });

  if (statResult.intervals.length === 0) {
    return {
      status: 'no_valid_imagery' as const,
      persistedCount: 0,
      duplicateSkippedCount: 0,
      processingVersion: statResult.processingVersion,
      fieldBoundaryHash: statResult.fieldBoundaryHash,
      resolutionMeters: statResult.resolutionMeters,
      intervals: [] as any[],
    };
  }

  const ring = field.boundary.coordinates[0];
  const pts = ring.slice(0, -1);
  const centroidLon = pts.reduce((s: number, p: number[]) => s + p[0], 0) / pts.length;
  const centroidLat = pts.reduce((s: number, p: number[]) => s + p[1], 0) / pts.length;

  const farm: any = field.farmId ? await Farm.findById(field.farmId).lean() : null;
  const locationParts = [farm?.location, farm?.region].filter(
    (v): v is string => typeof v === 'string' && v.trim().length > 0
  );
  const regionName =
    locationParts.length > 0 ? locationParts.map((s) => s.trim()).join(', ') : field.name;

  let persistedCount = 0;
  let duplicateSkippedCount = 0;
  for (const iv of statResult.intervals) {
    const productId = `cdse_stat_${statResult.fieldBoundaryHash}_${iv.fromDate.slice(0, 10)}`;
    const writeRes: any = await SatelliteObservation.updateOne(
      { fieldId: field._id, productIdentifier: productId },
      {
        $setOnInsert: {
          fieldId: field._id,
          ownerId: field.ownerId,
          fieldBoundaryHash: statResult.fieldBoundaryHash,
          sourceProvider: statResult.provider,
          processingVersion: statResult.processingVersion,
          regionName,
          tileId: opts.tileId ?? null,
          cloudCoveragePercentage: opts.cloudCoveragePercentage ?? null,
          coordinates: {
            latitude: Number(centroidLat.toFixed(6)),
            longitude: Number(centroidLon.toFixed(6)),
          },
          spatialResolutionMeters: statResult.resolutionMeters,
          satellite: 'Copernicus Sentinel-2',
          processingLevel: 'Level-2A',
          productIdentifier: productId,
          acquisitionDate: new Date(iv.fromDate),
          ndvi: {
            mean: iv.mean,
            median: iv.median,
            min: iv.min,
            max: iv.max,
            stdDev: iv.stdDev,
            ...(iv.p10 !== null ? { p10: iv.p10 } : {}),
            ...(iv.p90 !== null ? { p90: iv.p90 } : {}),
          },
          validPixelPercentage: iv.validPixelPercentage ?? 0,
          sampleCount: iv.sampleCount,
          noDataCount: iv.noDataCount,
          vegetationHealth: iv.vegetationHealth,
          status: 'observed',
          dataType: 'satellite_derived_spectral_index',
        },
      },
      { upsert: true }
    );
    if ((writeRes?.upsertedCount ?? 0) > 0 || writeRes?.upsertedId) {
      persistedCount++;
    } else {
      duplicateSkippedCount++;
    }
  }

  return {
    status: 'processed_and_persisted' as const,
    persistedCount,
    duplicateSkippedCount,
    processingVersion: statResult.processingVersion,
    fieldBoundaryHash: statResult.fieldBoundaryHash,
    resolutionMeters: statResult.resolutionMeters,
    intervals: statResult.intervals,
  };
}

/**
 * Fires a non-blocking, idempotent Sentinel-2 NDVI discovery/processing pass
 * after a valid Polygon field is saved. Safe no-op in tests or without CDSE credentials.
 */
export function scheduleBackgroundFieldNdvi(field: any): void {
  if (process.env.NODE_ENV === 'test') return;
  if (!field?._id || field?.boundary?.type !== 'Polygon') return;
  if (!process.env.CDSE_CLIENT_ID || !process.env.CDSE_CLIENT_SECRET) return;

  const end = new Date();
  const start = new Date(end.getTime() - 90 * 24 * 60 * 60 * 1000);
  setImmediate(() => {
    void processAndPersistFieldNdvi({
      field,
      fromDate: start.toISOString().slice(0, 10),
      toDate: end.toISOString().slice(0, 10),
      maxCloudCoverage: 40,
    }).catch((err: any) => {
      console.warn(
        `[satellite-bg] Auto NDVI skipped for field ${String(field._id)}: ${err?.message || 'unknown'}`
      );
    });
  });
}

export const processFieldSatelliteNdvi = async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const { fieldId, fromDate, toDate, maxCloudCoverage } = req.body || {};

    if (
      typeof fieldId !== 'string' ||
      !fieldId.trim() ||
      typeof fromDate !== 'string' ||
      !fromDate.trim() ||
      typeof toDate !== 'string' ||
      !toDate.trim()
    ) {
      return res.status(400).json({
        success: false,
        message: 'fieldId, fromDate, and toDate (YYYY-MM-DD) are required.',
      });
    }

    if (!isDBConnected && mongoose.connection.readyState !== 1) {
      return res.status(503).json({
        success: false,
        message: 'Database unavailable. Satellite NDVI processing requires persistent storage.',
      });
    }

    const cleanFieldId = fieldId.trim();
    if (!mongoose.isValidObjectId(cleanFieldId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid fieldId format.',
      });
    }

    const allowed = await canUserAccessField(
      {
        id: String(user.id),
        email: user.email,
        role: user.role,
        isDemo: Boolean(user.isDemo),
      },
      cleanFieldId
    );
    if (!allowed) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: you do not have access to the specified field.',
      });
    }

    const field: any = await Field.findById(cleanFieldId).lean();
    if (!field?.boundary || field.boundary.type !== 'Polygon') {
      return res.status(400).json({
        success: false,
        message:
          'Field has no saved GeoJSON Polygon boundary. Save a real field boundary in My Farms first.',
      });
    }

    const requestedTileId =
      typeof req.body?.tileId === 'string' && req.body.tileId.trim().length > 0
        ? req.body.tileId.trim()
        : null;
    const requestedCloudPct =
      req.body?.cloudCoveragePercentage !== undefined &&
      req.body?.cloudCoveragePercentage !== null &&
      Number.isFinite(Number(req.body.cloudCoveragePercentage)) &&
      Number(req.body.cloudCoveragePercentage) >= 0 &&
      Number(req.body.cloudCoveragePercentage) <= 100
        ? Number(req.body.cloudCoveragePercentage)
        : null;

    const result = await processAndPersistFieldNdvi({
      field,
      fromDate: fromDate.trim(),
      toDate: toDate.trim(),
      maxCloudCoverage: maxCloudCoverage !== undefined ? Number(maxCloudCoverage) : 40,
      tileId: requestedTileId,
      cloudCoveragePercentage: requestedCloudPct,
    });

    return res.status(200).json({
      success: true,
      ...result,
    });
  } catch (error: any) {
    const upstreamStatus = error?.response?.status;
    const isTimeout = error?.code === 'ECONNABORTED' || error?.code === 'ETIMEDOUT';
    const code =
      error?.statusCode ||
      (isTimeout
        ? 504
        : upstreamStatus === 429
          ? 429
          : upstreamStatus === 401
            ? 401
            : upstreamStatus === 403
              ? 403
              : 502);
    const message =
      code === 429
        ? 'Satellite data provider rate limit reached. Please wait a moment and try again.'
        : code === 504
          ? 'Satellite data provider timed out. Please retry shortly.'
          : code >= 500
            ? safeErr(error, 'CDSE Statistical API processing failed.', 'environmental-data')
            : error.message || 'CDSE Statistical API processing failed.';
    return res.status(code).json({
      success: false,
      message,
    });
  }
};
