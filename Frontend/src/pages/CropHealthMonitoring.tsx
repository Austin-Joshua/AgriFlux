import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { Activity, AlertCircle, Database, RefreshCw, Satellite } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { API_URL } from '../config';
import FieldSelector, { SelectedFieldContext } from '../components/FieldSelector';

interface SatelliteObs {
  regionName: string;
  tileId?: string | null;
  satellite?: string;
  processingLevel?: string;
  productIdentifier: string;
  acquisitionDate: string;
  ndvi: { mean: number; median: number; min: number; max: number; stdDev: number };
  cloudCoveragePercentage: number | null;
  validPixelPercentage: number;
  vegetationHealth: string;
  status: string;
}

interface StacScene {
  stacItemId: string;
  acquisitionDate: string;
  satellite: string;
  tileId: string | null;
  cloudCoveragePercentage: number | null;
  assetDownloadAuthRequired: boolean;
  assets: {
    red_b04_10m: { key: string; protocol: string } | null;
    nir_b08_10m: { key: string; protocol: string } | null;
    scl_20m: { key: string; protocol: string } | null;
  };
}

const CropHealthMonitoring: React.FC = () => {
  const { t } = useTranslation();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [records, setRecords] = useState<SatelliteObs[]>([]);
  const [message, setMessage] = useState<string | null>(null);

  // STAC Scene Discovery state
  const [selectedCtx, setSelectedCtx] = useState<SelectedFieldContext>({
    farm: null,
    field: null,
    coordinates: null,
  });
  const [stacLoading, setStacLoading] = useState(false);
  const [stacError, setStacError] = useState<string | null>(null);
  const [stacScenes, setStacScenes] = useState<StacScene[]>([]);
  const [assetStatus, setAssetStatus] = useState<string | null>(null);
  const [maxCloud, setMaxCloud] = useState(30);

  const loadSatelliteData = async () => {
    setLoading(true);
    setError(null);
    const token = localStorage.getItem('agriflux-token');
    if (!token) {
      setRecords([]);
      setError('Please sign in to view satellite NDVI observations for your fields.');
      setLoading(false);
      return;
    }
    try {
      const res = await axios.get(`${API_URL}/environmental/satellite/ndvi`, {
        headers: { Authorization: `Bearer ${token}` },
        timeout: 8000,
      });
      setRecords(Array.isArray(res.data?.data) ? res.data.data : []);
      setMessage(res.data?.message || null);
    } catch (err: unknown) {
      const status = axios.isAxiosError(err) ? err.response?.status : undefined;
      if (status === 401) {
        setError('Your session has expired. Please sign in again.');
      } else if (status === 403) {
        setError('You do not have permission to view these satellite observations.');
      } else {
        setError('Unable to reach Sentinel-2 NDVI endpoint.');
      }
      setRecords([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadSatelliteData();
  }, []);

  const searchSentinelScenes = async () => {
    if (!selectedCtx.field) {
      setStacError('Select a registered field with a saved GeoJSON Polygon boundary first.');
      return;
    }
    const token = localStorage.getItem('agriflux-token');
    if (!token) {
      setStacError('Please sign in to search Copernicus STAC scenes for your field.');
      return;
    }
    setStacLoading(true);
    setStacError(null);
    setStacScenes([]);
    setAssetStatus(null);
    const end = new Date();
    const start = new Date(end.getTime() - 90 * 24 * 60 * 60 * 1000);
    try {
      const res = await axios.post(
        `${API_URL}/environmental/satellite/stac/search`,
        {
          fieldId: selectedCtx.field._id,
          startDate: start.toISOString().slice(0, 10),
          endDate: end.toISOString().slice(0, 10),
          maxCloudCover: maxCloud,
          limit: 10,
        },
        { headers: { Authorization: `Bearer ${token}` }, timeout: 20000 }
      );
      setStacScenes(Array.isArray(res.data?.scenes) ? res.data.scenes : []);
      setAssetStatus(res.data?.assetDownloadStatus || null);
    } catch (err: unknown) {
      const msg = axios.isAxiosError(err)
        ? err.response?.data?.message || err.message
        : 'Copernicus STAC search failed.';
      setStacError(msg);
    } finally {
      setStacLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-3">
        <div>
          <h1 className="page-header flex items-center gap-3">
            <Activity className="text-primary-600 dark:text-primary-400" />
            {t('cropHealthMonitor.title', 'Satellite Crop Health')}
          </h1>
          <p className="text-gray-500 dark:text-gray-400 mt-1 text-sm font-medium">
            {t('cropHealthMonitor.subtitle', 'Copernicus Sentinel-2 L2A scene discovery & NDVI observations')}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
            <Database size={12} />
            {records.length > 0 ? `${records.length} Persisted Observation(s)` : 'No Imagery Ingested'}
          </span>
          <button
            onClick={() => void loadSatelliteData()}
            disabled={loading}
            className="btn-secondary flex items-center gap-1.5 text-xs"
          >
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
            Refresh
          </button>
        </div>
      </div>

      {/* Live Copernicus STAC Scene Discovery */}
      <div className="card space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3">
          <FieldSelector
            value={selectedCtx.field?._id || ''}
            onChange={(ctx) => {
              setSelectedCtx(ctx);
              setStacError(null);
              setStacScenes([]);
            }}
            label="Field Boundary"
          />
          <div className="flex flex-wrap items-center gap-2">
            <label className="text-xs font-bold text-gray-500 flex items-center gap-1.5">
              Max Cloud %
              <input
                type="number"
                min={0}
                max={100}
                value={maxCloud}
                onChange={(e) => setMaxCloud(Number(e.target.value))}
                className="w-16 px-2 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-xs"
              />
            </label>
            <button
              onClick={() => void searchSentinelScenes()}
              disabled={stacLoading || !selectedCtx.field}
              className="btn-primary px-4 py-2 text-xs font-black rounded-xl flex items-center gap-1.5 disabled:opacity-50"
            >
              <Satellite size={14} className={stacLoading ? 'animate-pulse' : ''} />
              {stacLoading ? 'Searching…' : 'Search Sentinel-2 Scenes'}
            </button>
          </div>
        </div>

        {selectedCtx.field && selectedCtx.field.boundary?.type !== 'Polygon' && (
          <p className="text-xs text-amber-600 dark:text-amber-400 font-semibold">
            This field does not have a GeoJSON Polygon boundary saved yet. Add one in My Farms to
            enable satellite scene search.
          </p>
        )}

        {stacError && (
          <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
            <AlertCircle size={15} /> {stacError}
          </div>
        )}

        {assetStatus === 'cdse_credentials_required_for_s3_jp2' && (
          <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300">
            Scene discovery succeeded via public Copernicus STAC catalogue, but downloading actual{' '}
            <code>B04_10m</code>, <code>B08_10m</code>, and <code>SCL_20m</code> GeoTIFF/JP2 bands
            requires backend CDSE credentials (<code>CDSE_S3_*</code> / <code>CDSE_CLIENT_*</code>).
            No NDVI values are calculated from thumbnails or fabricated.
          </div>
        )}

        {stacScenes.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs font-bold text-gray-500">
              Discovered {stacScenes.length} real Sentinel-2 Level-2A scene(s) (last 90 days):
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {stacScenes.map((scene) => (
                <div
                  key={scene.stacItemId}
                  className="p-3 rounded-xl border border-gray-200 dark:border-gray-700 space-y-1 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-gray-900 dark:text-white">{scene.satellite}</span>
                    <span className="badge-blue text-[10px]">
                      Cloud: {scene.cloudCoveragePercentage ?? 'N/A'}%
                    </span>
                  </div>
                  <p className="font-mono text-[10px] text-gray-500 truncate">{scene.stacItemId}</p>
                  <p className="text-[11px] text-gray-600 dark:text-gray-400">
                    Acquired: {scene.acquisitionDate ? scene.acquisitionDate.slice(0, 10) : 'N/A'} •
                    Tile: {scene.tileId || 'N/A'}
                  </p>
                  <p className="text-[10px] text-gray-500">
                    Assets:{' '}
                    {[
                      scene.assets.red_b04_10m?.key,
                      scene.assets.nir_b08_10m?.key,
                      scene.assets.scl_20m?.key,
                    ]
                      .filter(Boolean)
                      .join(', ') || 'None'}
                    {scene.assetDownloadAuthRequired ? ' (CDSE auth required for download)' : ''}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {error && (
        <div className="card border border-rose-200 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/30 flex items-center gap-3 text-sm text-rose-700 dark:text-rose-300">
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}

      {!loading && !error && records.length === 0 && (
        <div className="card border border-amber-200 dark:border-amber-800/60 bg-amber-50/60 dark:bg-amber-950/20 space-y-2">
          <div className="flex items-center gap-2 font-bold text-amber-800 dark:text-amber-300 text-sm">
            <AlertCircle size={18} />
            No Persisted Sentinel-2 NDVI Observations Yet
          </div>
          <p className="text-sm text-amber-700 dark:text-amber-200/90">
            {message ||
              'Crop health NDVI has not been computed yet. Scene discovery above lists real satellite passes; NDVI will appear here only after actual B04/B08/SCL raster processing completes.'}
          </p>
        </div>
      )}

      {records.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {records.map((obs) => (
            <div key={obs.productIdentifier} className="card space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-sm">{obs.regionName}</h3>
                <span className="badge-blue text-[10px]">{obs.processingLevel || 'Level-2A'}</span>
              </div>
              <p className="text-xs text-gray-500 font-mono truncate">{obs.productIdentifier}</p>
              <div className="grid grid-cols-3 gap-2 text-center pt-2">
                <div className="p-2 rounded-lg bg-gray-50 dark:bg-gray-800">
                  <p className="text-[10px] text-gray-400">Mean NDVI</p>
                  <p className="font-bold text-primary-600">{obs.ndvi.mean}</p>
                </div>
                <div className="p-2 rounded-lg bg-gray-50 dark:bg-gray-800">
                  <p className="text-[10px] text-gray-400">Cloud %</p>
                  <p className="font-bold">
                    {obs.cloudCoveragePercentage !== null &&
                    obs.cloudCoveragePercentage !== undefined
                      ? `${obs.cloudCoveragePercentage}%`
                      : 'N/A'}
                  </p>
                </div>
                <div className="p-2 rounded-lg bg-gray-50 dark:bg-gray-800">
                  <p className="text-[10px] text-gray-400">Vigor</p>
                  <p className="font-bold text-xs">{obs.vegetationHealth}</p>
                </div>
              </div>
              <p className="text-[10px] text-gray-400">
                Acquired: {new Date(obs.acquisitionDate).toISOString().slice(0, 10)} • Tile:{' '}
                {obs.tileId || 'N/A'}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default CropHealthMonitoring;
