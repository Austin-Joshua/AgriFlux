import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { LocateFixed, MapPin, Search, Layers, AlertCircle, CheckCircle2 } from 'lucide-react';

interface FarmLocationMapPickerProps {
  value: { latitude: number; longitude: number } | null;
  onChange: (coords: { latitude: number; longitude: number } | null) => void;
  defaultSearchQuery?: string;
}

const DEFAULT_INDIA_CENTER: [number, number] = [20.5937, 78.9629];
const TILE_SATELLITE =
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
const TILE_STREET = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';

const pinIcon = L.divIcon({
  className: '',
  html: `<div style="width:28px;height:28px;border-radius:9999px;background:#16a34a;border:3px solid #ffffff;box-shadow:0 3px 10px rgba(0,0,0,0.35);display:flex;align-items:center;justify-content:center;color:#fff;font-weight:bold;font-size:14px;">●</div>`,
  iconSize: [28, 28],
  iconAnchor: [14, 14],
});

const FarmLocationMapPicker: React.FC<FarmLocationMapPickerProps> = ({
  value,
  onChange,
  defaultSearchQuery = '',
}) => {
  const mapElRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const lastSearchAtRef = useRef<number>(0);

  const [baseLayer, setBaseLayer] = useState<'satellite' | 'street'>('satellite');
  const [searchQuery, setSearchQuery] = useState(defaultSearchQuery);
  const [searching, setSearching] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    if (defaultSearchQuery && !searchQuery) {
      setSearchQuery(defaultSearchQuery);
    }
  }, [defaultSearchQuery, searchQuery]);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!mapElRef.current || mapRef.current) return;
    const center: [number, number] = value
      ? [value.latitude, value.longitude]
      : DEFAULT_INDIA_CENTER;
    const map = L.map(mapElRef.current, {
      center,
      zoom: value ? 15 : 5,
      zoomControl: true,
    });

    const layer = L.tileLayer(TILE_SATELLITE, {
      maxZoom: 19,
      attribution: 'Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics',
    }).addTo(map);
    layer.on('tileerror', () => {
      setMapError('Map images are temporarily slow to load. Try switching to Street View.');
    });

    map.on('click', (ev: L.LeafletMouseEvent) => {
      const lat = Number(ev.latlng.lat.toFixed(6));
      const lng = Number(ev.latlng.lng.toFixed(6));
      onChange({ latitude: lat, longitude: lng });
      setStatusMsg('Farm location pin placed. You can drag it to adjust.');
      setMapError(null);
    });

    mapRef.current = map;
    tileLayerRef.current = layer;

    return () => {
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
      tileLayerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Switch satellite / street layer
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (tileLayerRef.current) map.removeLayer(tileLayerRef.current);
    const nextLayer =
      baseLayer === 'satellite'
        ? L.tileLayer(TILE_SATELLITE, {
            maxZoom: 19,
            attribution: 'Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics',
          })
        : L.tileLayer(TILE_STREET, {
            maxZoom: 19,
            attribution: '&copy; OpenStreetMap contributors',
          });
    nextLayer.on('tileerror', () => {
      setMapError('Could not load map tiles right now. Check your internet connection.');
    });
    nextLayer.addTo(map);
    tileLayerRef.current = nextLayer;
  }, [baseLayer]);

  // Sync draggable pin marker
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!value) {
      if (markerRef.current) {
        map.removeLayer(markerRef.current);
        markerRef.current = null;
      }
      return;
    }
    const latLng: [number, number] = [value.latitude, value.longitude];
    if (!markerRef.current) {
      const marker = L.marker(latLng, { icon: pinIcon, draggable: true }).addTo(map);
      marker.on('dragend', () => {
        const pos = marker.getLatLng();
        onChange({
          latitude: Number(pos.lat.toFixed(6)),
          longitude: Number(pos.lng.toFixed(6)),
        });
        setStatusMsg('Pin moved to updated farm location.');
      });
      markerRef.current = marker;
    } else {
      markerRef.current.setLatLng(latLng);
    }
  }, [value, onChange]);

  const handleSearchPlace = async () => {
    const q = searchQuery.trim();
    if (!q) return;
    const now = Date.now();
    if (now - lastSearchAtRef.current < 1100) {
      setStatusMsg('Please wait a moment before searching again.');
      return;
    }
    lastSearchAtRef.current = now;
    setSearching(true);
    setMapError(null);
    setStatusMsg(null);
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=in&q=${encodeURIComponent(q)}`,
        { headers: { Accept: 'application/json' } }
      );
      if (!res.ok) throw new Error('Place search service is unavailable.');
      const items = (await res.json()) as Array<{ lat: string; lon: string; display_name: string }>;
      if (!Array.isArray(items) || items.length === 0) {
        setMapError('We could not find that place. Try a nearby town, district, or village name.');
        return;
      }
      const lat = Number(Number(items[0].lat).toFixed(6));
      const lon = Number(Number(items[0].lon).toFixed(6));
      mapRef.current?.setView([lat, lon], 14);
      onChange({ latitude: lat, longitude: lon });
      setStatusMsg(`Found: ${items[0].display_name.split(',').slice(0, 3).join(', ')}`);
    } catch {
      setMapError('Place search failed. You can still zoom and tap directly on the map.');
    } finally {
      setSearching(false);
    }
  };

  const handleUseMyLocation = () => {
    if (!navigator.geolocation) {
      setMapError('Your browser does not support location detection.');
      return;
    }
    setStatusMsg('Requesting your location…');
    setMapError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lon = Number(pos.coords.longitude.toFixed(6));
        mapRef.current?.setView([lat, lon], 16);
        onChange({ latitude: lat, longitude: lon });
        setStatusMsg('Pinned your current location. Drag the pin if needed.');
      },
      () => {
        setMapError(
          'Location permission was denied or unavailable. Tap on the map to place your pin.'
        );
      },
      { timeout: 10000 }
    );
  };

  return (
    <div className="space-y-3">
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
            placeholder="Search village, town, district, or landmark"
            className="w-full bg-transparent text-xs outline-none text-gray-900 dark:text-white"
          />
        </div>
        <button
          type="button"
          onClick={() => void handleSearchPlace()}
          disabled={searching}
          className="px-4 py-2 rounded-xl bg-primary-600 text-white text-xs font-bold disabled:opacity-50"
        >
          {searching ? 'Searching…' : 'Find Place'}
        </button>
        <button
          type="button"
          onClick={handleUseMyLocation}
          className="px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 text-xs font-bold text-gray-700 dark:text-gray-200 flex items-center justify-center gap-1.5"
        >
          <LocateFixed size={14} /> Use My Location
        </button>
      </div>

      <div className="relative rounded-2xl overflow-hidden border border-gray-200 dark:border-gray-700">
        <div ref={mapElRef} className="w-full h-72 sm:h-80 z-10" />
        <button
          type="button"
          onClick={() => setBaseLayer((b) => (b === 'satellite' ? 'street' : 'satellite'))}
          className="absolute top-3 right-3 z-20 px-3 py-1.5 rounded-lg bg-white/95 dark:bg-gray-900/95 shadow text-[11px] font-bold text-gray-800 dark:text-gray-100 flex items-center gap-1.5 border border-gray-200 dark:border-gray-700"
        >
          <Layers size={13} /> {baseLayer === 'satellite' ? 'Street View' : 'Satellite View'}
        </button>
      </div>

      <p className="text-[11px] text-gray-500 dark:text-gray-400">
        Tap on the map to place your farm pin, or drag the green pin to fine-tune it. This marks
        your representative farm location (not a field boundary).
      </p>

      {mapError && (
        <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 text-[11px] text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
          <AlertCircle size={13} className="shrink-0" /> {mapError}
        </div>
      )}

      {statusMsg && !mapError && (
        <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800 text-[11px] text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
          <CheckCircle2 size={13} className="shrink-0" /> {statusMsg}
        </div>
      )}

      {value && (
        <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-gray-50 dark:bg-gray-800/60 border border-gray-200 dark:border-gray-700 text-xs">
          <span className="flex items-center gap-1.5 font-medium text-gray-700 dark:text-gray-200">
            <MapPin size={14} className="text-primary-600" />
            Pin saved ({value.latitude.toFixed(5)}, {value.longitude.toFixed(5)})
          </span>
          <button
            type="button"
            onClick={() => onChange(null)}
            className="text-[11px] font-bold text-gray-500 hover:text-red-600"
          >
            Clear pin
          </button>
        </div>
      )}
    </div>
  );
};

export default FarmLocationMapPicker;
