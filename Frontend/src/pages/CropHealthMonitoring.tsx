import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { Activity, AlertCircle, Database, RefreshCw, Satellite } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { API_URL } from '../config';
import { getFriendlyApiError } from '../utils/apiError';
import FieldSelector, { SelectedFieldContext } from '../components/FieldSelector';
import { formatLocalizedDate } from '../utils/localeFormat';
import { localizePlace, localizeVegetationHealth } from '../utils/marketLocale';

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
  const { t, i18n } = useTranslation();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [records, setRecords] = useState<SatelliteObs[]>([]);

  // STAC Scene Discovery state
  const [selectedCtx, setSelectedCtx] = useState<SelectedFieldContext>({
    farm: null,
    field: null,
    coordinates: null,
  });
  const [stacLoading, setStacLoading] = useState(false);
  const [processingNdvi, setProcessingNdvi] = useState(false);
  const [ndviNotice, setNdviNotice] = useState<string | null>(null);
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
      const msg = getFriendlyApiError(err, 'Satellite scene search failed.');
      setStacError(msg);
    } finally {
      setStacLoading(false);
    }
  };

  const processFieldNdvi = async () => {
    if (!selectedCtx.field || selectedCtx.field.boundary?.type !== 'Polygon') {
      setStacError('Select a field with a saved GeoJSON Polygon boundary to process NDVI.');
      return;
    }
    const token = localStorage.getItem('agriflux-token');
    if (!token) {
      setStacError('Please sign in to process satellite NDVI.');
      return;
    }
    setProcessingNdvi(true);
    setStacError(null);
    setNdviNotice(null);
    const end = new Date();
    const start = new Date(end.getTime() - 90 * 24 * 60 * 60 * 1000);
    try {
      const res = await axios.post(
        `${API_URL}/environmental/satellite/ndvi/process`,
        {
          fieldId: selectedCtx.field._id,
          fromDate: start.toISOString().slice(0, 10),
          toDate: end.toISOString().slice(0, 10),
          maxCloudCoverage: maxCloud,
        },
        { headers: { Authorization: `Bearer ${token}` }, timeout: 45000 }
      );
      if (res.data?.persistedCount > 0) {
        setNdviNotice(`Processed and saved ${res.data.persistedCount} Sentinel-2 NDVI observation(s).`);
        await loadSatelliteData();
      } else {
        setNdviNotice('No cloud-free Sentinel-2 imagery found for this field in the last 90 days.');
      }
    } catch (err: unknown) {
      setStacError(getFriendlyApiError(err, 'Satellite NDVI processing failed.'));
    } finally {
      setProcessingNdvi(false);
    }
  };

  return (
    <div className="af-dash space-y-5">
      {/* Compact Two-Region Header */}
      <div className="flex flex-col xl:flex-row xl:items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="page-header flex items-center gap-2.5">
            <Activity size={24} className="shrink-0" style={{ color: 'var(--af-primary)' }} />
            <span>{t('cropHealthMonitor.title', 'Satellite Crop Health')}</span>
          </h1>
          <p className="text-sm font-normal text-[var(--af-text-secondary)] mt-1">
            {t('cropHealthMonitor.subtitle', 'Satellite scene discovery & field vegetation index observations')}
          </p>
        </div>

        {/* Right-aligned Observation Status + Refresh + Compact Scene Controls */}
        <div className="flex flex-col sm:items-end gap-2.5 shrink-0 w-full xl:w-auto">
          <div className="flex flex-wrap items-center sm:justify-end gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-[var(--af-teal-soft)] text-[var(--af-text)] border border-[var(--af-border)]">
              <Database size={13} style={{ color: 'var(--af-teal)' }} />
              <span className="af-mono">
                {records.length > 0
                  ? t('cropHealthMonitor.obsCount', '{{count}} Observation(s)', { count: records.length })
                  : t('cropHealthMonitor.noImagery', 'No Imagery Yet')}
              </span>
            </span>
            <button
              type="button"
              onClick={() => void loadSatelliteData()}
              disabled={loading}
              aria-label={t('common.refresh', 'Refresh')}
              title={t('common.refresh', 'Refresh')}
              className="af-btn-ghost h-9 w-9 rounded-full flex items-center justify-center disabled:opacity-50"
            >
              <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
            </button>
          </div>

          <div className="flex flex-wrap items-center sm:justify-end gap-2 w-full">
            <div className="min-w-[200px] flex-1 sm:flex-initial">
              <FieldSelector
                value={selectedCtx.field?._id || ''}
                onChange={(ctx) => {
                  setSelectedCtx(ctx);
                  setStacError(null);
                  setStacScenes([]);
                }}
              />
            </div>
            <label className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--af-text-secondary)] bg-[var(--af-card-botanical)] border border-[var(--af-border)] rounded-xl h-9 px-2.5 shrink-0">
              <span>{t('cropHealthMonitor.maxCloud', 'Max Cloud %')}</span>
              <input
                type="number"
                min={0}
                max={100}
                value={maxCloud}
                onChange={(e) => setMaxCloud(Number(e.target.value))}
                className="w-12 bg-transparent text-xs af-mono text-[var(--af-text)] focus:outline-none text-right"
              />
            </label>
            <button
              type="button"
              onClick={() => void searchSentinelScenes()}
              disabled={stacLoading || processingNdvi || !selectedCtx.field}
              className="af-btn-ghost border border-[var(--af-border)] h-9 px-3.5 text-xs font-semibold rounded-xl inline-flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Satellite size={14} className={stacLoading ? 'animate-pulse' : ''} />
              {stacLoading
                ? t('cropHealthMonitor.searching', 'Searching…')
                : t('cropHealthMonitor.searchScenes', 'Search Satellite Scenes')}
            </button>
            <button
              type="button"
              onClick={() => void processFieldNdvi()}
              disabled={
                processingNdvi ||
                stacLoading ||
                !selectedCtx.field ||
                selectedCtx.field.boundary?.type !== 'Polygon'
              }
              className="af-btn-primary h-9 px-3.5 text-xs font-semibold rounded-xl inline-flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Activity size={14} className={processingNdvi ? 'animate-spin' : ''} />
              {processingNdvi
                ? t('cropHealthMonitor.processingNdvi', 'Processing NDVI…')
                : t('cropHealthMonitor.processNdvi', 'Calculate Field NDVI')}
            </button>
          </div>
        </div>
      </div>

      {ndviNotice && (
        <div className="p-3 rounded-xl bg-[var(--af-sage-soft)] border border-[var(--af-primary)]/30 text-xs font-medium text-[var(--af-text)]">
          {ndviNotice}
        </div>
      )}

      {/* Contextual Scene Results / Notices (shown only when relevant) */}
      {(selectedCtx.field?.boundary?.type !== 'Polygon' && selectedCtx.field) ||
      stacError ||
      assetStatus === 'cdse_credentials_required_for_s3_jp2' ||
      stacScenes.length > 0 ? (
        <div className="af-panel p-4 space-y-3">
          {selectedCtx.field && selectedCtx.field.boundary?.type !== 'Polygon' && (
            <p className="text-xs text-amber-700 dark:text-amber-300 font-medium">
              {t(
                'cropHealthMonitor.noBoundaryNotice',
                'This field does not have a map boundary saved yet. Add one in My Farms to search satellite scenes.'
              )}
            </p>
          )}

          {stacError && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
              <AlertCircle size={15} /> {stacError}
            </div>
          )}

          {assetStatus === 'cdse_credentials_required_for_s3_jp2' && (
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-300">
              {t(
                'cropHealthMonitor.authRequiredNote',
                'Satellite pass search succeeded, but downloading high-resolution imagery requires server access setup. Vegetation scores are never estimated or fabricated.'
              )}
            </div>
          )}

          {stacScenes.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-medium text-[var(--af-text-secondary)]">
                {t('cropHealthMonitor.discoveredCount', 'Found {{count}} satellite pass(es) from the last 90 days:', {
                  count: stacScenes.length,
                })}
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {stacScenes.map((scene) => (
                  <div
                    key={scene.stacItemId}
                    className="af-tile p-3 space-y-1 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[var(--af-text)]">
                        {t('dashboardPage.satSourceClean', 'Satellite Imagery')}
                      </span>
                      <span className="badge-blue text-[10px] af-mono">
                        {t('cropHealthMonitor.cloud', 'Cloud')}: {scene.cloudCoveragePercentage ?? 'N/A'}%
                      </span>
                    </div>
                    <p className="text-[11px] text-[var(--af-text-secondary)]">
                      {t('cropHealthMonitor.acquired', 'Captured')}:{' '}
                      {scene.acquisitionDate
                        ? formatLocalizedDate(scene.acquisitionDate.slice(0, 10), i18n.language)
                        : 'N/A'}{' '}
                      • {t('cropHealthMonitor.tile', 'Area ID')}: {scene.tileId || 'N/A'}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : null}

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
            {t('cropHealthMonitor.emptyTitle', 'No Satellite NDVI Observations Yet')}
          </div>
          <p className="text-sm text-amber-700 dark:text-amber-200/90">
            {t(
              'cropHealthMonitor.emptyDesc',
              'Search above lists real satellite passes over your field. Vegetation readings appear here once full image processing completes.'
            )}
          </p>
        </div>
      )}

      {records.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {records.map((obs) => (
            <div key={obs.productIdentifier} className="card space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-bold text-sm">
                  {localizePlace(obs.regionName, i18n.language)}
                </h3>
                <span className="badge-blue text-[10px]">
                  {t('cropHealthMonitor.levelLabel', 'Processed')}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2 text-center pt-2">
                <div className="af-tile p-2">
                  <p className="text-[10px] text-[var(--af-text-muted)]">
                    {t('cropHealthMonitor.meanNdvi', 'Mean NDVI')}
                  </p>
                  <p className="af-mono font-bold" style={{ color: 'var(--af-heading-primary)' }}>
                    {obs.ndvi.mean}
                  </p>
                </div>
                <div className="af-tile p-2">
                  <p className="text-[10px] text-[var(--af-text-muted)]">
                    {t('cropHealthMonitor.cloud', 'Cloud')} %
                  </p>
                  <p className="af-mono font-bold text-[var(--af-text)]">
                    {obs.cloudCoveragePercentage !== null &&
                    obs.cloudCoveragePercentage !== undefined
                      ? `${obs.cloudCoveragePercentage}%`
                      : 'N/A'}
                  </p>
                </div>
                <div className="af-tile p-2">
                  <p className="text-[10px] text-[var(--af-text-muted)]">
                    {t('cropHealthMonitor.vigor', 'Vigor')}
                  </p>
                  <p className="font-bold text-xs text-[var(--af-text)]">
                    {localizeVegetationHealth(obs.vegetationHealth, i18n.language)}
                  </p>
                </div>
              </div>
              <p className="af-mono text-[10px] text-[var(--af-text-muted)]">
                {t('cropHealthMonitor.acquired', 'Captured')}:{' '}
                {formatLocalizedDate(new Date(obs.acquisitionDate).toISOString().slice(0, 10), i18n.language)}{' '}
                • {t('cropHealthMonitor.tile', 'Area ID')}: {obs.tileId || 'N/A'}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default CropHealthMonitoring;
