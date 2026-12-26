import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import {
  BarChart,
  Bar,
  Cell,
  LineChart,
  Line,
  PieChart,
  Pie,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts';
import {
  LineChart as LucideLineChart,
  Search,
  AlertCircle,
  RefreshCw,
  Database,
  Download,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { API_URL } from '../config';

interface MarketRecord {
  crop: string;
  variety?: string;
  grade?: string;
  state: string;
  district: string;
  market: string;
  date: string;
  minPrice: number;
  maxPrice: number;
  modalPrice: number;
  unit: string;
  currency: string;
  source: string;
  sourceProvider?: string;
  fetchedAt: string;
}

interface MarketResponse {
  isDataAvailable: boolean;
  status: 'ok' | 'provider_unconfigured' | 'provider_unavailable' | 'empty';
  source: string;
  attribution?: string;
  classification: 'historical' | 'latest_verified' | 'unavailable';
  isStale?: boolean;
  message?: string;
  count: number;
  data: MarketRecord[];
  lastUpdatedAt?: string;
  latestObservationDate?: string;
  providers?: {
    datagovConfigured: boolean;
    cedaConfigured: boolean;
    forecastingAvailable: boolean;
    forecastingBlocker?: string;
  };
}

const MarketAnalysis: React.FC = () => {
  const { t } = useTranslation();
  const [crop, setCrop] = useState('');
  const [stateFilter, setStateFilter] = useState('Tamil Nadu');
  const [districtFilter, setDistrictFilter] = useState('');
  const [marketFilter, setMarketFilter] = useState('');
  const [varietyFilter, setVarietyFilter] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [market, setMarket] = useState<MarketResponse | null>(null);

  const fetchPrices = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await axios.get(`${API_URL}/environmental/market/prices`, {
        params: {
          crop: crop.trim() || undefined,
          state: stateFilter.trim() || undefined,
          district: districtFilter.trim() || undefined,
          market: marketFilter.trim() || undefined,
          limit: 50,
        },
        timeout: 12000,
      });
      setMarket(res.data);
    } catch {
      setError('Unable to reach market intelligence endpoint. No fabricated prices are displayed.');
      setMarket(null);
    } finally {
      setLoading(false);
    }
  }, [crop, stateFilter, districtFilter, marketFilter]);

  useEffect(() => {
    void fetchPrices();
  }, [fetchPrices]);

  const allRecords = market?.data || [];
  const availableVarieties = Array.from(
    new Set(allRecords.map((r) => r.variety).filter((v): v is string => Boolean(v)))
  );
  const records = varietyFilter
    ? allRecords.filter((r) => r.variety === varietyFilter)
    : allRecords;
  const usesCeda = records.some((r) => r.sourceProvider === 'ceda_agmarknet');

  // Derive real distribution for PieChart (Crop share, or District share if single crop)
  const pieColors = ['#8BAF63', '#C58A62', '#6FA69A', '#B8D0A5', '#477A46', '#9D9D90'];
  const uniqueCrops = Array.from(new Set(records.map((r) => r.crop)));
  const pieGroupBy = uniqueCrops.length >= 2 ? 'crop' : 'district';
  const pieCounts = new Map<string, number>();
  records.forEach((r) => {
    const key = pieGroupBy === 'crop' ? r.crop : r.district || r.state || 'Unknown';
    pieCounts.set(key, (pieCounts.get(key) || 0) + 1);
  });
  const pieData = Array.from(pieCounts.entries())
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 6);

  // Derive multi-date trend strictly when >= 2 real observation dates exist
  const dateAgg = new Map<string, { sum: number; count: number }>();
  records.forEach((r) => {
    const prev = dateAgg.get(r.date) || { sum: 0, count: 0 };
    dateAgg.set(r.date, { sum: prev.sum + r.modalPrice, count: prev.count + 1 });
  });
  const trendData = Array.from(dateAgg.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, agg]) => ({
      date: date.slice(5, 10),
      avgModal: Math.round(agg.sum / agg.count),
    }));
  const chartTooltipStyle: React.CSSProperties = {
    backgroundColor: 'var(--af-tooltip-bg)',
    borderColor: 'var(--af-tooltip-border)',
    borderRadius: '0.75rem',
    color: 'var(--af-text)',
    fontSize: '12px',
  };

  const handleExportCsv = () => {
    if (records.length === 0) return;
    const header = [
      'crop',
      'variety',
      'grade',
      'state',
      'district',
      'market',
      'observation_date',
      'min_price',
      'modal_price',
      'max_price',
      'unit',
      'currency',
      'source',
      'fetched_at',
    ];
    const escape = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = records.map((r) =>
      [
        r.crop,
        r.variety || '',
        r.grade || '',
        r.state,
        r.district,
        r.market,
        r.date,
        r.minPrice,
        r.modalPrice,
        r.maxPrice,
        r.unit,
        r.currency,
        r.source,
        r.fetchedAt,
      ]
        .map(escape)
        .join(',')
    );
    const csv = [header.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `agriflux_market_observations_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="af-dash space-y-4">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="page-header flex items-center gap-3">
            <LucideLineChart className="text-primary-600 dark:text-primary-400" />
            {t('market.title', 'Market Intelligence')}
          </h1>
          <p className="text-gray-500 dark:text-gray-400 mt-1 text-sm font-medium">
            {t('market.subtitle', 'Verified AGMARKNET / CEDA mandi price observations')}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border ${
              market?.classification === 'latest_verified' && !market?.isStale
                ? 'bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                : market?.classification === 'historical' || market?.isStale
                  ? 'bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800'
                  : 'bg-amber-50 dark:bg-amber-900/20 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800'
            }`}
          >
            <Database size={13} />
            {market?.classification === 'latest_verified' && !market?.isStale
              ? 'Latest Verified'
              : market?.classification === 'historical'
                ? 'Historical Persisted'
                : market?.isStale && records.length > 0
                  ? 'Stale Observation'
                  : 'Source Unavailable'}
          </span>
          {records.length > 0 && (
            <button
              onClick={handleExportCsv}
              className="btn-secondary flex items-center gap-1.5 text-xs"
            >
              <Download size={13} /> Export CSV
            </button>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="card grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
        <div>
          <label className="label">Crop / Commodity</label>
          <div className="relative">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              value={crop}
              onChange={(e) => setCrop(e.target.value)}
              placeholder="e.g., Rice, Paddy, Maize"
              className="input-field pl-9 w-full"
            />
          </div>
        </div>
        <div>
          <label className="label">State</label>
          <input
            type="text"
            value={stateFilter}
            onChange={(e) => setStateFilter(e.target.value)}
            placeholder="e.g., Tamil Nadu"
            className="input-field w-full"
          />
        </div>
        <div>
          <label className="label">District</label>
          <input
            type="text"
            value={districtFilter}
            onChange={(e) => setDistrictFilter(e.target.value)}
            placeholder="e.g., Thanjavur"
            className="input-field w-full"
          />
        </div>
        <div>
          <label className="label">Mandi / Market</label>
          <input
            type="text"
            value={marketFilter}
            onChange={(e) => setMarketFilter(e.target.value)}
            placeholder="Optional market"
            className="input-field w-full"
          />
        </div>
        <button
          type="button"
          onClick={() => void fetchPrices()}
          disabled={loading}
          title={t('common.refresh', 'Refresh')}
          aria-label={t('common.refresh', 'Refresh')}
          className="af-btn-ghost h-9 w-9 rounded-full flex items-center justify-center shrink-0 disabled:opacity-50"
        >
          <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
        </button>
      </div>

      {/* Provider Status */}
      {market?.providers && (
        <div className="flex flex-wrap gap-2 text-[11px] font-bold">
          <span
            className={`px-2.5 py-1 rounded-full ${
              market.providers.datagovConfigured
                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/20 dark:text-emerald-300'
                : 'bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400'
            }`}
          >
            data.gov.in AGMARKNET: {market.providers.datagovConfigured ? 'Configured' : 'Key Missing'}
          </span>
          <span
            className={`px-2.5 py-1 rounded-full ${
              market.providers.cedaConfigured
                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/20 dark:text-emerald-300'
                : 'bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400'
            }`}
          >
            CEDA Agmarknet: {market.providers.cedaConfigured ? 'Configured' : 'Key Missing'}
          </span>
          <span className="px-2.5 py-1 rounded-full bg-amber-50 text-amber-700 dark:bg-amber-900/20 dark:text-amber-300">
            Price Forecasting: Unavailable (insufficient verified history)
          </span>
        </div>
      )}

      {error && (
        <div className="card border border-rose-200 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/30 flex items-center gap-3 text-sm text-rose-700 dark:text-rose-300">
          <AlertCircle size={18} className="flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {!loading && !error && (!market?.isDataAvailable || records.length === 0) && (
        <div className="card border border-amber-200 dark:border-amber-800/60 bg-amber-50/60 dark:bg-amber-950/20 space-y-2">
          <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300 font-bold text-sm">
            <AlertCircle size={18} />
            Verified Market Data Unavailable
          </div>
          <p className="text-sm text-amber-700 dark:text-amber-200/90">
            {market?.message ||
              'No verified AGMARKNET or CEDA mandi price records are available yet. Random simulated prices and charts have been removed.'}
          </p>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            Configure <code>DATA_GOV_IN_API_KEY</code> or <code>CEDA_API_KEY</code> in{' '}
            <code>Backend/.env</code> to enable live government mandi ingestion.
          </p>
        </div>
      )}

      {records.length > 0 && (
        <>
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
            {/* Bar Chart: discrete market price comparison */}
            <div className="xl:col-span-8 af-panel p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div>
                  <h3 className="af-display text-sm font-semibold text-[var(--af-text)]">
                    Observed Price Range by Market ({records[0]?.unit || 'INR/Quintal'})
                  </h3>
                  <p className="text-[11px] text-[var(--af-text-muted)]">
                    Source: {market?.source}
                    {market?.latestObservationDate ? ` · Latest: ${market.latestObservationDate}` : ''}
                    {market?.lastUpdatedAt
                      ? ` · Retrieved ${new Date(market.lastUpdatedAt).toLocaleDateString()}`
                      : ''}
                  </p>
                </div>
              </div>
              <div className="h-[260px] w-full" role="img" aria-label="Market min modal max price bar chart">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={records.slice(0, 12)}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--af-chart-grid)" />
                    <XAxis dataKey="market" tick={{ fontSize: 10, fill: 'var(--af-chart-axis)' }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 10, fill: 'var(--af-chart-axis)' }} axisLine={false} tickLine={false} width={44} />
                    <Tooltip contentStyle={chartTooltipStyle} formatter={(v: unknown) => [`₹${Number(v).toLocaleString()}`, '']} />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Bar dataKey="minPrice" name="Min ₹/qtl" fill="#6FA69A" radius={[4, 4, 0, 0]} maxBarSize={16} />
                    <Bar dataKey="modalPrice" name="Modal ₹/qtl" fill="#8BAF63" radius={[4, 4, 0, 0]} maxBarSize={16} />
                    <Bar dataKey="maxPrice" name="Max ₹/qtl" fill="#C58A62" radius={[4, 4, 0, 0]} maxBarSize={16} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Pie / Donut Chart: actual observation share (denominator explicit) */}
            <div className="xl:col-span-4 af-panel-secondary p-4 flex flex-col gap-2">
              <div>
                <h3 className="af-display text-sm font-semibold text-[var(--af-text)]">
                  Records by {pieGroupBy === 'crop' ? 'Commodity' : 'District'}
                </h3>
                <p className="text-[11px] text-[var(--af-text-muted)]">
                  Share across {records.length} verified observation{records.length === 1 ? '' : 's'}
                </p>
              </div>
              {pieData.length >= 2 ? (
                <>
                  <div className="h-[190px] w-full" role="img" aria-label="Market records distribution pie chart">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={pieData}
                          dataKey="value"
                          nameKey="name"
                          innerRadius={42}
                          outerRadius={70}
                          paddingAngle={2}
                        >
                          {pieData.map((entry, idx) => (
                            <Cell key={entry.name} fill={pieColors[idx % pieColors.length]} />
                          ))}
                        </Pie>
                        <Tooltip
                          contentStyle={chartTooltipStyle}
                          formatter={(val: unknown) => [
                            `${val} / ${records.length} (${Math.round((Number(val) / records.length) * 100)}%)`,
                            'Records',
                          ]}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="space-y-1 text-[11px]">
                    {pieData.map((d, idx) => (
                      <div key={d.name} className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: pieColors[idx % pieColors.length] }}
                          />
                          <span className="truncate text-[var(--af-text)]">{d.name}</span>
                        </span>
                        <span className="text-[var(--af-text-muted)] shrink-0">
                          {d.value} ({Math.round((d.value / records.length) * 100)}%)
                        </span>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <div className="af-tile p-4 text-xs text-[var(--af-text-secondary)] my-auto">
                  Single {pieGroupBy} returned ({pieData[0]?.name || '—'}). Filter broadly to view
                  a multi-category distribution.
                </div>
              )}
            </div>
          </div>

          {/* Line Chart ONLY when >= 2 genuine observation dates exist */}
          {trendData.length >= 2 && (
            <div className="af-panel p-4">
              <div className="mb-2">
                <h3 className="af-display text-sm font-semibold text-[var(--af-text)]">
                  Average Modal Price Trend ({records[0]?.unit || 'INR/Quintal'})
                </h3>
                <p className="text-[11px] text-[var(--af-text-muted)]">
                  Mean across observed markets on each verified date ({trendData.length} dates)
                </p>
              </div>
              <div className="h-[200px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={trendData}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--af-chart-grid)" />
                    <XAxis dataKey="date" tick={{ fontSize: 10, fill: 'var(--af-chart-axis)' }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 10, fill: 'var(--af-chart-axis)' }} axisLine={false} tickLine={false} width={44} />
                    <Tooltip contentStyle={chartTooltipStyle} formatter={(v: unknown) => [`₹${Number(v).toLocaleString()}`, 'Avg Modal']} />
                    <Line type="monotone" dataKey="avgModal" stroke="#8BAF63" strokeWidth={2.5} dot={{ r: 3 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          <div className="card overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left border-b border-gray-200 dark:border-gray-700 text-xs uppercase text-gray-500">
                  <th className="py-2 pr-3">Crop (Variety / Grade)</th>
                  <th className="py-2 pr-3">Market</th>
                  <th className="py-2 pr-3">District / State</th>
                  <th className="py-2 pr-3">Obs Date</th>
                  <th className="py-2 pr-3 text-right">Min</th>
                  <th className="py-2 pr-3 text-right">Modal</th>
                  <th className="py-2 text-right">Max</th>
                </tr>
              </thead>
              <tbody>
                {records.map((r, i) => (
                  <tr
                    key={`${r.crop}-${r.variety || ''}-${r.market}-${r.date}-${i}`}
                    className="border-b border-gray-100 dark:border-gray-800"
                  >
                    <td className="py-2 pr-3 font-semibold">
                      {r.crop}
                      {r.variety ? ` (${r.variety}${r.grade ? `, ${r.grade}` : ''})` : ''}
                    </td>
                    <td className="py-2 pr-3">{r.market}</td>
                    <td className="py-2 pr-3 text-gray-500">
                      {r.district}, {r.state}
                    </td>
                    <td className="py-2 pr-3 font-mono text-xs">{r.date}</td>
                    <td className="py-2 pr-3 text-right">₹{r.minPrice.toLocaleString()}</td>
                    <td className="py-2 pr-3 text-right font-bold text-primary-600">
                      ₹{r.modalPrice.toLocaleString()}
                    </td>
                    <td className="py-2 text-right">₹{r.maxPrice.toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-gray-400">
              <div className="flex items-center gap-3">
                {availableVarieties.length > 0 && (
                  <label className="flex items-center gap-1.5 font-semibold text-gray-500">
                    Variety:
                    <select
                      value={varietyFilter}
                      onChange={(e) => setVarietyFilter(e.target.value)}
                      className="px-2 py-1 rounded border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-[11px]"
                    >
                      <option value="">All</option>
                      {availableVarieties.map((v) => (
                        <option key={v} value={v}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <span>
                  {market?.attribution ||
                    'Source: Directorate of Marketing & Inspection (AGMARKNET / data.gov.in). Highest modal price does not automatically guarantee highest net profit after transport and handling costs.'}
                </span>
              </div>
              {usesCeda && (
                <span className="px-2 py-1 rounded border border-gray-200 dark:border-gray-700 text-[10px] font-bold text-gray-600 dark:text-gray-300">
                  Data: CEDA Agmarknet (Ashoka University)
                </span>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export default MarketAnalysis;
