import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import {
  Activity,
  ArrowRight,
  Cpu,
  Layers,
  Leaf,
  MapPin,
  RefreshCw,
  Satellite,
  Sprout,
  TrendingUp,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { useAuth } from '../context/AuthContext';
import { API_URL } from '../config';
import SEO from '../components/SEO';
import FieldSelector, { SelectedFieldContext } from '../components/FieldSelector';
import SmartAlerts from '../components/SmartAlerts';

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
    fields: Array<{
      _id: string;
      name: string;
      fieldCode: string;
      areaHectares: number;
      cropType?: string;
      boundary?: { type: string };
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
      ndvi: { mean: number; median: number; min: number; max: number };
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
      modalPrice: number;
      unit?: string;
      date: string;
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

const prettyClass = (s: string | null) =>
  s
    ? s
        .replace(/_/g, ' ')
        .trim()
        .replace(/\b\w/g, (c) => c.toUpperCase())
    : 'Inconclusive';

const Dashboard: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [selectedCtx, setSelectedCtx] = useState<SelectedFieldContext>({
    farm: null,
    field: null,
    coordinates: null,
  });
  const [overview, setOverview] = useState<DashboardOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const authHeaders = () => ({
    Authorization: `Bearer ${localStorage.getItem('agriflux-token') || ''}`,
  });

  const loadOverview = useCallback(async (fieldId?: string) => {
    setLoading(true);
    setError(null);
    try {
      const qs = fieldId ? `?fieldId=${encodeURIComponent(fieldId)}` : '';
      const res = await axios.get(`${API_URL}/dashboard/overview${qs}`, {
        headers: authHeaders(),
        timeout: 10000,
      });
      setOverview(res.data?.data || null);
    } catch (err: unknown) {
      setError(
        axios.isAxiosError(err)
          ? err.response?.data?.message || err.message
          : 'Failed to load dashboard overview.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview(selectedCtx.field?._id);
  }, [loadOverview, selectedCtx.field?._id]);

  const summary = overview?.summary;
  const kpis = [
    {
      label: 'Registered Farms',
      value: summary ? String(summary.farmsCount) : '—',
      icon: <MapPin size={18} className="text-primary-600" />,
      route: '/farms',
    },
    {
      label: 'Registered Fields',
      value: summary ? String(summary.fieldsCount) : '—',
      icon: <Layers size={18} className="text-emerald-600" />,
      route: '/farms',
    },
    {
      label: 'IoT Devices',
      value: summary ? String(summary.devicesCount) : '—',
      icon: <Cpu size={18} className="text-sky-600" />,
      route: '/farms',
    },
    {
      label: 'Disease Scans',
      value: summary ? String(summary.assessmentsCount) : '—',
      icon: <Leaf size={18} className="text-amber-600" />,
      route: '/soil',
    },
    {
      label: 'Satellite Obs.',
      value: summary ? String(summary.satelliteObservationsCount) : '—',
      icon: <Satellite size={18} className="text-indigo-600" />,
      route: '/crop-health',
    },
    {
      label: 'Market Records',
      value: summary ? String(summary.marketPricesCount) : '—',
      icon: <TrendingUp size={18} className="text-teal-600" />,
      route: '/market',
    },
  ];

  const marketChartData =
    overview?.market.prices.map((p) => ({
      name: p.market.length > 14 ? `${p.market.slice(0, 14)}…` : p.market,
      price: p.modalPrice,
    })) || [];

  return (
    <div className="space-y-6">
      <SEO title="Dashboard — AgriFlux" description="Unified agricultural intelligence center." />

      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-gray-900 dark:text-white tracking-tight">
            Welcome back{user?.name ? `, ${user.name}` : ''}
          </h1>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            Real-data overview of your farms, crop health, satellite observations, markets, and IoT
            devices.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <FieldSelector onChange={setSelectedCtx} />
          <button
            type="button"
            onClick={() => void loadOverview(selectedCtx.field?._id)}
            className="px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 text-xs font-bold text-gray-600 dark:text-gray-300 flex items-center gap-1.5"
          >
            <RefreshCw size={14} /> Refresh
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-xs font-bold text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {kpis.map((k) => (
          <button
            key={k.label}
            type="button"
            onClick={() => navigate(k.route)}
            className="card p-4 text-left hover:border-primary-400 transition-all group"
          >
            <div className="flex items-center justify-between mb-2">
              {k.icon}
              <ArrowRight
                size={13}
                className="text-gray-300 group-hover:text-primary-600 transition-colors"
              />
            </div>
            <p className="text-2xl font-black text-gray-900 dark:text-white">{k.value}</p>
            <p className="text-[11px] font-medium text-gray-500 mt-0.5 truncate">{k.label}</p>
          </button>
        ))}
      </div>

      {loading && !overview ? (
        <div className="card py-12 text-center text-xs text-gray-400">
          Loading your agricultural intelligence center…
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          {/* Left 2 Columns */}
          <div className="xl:col-span-2 space-y-6">
            {/* Farm & Field Overview */}
            <div className="card space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="section-header flex items-center gap-2">
                  <Sprout size={16} className="text-primary-600" /> Farms &amp; Fields Overview
                </h2>
                <button
                  type="button"
                  onClick={() => navigate('/farms')}
                  className="text-xs font-bold text-primary-600 hover:underline flex items-center gap-1"
                >
                  Manage Farms <ArrowRight size={12} />
                </button>
              </div>
              {!overview || overview.farms.length === 0 ? (
                <div className="p-6 rounded-xl bg-gray-50 dark:bg-gray-800/50 text-center space-y-2">
                  <p className="text-sm font-bold text-gray-700 dark:text-gray-200">
                    No farms registered yet
                  </p>
                  <p className="text-xs text-gray-500">
                    Add your farm and outline fields to unlock satellite monitoring and field-level
                    guidance.
                  </p>
                  <button
                    type="button"
                    onClick={() => navigate('/farms')}
                    className="btn-primary px-4 py-2 text-xs font-black rounded-xl"
                  >
                    Go to Farm Management
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  {overview.farms.map((farm) => (
                    <div
                      key={farm._id}
                      className="p-3 rounded-xl border border-gray-200 dark:border-gray-700 space-y-2"
                    >
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="text-sm font-bold text-gray-900 dark:text-white">
                            {farm.name}
                          </p>
                          <p className="text-xs text-gray-500">
                            {[farm.location, farm.region].filter(Boolean).join(', ')}
                          </p>
                        </div>
                        <span className="text-[11px] font-bold text-gray-400">
                          {farm.fields.length} field{farm.fields.length === 1 ? '' : 's'}
                        </span>
                      </div>
                      {farm.fields.length > 0 && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {farm.fields.map((field) => (
                            <div
                              key={field._id}
                              className="p-2.5 rounded-lg bg-gray-50 dark:bg-gray-800/60 flex items-center justify-between text-xs"
                            >
                              <div>
                                <p className="font-bold text-gray-800 dark:text-gray-100">
                                  {field.name}
                                </p>
                                <p className="text-[11px] text-gray-500">
                                  {field.cropType || 'Crop not set'} • {field.areaHectares} ha
                                </p>
                              </div>
                              <span
                                className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                  field.boundary?.type === 'Polygon'
                                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300'
                                    : 'bg-gray-200 text-gray-600 dark:bg-gray-700 dark:text-gray-300'
                                }`}
                              >
                                {field.boundary?.type === 'Polygon' ? 'Outlined' : 'No outline'}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Satellite Intelligence */}
            <div className="card space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="section-header flex items-center gap-2">
                  <Satellite size={16} className="text-indigo-600" /> Satellite Intelligence (NDVI)
                </h2>
                <button
                  type="button"
                  onClick={() => navigate('/crop-health')}
                  className="text-xs font-bold text-primary-600 hover:underline flex items-center gap-1"
                >
                  Open Crop Health <ArrowRight size={12} />
                </button>
              </div>
              {!overview?.satellite.latest ? (
                <p className="text-xs text-gray-400">
                  No persisted Sentinel-2 NDVI observations yet for your selected field.
                </p>
              ) : (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                    <div className="p-3 rounded-xl bg-gray-50 dark:bg-gray-800">
                      <p className="text-[10px] text-gray-400">Mean NDVI</p>
                      <p className="text-lg font-black text-primary-600">
                        {overview.satellite.latest.ndvi.mean}
                      </p>
                    </div>
                    <div className="p-3 rounded-xl bg-gray-50 dark:bg-gray-800">
                      <p className="text-[10px] text-gray-400">Median NDVI</p>
                      <p className="text-lg font-black text-gray-900 dark:text-white">
                        {overview.satellite.latest.ndvi.median}
                      </p>
                    </div>
                    <div className="p-3 rounded-xl bg-gray-50 dark:bg-gray-800">
                      <p className="text-[10px] text-gray-400">Tile / Cloud</p>
                      <p className="text-sm font-bold text-gray-900 dark:text-white mt-0.5">
                        {overview.satellite.latest.tileId || 'N/A'} •{' '}
                        {overview.satellite.latest.cloudCoveragePercentage !== null &&
                        overview.satellite.latest.cloudCoveragePercentage !== undefined
                          ? `${overview.satellite.latest.cloudCoveragePercentage}%`
                          : 'N/A'}
                      </p>
                    </div>
                    <div className="p-3 rounded-xl bg-gray-50 dark:bg-gray-800">
                      <p className="text-[10px] text-gray-400">Valid Pixels</p>
                      <p className="text-sm font-bold text-gray-900 dark:text-white mt-0.5">
                        {overview.satellite.latest.sampleCount ?? 'N/A'} (
                        {overview.satellite.latest.validPixelPercentage ?? 'N/A'}%)
                      </p>
                    </div>
                  </div>
                  <p className="text-[11px] text-gray-500">
                    {overview.satellite.latest.regionName} • Acquired{' '}
                    {new Date(overview.satellite.latest.acquisitionDate).toISOString().slice(0, 10)}{' '}
                    • Source: {overview.satellite.latest.sourceProvider || 'cdse_sentinel_hub'}
                  </p>
                  <p className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 text-[11px] text-amber-800 dark:text-amber-200">
                    {overview.satellite.qaDisclaimer}
                  </p>
                </div>
              )}
            </div>

            {/* Disease + Market Row */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Crop Disease Intelligence */}
              <div className="card space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="section-header flex items-center gap-2">
                    <Leaf size={16} className="text-amber-600" /> Crop Disease Scans
                  </h2>
                  <button
                    type="button"
                    onClick={() => navigate('/soil')}
                    className="text-xs font-bold text-primary-600 hover:underline"
                  >
                    Scan Leaf
                  </button>
                </div>
                {!overview || overview.disease.recent.length === 0 ? (
                  <p className="text-xs text-gray-400">
                    No crop disease assessments recorded yet. Upload a rice leaf photo in Soil &amp;
                    Disease Advisor.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {overview.disease.recent.map((a) => (
                      <div
                        key={a._id}
                        className="p-2.5 rounded-xl border border-gray-200 dark:border-gray-700 text-xs flex items-center justify-between gap-2"
                      >
                        <div>
                          <p className="font-bold text-gray-900 dark:text-white">
                            {a.status === 'ok' ? prettyClass(a.predictedClass) : 'Inconclusive'}
                          </p>
                          <p className="text-[10px] text-gray-400">
                            {new Date(a.createdAt).toLocaleDateString()} • {a.modelVersion}
                          </p>
                        </div>
                        <span className="font-bold text-primary-600">
                          {Math.round(a.confidence * 100)}%
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Market Intelligence */}
              <div className="card space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="section-header flex items-center gap-2">
                    <TrendingUp size={16} className="text-teal-600" /> Market Intelligence
                  </h2>
                  <button
                    type="button"
                    onClick={() => navigate('/market')}
                    className="text-xs font-bold text-primary-600 hover:underline"
                  >
                    View Markets
                  </button>
                </div>
                {!overview?.market.available ? (
                  <p className="text-xs text-gray-400">
                    No persisted verified market price records available yet.
                  </p>
                ) : (
                  <>
                    <div className="flex items-center justify-between text-[10px] text-gray-400">
                      <span>Latest date: {overview.market.latestDate}</span>
                      <span
                        className={`font-bold ${
                          overview.market.isStale ? 'text-amber-600' : 'text-emerald-600'
                        }`}
                      >
                        {overview.market.isStale ? 'Historical / Stale' : 'Recent'}
                      </span>
                    </div>
                    {marketChartData.length > 0 && (
                      <div className="h-32">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={marketChartData}>
                            <CartesianGrid strokeDasharray="3 3" vertical={false} opacity={0.2} />
                            <XAxis dataKey="name" tick={{ fontSize: 9 }} />
                            <YAxis tick={{ fontSize: 9 }} width={40} />
                            <Tooltip />
                            <Bar dataKey="price" fill="#16a34a" radius={[4, 4, 0, 0]} />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    )}
                    <div className="space-y-1.5">
                      {overview.market.prices.slice(0, 3).map((p) => (
                        <div
                          key={p._id}
                          className="flex items-center justify-between text-[11px] py-1 border-b border-gray-100 dark:border-gray-800 last:border-0"
                        >
                          <span className="truncate text-gray-700 dark:text-gray-200">
                            {p.crop}
                            {p.variety ? ` (${p.variety})` : ''} • {p.market}
                          </span>
                          <span className="font-bold text-gray-900 dark:text-white shrink-0 ml-2">
                            ₹{p.modalPrice}/{p.unit || 'qtl'}
                          </span>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* IoT Overview */}
            <div className="card space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="section-header flex items-center gap-2">
                  <Sprout size={16} className="text-emerald-600" /> Cultivation Operations
                </h2>
                <button
                  type="button"
                  onClick={() => navigate('/operations')}
                  className="text-xs font-bold text-primary-600 hover:underline flex items-center gap-1"
                >
                  Open Operations <ArrowRight size={12} />
                </button>
              </div>
              {!overview?.cultivation ||
              (overview.cultivation.activeCyclesCount === 0 &&
                !overview.cultivation.nextScheduledActivity &&
                overview.cultivation.recentCompletedActivities.length === 0) ? (
                <p className="text-xs text-gray-400">
                  No cultivation cycles or farm activities recorded yet. Start logging sowing,
                  irrigation, and growth stages in Farm Operations.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div className="p-3 rounded-xl bg-gray-50 dark:bg-gray-800/60">
                    <p className="text-[10px] text-gray-400">Active Cycles</p>
                    <p className="text-lg font-black text-primary-600">
                      {overview.cultivation.activeCyclesCount}
                    </p>
                    <p className="text-[10px] text-gray-500">
                      {overview.cultivation.fieldsUnderCultivation} field(s) •{' '}
                      {overview.cultivation.harvestedCyclesCount} harvested
                    </p>
                  </div>
                  <div className="p-3 rounded-xl bg-gray-50 dark:bg-gray-800/60">
                    <p className="text-[10px] text-gray-400">Next Scheduled</p>
                    <p className="font-bold text-gray-900 dark:text-white truncate">
                      {overview.cultivation.nextScheduledActivity?.activityType || 'None planned'}
                    </p>
                    <p className="text-[10px] text-gray-500">
                      {overview.cultivation.nextScheduledActivity
                        ? new Date(overview.cultivation.nextScheduledActivity.activityDate)
                            .toISOString()
                            .slice(0, 10)
                        : 'Farmer-entered schedule'}
                    </p>
                  </div>
                  <div className="p-3 rounded-xl bg-gray-50 dark:bg-gray-800/60">
                    <p className="text-[10px] text-gray-400">Recently Completed</p>
                    <p className="font-bold text-gray-900 dark:text-white truncate">
                      {overview.cultivation.recentCompletedActivities[0]?.activityType ||
                        'None logged'}
                    </p>
                    <p className="text-[10px] text-gray-500">
                      {overview.cultivation.recentCompletedActivities[0]
                        ? new Date(overview.cultivation.recentCompletedActivities[0].activityDate)
                            .toISOString()
                            .slice(0, 10)
                        : 'Farmer entered'}
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* IoT Overview */}
            <div className="card space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="section-header flex items-center gap-2">
                  <Cpu size={16} className="text-sky-600" /> IoT Devices Overview
                </h2>
                <button
                  type="button"
                  onClick={() => navigate('/farms')}
                  className="text-xs font-bold text-primary-600 hover:underline"
                >
                  Manage Devices
                </button>
              </div>
              {!overview || overview.devices.length === 0 ? (
                <p className="text-xs text-gray-400">
                  No IoT hardware registered yet. Register ESP32 soil nodes inside Farm Management.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {overview.devices.map((dev) => (
                    <div
                      key={dev._id}
                      className="p-3 rounded-xl border border-gray-200 dark:border-gray-700 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between">
                        <p className="font-bold text-gray-900 dark:text-white">{dev.deviceId}</p>
                        <span className="text-[10px] font-bold uppercase text-gray-500">
                          {dev.status}
                        </span>
                      </div>
                      <p className="text-[11px] text-gray-500">
                        Field: {dev.fieldName || 'Unassigned'} •{' '}
                        {dev.lastSeenAt
                          ? `Last seen ${new Date(dev.lastSeenAt).toLocaleString()}`
                          : 'Never seen'}
                      </p>
                      <p className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                        {dev.latestReading
                          ? `Moisture: ${dev.latestReading.soilMoisture ?? 'N/A'}% • Temp: ${dev.latestReading.temperature ?? 'N/A'}°C`
                          : 'Awaiting device data'}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Smart Alerts & Recent Activity */}
          <div className="space-y-6">
            <SmartAlerts />

            <div className="card space-y-3">
              <h3 className="section-header flex items-center gap-2">
                <Activity size={16} className="text-primary-600" /> Recent Activity
              </h3>
              {!overview || overview.recentActivity.length === 0 ? (
                <p className="text-xs text-gray-400">No recorded farm activity yet.</p>
              ) : (
                <div className="space-y-2.5">
                  {overview.recentActivity.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => navigate(item.route)}
                      className="w-full text-left p-2.5 rounded-xl bg-gray-50 dark:bg-gray-800/50 hover:bg-primary-50/60 dark:hover:bg-primary-900/15 transition-colors"
                    >
                      <p className="text-xs font-bold text-gray-800 dark:text-gray-100">
                        {item.title}
                      </p>
                      <p className="text-[11px] text-gray-500 truncate">{item.subtitle}</p>
                      <p className="text-[10px] text-gray-400 mt-0.5">
                        {new Date(item.timestamp).toLocaleString()}
                      </p>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Dashboard;
