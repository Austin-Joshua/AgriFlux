import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  AlertCircle,
  CheckCircle2,
  Layers,
  RotateCcw,
  Search,
  Trash2,
  Undo2,
  Upload,
} from 'lucide-react';
import {
  closeRing,
  computeGeodesicAreaHectares,
  GeoJsonPolygon,
  hectaresToAcres,
  parseBoundaryFile,
  validateFieldBoundary,
} from '../../utils/geo';

interface FieldBoundaryMapEditorProps {
  value: GeoJsonPolygon | null;
  onChange: (polygon: GeoJsonPolygon | null, areaHectares: number | null) => void;
  initialCenter?: { latitude: number; longitude: number } | null;
  defaultSearchQuery?: string;
}

const TILE_SATELLITE =
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
const TILE_STREET = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
const DEFAULT_CENTER: [number, number] = [20.5937, 78.9629];

function polygonToVertices(polygon: GeoJsonPolygon | null): [number, number][] {
  const ring = polygon?.coordinates?.[0];
  if (!Array.isArray(ring) || ring.length < 3) return [];
  const first = ring[0];
  const last = ring[ring.length - 1];
  const pts =
    first[0] === last[0] && first[1] === last[1] ? ring.slice(0, -1) : ring.slice();
  return pts.map(([lon, lat]) => [lon, lat]);
}

function vertexIcon(index: number) {
  return L.divIcon({
    className: '',
    html: `<div style="width:22px;height:22px;border-radius:9999px;background:#16a34a;border:2px solid #fff;color:#fff;font-size:10px;font-weight:800;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 6px rgba(0,0,0,0.35);cursor:move;">${index + 1}</div>`,
    iconSize: [22, 22],
    iconAnchor: [11, 11],
  });
}

const FieldBoundaryMapEditor: React.FC<FieldBoundaryMapEditorProps> = ({
  value,
  onChange,
  initialCenter = null,
  defaultSearchQuery = '',
}) => {
  const mapElRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const shapeLayerRef = useRef<L.LayerGroup | null>(null);
  const lastSearchAtRef = useRef<number>(0);

  const [vertices, setVertices] = useState<[number, number][]>(() => polygonToVertices(value));
  const [baseLayer, setBaseLayer] = useState<'satellite' | 'street'>('satellite');
  const [searchQuery, setSearchQuery] = useState(defaultSearchQuery);
  const [searching, setSearching] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [mapError, setMapError] = useState<string | null>(null);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);

  // Keep internal vertices synchronized if parent resets or swaps edited field
  useEffect(() => {
    setVertices(polygonToVertices(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value === null]);

  const currentPolygon = useMemo(() => closeRing(vertices), [vertices]);
  const validation = useMemo(
    () => (currentPolygon ? validateFieldBoundary(currentPolygon) : null),
    [currentPolygon]
  );
  const areaHectares = useMemo(
    () => (currentPolygon && validation?.valid ? computeGeodesicAreaHectares(currentPolygon) : 0),
    [currentPolygon, validation]
  );

  const commitVertices = (next: [number, number][]) => {
    setVertices(next);
    setUploadError(null);
    const poly = closeRing(next);
    if (!poly) {
      onChange(null, null);
      return;
    }
    const check = validateFieldBoundary(poly);
    if (check.valid && check.areaHectares !== undefined) {
      onChange(poly, check.areaHectares);
    } else {
      onChange(poly, null);
    }
  };

  // Initialize Leaflet map once
  useEffect(() => {
    if (!mapElRef.current || mapRef.current) return;
    const center: [number, number] = initialCenter
      ? [initialCenter.latitude, initialCenter.longitude]
      : DEFAULT_CENTER;
    const map = L.map(mapElRef.current, {
      center,
      zoom: initialCenter ? 17 : 5,
      zoomControl: true,
    });

    const layer = L.tileLayer(TILE_SATELLITE, {
      maxZoom: 19,
      attribution: 'Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics',
    }).addTo(map);
    layer.on('tileerror', () => {
      setMapError('Satellite tiles are slow to load. Try switching to Street View.');
    });

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    tileLayerRef.current = layer;
    shapeLayerRef.current = group;

    map.on('click', (ev: L.LeafletMouseEvent) => {
      const pt: [number, number] = [
        Number(ev.latlng.lng.toFixed(6)),
        Number(ev.latlng.lat.toFixed(6)),
      ];
      setVertices((prev) => {
        const next = [...prev, pt];
        const poly = closeRing(next);
        if (poly) {
          const check = validateFieldBoundary(poly);
          onChange(poly, check.valid ? (check.areaHectares ?? null) : null);
        } else {
          onChange(null, null);
        }
        return next;
      });
      setUploadError(null);
      setUploadNotice(null);
    });

    return () => {
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      shapeLayerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Switch tile layer
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (tileLayerRef.current) map.removeLayer(tileLayerRef.current);
    const next =
      baseLayer === 'satellite'
        ? L.tileLayer(TILE_SATELLITE, {
            maxZoom: 19,
            attribution: 'Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics',
          })
        : L.tileLayer(TILE_STREET, {
            maxZoom: 19,
            attribution: '&copy; OpenStreetMap contributors',
          });
    next.on('tileerror', () => {
      setMapError('Could not load map tiles right now. Check your internet connection.');
    });
    next.addTo(map);
    tileLayerRef.current = next;
  }, [baseLayer]);

  // Draw polygon + draggable vertices
  useEffect(() => {
    const group = shapeLayerRef.current;
    if (!group) return;
    group.clearLayers();

    if (vertices.length >= 2) {
      const latLngs = vertices.map(([lon, lat]) => [lat, lon] as [number, number]);
      if (vertices.length >= 3) {
        const isValid = validation?.valid === true;
        L.polygon(latLngs, {
          color: isValid ? '#16a34a' : '#dc2626',
          weight: 3,
          fillColor: isValid ? '#22c55e' : '#ef4444',
          fillOpacity: 0.25,
        }).addTo(group);
      } else {
        L.polyline(latLngs, { color: '#16a34a', weight: 3, dashArray: '6,6' }).addTo(group);
      }
    }

    vertices.forEach(([lon, lat], idx) => {
      const marker = L.marker([lat, lon], {
        icon: vertexIcon(idx),
        draggable: true,
      }).addTo(group);

      marker.on('dragend', () => {
        const pos = marker.getLatLng();
        const updated = vertices.map((v, i) =>
          i === idx
            ? ([Number(pos.lng.toFixed(6)), Number(pos.lat.toFixed(6))] as [number, number])
            : v
        );
        commitVertices(updated);
      });

      marker.on('contextmenu', () => {
        commitVertices(vertices.filter((_, i) => i !== idx));
      });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vertices, validation?.valid]);

  // Fit bounds once when initial existing polygon is loaded
  const fittedInitialRef = useRef(false);
  useEffect(() => {
    if (fittedInitialRef.current || !mapRef.current || vertices.length < 3) return;
    const bounds = L.latLngBounds(vertices.map(([lon, lat]) => [lat, lon] as [number, number]));
    mapRef.current.fitBounds(bounds, { padding: [32, 32], maxZoom: 18 });
    fittedInitialRef.current = true;
  }, [vertices]);

  const handleSearchPlace = async () => {
    const q = searchQuery.trim();
    if (!q) return;
    const now = Date.now();
    if (now - lastSearchAtRef.current < 1100) return;
    lastSearchAtRef.current = now;
    setSearching(true);
    setMapError(null);
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=in&q=${encodeURIComponent(q)}`,
        { headers: { Accept: 'application/json' } }
      );
      if (!res.ok) throw new Error('Search unavailable');
      const items = (await res.json()) as Array<{ lat: string; lon: string }>;
      if (!items.length) {
        setMapError('Location not found. Try a nearby village or district.');
        return;
      }
      mapRef.current?.setView([Number(items[0].lat), Number(items[0].lon)], 17);
    } catch {
      setMapError('Place search is temporarily unavailable. Zoom manually to your plot.');
    } finally {
      setSearching(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadError(null);
    setUploadNotice(null);
    try {
      const text = await file.text();
      const parsed = parseBoundaryFile(file.name, text, file.size);
      if (parsed.error || !parsed.polygon) {
        setUploadError(parsed.error || 'Could not read boundary file.');
        return;
      }
      const pts = polygonToVertices(parsed.polygon);
      commitVertices(pts);
      const bounds = L.latLngBounds(pts.map(([lon, lat]) => [lat, lon] as [number, number]));
      mapRef.current?.fitBounds(bounds, { padding: [32, 32], maxZoom: 18 });
      setUploadNotice(
        `Imported "${file.name}". Review the outline on the map and drag any corner if needed.`
      );
    } catch {
      setUploadError('Could not read the selected file. Please try again.');
    }
  };

  return (
    <div className="space-y-3">
      <div className="p-3 rounded-xl bg-primary-50/70 dark:bg-primary-900/20 border border-primary-200 dark:border-primary-800 text-xs text-primary-900 dark:text-primary-100">
        <p className="font-bold">Tap around the edges of your field to mark its boundary.</p>
        <p className="text-[11px] opacity-85 mt-0.5">
          Drag any numbered corner to move it, or right-click a corner to remove it.
        </p>
      </div>

      <div className="flex flex-col sm:flex-row gap-2">
        <div className="flex-1 flex items-center gap-2 px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800">
          <Search size={14} className="text-gray-400 shrink-0" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void handleSearchPlace();
              }
            }}
            placeholder="Zoom to village or farm area"
            className="w-full bg-transparent text-xs outline-none text-gray-900 dark:text-white"
          />
        </div>
        <button
          type="button"
          onClick={() => void handleSearchPlace()}
          disabled={searching}
          className="px-4 py-2 rounded-xl bg-primary-600 text-white text-xs font-bold disabled:opacity-50"
        >
          {searching ? 'Finding…' : 'Go'}
        </button>
        <label className="px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 text-xs font-bold text-gray-700 dark:text-gray-200 flex items-center justify-center gap-1.5 cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-800">
          <Upload size={14} /> Upload an existing field boundary
          <input
            type="file"
            accept=".geojson,.json,.kml,application/geo+json,application/vnd.google-earth.kml+xml"
            onChange={(e) => void handleFileUpload(e)}
            className="hidden"
          />
        </label>
      </div>

      <div className="relative rounded-2xl overflow-hidden border border-gray-200 dark:border-gray-700">
        <div ref={mapElRef} className="w-full h-80 sm:h-96 z-10" />
        <button
          type="button"
          onClick={() => setBaseLayer((b) => (b === 'satellite' ? 'street' : 'satellite'))}
          className="absolute top-3 right-3 z-20 px-3 py-1.5 rounded-lg bg-white/95 dark:bg-gray-900/95 shadow text-[11px] font-bold text-gray-800 dark:text-gray-100 flex items-center gap-1.5 border border-gray-200 dark:border-gray-700"
        >
          <Layers size={13} /> {baseLayer === 'satellite' ? 'Street View' : 'Satellite View'}
        </button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={vertices.length === 0}
            onClick={() => commitVertices(vertices.slice(0, -1))}
            className="px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-bold flex items-center gap-1 disabled:opacity-40"
          >
            <Undo2 size={13} /> Undo Corner
          </button>
          <button
            type="button"
            disabled={vertices.length === 0}
            onClick={() => {
              commitVertices([]);
              setUploadNotice(null);
            }}
            className="px-3 py-1.5 rounded-lg border border-red-200 dark:border-red-800 text-red-600 text-xs font-bold flex items-center gap-1 disabled:opacity-40"
          >
            <RotateCcw size={13} /> Clear &amp; Redraw
          </button>
        </div>

        <div className="flex items-center gap-3 text-xs">
          <span className="font-semibold text-gray-500">
            Corners marked: <strong className="text-gray-900 dark:text-white">{vertices.length}</strong>
          </span>
          {validation?.valid && (
            <span className="px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-300 font-bold">
              {areaHectares.toFixed(2)} ha ({hectaresToAcres(areaHectares).toFixed(2)} acres)
            </span>
          )}
        </div>
      </div>

      {vertices.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {vertices.map((_, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => commitVertices(vertices.filter((__, i) => i !== idx))}
              className="px-2 py-1 rounded-lg bg-gray-100 dark:bg-gray-800 text-[10px] font-bold text-gray-600 dark:text-gray-300 flex items-center gap-1 hover:bg-red-50 hover:text-red-600"
              title="Remove corner"
            >
              Corner {idx + 1} <Trash2 size={10} />
            </button>
          ))}
        </div>
      )}

      {uploadNotice && (
        <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800 text-[11px] text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
          <CheckCircle2 size={13} className="shrink-0" /> {uploadNotice}
        </div>
      )}

      {(uploadError || mapError) && (
        <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 text-[11px] text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
          <AlertCircle size={13} className="shrink-0" /> {uploadError || mapError}
        </div>
      )}

      {validation && !validation.valid && vertices.length > 0 && (
        <div className="p-2.5 rounded-xl bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-[11px] text-red-700 dark:text-red-300 flex items-center gap-1.5">
          <AlertCircle size={13} className="shrink-0" /> {validation.error}
        </div>
      )}

      {validation?.valid && (
        <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800 text-[11px] text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
          <CheckCircle2 size={13} className="shrink-0" />
          Boundary complete and ready to save ({areaHectares.toFixed(2)} ha /{' '}
          {hectaresToAcres(areaHectares).toFixed(2)} acres).
        </div>
      )}
    </div>
  );
};

export default FieldBoundaryMapEditor;
