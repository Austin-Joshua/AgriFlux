import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import {
  Activity,
  ArrowRight,
  CloudRain,
  Cpu,
  Droplets,
  Leaf,
  RefreshCw,
  Satellite,
  Sprout,
  TrendingUp,
  Wallet,
  Wind,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAuth } from '../context/AuthContext';
import { useTranslation } from 'react-i18next';
import { API_URL } from '../config';
import { getFriendlyApiError, retryOnGatewayBlip } from '../utils/apiError';
import SEO from '../components/SEO';
import FieldSelector, { SelectedFieldContext } from '../components/FieldSelector';
import SmartAlerts from '../components/SmartAlerts';
import { computeBoundaryCentroid } from '../utils/geo';
import { getCommodityVisual } from '../utils/commodityVisuals';
import {
  formatLocalizedCurrency,
  formatLocalizedDate,
  formatLocalizedNumber,
} from '../utils/localeFormat';
import {
  localizeCommodity,
  localizeCrop,
  localizePlace,
  localizeVegetationHealth,
} from '../utils/marketLocale';
import { getInMemoryToken } from '../lib/authToken';

interface DashboardOverviewData {
  summary: {
    farmsCount: number;
    fieldsCount: number;
    devicesCount: number;
    assessmentsCount: number;
    satelliteObservationsCount: number;
    marketPricesCount: number;
    unreadAlertsCount: number;
    activeCyclesCount?: number;
  };
  cultivation?: {
    activeCyclesCount: number;
    fieldsUnderCultivation: number;
    harvestedCyclesCount: number;
    activeCycles: Array<{
      _id: string;
      crop: string;
      variety?: string;
      currentGrowthStage?: string | null;
      expectedHarvestDate?: string | null;
      status: string;
    }>;
    nextScheduledActivity: {
      _id: string;
      activityType: string;
      activityDate: string;
    } | null;
    recentCompletedActivities: Array<{
      _id: string;
      activityType: string;
      activityDate: string;
    }>;
  };
  farms: Array<{
    _id: string;
    name: string;
    location: string;
    region?: string;
    coordinates?: { latitude: number; longitude: number };
    fields: Array<{
      _id: string;
      name: string;
      fieldCode: string;
      areaHectares: number;
      cropType?: string;
      boundary?: { type: 'Polygon'; coordinates: number[][][] };
    }>;
  }>;
  devices: Array<{
    _id: string;
    deviceId: string;
    deviceType: string;
    status: string;
    fieldName: string | null;
    lastSeenAt?: string;
    telemetryStatus: string;
    latestReading: {
      soilMoisture: number | null;
      temperature: number | null;
      humidity: number | null;
      timestamp: string;
    } | null;
  }>;
  satellite: {
    count: number;
    latest: {
      _id: string;
      regionName: string;
      tileId?: string | null;
      cloudCoveragePercentage?: number | null;
      acquisitionDate: string;
      sampleCount?: number;
      validPixelPercentage?: number;
      sourceProvider?: string;
      vegetationHealth?: string;
      coordinates?: { latitude: number; longitude: number };
      ndvi: {
        mean: number;
        median: number;
        min: number;
        max: number;
        p10?: number;
        p90?: number;
        stdDev?: number;
      };
    } | null;
    observations: Array<{
      _id: string;
      acquisitionDate: string;
      ndvi: { mean: number; median: number };
    }>;
    qaDisclaimer: string;
  };
  disease: {
    count: number;
    recent: Array<{
      _id: string;
      status: 'ok' | 'inconclusive';
      predictedClass: string | null;
      confidence: number;
      modelVersion: string;
      fieldId?: string;
      createdAt: string;
    }>;
  };
  market: {
    available: boolean;
    count: number;
    scope?: 'district' | 'state' | 'national';
    regionLabel?: string | null;
    isStale: boolean;
    latestDate: string | null;
    prices: Array<{
      _id: string;
      crop: string;
      variety?: string;
      grade?: string;
      market: string;
      district?: string;
      state?: string;
      minPrice?: number;
      maxPrice?: number;
      modalPrice: number;
      unit?: string;
      date: string;
      source?: string;
      sourceProvider?: string;
    }>;
  };
  recentActivity: Array<{
    id: string;
    type: string;
    title: string;
    subtitle: string;
    timestamp: string;
    route: string;
  }>;
}

interface LiveWeatherData {
  provider: string;
  timezone: string;
  issueTime: string;
  current: {
    time: string;
    temperatureC: number;
    relativeHumidityPct: number;
    precipitationMm: number;
    windSpeedKmh: number;
  };
  dailyForecast: Array<{
    date: string;
    tempMaxC: number;
    tempMinC: number;
    precipitationMm: number;
    windSpeedMaxKmh: number;
  }>;
}

interface FinanceSummaryData {
  summary: {
    totalExpenses: number;
    actualRevenue: number;
    estimatedRevenue: number;
    netRecordedMargin: number;
    lowStockCount: number;
    currency: string;
  };
  expenses: Array<{ category?: string; amount?: number }>;
  revenues: Array<{ amount?: number }>;
  inventory: Array<{ name?: string; quantity?: number }>;
}

const CHART_COLORS = {
  brand: 'var(--af-chart-1)',
  sage: 'var(--af-emerald)',
  forest: 'var(--af-chart-5)',
  copper: 'var(--af-chart-2)',
  teal: 'var(--af-chart-4)',
  burgundy: 'var(--af-chart-3)',
};

const PIE_PALETTE = [
  'var(--af-chart-1)',
  'var(--af-chart-2)',
  'var(--af-chart-3)',
  'var(--af-chart-4)',
  'var(--af-chart-5)',
];

const tooltipStyle: React.CSSProperties = {
  backgroundColor: 'var(--af-tooltip-bg)',
  borderColor: 'var(--af-tooltip-border)',
  borderRadius: '0.75rem',
  color: 'var(--af-text)',
  fontSize: '12px',
  boxShadow: '0 10px 25px -10px rgba(0, 0, 0, 0.35)',
};

const prettyLabel = (s: string | null | undefined, fallback = 'Unknown') =>
  s
    ? s
        .replace(/_/g, ' ')
        .trim()
        .replace(/\b\w/g, (c) => c.toUpperCase())
    : fallback;

const shortDate = (iso: string) => iso.slice(5, 10);

const DASHBOARD_CACHE_TTL_MS = 60_000;
const dashboardOverviewCache = new Map<
  string,
  { at: number; overview: DashboardOverviewData | null; finance: FinanceSummaryData | null }
>();

const Dashboard: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { t, i18n } = useTranslation();
  const [selectedCtx, setSelectedCtx] = useState<SelectedFieldContext>({
    farm: null,
    field: null,
    coordinates: null,
  });
  const [overview, setOverview] = useState<DashboardOverviewData | null>(null);
  const [weather, setWeather] = useState<LiveWeatherData | null>(null);
  const [weatherError, setWeatherError] = useState<string | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [finance, setFinance] = useState<FinanceSummaryData | null>(null);
  const [financeError, setFinanceError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const authHeaders = () => {
    const token = getInMemoryToken();
    return token ? { Authorization: `Bearer ${token}` } : {};
  };

  const loadDashboard = useCallback(async (fieldId?: string) => {
    const cacheKey = `${user?.id || 'anon'}:${fieldId || 'all'}`;
    const cached = dashboardOverviewCache.get(cacheKey);
    if (cached && Date.now() - cached.at < DASHBOARD_CACHE_TTL_MS) {
      setOverview(cached.overview);
      setFinance(cached.finance);
      setLoading(false);
    } else {
      setLoading(true);
    }
    setError(null);
    setFinanceError(null);
    try {
      const qs = fieldId ? `?fieldId=${encodeURIComponent(fieldId)}` : '';
      const [overviewRes, financeRes] = await Promise.allSettled([
        retryOnGatewayBlip(() =>
          axios.get(`${API_URL}/dashboard/overview${qs}`, {
            headers: authHeaders(),
            timeout: 10000,
          })
        ),
        retryOnGatewayBlip(() =>
          axios.get(`${API_URL}/finance/summary`, {
            headers: authHeaders(),
            timeout: 8000,
          })
        ),
      ]);

      const nextOverview =
        overviewRes.status === 'fulfilled' ? overviewRes.value.data?.data || null : null;
      const nextFinance =
        financeRes.status === 'fulfilled' ? financeRes.value.data?.data || null : null;

      if (overviewRes.status === 'fulfilled') {
        setOverview(nextOverview);
      } else {
        const err = overviewRes.reason;
        setError(getFriendlyApiError(err, 'Failed to load dashboard overview.'));
      }

      if (financeRes.status === 'fulfilled') {
        setFinance(nextFinance);
      } else {
        setFinanceError('Finance summary unavailable.');
      }

      if (overviewRes.status === 'fulfilled' || financeRes.status === 'fulfilled') {
        dashboardOverviewCache.set(cacheKey, {
          at: Date.now(),
          overview: nextOverview ?? cached?.overview ?? null,
          finance: nextFinance ?? cached?.finance ?? null,
        });
      }
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    void loadDashboard(selectedCtx.field?._id);
  }, [loadDashboard, selectedCtx.field?._id]);

  // Resolve real coordinates from selected field, first outlined field, farm coordinates, or satellite record
  const activeCoords = useMemo(() => {
    if (selectedCtx.coordinates) return selectedCtx.coordinates;
    if (!overview) return null;
    for (const farm of overview.farms) {
      for (const field of farm.fields) {
        const c = computeBoundaryCentroid(field.boundary);
        if (c) return c;
      }
      if (farm.coordinates?.latitude && farm.coordinates?.longitude) {
        return farm.coordinates;
      }
    }
    if (overview.satellite.latest?.coordinates) {
      return overview.satellite.latest.coordinates;
    }
    return null;
  }, [selectedCtx.coordinates, overview]);

  useEffect(() => {
    if (!activeCoords) {
      setWeather(null);
      setWeatherError(null);
      return;
    }
    let active = true;
    const loadWeather = async () => {
      setWeatherLoading(true);
      setWeatherError(null);
      try {
        const res = await axios.get(`${API_URL}/environmental/weather/live`, {
          params: { lat: activeCoords.latitude, lon: activeCoords.longitude },
          headers: authHeaders(),
          timeout: 9000,
        });
        if (active && res.data?.success) {
          setWeather(res.data as LiveWeatherData);
        }
      } catch (err: unknown) {
        if (active) {
          setWeather(null);
          setWeatherError(
            axios.isAxiosError(err)
              ? err.response?.data?.message || 'Live forecast temporarily unavailable.'
              : 'Live forecast temporarily unavailable.'
          );
        }
      } finally {
        if (active) setWeatherLoading(false);
      }
    };
    void loadWeather();
    return () => {
      active = false;
    };
  }, [activeCoords]);

  const summary = overview?.summary;
  const totalHectares = useMemo(() => {
    if (!overview) return 0;
    let sum = 0;
    for (const farm of overview.farms) {
      for (const field of farm.fields) {
        sum += field.areaHectares || 0;
      }
    }
    return Number(sum.toFixed(2));
  }, [overview]);

  const latestSatDate = overview?.satellite.latest?.acquisitionDate
    ? overview.satellite.latest.acquisitionDate.slice(0, 10)
    : null;

  const forecastSummary = useMemo(() => {
    if (!weather?.dailyForecast?.length) return null;
    const totalRain = weather.dailyForecast.reduce((s, d) => s + (d.precipitationMm || 0), 0);
    const minTemp = Math.min(...weather.dailyForecast.map((d) => d.tempMinC));
    const maxTemp = Math.max(...weather.dailyForecast.map((d) => d.tempMaxC));
    const start = shortDate(weather.dailyForecast[0].date);
    const end = shortDate(weather.dailyForecast[weather.dailyForecast.length - 1].date);
    return {
      totalRain: Number(totalRain.toFixed(1)),
      minTemp: Number(minTemp.toFixed(1)),
      maxTemp: Number(maxTemp.toFixed(1)),
      period: `${start}–${end}`,
      days: weather.dailyForecast.length,
    };
  }, [weather]);

  const leadMarket = overview?.market.available ? overview.market.prices[0] || null : null;
  const leadMarketVisual = leadMarket ? getCommodityVisual(leadMarket.crop) : null;

  // Exactly 4 meaningful dark jewel-tone KPI cards (Real Authenticated Data Only)
  const kpis = [
    {
      id: 'kpi-footprint',
      title: t('dashboardPage.kpiFootprintTitle', 'Farm & Field Status'),
      value: summary
        ? `${formatLocalizedNumber(summary.farmsCount, i18n.language)} / ${formatLocalizedNumber(summary.fieldsCount, i18n.language)}`
        : '—',
      unit: t('dashboardPage.kpiFootprintUnit', 'farms / fields'),
      description:
        totalHectares > 0
          ? t('dashboardPage.kpiFootprintDesc', '{{area}} ha registered across your active estate.', {
              area: formatLocalizedNumber(totalHectares, i18n.language, {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              }),
            })
          : t('dashboardPage.kpiFootprintEmpty', 'No cultivated area registered yet.'),
      context: summary
        ? t('dashboardPage.kpiFootprintCtx', '{{count}} IoT node(s) · Manage footprint', {
            count: summary.devicesCount,
          })
        : t('dashboardPage.loadingFootprint', 'Loading farm footprint'),
      icon: Sprout,
      jewel: 'af-jewel-blue',
      route: '/farms',
    },
    {
      id: 'kpi-ndvi',
      title: t('dashboardPage.kpiNdviTitle', 'Crop Health (NDVI)'),
      value: overview?.satellite.latest
        ? overview.satellite.latest.ndvi.mean.toFixed(3)
        : '—',
      unit: t('dashboardPage.kpiNdviUnit', 'mean index'),
      description: overview?.satellite.latest
        ? t('dashboardPage.kpiNdviDesc', 'Vegetation status: {{health}}.', {
            health: localizeVegetationHealth(overview.satellite.latest.vegetationHealth, i18n.language),
          })
        : t('dashboardPage.kpiNdviEmpty', 'No satellite observation recorded yet.'),
      context: overview?.satellite.latest
        ? `${formatLocalizedDate(latestSatDate, i18n.language)} · ${t('dashboardPage.cloud', 'Cloud')} ${overview.satellite.latest.cloudCoveragePercentage ?? 'N/A'}%`
        : t('dashboardPage.openCropHealthCta', 'Open Crop Health to process'),
      icon: Satellite,
      jewel: 'af-jewel-forest',
      route: '/crop-health',
    },
    {
      id: 'kpi-weather',
      title: t('dashboardPage.kpiWeatherTitle', 'Weather Outlook'),
      value: forecastSummary
        ? `${formatLocalizedNumber(forecastSummary.totalRain, i18n.language)} mm`
        : weatherLoading
          ? '…'
          : '—',
      unit: forecastSummary
        ? t('dashboardPage.kpiWeatherUnit', '{{days}}-day rain', { days: forecastSummary.days })
        : t('dashboardPage.forecast', 'forecast'),
      description: forecastSummary
        ? t(
            'dashboardPage.kpiWeatherDesc',
            'Expected {{min}}°C–{{max}}°C range for irrigation planning.',
            { min: forecastSummary.minTemp, max: forecastSummary.maxTemp }
          )
        : t(
            'dashboardPage.kpiWeatherEmpty',
            'Add field location for live weather forecasts.'
          ),
      context: forecastSummary
        ? `${t('dashboardPage.liveForecast', 'Live Forecast')} · ${forecastSummary.period}`
        : t('dashboardPage.openIrrigationCta', 'Open Irrigation Intelligence'),
      icon: CloudRain,
      jewel: 'af-jewel-plum',
      route: '/irrigation',
    },
    {
      id: 'kpi-market',
      title: t('dashboardPage.kpiMarketTitle', 'Market Intelligence'),
      value: leadMarket
        ? formatLocalizedCurrency(leadMarket.modalPrice, i18n.language)
        : '—',
      unit: leadMarket ? t('dashboardPage.kpiMarketUnit', 'INR/qtl modal') : t('dashboardPage.mandi', 'mandi'),
      description: leadMarket
        ? `${localizeCommodity(leadMarket.crop, i18n.language)} · ${localizePlace(leadMarket.market, i18n.language)} (${localizePlace(leadMarket.district || leadMarket.state || 'India', i18n.language)})`
        : t('dashboardPage.kpiMarketEmpty', 'No verified mandi prices available right now.'),
      context: leadMarket
        ? `${overview?.market.isStale ? t('dashboardPage.historical', 'Historical') : t('dashboardPage.recent', 'Recent')} · ${formatLocalizedDate(overview?.market.latestDate, i18n.language)} · ${overview?.market.regionLabel ? localizePlace(overview.market.regionLabel, i18n.language) : t('dashboardPage.marketScopeNational', 'All India')}`
        : t('dashboardPage.viewMarketCta', 'View Market Intelligence'),
      icon: TrendingUp,
      jewel: 'af-jewel-burgundy',
      route: '/live-market',
    },
  ];

  // Satellite NDVI charts: multi-date trend OR single-observation real pixel distribution
  const hasMultiDateNdvi = (overview?.satellite.observations?.length || 0) >= 2;
  const ndviTrendData = useMemo(() => {
    if (!overview?.satellite.observations) return [];
    return [...overview.satellite.observations]
      .sort((a, b) => a.acquisitionDate.localeCompare(b.acquisitionDate))
      .map((o) => ({
        date: shortDate(o.acquisitionDate),
        mean: o.ndvi.mean,
        median: o.ndvi.median,
      }));
  }, [overview?.satellite.observations]);

  const ndviDistData = useMemo(() => {
    const ndvi = overview?.satellite.latest?.ndvi;
    if (!ndvi) return [];
    const points: Array<{ metric: string; value: number; fill: string }> = [
      { metric: t('dashboardPage.metricMin', 'Min'), value: ndvi.min, fill: CHART_COLORS.copper },
    ];
    if (ndvi.p10 !== undefined) points.push({ metric: 'P10', value: ndvi.p10, fill: '#8B9A8C' });
    points.push({ metric: t('dashboardPage.metricMedian', 'Median'), value: ndvi.median, fill: CHART_COLORS.teal });
    points.push({ metric: t('dashboardPage.metricMean', 'Mean'), value: ndvi.mean, fill: CHART_COLORS.brand });
    if (ndvi.p90 !== undefined) points.push({ metric: 'P90', value: ndvi.p90, fill: CHART_COLORS.sage });
    points.push({ metric: t('dashboardPage.metricMax', 'Max'), value: ndvi.max, fill: CHART_COLORS.forest });
    return points;
  }, [overview?.satellite.latest?.ndvi, t]);

  // Live weather forecast series
  const weatherChartData = useMemo(
    () =>
      weather?.dailyForecast.map((d) => ({
        date: shortDate(d.date),
        max: d.tempMaxC,
        min: d.tempMinC,
        rain: d.precipitationMm,
      })) || [],
    [weather]
  );

  // Market price comparison (Min / Modal / Max)
  const marketChartData = useMemo(
    () =>
      overview?.market.prices.map((p) => ({
        name: localizePlace(p.market.replace(/\s+RM$/i, '').replace(/\s+APMC$/i, ''), i18n.language).slice(0, 16),
        crop: localizeCommodity(p.crop, i18n.language),
        min: p.minPrice ?? p.modalPrice,
        modal: p.modalPrice,
        max: p.maxPrice ?? p.modalPrice,
      })) || [],
    [overview?.market.prices, i18n.language]
  );

  // Real crop area distribution across registered fields
  const cropAreaData = useMemo(() => {
    if (!overview) return [];
    const map = new Map<string, number>();
    for (const farm of overview.farms) {
      for (const field of farm.fields) {
        const crop = field.cropType?.trim()
          ? localizeCrop(field.cropType.trim(), i18n.language)
          : t('dashboardPage.unassigned', 'Unassigned');
        map.set(crop, Number(((map.get(crop) || 0) + (field.areaHectares || 0)).toFixed(2)));
      }
    }
    return Array.from(map.entries()).map(([name, hectares]) => ({ name, hectares }));
  }, [overview, i18n.language, t]);

  // Expense category breakdown (only when real records exist)
  const expenseChartData = useMemo(() => {
    if (!finance?.expenses?.length) return [];
    const map = new Map<string, number>();
    for (const e of finance.expenses) {
      const cat = prettyLabel(e.category, 'Other');
      map.set(cat, (map.get(cat) || 0) + Number(e.amount || 0));
    }
    return Array.from(map.entries()).map(([category, amount]) => ({ category, amount }));
  }, [finance]);

  return (
    <div className="af-dash space-y-4">
      <SEO title="Dashboard — AgriFlux" description="Analytical agricultural intelligence center." />

      {/* Top Context Strip */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <h1 className="page-header leading-tight">
            {user?.name
              ? t('dashboardPage.welcomeNamed', 'Welcome back, {{name}}', { name: user.name })
              : t('dashboardPage.welcome', 'Welcome back')}
          </h1>
          <p className="text-sm font-normal text-[var(--af-text-secondary)] mt-1">
            {t(
              'dashboardPage.subtitle',
              'Real-data intelligence for your farms, satellite NDVI, live weather, and markets.'
            )}
          </p>
        </div>
        <div className="flex flex-nowrap items-center gap-2 w-full sm:w-auto">
          <FieldSelector onChange={setSelectedCtx} className="flex-1 min-w-0" />
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadDashboard(selectedCtx.field?._id)}
            title={t('common.refresh', 'Refresh data')}
            aria-label={t('common.refresh', 'Refresh data')}
            className="af-btn-ghost h-9 w-9 rounded-full flex items-center justify-center shrink-0 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="px-3.5 py-2.5 rounded-xl border text-xs font-semibold"
          style={{
            backgroundColor: 'var(--af-burgundy-soft)',
            borderColor: 'var(--af-burgundy-highlight)',
            color: 'var(--af-text)',
          }}
        >
          {error}
        </div>
      )}

      {/* Exactly 4 Featured Dark Jewel-Tone KPI Cards (Real Authenticated Data Only) */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-2.5 sm:gap-3.5">
        {kpis.map((k) => {
          const Icon = k.icon;
          return (
            <button
              key={k.id}
              id={k.id}
              type="button"
              onClick={() => navigate(k.route)}
              className={`${k.jewel} p-3 sm:px-4 sm:py-4 text-left flex flex-col justify-between gap-1.5 sm:gap-2.5 group min-w-0`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-8 h-8 rounded-xl bg-white/10 border border-[#e9c66e]/30 flex items-center justify-center shrink-0 text-[#e9c66e]">
                    <Icon size={16} />
                  </span>
                  <span className="af-jewel-title text-[11px] sm:text-xs leading-tight line-clamp-2">{k.title}</span>
                </div>
                <ArrowRight
                  size={14}
                  className="text-[#e9c66e]/80 group-hover:translate-x-0.5 transition-transform shrink-0 mt-1"
                />
              </div>

              <div className="flex items-baseline gap-2">
                <span className="af-jewel-value af-mono text-xl sm:text-[26px] leading-none truncate">{k.value}</span>
                <span className="text-[11px] font-medium text-[#cdd3df]">{k.unit}</span>
              </div>

              <p className="af-jewel-desc text-[11.5px] leading-snug line-clamp-2">
                {k.description}
              </p>

              <p className="af-jewel-meta af-mono text-[10px] pt-2 border-t truncate hidden sm:block">
                {k.context}
              </p>
            </button>
          );
        })}
      </div>

      {loading && !overview ? (
        <div className="af-panel py-12 text-center text-xs text-[var(--af-text-muted)]">
          {t('dashboardPage.loadingDashboard', 'Loading your agricultural dashboard…')}
        </div>
      ) : (
        <div className="space-y-3 sm:space-y-4">
          {/* Row 1: Satellite NDVI Analytics (7) + Live Weather Forecast (5) */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 sm:gap-4 items-stretch">
            {/* Satellite / NDVI Intelligence — Image-Led Visualization */}
            <section className="xl:col-span-7 af-panel p-3 sm:p-4 flex flex-col gap-2 sm:gap-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="section-header text-base text-[var(--af-heading-primary)] flex items-center gap-2">
                    <Satellite size={16} style={{ color: 'var(--af-teal)' }} />
                    <span>{t('dashboardPage.satTitle', 'Satellite Intelligence (NDVI)')}</span>
                  </h2>
                  <p className="text-[11px] text-[var(--af-text-muted)] mt-0.5">
                    {overview?.satellite.latest
                      ? `${localizePlace(overview.satellite.latest.regionName, i18n.language)} · ${formatLocalizedDate(latestSatDate, i18n.language)} · ${t('dashboardPage.satSourceClean', 'Satellite Imagery')}`
                      : t('dashboardPage.satSubtitle', 'Satellite crop vigor & vegetation index readings')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('/crop-health')}
                  className="text-xs font-semibold af-link hover:underline flex items-center gap-1"
                >
                  {t('dashboardPage.openCropHealth', 'Open Crop Health')} <ArrowRight size={12} />
                </button>
              </div>

              {/* Honest Image-Led Field Header Banner */}
              <div className="relative h-24 sm:h-36 rounded-2xl overflow-hidden border border-[var(--af-border)]">
                <img
                  src="/images/knowledge/climate_satellite.webp"
                  alt="Aerial agricultural fields"
                  width={640}
                  height={360}
                  fetchPriority="high"
                  decoding="async"
                  className="w-full h-full object-cover object-center"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#171d2b]/90 via-[#171d2b]/45 to-[#171d2b]/20" />
                <span className="absolute top-2.5 left-3 px-2.5 py-0.5 rounded-full text-[10px] font-medium bg-[#171d2b]/80 text-[#f6f1e8] border border-white/15 backdrop-blur-sm">
                  {t(
                    'dashboardPage.illustrativeView',
                    'Illustrative field view — not live satellite imagery'
                  )}
                </span>
                <div className="absolute bottom-3 left-3 right-3 flex flex-wrap items-end justify-between gap-2 text-[#f6f1e8]">
                  <div className="min-w-0">
                    <p className="af-display text-sm font-bold text-[#e9c66e] truncate">
                      {overview?.satellite.latest?.regionName
                        ? localizePlace(overview.satellite.latest.regionName, i18n.language)
                        : selectedCtx.field?.name ||
                          t('dashboardPage.noFieldSelected', 'Awaiting satellite reading')}
                    </p>
                    <p className="text-[11px] text-[#cdd3df] af-mono">
                      {overview?.satellite.latest
                        ? `${overview.satellite.latest.tileId || 'N/A'} · ${formatLocalizedDate(latestSatDate, i18n.language)} · ${t('dashboardPage.cloud', 'Cloud')} ${overview.satellite.latest.cloudCoveragePercentage ?? 'N/A'}%`
                        : t('dashboardPage.noSatDataShort', 'Outline a field boundary to check imagery')}
                    </p>
                  </div>
                  {overview?.satellite.latest && (
                    <div className="text-right shrink-0">
                      <p className="text-[10px] uppercase tracking-wider text-[#cdd3df]">
                        {t('dashboardPage.meanNdvi', 'Mean NDVI')}
                      </p>
                      <p className="af-mono text-2xl font-bold leading-none text-[#79c9b8]">
                        {overview.satellite.latest.ndvi.mean.toFixed(3)}
                      </p>
                    </div>
                  )}
                </div>
              </div>

              {!overview?.satellite.latest ? (
                <div className="af-tile p-3 sm:p-5 text-center space-y-1">
                  <p className="text-xs font-semibold text-[var(--af-text)]">
                    {t('dashboardPage.noSatTitle', 'No satellite observations yet')}
                  </p>
                  <p className="text-[11px] text-[var(--af-text-secondary)]">
                    {t(
                      'dashboardPage.noSatDesc',
                      'Outline your field boundary in My Farms to view satellite crop health readings.'
                    )}
                  </p>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div className="af-tile px-3 py-2">
                      <p className="text-[10px] uppercase tracking-wider text-[var(--af-text-muted)]">
                        {t('dashboardPage.meanNdvi', 'Mean NDVI')}
                      </p>
                      <p className="af-display text-lg font-semibold text-[var(--af-primary)]">
                        {overview.satellite.latest.ndvi.mean}
                      </p>
                    </div>
                    <div className="af-tile px-3 py-2">
                      <p className="text-[10px] uppercase tracking-wider text-[var(--af-text-muted)]">
                        {t('dashboardPage.medianNdvi', 'Median NDVI')}
                      </p>
                      <p className="af-display text-lg font-semibold text-[var(--af-text)]">
                        {overview.satellite.latest.ndvi.median}
                      </p>
                    </div>
                    <div className="af-tile px-3 py-2">
                      <p className="text-[10px] uppercase tracking-wider text-[var(--af-text-muted)]">
                        {t('dashboardPage.tileCloud', 'Tile / Cloud')}
                      </p>
                      <p className="text-xs font-semibold text-[var(--af-text)] mt-1">
                        {overview.satellite.latest.tileId || 'N/A'} ·{' '}
                        {overview.satellite.latest.cloudCoveragePercentage ?? 'N/A'}%
                      </p>
                    </div>
                    <div className="af-tile px-3 py-2">
                      <p className="text-[10px] uppercase tracking-wider text-[var(--af-text-muted)]">
                        {t('dashboardPage.validPixels', 'Valid Samples')}
                      </p>
                      <p className="text-xs font-semibold text-[var(--af-text)] mt-1">
                        {overview.satellite.latest.sampleCount ?? 'N/A'} (
                        {overview.satellite.latest.validPixelPercentage ?? 'N/A'}%)
                      </p>
                    </div>
                  </div>

                  <div className="h-52 w-full" role="img" aria-label={t('dashboardPage.satTitle', 'Satellite NDVI chart')}>
                    <ResponsiveContainer width="100%" height="100%">
                      {hasMultiDateNdvi ? (
                        <AreaChart
                          data={ndviTrendData}
                          margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
                        >
                          <CartesianGrid
                            strokeDasharray="3 3"
                            vertical={false}
                            stroke="var(--af-chart-grid)"
                          />
                          <XAxis
                            dataKey="date"
                            tick={{ fontSize: 11, fill: 'var(--af-chart-axis)' }}
                            axisLine={false}
                            tickLine={false}
                          />
                          <YAxis
                            domain={[-0.1, 1]}
                            tick={{ fontSize: 11, fill: 'var(--af-chart-axis)' }}
                            axisLine={false}
                            tickLine={false}
                          />
                          <Tooltip contentStyle={tooltipStyle} />
                          <Legend wrapperStyle={{ fontSize: '11px' }} />
                          <Area
                            type="monotone"
                            dataKey="mean"
                            name={t('dashboardPage.meanNdvi', 'Mean NDVI')}
                            stroke={CHART_COLORS.brand}
                            fill={CHART_COLORS.brand}
                            fillOpacity={0.22}
                            strokeWidth={2}
                          />
                          <Area
                            type="monotone"
                            dataKey="median"
                            name={t('dashboardPage.medianNdvi', 'Median NDVI')}
                            stroke={CHART_COLORS.teal}
                            fill={CHART_COLORS.teal}
                            fillOpacity={0.1}
                            strokeWidth={2}
                          />
                        </AreaChart>
                      ) : (
                        <BarChart
                          data={ndviDistData}
                          accessibilityLayer={false}
                          margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
                        >
                          <CartesianGrid
                            strokeDasharray="3 3"
                            vertical={false}
                            stroke="var(--af-chart-grid)"
                          />
                          <XAxis
                            dataKey="metric"
                            tick={{ fontSize: 11, fill: 'var(--af-chart-axis)' }}
                            axisLine={false}
                            tickLine={false}
                          />
                          <YAxis
                            domain={[-0.1, 0.7]}
                            tick={{ fontSize: 11, fill: 'var(--af-chart-axis)' }}
                            axisLine={false}
                            tickLine={false}
                          />
                          <Tooltip
                            contentStyle={tooltipStyle}
                            formatter={(val: unknown) => [Number(val).toFixed(3), 'NDVI']}
                          />
                          <Bar dataKey="value" radius={[6, 6, 0, 0]} maxBarSize={42}>
                            {ndviDistData.map((entry) => (
                              <Cell key={entry.metric} fill={entry.fill} />
                            ))}
                          </Bar>
                        </BarChart>
                      )}
                    </ResponsiveContainer>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--af-text-muted)]">
                    <span>
                      {t('dashboardPage.classification', 'Classification')}:{' '}
                      <strong className="text-[var(--af-text-secondary)]">
                        {localizeVegetationHealth(overview.satellite.latest.vegetationHealth, i18n.language)}
                      </strong>
                      {overview.satellite.latest.ndvi.stdDev !== undefined
                        ? ` · ${t('dashboardPage.stdDev', 'Spread')} ${overview.satellite.latest.ndvi.stdDev}`
                        : ''}
                    </span>
                    {!hasMultiDateNdvi && (
                      <span>
                        {t('dashboardPage.singleAcquisition', 'Single capture ({{date}}) — field range shown', {
                          date: formatLocalizedDate(latestSatDate, i18n.language),
                        })}
                      </span>
                    )}
                  </div>

                  <p
                    className="px-3 py-2 rounded-xl border text-[11px] text-[var(--af-text-secondary)]"
                    style={{
                      backgroundColor: 'var(--af-gold-soft)',
                      borderColor: 'var(--af-border-strong)',
                    }}
                  >
                    {t(
                      'dashboardPage.satDisclaimer',
                      'Please verify your field boundaries before making farm decisions.'
                    )}
                  </p>
                </>
              )}
            </section>

            {/* Live Weather Forecast */}
            <section className="xl:col-span-5 af-panel p-4 flex flex-col gap-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="section-header text-base text-[var(--af-heading-primary)] flex items-center gap-2">
                    <CloudRain size={16} style={{ color: 'var(--af-gold)' }} />
                    <span>{t('dashboardPage.weatherTitle', 'Weather & 7-Day Forecast')}</span>
                  </h2>
                  <p className="text-[11px] text-[var(--af-text-muted)] mt-0.5">
                    {activeCoords
                      ? `${t('dashboardPage.weatherSourceClean', '7-Day Local Forecast')} · ${activeCoords.latitude.toFixed(3)}, ${activeCoords.longitude.toFixed(3)}`
                      : t('dashboardPage.weatherNoCoords', 'Add a farm location or field boundary to view local weather.')}
                  </p>
                </div>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--af-sage-soft)] text-[var(--af-text)] shrink-0">
                  {t('dashboardPage.liveForecast', 'Live Forecast')}
                </span>
              </div>

              {weatherLoading ? (
                <div className="af-tile flex-1 flex items-center justify-center p-6 text-xs text-[var(--af-text-muted)]">
                  {t('dashboardPage.weatherLoading', 'Loading local forecast…')}
                </div>
              ) : weatherError || !weather ? (
                <div className="af-tile flex-1 flex items-center justify-center p-6 text-center text-xs text-[var(--af-text-secondary)]">
                  {weatherError ||
                    t('dashboardPage.weatherNoCoords', 'Add a farm location or field boundary to view local weather.')}
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div className="af-tile px-2.5 py-2">
                      <p className="text-[10px] text-[var(--af-text-muted)]">
                        {t('dashboardPage.weatherCurrent', 'Current')}
                      </p>
                      <p className="af-display text-base font-semibold text-[var(--af-text)]">
                        {weather.current.temperatureC}°C
                      </p>
                    </div>
                    <div className="af-tile px-2.5 py-2">
                      <p className="text-[10px] text-[var(--af-text-muted)] flex items-center gap-1">
                        <Droplets size={10} /> {t('dashboardPage.weatherHumidity', 'Humidity')}
                      </p>
                      <p className="af-display text-base font-semibold text-[var(--af-text)]">
                        {weather.current.relativeHumidityPct}%
                      </p>
                    </div>
                    <div className="af-tile px-2.5 py-2">
                      <p className="text-[10px] text-[var(--af-text-muted)]">
                        {t('dashboardPage.weatherPrecip', 'Precip')}
                      </p>
                      <p className="af-display text-base font-semibold text-[var(--af-text)]">
                        {weather.current.precipitationMm} mm
                      </p>
                    </div>
                    <div className="af-tile px-2.5 py-2">
                      <p className="text-[10px] text-[var(--af-text-muted)] flex items-center gap-1">
                        <Wind size={10} /> {t('dashboardPage.weatherWind', 'Wind')}
                      </p>
                      <p className="af-display text-base font-semibold text-[var(--af-text)]">
                        {weather.current.windSpeedKmh}
                      </p>
                    </div>
                  </div>

                  <div className="h-52 w-full" role="img" aria-label={t('dashboardPage.weatherTitle', 'Weather & 7-Day Forecast')}>
                    <ResponsiveContainer width="100%" height="100%">
                      <ComposedChart
                        data={weatherChartData}
                        accessibilityLayer={false}
                        margin={{ top: 8, right: 4, left: -18, bottom: 0 }}
                      >
                        <CartesianGrid
                          strokeDasharray="3 3"
                          vertical={false}
                          stroke="var(--af-chart-grid)"
                        />
                        <XAxis
                          dataKey="date"
                          tick={{ fontSize: 11, fill: 'var(--af-chart-axis)' }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <YAxis
                          yAxisId="temp"
                          tick={{ fontSize: 11, fill: 'var(--af-chart-axis)' }}
                          axisLine={false}
                          tickLine={false}
                          unit="°"
                        />
                        <YAxis
                          yAxisId="rain"
                          orientation="right"
                          tick={{ fontSize: 10, fill: 'var(--af-chart-axis)' }}
                          axisLine={false}
                          tickLine={false}
                          unit="mm"
                          width={34}
                        />
                        <Tooltip contentStyle={tooltipStyle} />
                        <Legend wrapperStyle={{ fontSize: '11px' }} />
                        <Bar
                          yAxisId="rain"
                          dataKey="rain"
                          name={t('dashboardPage.chartRainMm', 'Rain (mm)')}
                          fill={CHART_COLORS.teal}
                          fillOpacity={0.6}
                          radius={[4, 4, 0, 0]}
                          maxBarSize={18}
                        />
                        <Line
                          yAxisId="temp"
                          type="monotone"
                          dataKey="max"
                          name={t('dashboardPage.chartMaxTemp', 'Max °C')}
                          stroke={CHART_COLORS.copper}
                          strokeWidth={2}
                          dot={{ r: 2.5 }}
                        />
                        <Line
                          yAxisId="temp"
                          type="monotone"
                          dataKey="min"
                          name={t('dashboardPage.chartMinTemp', 'Min °C')}
                          stroke={CHART_COLORS.brand}
                          strokeWidth={2}
                          dot={{ r: 2.5 }}
                        />
                      </ComposedChart>
                    </ResponsiveContainer>
                  </div>

                  <p className="text-[10px] text-[var(--af-text-muted)]">
                    {t('dashboardPage.weatherFootnote', 'Timezone: {{tz}} · Wind in km/h · Live forecast data.', {
                      tz: weather.timezone,
                    })}
                  </p>
                </>
              )}
            </section>
          </div>

          {/* Row 2: Market Intelligence (7) + Stacked Farm Overview & Smart Alerts (5) */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
            {/* Market Intelligence — Featured Commodity Spotlight + Mandi Comparison */}
            <section className="xl:col-span-7 af-panel p-4 flex flex-col gap-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="section-header text-base text-[var(--af-heading-primary)] flex items-center gap-2">
                    <TrendingUp size={16} style={{ color: 'var(--af-heading-secondary)' }} />
                    <span>{t('dashboardPage.marketTitle', 'Market Intelligence (Mandi Range)')}</span>
                  </h2>
                  <p className="text-[11px] text-[var(--af-text-muted)] mt-0.5">
                    {overview?.market.available
                      ? `${overview.market.regionLabel ? localizePlace(overview.market.regionLabel, i18n.language) : t('dashboardPage.marketScopeNational', 'All India')} · ${formatLocalizedDate(overview.market.latestDate, i18n.language)} · ${t('dashboardPage.unitQuintal', 'INR/quintal')}`
                      : t('dashboardPage.marketSubtitle', 'Verified market price records')}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {overview?.market.available && (
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-semibold ${
                        overview.market.isStale ? 'af-badge-burgundy' : 'af-badge-gold'
                      }`}
                    >
                      {overview.market.isStale
                        ? t('dashboardPage.historical', 'Historical')
                        : t('dashboardPage.recent', 'Recent')}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => navigate('/live-market')}
                    className="text-xs font-semibold af-link hover:underline flex items-center gap-1"
                  >
                    {t('dashboardPage.openLiveMarket', 'Open Live Market')} <ArrowRight size={12} />
                  </button>
                </div>
              </div>

              {leadMarket && leadMarketVisual && (
                <div className="af-tile p-2.5 sm:p-3 flex flex-row items-center gap-2.5 sm:gap-3">
                  <div className="relative h-14 w-16 sm:h-20 sm:w-32 rounded-xl overflow-hidden shrink-0 border border-[var(--af-border)]">
                    <img
                      src={leadMarketVisual.image}
                      alt={leadMarketVisual.alt}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="flex-1 min-w-0 space-y-0.5">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--af-text-muted)]">
                      {t(`liveMarketPage.cat.${leadMarketVisual.categoryKey}`, leadMarketVisual.category)} · {t('dashboardPage.marketSourceClean', 'Official Mandi Prices')}
                    </p>
                    <p className="af-display text-sm font-bold text-[var(--af-text)] truncate">
                      {localizeCommodity(leadMarket.crop, i18n.language)}
                      {leadMarket.variety && leadMarket.variety !== 'Other'
                        ? ` (${localizeCommodity(leadMarket.variety, i18n.language)})`
                        : ''}
                    </p>
                    <p className="text-[11px] text-[var(--af-text-secondary)] truncate">
                      {localizePlace(leadMarket.market, i18n.language)} ·{' '}
                      {localizePlace(leadMarket.district || leadMarket.state, i18n.language)} ·{' '}
                      <span className="af-mono">
                        {formatLocalizedDate(leadMarket.date, i18n.language)}
                      </span>
                    </p>
                  </div>
                  <div className="sm:text-right shrink-0">
                    <p className="text-[10px] uppercase tracking-wider text-[var(--af-text-muted)]">
                      {t('dashboardPage.modalPrice', 'Modal Price')}
                    </p>
                    <p
                      className="af-mono text-xl font-bold leading-tight"
                      style={{ color: 'var(--af-heading-primary)' }}
                    >
                      {formatLocalizedCurrency(leadMarket.modalPrice, i18n.language)}
                    </p>
                    <p className="text-[10px] text-[var(--af-text-muted)]">
                      {t('dashboardPage.unitQuintal', 'INR/quintal')}
                    </p>
                  </div>
                </div>
              )}

              {!overview?.market.available || marketChartData.length === 0 ? (
                <div className="af-tile p-6 text-center text-xs text-[var(--af-text-secondary)]">
                  {t('dashboardPage.noMarketRows', 'No verified mandi prices available yet.')}
                </div>
              ) : (
                <>
                  <div className="h-36 sm:h-52 w-full" role="img" aria-label={t('dashboardPage.marketTitle', 'Market price comparison chart')}>
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={marketChartData}
                        accessibilityLayer={false}
                        margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
                      >
                        <CartesianGrid
                          strokeDasharray="3 3"
                          vertical={false}
                          stroke="var(--af-chart-grid)"
                        />
                        <XAxis
                          dataKey="name"
                          tick={{ fontSize: 10, fill: 'var(--af-chart-axis)' }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <YAxis
                          tick={{ fontSize: 10, fill: 'var(--af-chart-axis)' }}
                          axisLine={false}
                          tickLine={false}
                          width={44}
                        />
                        <Tooltip
                          contentStyle={tooltipStyle}
                          formatter={(val: unknown) => [formatLocalizedCurrency(Number(val), i18n.language), '']}
                        />
                        <Legend wrapperStyle={{ fontSize: '11px' }} />
                        <Bar
                          dataKey="min"
                          name={t('dashboardPage.chartMinPrice', 'Min ₹/qtl')}
                          fill={CHART_COLORS.teal}
                          radius={[4, 4, 0, 0]}
                          maxBarSize={16}
                        />
                        <Bar
                          dataKey="modal"
                          name={t('dashboardPage.chartModalPrice', 'Modal ₹/qtl')}
                          fill={CHART_COLORS.brand}
                          radius={[4, 4, 0, 0]}
                          maxBarSize={16}
                        />
                        <Bar
                          dataKey="max"
                          name={t('dashboardPage.chartMaxPrice', 'Max ₹/qtl')}
                          fill={CHART_COLORS.copper}
                          radius={[4, 4, 0, 0]}
                          maxBarSize={16}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>

                  <div className="hidden sm:block overflow-x-auto af-scrollbar">
                    <table className="w-full text-left text-xs min-w-[440px]">
                      <thead>
                        <tr className="border-b border-[var(--af-border)] text-[10px] uppercase tracking-wider text-[var(--af-text-muted)]">
                          <th className="py-1.5 pr-2 font-semibold">{t('dashboardPage.colCropVariety', 'Crop / Variety')}</th>
                          <th className="py-1.5 pr-2 font-semibold">{t('dashboardPage.colMarket', 'Market')}</th>
                          <th className="py-1.5 pr-2 font-semibold">{t('dashboardPage.colDistrict', 'District')}</th>
                          <th className="py-1.5 text-right font-semibold">{t('dashboardPage.modalPrice', 'Modal Price')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--af-border)]">
                        {overview.market.prices.slice(0, 4).map((p) => (
                          <tr key={p._id} className="text-[var(--af-text-secondary)]">
                            <td className="py-2 pr-2 font-medium text-[var(--af-text)]">
                              {localizeCommodity(p.crop, i18n.language)}
                              {p.variety && p.variety !== 'Other'
                                ? ` (${localizeCommodity(p.variety, i18n.language)})`
                                : ''}
                            </td>
                            <td className="py-2 pr-2">{localizePlace(p.market, i18n.language)}</td>
                            <td className="py-2 pr-2">{localizePlace(p.district || p.state || '—', i18n.language)}</td>
                            <td className="py-2 text-right font-semibold text-[var(--af-text)]">
                              {formatLocalizedCurrency(p.modalPrice, i18n.language)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </section>

            {/* Right Column: Compact Farms & Fields Overview + Smart Alerts directly underneath */}
            <div className="xl:col-span-5 flex flex-col gap-3">
              <section className="af-panel-warm p-3.5 flex flex-col gap-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="section-header text-base text-[var(--af-heading-primary)] flex items-center gap-2">
                      <Sprout size={16} style={{ color: 'var(--af-emerald)' }} />
                      <span>{t('dashboardPage.farmsTitle', 'Farms & Fields Overview')}</span>
                    </h2>
                    <p className="text-[11px] text-[var(--af-text-secondary)] mt-0.5">
                      {totalHectares > 0
                        ? t('dashboardPage.farmsSummaryDesc', '{{area}} ha registered across {{count}} farm(s)', {
                            area: formatLocalizedNumber(totalHectares, i18n.language, {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2,
                            }),
                            count: overview?.farms.length || 0,
                          })
                        : t('dashboardPage.farmsEmptyDesc', 'Register farms and field boundaries to track crops')}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate('/farms')}
                    className="text-xs font-semibold af-link hover:underline flex items-center gap-1 shrink-0"
                  >
                    {t('dashboardPage.manage', 'Manage')} <ArrowRight size={12} />
                  </button>
                </div>

                {!overview || overview.farms.length === 0 ? (
                  <div className="af-tile-sub p-3.5 text-center space-y-2">
                    <p className="text-xs font-semibold text-[var(--af-text)]">
                      {t('dashboardPage.noFarmsYet', 'No farms registered yet')}
                    </p>
                    <p className="text-[11px] text-[var(--af-text-secondary)]">
                      {t('dashboardPage.farmsEmptyDesc', 'Register farms and field boundaries to track crops')}
                    </p>
                    <button
                      type="button"
                      onClick={() => navigate('/farms')}
                      className="af-btn-primary px-4 py-1.5 text-xs font-semibold rounded-xl"
                    >
                      {t('fieldSelector.addCta', 'Add Farm & Field')}
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {overview.farms.map((farm) => (
                      <div key={farm._id} className="af-tile-sub p-2.5 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-[var(--af-text)] truncate leading-tight">
                              {farm.name}
                            </p>
                            <p className="text-[11px] text-[var(--af-text-secondary)] truncate">
                              {[farm.location, farm.region]
                                .filter(Boolean)
                                .map((seg) => localizePlace(seg, i18n.language))
                                .join(', ')}
                            </p>
                          </div>
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[var(--af-surface-warm)] text-[var(--af-text-secondary)] shrink-0">
                            {t('dashboardPage.fieldCount', '{{count}} field(s)', { count: farm.fields.length })}
                          </span>
                        </div>
                        {farm.fields.length > 0 && (
                          <div className="space-y-1">
                            {farm.fields.map((field) => (
                              <div
                                key={field._id}
                                className="px-2.5 py-1.5 rounded-lg bg-[var(--af-surface-warm)] flex items-center justify-between gap-2 text-xs"
                              >
                                <div className="min-w-0">
                                  <p className="font-semibold text-[var(--af-text)] truncate leading-tight">
                                    {field.name}{' '}
                                    <span className="text-[10px] font-normal text-[var(--af-text-muted)]">
                                      ({field.fieldCode})
                                    </span>
                                  </p>
                                  <p className="text-[10.5px] text-[var(--af-text-secondary)]">
                                    {field.cropType
                                      ? localizeCrop(field.cropType, i18n.language)
                                      : t('dashboardPage.cropNotSet', 'Crop not set')}{' '}
                                    · {field.areaHectares} {t('fieldSelector.ha', 'ha')}
                                    {latestSatDate ? ` · ${formatLocalizedDate(latestSatDate, i18n.language)}` : ''}
                                  </p>
                                </div>
                                <span
                                  className={`text-[10px] font-semibold px-2 py-0.5 rounded-full shrink-0 ${
                                    field.boundary?.type === 'Polygon'
                                      ? 'bg-[var(--af-sage-soft)] text-[var(--af-text)]'
                                      : 'bg-[var(--af-surface)] text-[var(--af-text-muted)]'
                                  }`}
                                >
                                  {field.boundary?.type === 'Polygon'
                                    ? t('dashboardPage.outlined', 'Outlined')
                                    : t('dashboardPage.noOutline', 'No outline')}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}

                    {cropAreaData.length >= 2 ? (
                      <div className="h-28 w-full flex items-center gap-3 pt-1.5 border-t border-[var(--af-border)]">
                        <div className="h-full w-28 shrink-0" aria-hidden="true">
                          <ResponsiveContainer width="100%" height="100%">
                            <PieChart accessibilityLayer={false} tabIndex={-1}>
                              <Pie
                                rootTabIndex={-1}
                                data={cropAreaData}
                                dataKey="hectares"
                                nameKey="name"
                                innerRadius={26}
                                outerRadius={42}
                                paddingAngle={3}
                              >
                                {cropAreaData.map((entry, idx) => (
                                  <Cell
                                    key={entry.name}
                                    fill={PIE_PALETTE[idx % PIE_PALETTE.length]}
                                  />
                                ))}
                              </Pie>
                              <Tooltip
                                contentStyle={tooltipStyle}
                                formatter={(val: unknown) => [`${val} ${t('fieldSelector.ha', 'ha')}`, '']}
                              />
                            </PieChart>
                          </ResponsiveContainer>
                        </div>
                        <div className="space-y-1 text-xs min-w-0">
                          {cropAreaData.map((c, idx) => (
                            <div key={c.name} className="flex items-center gap-2">
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: PIE_PALETTE[idx % PIE_PALETTE.length] }}
                              />
                              <span className="truncate text-[var(--af-text)] font-medium">
                                {c.name}
                              </span>
                              <span className="text-[var(--af-text-muted)] shrink-0">
                                {c.hectares} {t('fieldSelector.ha', 'ha')}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : cropAreaData.length === 1 ? (
                      <div className="pt-1.5 border-t border-[var(--af-border)] flex items-center justify-between text-[11px]">
                        <span className="text-[var(--af-text-secondary)]">
                          {t('dashboardPage.activeCrop', 'Active crop')}:{' '}
                          <strong className="text-[var(--af-text)]">{cropAreaData[0].name}</strong>
                        </span>
                        <span className="text-[var(--af-text-muted)]">
                          {cropAreaData[0].hectares} {t('fieldSelector.ha', 'ha')}
                        </span>
                      </div>
                    ) : null}
                  </div>
                )}
              </section>

              {/* Smart Alerts moved directly below Farm & Field Overview */}
              <SmartAlerts compact />
            </div>
          </div>

          {/* Row 3: Three Equal Balanced Cards on One Horizontal Desktop Line */}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 items-stretch">
            {/* 1. Operational Expenses */}
            <section className="af-panel p-4 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="section-header text-sm text-[var(--af-heading-primary)] flex items-center gap-2">
                  <Wallet size={15} style={{ color: 'var(--af-gold)' }} />
                  <span>{t('dashboardPage.opsExpensesTitle', 'Operations & Expenses')}</span>
                </h2>
                <button
                  type="button"
                  onClick={() => navigate('/finance')}
                  className="text-[11px] font-semibold af-link hover:underline"
                >
                  {t('dashboardPage.openFinance', 'Open Finance')}
                </button>
              </div>

              {financeError ? (
                <p className="text-xs text-[var(--af-text-muted)]">{financeError}</p>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <div className="af-tile px-3 py-2">
                    <p className="text-[10px] text-[var(--af-text-muted)]">{t('dashboardPage.expenses', 'Expenses')}</p>
                    <p className="af-display text-base font-semibold text-[var(--af-text)]">
                      {formatLocalizedCurrency(finance?.summary.totalExpenses || 0, i18n.language)}
                    </p>
                  </div>
                  <div className="af-tile px-3 py-2">
                    <p className="text-[10px] text-[var(--af-text-muted)]">{t('dashboardPage.revenue', 'Revenue')}</p>
                    <p className="af-display text-base font-semibold text-[var(--af-text)]">
                      {formatLocalizedCurrency(finance?.summary.actualRevenue || 0, i18n.language)}
                    </p>
                  </div>
                </div>
              )}

              {expenseChartData.length > 0 ? (
                <div className="h-32 w-full" role="img" aria-label="Expense categories chart">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={expenseChartData} accessibilityLayer={false} margin={{ top: 4, right: 4, left: -16, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--af-chart-grid)" />
                      <XAxis dataKey="category" tick={{ fontSize: 10, fill: 'var(--af-chart-axis)' }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fontSize: 10, fill: 'var(--af-chart-axis)' }} axisLine={false} tickLine={false} />
                      <Tooltip contentStyle={tooltipStyle} />
                      <Bar dataKey="amount" fill={CHART_COLORS.copper} radius={[4, 4, 0, 0]} maxBarSize={28} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="af-tile px-3 py-2.5 flex items-center justify-between gap-2 text-xs">
                  <span className="text-[var(--af-text-secondary)]">
                    {t('dashboardPage.noExpensesYet', 'No expenses or active cycles logged yet.')}
                  </span>
                  <button
                    type="button"
                    onClick={() => navigate('/operations')}
                    className="af-link font-semibold hover:underline shrink-0"
                  >
                    {t('dashboardPage.operations', 'Operations')}
                  </button>
                </div>
              )}
            </section>

            {/* 2. Disease Scans & IoT Devices */}
            <section className="af-panel p-4 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="section-header text-sm text-[var(--af-heading-primary)] flex items-center gap-2">
                  <Leaf size={15} style={{ color: 'var(--af-emerald)' }} />
                  <span>{t('dashboardPage.diseaseIotTitle', 'Disease Scans & IoT')}</span>
                </h2>
                <button
                  type="button"
                  onClick={() => navigate('/disease-diagnosis')}
                  className="text-[11px] font-semibold af-link hover:underline"
                >
                  {t('dashboardPage.scanLeaf', 'Scan Leaf')}
                </button>
              </div>

              {!overview || overview.disease.recent.length === 0 ? (
                <div className="af-tile px-3 py-2.5 text-xs text-[var(--af-text-secondary)]">
                  {t('dashboardPage.noScansYet', 'No disease scans recorded yet. Upload a leaf photo to screen.')}
                </div>
              ) : (
                <div className="space-y-1.5">
                  {overview.disease.recent.slice(0, 3).map((a) => (
                    <div
                      key={a._id}
                      className="af-tile px-3 py-2 text-xs flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-[var(--af-text)] truncate">
                          {a.status === 'ok'
                            ? prettyLabel(a.predictedClass)
                            : t('dashboardPage.inconclusive', 'Inconclusive')}
                        </p>
                        <p className="text-[10px] text-[var(--af-text-muted)]">
                          {formatLocalizedDate(a.createdAt, i18n.language)}
                        </p>
                      </div>
                      <span className="font-semibold af-link shrink-0">
                        {Math.round(a.confidence * 100)}%
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <div className="pt-2 border-t border-[var(--af-border)] space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[var(--af-text)] flex items-center gap-1.5">
                    <Cpu size={13} style={{ color: CHART_COLORS.teal }} />{' '}
                    {t('dashboardPage.iotDevices', 'IoT Devices')}
                  </span>
                  <button
                    type="button"
                    onClick={() => navigate('/farms')}
                    className="text-[11px] font-semibold af-link hover:underline"
                  >
                    {t('dashboardPage.manage', 'Manage')}
                  </button>
                </div>
                {!overview || overview.devices.length === 0 ? (
                  <p className="text-[11px] text-[var(--af-text-muted)]">
                    {t('dashboardPage.noDevicesYet', 'No soil sensors registered yet.')}
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {overview.devices.slice(0, 2).map((dev) => (
                      <div
                        key={dev._id}
                        className="af-tile px-3 py-2 text-xs flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-[var(--af-text)] truncate">
                            {dev.deviceId}
                          </p>
                          <p className="text-[10px] text-[var(--af-text-muted)] truncate">
                            {dev.fieldName || t('dashboardPage.unassigned', 'Unassigned')}
                          </p>
                        </div>
                        <span className="text-[10px] font-semibold uppercase text-[var(--af-text-secondary)] shrink-0">
                          {dev.status}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>

            {/* 3. Recent Activity */}
            <section className="md:col-span-2 xl:col-span-1 af-panel p-4 flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="section-header text-sm text-[var(--af-heading-primary)] flex items-center gap-2">
                  <Activity size={15} style={{ color: 'var(--af-teal)' }} />
                  <span>{t('dashboardPage.recentActivityTitle', 'Recent Activity')}</span>
                </h2>
              </div>
              {!overview || overview.recentActivity.length === 0 ? (
                <div className="af-tile px-3 py-2.5 text-xs text-[var(--af-text-muted)]">
                  {t('dashboardPage.noActivityYet', 'No recorded farm activity yet.')}
                </div>
              ) : (
                <div className="space-y-1.5">
                  {overview.recentActivity.slice(0, 4).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => navigate(item.route)}
                      className="w-full text-left af-tile px-3 py-2 hover:border-[var(--af-primary)] transition-colors"
                    >
                      <p className="text-xs font-semibold text-[var(--af-text)] truncate">
                        {item.title}
                      </p>
                      <p className="text-[11px] text-[var(--af-text-secondary)] truncate">
                        {localizePlace(item.subtitle, i18n.language)}
                      </p>
                      <p className="text-[10px] text-[var(--af-text-muted)] mt-0.5">
                        {formatLocalizedDate(item.timestamp, i18n.language)}
                      </p>
                    </button>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  );
};

export default Dashboard;
