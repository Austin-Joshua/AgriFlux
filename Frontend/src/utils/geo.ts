export interface GeoJsonPolygon {
  type: 'Polygon';
  coordinates: number[][][];
}

export const EARTH_RADIUS_METERS = 6378137;
export const HECTARES_TO_ACRES = 2.4710538147;
export const MAX_BOUNDARY_FILE_BYTES = 1024 * 1024; // 1 MB
export const MAX_POLYGON_VERTICES = 500;

export function computeBoundaryCentroid(
  boundary?: GeoJsonPolygon
): { latitude: number; longitude: number } | null {
  const ring = boundary?.coordinates?.[0];
  if (!Array.isArray(ring) || ring.length < 4) return null;
  const pts =
    ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1]
      ? ring.slice(0, -1)
      : ring;
  if (pts.length === 0) return null;
  const lon = pts.reduce((acc, p) => acc + p[0], 0) / pts.length;
  const lat = pts.reduce((acc, p) => acc + p[1], 0) / pts.length;
  return { latitude: Number(lat.toFixed(6)), longitude: Number(lon.toFixed(6)) };
}

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Computes geodesic ring area in square metres on the WGS84 sphere
 * using the standard Shoelace spherical excess formula (Chamberlain & Duquette).
 */
export function computeRingAreaSqMeters(ring: number[][]): number {
  if (!Array.isArray(ring) || ring.length < 3) return 0;
  let total = 0;
  const len = ring.length;
  for (let i = 0; i < len - 1; i++) {
    const p1 = ring[i];
    const p2 = ring[(i + 1) % (len - 1)];
    const p3 = ring[(i + 2) % (len - 1)];
    total += (toRadians(p3[0]) - toRadians(p1[0])) * Math.sin(toRadians(p2[1]));
  }
  return Math.abs((total * EARTH_RADIUS_METERS * EARTH_RADIUS_METERS) / 2);
}

/**
 * Computes polygon area in hectares accounting for interior holes if present.
 */
export function computeGeodesicAreaHectares(boundary?: GeoJsonPolygon | null): number {
  if (!boundary || boundary.type !== 'Polygon' || !Array.isArray(boundary.coordinates)) return 0;
  if (boundary.coordinates.length === 0) return 0;
  const outer = computeRingAreaSqMeters(boundary.coordinates[0]);
  const holes = boundary.coordinates
    .slice(1)
    .reduce((acc, hole) => acc + computeRingAreaSqMeters(hole), 0);
  const netSqM = Math.max(0, outer - holes);
  return Math.round((netSqM / 10000) * 10000) / 10000;
}

export function hectaresToAcres(hectares: number): number {
  return Math.round(hectares * HECTARES_TO_ACRES * 100) / 100;
}

function orientation(a: number[], b: number[], c: number[]): number {
  const val = (b[1] - a[1]) * (c[0] - b[0]) - (b[0] - a[0]) * (c[1] - b[1]);
  if (Math.abs(val) < 1e-12) return 0;
  return val > 0 ? 1 : 2;
}

function onSegment(a: number[], b: number[], c: number[]): boolean {
  return (
    b[0] <= Math.max(a[0], c[0]) + 1e-12 &&
    b[0] >= Math.min(a[0], c[0]) - 1e-12 &&
    b[1] <= Math.max(a[1], c[1]) + 1e-12 &&
    b[1] >= Math.min(a[1], c[1]) - 1e-12
  );
}

function segmentsIntersect(a1: number[], a2: number[], b1: number[], b2: number[]): boolean {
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
}

export function hasRingSelfIntersection(ring: number[][]): boolean {
  if (!Array.isArray(ring) || ring.length < 4) return false;
  const edgeCount = ring.length - 1;
  for (let i = 0; i < edgeCount; i++) {
    const a1 = ring[i];
    const a2 = ring[i + 1];
    for (let j = i + 1; j < edgeCount; j++) {
      // Skip identical or adjacent edges (including first/last edge closing vertex)
      if (j === i || j === i + 1 || (i === 0 && j === edgeCount - 1)) continue;
      if (segmentsIntersect(a1, a2, ring[j], ring[j + 1])) return true;
    }
  }
  return false;
}

export function closeRing(vertices: [number, number][]): GeoJsonPolygon | null {
  if (vertices.length < 3) return null;
  const first = vertices[0];
  const last = vertices[vertices.length - 1];
  const ring: number[][] =
    first[0] === last[0] && first[1] === last[1]
      ? vertices.map(([lon, lat]) => [Number(lon.toFixed(6)), Number(lat.toFixed(6))])
      : [
          ...vertices.map(([lon, lat]) => [Number(lon.toFixed(6)), Number(lat.toFixed(6))]),
          [Number(first[0].toFixed(6)), Number(first[1].toFixed(6))],
        ];
  return { type: 'Polygon', coordinates: [ring] };
}

export function validateFieldBoundary(boundary: unknown): {
  valid: boolean;
  error?: string;
  areaHectares?: number;
} {
  if (!boundary || typeof boundary !== 'object') {
    return { valid: false, error: 'Please mark at least 3 corners of your field on the map.' };
  }
  const b = boundary as { type?: unknown; coordinates?: unknown };
  if (b.type !== 'Polygon') {
    return {
      valid: false,
      error: 'A field boundary must be a closed shape (Polygon), not a single pin or line.',
    };
  }
  if (!Array.isArray(b.coordinates) || b.coordinates.length === 0) {
    return { valid: false, error: 'The field boundary shape has no corner points.' };
  }
  const outer = b.coordinates[0];
  if (!Array.isArray(outer) || outer.length < 4) {
    return { valid: false, error: 'Please mark at least 3 corners to outline your field.' };
  }
  if (outer.length > MAX_POLYGON_VERTICES) {
    return {
      valid: false,
      error: `This boundary has too many points (max ${MAX_POLYGON_VERTICES}). Please simplify it.`,
    };
  }
  const distinct = new Set<string>();
  for (let i = 0; i < outer.length; i++) {
    const pos = outer[i];
    if (!Array.isArray(pos) || pos.length < 2) {
      return { valid: false, error: 'One of the boundary points is incomplete.' };
    }
    const [lon, lat] = pos;
    if (
      typeof lon !== 'number' ||
      typeof lat !== 'number' ||
      !Number.isFinite(lon) ||
      !Number.isFinite(lat)
    ) {
      return { valid: false, error: 'Boundary coordinates must be valid numbers.' };
    }
    if (lon < -180 || lon > 180 || lat < -90 || lat > 90) {
      return {
        valid: false,
        error: 'Coordinates are outside valid Earth latitude/longitude limits (WGS84).',
      };
    }
    if (i < outer.length - 1) {
      distinct.add(`${lon.toFixed(7)},${lat.toFixed(7)}`);
    }
  }
  if (distinct.size < 3) {
    return { valid: false, error: 'Please place at least 3 different corners around your field.' };
  }
  const first = outer[0];
  const last = outer[outer.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) {
    return { valid: false, error: 'The field boundary must be closed back to its starting point.' };
  }
  if (hasRingSelfIntersection(outer)) {
    return {
      valid: false,
      error:
        'Boundary lines cross over each other. Please move or remove points so the outline does not twist.',
    };
  }
  const areaHectares = computeGeodesicAreaHectares(boundary as GeoJsonPolygon);
  if (!Number.isFinite(areaHectares) || areaHectares <= 0.0001) {
    return {
      valid: false,
      error: 'The marked area is too small to be a valid field. Zoom in and mark the outer edges.',
    };
  }
  if (areaHectares > 100000) {
    return {
      valid: false,
      error: 'The marked area appears unrealistically large. Please check your field boundary.',
    };
  }
  return { valid: true, areaHectares };
}

function isSupportedWgs84Crs(crsObj: unknown): boolean {
  if (!crsObj || typeof crsObj !== 'object') return true;
  const name = String((crsObj as { properties?: { name?: unknown } }).properties?.name || '');
  if (!name) return true;
  const upper = name.toUpperCase();
  return (
    upper.includes('CRS84') ||
    upper.includes('4326') ||
    upper.includes('WGS84') ||
    upper.includes('WGS 84')
  );
}

function extractPolygonFromGeoJson(raw: unknown): {
  polygon?: GeoJsonPolygon;
  error?: string;
} {
  if (!raw || typeof raw !== 'object') {
    return { error: 'The uploaded file is not valid GeoJSON.' };
  }
  const obj = raw as Record<string, unknown>;
  if (!isSupportedWgs84Crs(obj.crs)) {
    return {
      error:
        'Unsupported coordinate system in this file. Please export the boundary in WGS84 (EPSG:4326) latitude/longitude format.',
    };
  }
  const type = String(obj.type || '');
  if (type === 'FeatureCollection') {
    const features = Array.isArray(obj.features) ? obj.features : [];
    if (features.length === 0) return { error: 'This GeoJSON file contains no field shapes.' };
    if (features.length > 1) {
      return {
        error:
          'This file contains multiple fields. Please upload a file with a single field boundary.',
      };
    }
    return extractPolygonFromGeoJson(features[0]);
  }
  if (type === 'Feature') {
    return extractPolygonFromGeoJson(obj.geometry);
  }
  if (type === 'MultiPolygon') {
    const polys = Array.isArray(obj.coordinates) ? obj.coordinates : [];
    if (polys.length !== 1) {
      return {
        error:
          'This file contains multiple separate polygons. Please upload a single field boundary.',
      };
    }
    return { polygon: { type: 'Polygon', coordinates: polys[0] as number[][][] } };
  }
  if (type === 'Polygon') {
    return { polygon: { type: 'Polygon', coordinates: obj.coordinates as number[][][] } };
  }
  return {
    error: `Unsupported shape type "${type || 'unknown'}". Please upload a field Polygon boundary.`,
  };
}

function parseKmlCoordinatesText(text: string): number[][] {
  return text
    .trim()
    .split(/\s+/)
    .map((tuple) => tuple.split(',').map(Number))
    .filter((parts) => parts.length >= 2 && Number.isFinite(parts[0]) && Number.isFinite(parts[1]))
    .map(([lon, lat]) => [lon, lat]);
}

function extractPolygonFromKml(kmlText: string): {
  polygon?: GeoJsonPolygon;
  error?: string;
} {
  if (typeof DOMParser === 'undefined') {
    return { error: 'KML parsing is not supported in this environment.' };
  }
  const doc = new DOMParser().parseFromString(kmlText, 'application/xml');
  if (doc.querySelector('parsererror')) {
    return { error: 'The uploaded KML file could not be read. Please verify it is valid XML/KML.' };
  }
  const polygons = doc.getElementsByTagName('Polygon');
  if (polygons.length === 0) {
    return { error: 'No field boundary (Polygon) was found in this KML file.' };
  }
  if (polygons.length > 1) {
    return {
      error: 'This KML file contains multiple polygons. Please upload a single field boundary.',
    };
  }
  const coordNode =
    polygons[0].getElementsByTagName('outerBoundaryIs')[0]?.getElementsByTagName('coordinates')[0] ||
    polygons[0].getElementsByTagName('coordinates')[0];
  if (!coordNode?.textContent) {
    return { error: 'The KML polygon does not contain any coordinates.' };
  }
  const pts = parseKmlCoordinatesText(coordNode.textContent);
  if (pts.length < 3) {
    return { error: 'The KML polygon needs at least 3 corner points.' };
  }
  const first = pts[0];
  const last = pts[pts.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) {
    pts.push([first[0], first[1]]);
  }
  return { polygon: { type: 'Polygon', coordinates: [pts] } };
}

export function parseBoundaryFile(
  fileName: string,
  content: string,
  byteSize?: number
): { polygon?: GeoJsonPolygon; areaHectares?: number; error?: string } {
  const actualBytes = byteSize ?? new Blob([content]).size;
  if (actualBytes > MAX_BOUNDARY_FILE_BYTES) {
    return { error: 'Boundary file is too large (maximum 1 MB).' };
  }
  const lower = fileName.toLowerCase();
  let extracted: { polygon?: GeoJsonPolygon; error?: string };
  if (lower.endsWith('.kml')) {
    extracted = extractPolygonFromKml(content);
  } else if (lower.endsWith('.geojson') || lower.endsWith('.json')) {
    try {
      extracted = extractPolygonFromGeoJson(JSON.parse(content));
    } catch {
      return { error: 'Could not read this GeoJSON file. Please check the file format.' };
    }
  } else {
    return { error: 'Please upload a GeoJSON (.geojson / .json) or KML (.kml) boundary file.' };
  }

  if (extracted.error || !extracted.polygon) {
    return { error: extracted.error || 'Could not extract a valid field boundary.' };
  }
  const check = validateFieldBoundary(extracted.polygon);
  if (!check.valid) {
    return { error: check.error };
  }
  return { polygon: extracted.polygon, areaHectares: check.areaHectares };
}
