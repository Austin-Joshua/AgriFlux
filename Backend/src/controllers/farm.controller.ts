import { Request, Response } from 'express';
import mongoose from 'mongoose';
import fs from 'fs';
import path from 'path';
import Farm from '../../../Database/Models/Farm';
import Field from '../../../Database/Models/Field';
import Device from '../../../Database/Models/Device';
import { isDBConnected } from '../config/db';
import { isOwnerOrAdmin, isRealAdmin } from '../middleware/auth';
import { generateDeviceToken, hashDeviceToken } from '../services/iot-domain.service';
import { safeErr } from '../utils/errors';

interface IndiaStateData {
  name: string;
  districts: string[];
}

let cachedIndiaStates: IndiaStateData[] | null = null;
const loadIndiaStates = (): IndiaStateData[] => {
  if (cachedIndiaStates) return cachedIndiaStates;
  const candidates = [
    path.resolve(process.cwd(), '../Frontend/src/data/indiaLocations.json'),
    path.resolve(process.cwd(), 'Frontend/src/data/indiaLocations.json'),
    path.resolve(__dirname, '../../../../Frontend/src/data/indiaLocations.json'),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) {
      const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
      cachedIndiaStates = Array.isArray(parsed?.states) ? parsed.states : [];
      return cachedIndiaStates!;
    }
  }
  return [];
};

export const validateIndiaStateDistrict = (
  state?: string,
  district?: string
): { valid: boolean; error?: string } => {
  if (!state && !district) return { valid: true };
  if (district && !state) {
    return { valid: false, error: 'Please select a state before selecting a district.' };
  }
  const states = loadIndiaStates();
  if (states.length === 0) return { valid: true };
  const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
  const foundState = states.find((s) => norm(s.name) === norm(String(state)));
  if (!foundState) {
    return { valid: false, error: `Invalid Indian state or Union Territory: "${state}".` };
  }
  if (district) {
    const foundDist = foundState.districts.find((d) => norm(d) === norm(String(district)));
    if (!foundDist) {
      return {
        valid: false,
        error: `District "${district}" does not belong to "${foundState.name}".`,
      };
    }
  }
  return { valid: true };
};

const ensureDB = (res: Response): boolean => {
  if (!isDBConnected && mongoose.connection.readyState !== 1) {
    res.status(503).json({
      success: false,
      message: 'Persistent database unavailable. Farm/Field/Device registry requires MongoDB.',
    });
    return false;
  }
  return true;
};

const EARTH_RADIUS_METERS = 6378137;

const toRadians = (deg: number) => (deg * Math.PI) / 180;

const computeRingAreaSqMeters = (ring: number[][]): number => {
  if (!Array.isArray(ring) || ring.length < 4) return 0;
  let total = 0;
  const n = ring.length - 1;
  for (let i = 0; i < n; i++) {
    const p1 = ring[i];
    const p2 = ring[(i + 1) % n];
    const p3 = ring[(i + 2) % n];
    total += (toRadians(p3[0]) - toRadians(p1[0])) * Math.sin(toRadians(p2[1]));
  }
  return Math.abs((total * EARTH_RADIUS_METERS * EARTH_RADIUS_METERS) / 2);
};

export const computeGeodesicAreaHectares = (boundary: {
  type: 'Polygon';
  coordinates: number[][][];
}): number => {
  if (!boundary || boundary.type !== 'Polygon' || !Array.isArray(boundary.coordinates)) return 0;
  if (boundary.coordinates.length === 0) return 0;
  const outer = computeRingAreaSqMeters(boundary.coordinates[0]);
  const holes = boundary.coordinates
    .slice(1)
    .reduce((acc, hole) => acc + computeRingAreaSqMeters(hole), 0);
  return Math.round((Math.max(0, outer - holes) / 10000) * 10000) / 10000;
};

const orientation = (a: number[], b: number[], c: number[]): number => {
  const val = (b[1] - a[1]) * (c[0] - b[0]) - (b[0] - a[0]) * (c[1] - b[1]);
  if (Math.abs(val) < 1e-12) return 0;
  return val > 0 ? 1 : 2;
};

const onSegment = (a: number[], b: number[], c: number[]): boolean =>
  b[0] <= Math.max(a[0], c[0]) + 1e-12 &&
  b[0] >= Math.min(a[0], c[0]) - 1e-12 &&
  b[1] <= Math.max(a[1], c[1]) + 1e-12 &&
  b[1] >= Math.min(a[1], c[1]) - 1e-12;

const segmentsIntersect = (a1: number[], a2: number[], b1: number[], b2: number[]): boolean => {
  const o1 = orientation(a1, a2, b1);
  const o2 = orientation(a1, a2, b2);
  const o3 = orientation(b1, b2, a1);
  const o4 = orientation(b1, b2, a2);
  if (o1 !== o2 && o3 !== o4) return true;
  if (o1 === 0 && onSegment(a1, b1, a2)) return true;
  if (o2 === 0 && onSegment(a1, b2, a2)) return true;
  if (o3 === 0 && onSegment(b1, a1, b2)) return true;
  if (o4 === 0 && onSegment(b1, a2, b2)) return true;
  return false;
};

export const hasRingSelfIntersection = (ring: number[][]): boolean => {
  if (!Array.isArray(ring) || ring.length < 4) return false;
  const edgeCount = ring.length - 1;
  for (let i = 0; i < edgeCount; i++) {
    for (let j = i + 1; j < edgeCount; j++) {
      if (j === i || j === i + 1 || (i === 0 && j === edgeCount - 1)) continue;
      if (segmentsIntersect(ring[i], ring[i + 1], ring[j], ring[j + 1])) return true;
    }
  }
  return false;
};

/**
 * Generates the next unique human-friendly field code under a farm (e.g. field-01, field-02).
 */
export const autoGenerateFieldCode = async (farmId: mongoose.Types.ObjectId): Promise<string> => {
  const existing = await Field.find({ farmId }).select('fieldCode').lean();
  const used = new Set(existing.map((f: any) => String(f.fieldCode).toLowerCase()));
  let idx = existing.length + 1;
  while (used.has(`field-${String(idx).padStart(2, '0')}`)) {
    idx++;
  }
  return `field-${String(idx).padStart(2, '0')}`;
};

/**
 * Strict GeoJSON Polygon validator for field boundaries (WGS84 [lon, lat]).
 * Rejects point coordinates, open rings, insufficient vertices, self-intersections, and out-of-bounds values.
 */
export const validateGeoJsonPolygon = (boundary: any): { valid: boolean; error?: string } => {
  if (!boundary || typeof boundary !== 'object') {
    return { valid: false, error: 'boundary must be a GeoJSON Polygon object.' };
  }
  if (boundary.type !== 'Polygon') {
    return {
      valid: false,
      error:
        'boundary.type must be "Polygon". A single coordinate point cannot represent a field boundary.',
    };
  }
  if (!Array.isArray(boundary.coordinates) || boundary.coordinates.length === 0) {
    return { valid: false, error: 'boundary.coordinates must contain at least one linear ring.' };
  }
  for (let rIdx = 0; rIdx < boundary.coordinates.length; rIdx++) {
    const ring = boundary.coordinates[rIdx];
    if (!Array.isArray(ring) || ring.length < 4) {
      return {
        valid: false,
        error: `boundary.coordinates[${rIdx}] must contain at least 4 [longitude, latitude] positions.`,
      };
    }
    const distinct = new Set<string>();
    for (let pIdx = 0; pIdx < ring.length; pIdx++) {
      const pos = ring[pIdx];
      if (!Array.isArray(pos) || pos.length < 2) {
        return {
          valid: false,
          error: `Position [${rIdx}][${pIdx}] must be a [longitude, latitude] pair.`,
        };
      }
      const [lon, lat] = pos;
      if (
        typeof lon !== 'number' ||
        typeof lat !== 'number' ||
        !Number.isFinite(lon) ||
        !Number.isFinite(lat)
      ) {
        return { valid: false, error: `Position [${rIdx}][${pIdx}] must contain finite numbers.` };
      }
      if (lon < -180 || lon > 180 || lat < -90 || lat > 90) {
        return {
          valid: false,
          error: `Position [${rIdx}][${pIdx}] out of WGS84 bounds (lon -180..180, lat -90..90).`,
        };
      }
      if (pIdx < ring.length - 1) {
        distinct.add(`${lon.toFixed(7)},${lat.toFixed(7)}`);
      }
    }
    if (distinct.size < 3) {
      return {
        valid: false,
        error: `boundary.coordinates[${rIdx}] must contain at least 3 distinct vertices.`,
      };
    }
    const first = ring[0];
    const last = ring[ring.length - 1];
    if (first[0] !== last[0] || first[1] !== last[1]) {
      return {
        valid: false,
        error: `boundary.coordinates[${rIdx}] must be closed (first position must equal last position).`,
      };
    }
    if (hasRingSelfIntersection(ring)) {
      return {
        valid: false,
        error: `boundary.coordinates[${rIdx}] contains self-intersecting edges.`,
      };
    }
  }
  const areaHa = computeGeodesicAreaHectares(boundary);
  if (!Number.isFinite(areaHa) || areaHa <= 0.0001) {
    return { valid: false, error: 'Field boundary area must be positive and plausible.' };
  }
  return { valid: true };
};

// ── Farms ────────────────────────────────────────────────────────────────────

export const createFarm = async (req: Request, res: Response) => {
  if (!ensureDB(res)) return;
  try {
    const user = (req as any).user;
    const { name, location, coordinates, region, metadata } = req.body;
    if (!name || !location) {
      return res.status(400).json({ success: false, message: 'Farm name and location required.' });
    }
    if (metadata && typeof metadata === 'object') {
      const locCheck = validateIndiaStateDistrict(metadata.state, metadata.district);
      if (!locCheck.valid) {
        return res.status(400).json({ success: false, message: locCheck.error });
      }
    }

    const farm = await Farm.create({
      ownerId: user.id,
      name: String(name).trim(),
      location: String(location).trim(),
      coordinates,
      region,
      metadata,
    });
    return res.status(201).json({ success: true, data: farm });
  } catch (err: any) {
    const code = err.code === 11000 ? 409 : 400;
    return res.status(code).json({
      success: false,
      message:
        code === 409
          ? 'A record with those unique details already exists.'
          : safeErr(err, 'Invalid request data.', 'farm'),
    });
  }
};

export const listFarms = async (req: Request, res: Response) => {
  if (!ensureDB(res)) return;
  try {
    const user = (req as any).user;
    const filter = isRealAdmin(user) ? {} : { ownerId: user.id };
    const farms = await Farm.find(filter).sort({ createdAt: -1 }).lean();
    return res.json({ success: true, count: farms.length, data: farms });
  } catch (err: any) {
    return res
      .status(500)
      .json({ success: false, message: safeErr(err, 'Internal server error.', 'farm') });
  }
};

export const getFarmDetails = async (req: Request, res: Response) => {
  if (!ensureDB(res)) return;
  try {
    const user = (req as any).user;
    const farmId = String(req.params.farmId);
    if (!mongoose.isValidObjectId(farmId)) {
      return res.status(400).json({ success: false, message: 'Invalid farmId.' });
    }
    const farm = await Farm.findById(farmId).lean();
    if (!farm) return res.status(404).json({ success: false, message: 'Farm not found.' });
    if (!isOwnerOrAdmin((farm as any).ownerId, user)) {
      return res.status(403).json({ success: false, message: 'Forbidden: farm access denied.' });
    }
    return res.json({ success: true, data: farm });
  } catch (err: any) {
    return res
      .status(500)
      .json({ success: false, message: safeErr(err, 'Internal server error.', 'farm') });
  }
};

// ── Fields ───────────────────────────────────────────────────────────────────

export const createField = async (req: Request, res: Response) => {
  if (!ensureDB(res)) return;
  try {
    const user = (req as any).user;
    const farmId = String(req.params.farmId);
    if (!mongoose.isValidObjectId(farmId)) {
      return res.status(400).json({ success: false, message: 'Invalid farmId.' });
    }
    const farm = await Farm.findById(farmId);
    if (!farm) return res.status(404).json({ success: false, message: 'Farm not found.' });
    if (!isOwnerOrAdmin(farm.ownerId, user)) {
      return res.status(403).json({ success: false, message: 'Forbidden: farm access denied.' });
    }

    const { fieldCode, name, areaHectares, boundary, cropType, cropStage, season, metadata } =
      req.body;
    if (!name) {
      return res.status(400).json({
        success: false,
        message: 'Field name is required.',
      });
    }

    let resolvedArea: number | undefined =
      areaHectares !== undefined && areaHectares !== '' ? Number(areaHectares) : undefined;

    if (boundary !== undefined && boundary !== null) {
      const geoCheck = validateGeoJsonPolygon(boundary);
      if (!geoCheck.valid) {
        return res.status(400).json({ success: false, message: geoCheck.error });
      }
      // Independently compute authoritative area server-side from WGS84 polygon
      resolvedArea = computeGeodesicAreaHectares(boundary);
    }

    if (resolvedArea === undefined || !Number.isFinite(resolvedArea) || resolvedArea < 0.01) {
      return res.status(400).json({
        success: false,
        message:
          'A valid field boundary (at least 0.01 ha) or positive areaHectares value is required.',
      });
    }

    const resolvedFieldCode =
      fieldCode && String(fieldCode).trim()
        ? String(fieldCode).trim()
        : await autoGenerateFieldCode(farm._id);

    const field = await Field.create({
      farmId: farm._id,
      ownerId: farm.ownerId,
      fieldCode: resolvedFieldCode,
      name: String(name).trim(),
      areaHectares: resolvedArea,
      boundary: boundary || undefined,
      cropType,
      cropStage,
      season,
      metadata,
    });
    if (field.boundary?.type === 'Polygon') {
      void import('./environmental-data.controller')
        .then((m) => m.scheduleBackgroundFieldNdvi(field))
        .catch(() => {});
    }
    return res.status(201).json({ success: true, data: field });
  } catch (err: any) {
    const code = err.code === 11000 ? 409 : 400;
    return res.status(code).json({
      success: false,
      message:
        code === 409
          ? 'A record with those unique details already exists.'
          : safeErr(err, 'Invalid request data.', 'farm'),
    });
  }
};

export const updateFarm = async (req: Request, res: Response) => {
  if (!ensureDB(res)) return;
  try {
    const user = (req as any).user;
    const farmId = String(req.params.farmId);
    if (!mongoose.isValidObjectId(farmId)) {
      return res.status(400).json({ success: false, message: 'Invalid farmId.' });
    }
    const farm = await Farm.findById(farmId);
    if (!farm) return res.status(404).json({ success: false, message: 'Farm not found.' });
    if (!isOwnerOrAdmin(farm.ownerId, user)) {
      return res.status(403).json({ success: false, message: 'Forbidden: farm access denied.' });
    }
    const { name, location, coordinates, region, metadata } = req.body || {};
    if (name !== undefined) farm.name = String(name).trim();
    if (location !== undefined) farm.location = String(location).trim();
    if (region !== undefined) farm.region = String(region).trim();
    if (coordinates !== undefined) {
      if (coordinates === null) {
        farm.coordinates = undefined;
      } else {
        const lat = Number(coordinates.latitude);
        const lon = Number(coordinates.longitude);
        if (
          !Number.isFinite(lat) ||
          !Number.isFinite(lon) ||
          lat < -90 ||
          lat > 90 ||
          lon < -180 ||
          lon > 180
        ) {
          return res.status(400).json({ success: false, message: 'Invalid farm coordinates.' });
        }
        farm.coordinates = { latitude: lat, longitude: lon };
      }
    }
    if (metadata !== undefined && typeof metadata === 'object') {
      const locCheck = validateIndiaStateDistrict(metadata.state, metadata.district);
      if (!locCheck.valid) {
        return res.status(400).json({ success: false, message: locCheck.error });
      }
      farm.metadata = metadata;
    }
    await farm.save();
    return res.json({ success: true, data: farm });
  } catch (err: any) {
    const code = err.code === 11000 ? 409 : 400;
    return res.status(code).json({
      success: false,
      message:
        code === 409
          ? 'A record with those unique details already exists.'
          : safeErr(err, 'Invalid request data.', 'farm'),
    });
  }
};

export const updateField = async (req: Request, res: Response) => {
  if (!ensureDB(res)) return;
  try {
    const user = (req as any).user;
    const fieldId = String(req.params.fieldId);
    if (!mongoose.isValidObjectId(fieldId)) {
      return res.status(400).json({ success: false, message: 'Invalid fieldId.' });
    }
    const field = await Field.findById(fieldId);
    if (!field) return res.status(404).json({ success: false, message: 'Field not found.' });
    if (!isOwnerOrAdmin(field.ownerId, user)) {
      return res.status(403).json({ success: false, message: 'Forbidden: field access denied.' });
    }
    const { name, areaHectares, boundary, cropType, cropStage, season, metadata } = req.body || {};
    if (name !== undefined) field.name = String(name).trim();
    if (areaHectares !== undefined) {
      const parsedArea = Number(areaHectares);
      if (!Number.isFinite(parsedArea) || parsedArea < 0.01) {
        return res.status(400).json({
          success: false,
          message: 'areaHectares must be a valid number of at least 0.01.',
        });
      }
      field.areaHectares = parsedArea;
    }
    if (cropType !== undefined) field.cropType = String(cropType).trim();
    if (cropStage !== undefined) field.cropStage = String(cropStage).trim();
    if (season !== undefined) field.season = String(season).trim();
    if (boundary !== undefined) {
      if (boundary === null) {
        field.boundary = undefined;
      } else {
        const geoCheck = validateGeoJsonPolygon(boundary);
        if (!geoCheck.valid) {
          return res.status(400).json({ success: false, message: geoCheck.error });
        }
        field.boundary = boundary;
        // Recompute authoritative area server-side whenever boundary is updated
        field.areaHectares = Math.max(0.01, computeGeodesicAreaHectares(boundary));
      }
    }
    if (metadata !== undefined && typeof metadata === 'object') field.metadata = metadata;
    await field.save();
    if (boundary && field.boundary?.type === 'Polygon') {
      void import('./environmental-data.controller')
        .then((m) => m.scheduleBackgroundFieldNdvi(field))
        .catch(() => {});
    }
    return res.json({ success: true, data: field });
  } catch (err: any) {
    const code = err.code === 11000 ? 409 : 400;
    return res.status(code).json({
      success: false,
      message:
        code === 409
          ? 'A record with those unique details already exists.'
          : safeErr(err, 'Invalid request data.', 'farm'),
    });
  }
};

export const verifyField = async (req: Request, res: Response) => {
  if (!ensureDB(res)) return;
  try {
    const user = (req as any).user;
    const fieldId = String(req.params.fieldId);
    if (!mongoose.isValidObjectId(fieldId)) {
      return res.status(400).json({ success: false, message: 'Invalid fieldId.' });
    }
    const field = await Field.findById(fieldId);
    if (!field) return res.status(404).json({ success: false, message: 'Field not found.' });
    if (!isOwnerOrAdmin(field.ownerId, user)) {
      return res.status(403).json({ success: false, message: 'Forbidden: field access denied.' });
    }

    const requestedStatus = String(req.body?.verificationStatus || '').trim();
    const allowed = ['unverified', 'farmer_confirmed', 'externally_verified', 'qa_test'];
    if (!allowed.includes(requestedStatus)) {
      return res.status(400).json({
        success: false,
        message:
          'verificationStatus must be unverified, farmer_confirmed, externally_verified, or qa_test.',
      });
    }

    // Only non-demo admin/agronomist may mark a field as externally_verified
    if (
      requestedStatus === 'externally_verified' &&
      !isRealAdmin(user) &&
      user.role !== 'agronomist'
    ) {
      return res.status(403).json({
        success: false,
        message: 'Only an admin or agronomist may mark a field as externally verified.',
      });
    }

    // Prevent silent upgrade of qa_test fields
    if (
      field.verificationStatus === 'qa_test' &&
      (requestedStatus === 'farmer_confirmed' || requestedStatus === 'externally_verified') &&
      !(isRealAdmin(user) && req.body?.allowReclassifyFromQa === true)
    ) {
      return res.status(409).json({
        success: false,
        message: 'QA/test fields cannot be upgraded to verified agricultural fields automatically.',
      });
    }

    // Require valid saved Polygon boundary before farmer_confirmed
    if (requestedStatus === 'farmer_confirmed') {
      const geoCheck = validateGeoJsonPolygon(field.boundary);
      if (!geoCheck.valid) {
        return res.status(400).json({
          success: false,
          message:
            'A valid closed field boundary polygon is required before confirming this field.',
        });
      }
    }

    field.verificationStatus = requestedStatus;
    field.verificationConfirmedAt =
      requestedStatus === 'farmer_confirmed' || requestedStatus === 'externally_verified'
        ? new Date()
        : null;
    if (req.body?.cropType !== undefined) field.cropType = String(req.body.cropType).trim();
    if (req.body?.season !== undefined) field.season = String(req.body.season).trim();
    if (req.body?.verificationNotes !== undefined) {
      field.verificationNotes = String(req.body.verificationNotes).trim().slice(0, 300);
    }

    await field.save();
    return res.status(200).json({ success: true, data: field });
  } catch (err: any) {
    return res.status(400).json({
      success: false,
      message: safeErr(err, 'Invalid request data.', 'farm'),
    });
  }
};

export const listFields = async (req: Request, res: Response) => {
  if (!ensureDB(res)) return;
  try {
    const user = (req as any).user;
    const farmId = String(req.params.farmId);
    if (!mongoose.isValidObjectId(farmId)) {
      return res.status(400).json({ success: false, message: 'Invalid farmId.' });
    }
    const farm = await Farm.findById(farmId).lean();
    if (!farm) return res.status(404).json({ success: false, message: 'Farm not found.' });
    if (!isOwnerOrAdmin((farm as any).ownerId, user)) {
      return res.status(403).json({ success: false, message: 'Forbidden: farm access denied.' });
    }
    const fields = await Field.find({ farmId }).sort({ createdAt: -1 }).lean();
    return res.json({ success: true, count: fields.length, data: fields });
  } catch (err: any) {
    return res
      .status(500)
      .json({ success: false, message: safeErr(err, 'Internal server error.', 'farm') });
  }
};

export const getFieldDetails = async (req: Request, res: Response) => {
  if (!ensureDB(res)) return;
  try {
    const user = (req as any).user;
    const fieldId = String(req.params.fieldId);
    if (!mongoose.isValidObjectId(fieldId)) {
      return res.status(400).json({ success: false, message: 'Invalid fieldId.' });
    }
    const field = await Field.findById(fieldId).lean();
    if (!field) return res.status(404).json({ success: false, message: 'Field not found.' });
    if (!isOwnerOrAdmin((field as any).ownerId, user)) {
      return res.status(403).json({ success: false, message: 'Forbidden: field access denied.' });
    }
    return res.json({ success: true, data: field });
  } catch (err: any) {
    return res
      .status(500)
      .json({ success: false, message: safeErr(err, 'Internal server error.', 'farm') });
  }
};

// ── Devices ──────────────────────────────────────────────────────────────────

export const registerDevice = async (req: Request, res: Response) => {
  if (!ensureDB(res)) return;
  try {
    const user = (req as any).user;
    const farmId = String(req.params.farmId);
    const { deviceId, fieldId, deviceType, supportedSensors } = req.body;

    if (!mongoose.isValidObjectId(farmId) || !mongoose.isValidObjectId(String(fieldId || ''))) {
      return res.status(400).json({
        success: false,
        message: 'Valid farmId and fieldId ObjectIds are required.',
      });
    }
    if (!deviceId || !/^[a-zA-Z0-9_-]{3,64}$/.test(String(deviceId))) {
      return res.status(400).json({
        success: false,
        message: 'Valid deviceId (3-64 alphanumeric, _, - chars) is required.',
      });
    }

    const farm = await Farm.findById(farmId);
    if (!farm) return res.status(404).json({ success: false, message: 'Farm not found.' });
    if (!isOwnerOrAdmin(farm.ownerId, user)) {
      return res.status(403).json({ success: false, message: 'Forbidden: farm access denied.' });
    }

    const field = await Field.findOne({ _id: { $eq: String(fieldId) }, farmId: { $eq: farm._id } });
    if (!field) {
      return res.status(404).json({
        success: false,
        message: 'Field not found under the specified farm.',
      });
    }

    const rawToken = generateDeviceToken();
    const credentialHash = hashDeviceToken(rawToken);

    const device = await Device.create({
      deviceId: String(deviceId).trim(),
      farmId: farm._id,
      fieldId: field._id,
      ownerId: farm.ownerId,
      deviceType: deviceType || 'esp32_soil_node',
      supportedSensors: Array.isArray(supportedSensors)
        ? supportedSensors
        : ['soil_moisture', 'temperature', 'humidity'],
      credentialHash,
      status: 'active',
    });

    const safeDevice = {
      id: device._id,
      deviceId: device.deviceId,
      farmId: device.farmId,
      fieldId: device.fieldId,
      ownerId: device.ownerId,
      deviceType: device.deviceType,
      supportedSensors: device.supportedSensors,
      status: device.status,
      createdAt: device.createdAt,
    };

    return res.status(201).json({
      success: true,
      message:
        'Device provisioned. Store this token securely now; it will never be displayed again.',
      deviceToken: rawToken,
      data: safeDevice,
    });
  } catch (err: any) {
    const code = err.code === 11000 ? 409 : 400;
    return res.status(code).json({
      success: false,
      message:
        code === 409
          ? 'A record with those unique details already exists.'
          : safeErr(err, 'Invalid request data.', 'farm'),
    });
  }
};

export const listDevices = async (req: Request, res: Response) => {
  if (!ensureDB(res)) return;
  try {
    const user = (req as any).user;
    const farmId = String(req.params.farmId);
    if (!mongoose.isValidObjectId(farmId)) {
      return res.status(400).json({ success: false, message: 'Invalid farmId.' });
    }
    const farm = await Farm.findById(farmId).lean();
    if (!farm) return res.status(404).json({ success: false, message: 'Farm not found.' });
    if (!isOwnerOrAdmin((farm as any).ownerId, user)) {
      return res.status(403).json({ success: false, message: 'Forbidden: farm access denied.' });
    }
    const devices = await Device.find({ farmId })
      .select('-credentialHash')
      .sort({ createdAt: -1 })
      .lean();
    return res.json({ success: true, count: devices.length, data: devices });
  } catch (err: any) {
    return res
      .status(500)
      .json({ success: false, message: safeErr(err, 'Internal server error.', 'farm') });
  }
};

export const getDeviceStatus = async (req: Request, res: Response) => {
  if (!ensureDB(res)) return;
  try {
    const user = (req as any).user;
    const deviceId = String(req.params.deviceId);
    const device = await Device.findOne({ deviceId }).select('-credentialHash').lean();
    if (!device) return res.status(404).json({ success: false, message: 'Device not found.' });
    if (!isOwnerOrAdmin((device as any).ownerId, user)) {
      return res.status(403).json({ success: false, message: 'Forbidden: device access denied.' });
    }
    return res.json({ success: true, data: device });
  } catch (err: any) {
    return res
      .status(500)
      .json({ success: false, message: safeErr(err, 'Internal server error.', 'farm') });
  }
};

export const revokeDevice = async (req: Request, res: Response) => {
  if (!ensureDB(res)) return;
  try {
    const user = (req as any).user;
    const deviceId = String(req.params.deviceId);
    const device = await Device.findOne({ deviceId }).select('-credentialHash');
    if (!device) return res.status(404).json({ success: false, message: 'Device not found.' });
    if (!isOwnerOrAdmin(device.ownerId, user)) {
      return res.status(403).json({ success: false, message: 'Forbidden: device access denied.' });
    }
    device.status = 'revoked';
    device.revokedAt = new Date();
    await device.save();
    return res.json({
      success: true,
      message: `Device ${device.deviceId} credential revoked.`,
      data: device,
    });
  } catch (err: any) {
    return res
      .status(500)
      .json({ success: false, message: safeErr(err, 'Internal server error.', 'farm') });
  }
};

export const rotateDeviceToken = async (req: Request, res: Response) => {
  if (!ensureDB(res)) return;
  try {
    const user = (req as any).user;
    const deviceId = String(req.params.deviceId);
    const device = await Device.findOne({ deviceId }).select('+credentialHash');
    if (!device) return res.status(404).json({ success: false, message: 'Device not found.' });
    if (!isOwnerOrAdmin(device.ownerId, user)) {
      return res.status(403).json({ success: false, message: 'Forbidden: device access denied.' });
    }
    if (device.status === 'revoked') {
      return res.status(409).json({
        success: false,
        message: 'Cannot rotate token on a revoked device. Register a new device instead.',
      });
    }
    const newToken = generateDeviceToken();
    device.credentialHash = hashDeviceToken(newToken);
    device.tokenRotatedAt = new Date();
    await device.save();
    return res.json({
      success: true,
      message: 'Device token rotated. Store the new token securely; it will not be shown again.',
      deviceToken: newToken,
      deviceId: device.deviceId,
      tokenRotatedAt: device.tokenRotatedAt,
    });
  } catch (err: any) {
    return res
      .status(500)
      .json({ success: false, message: safeErr(err, 'Internal server error.', 'farm') });
  }
};
