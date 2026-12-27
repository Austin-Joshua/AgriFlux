import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import axios from 'axios';
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Database,
  Download,
  Filter,
  GitCompare,
  Info,
  Loader2,
  Package,
  RefreshCw,
  RotateCcw,
  ShoppingBag,
  Store,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { API_URL } from '../config';
import { getFriendlyApiError } from '../utils/apiError';
import SEO from '../components/SEO';
import { getCommodityVisual } from '../utils/commodityVisuals';
import { localizeCommodity, localizePlace } from '../utils/marketLocale';
import { getInMemoryToken } from '../lib/authToken';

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
  arrivalQuantity?: number | null;
  quantityUnit?: string | null;
  unit: string;
  currency: string;
  source: string;
  sourceProvider?: string;
  fetchedAt: string;
  sourceUpdatedAt?: string;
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

interface MarketplaceListing {
  _id: string;
  sellerDisplayName: string;
  name: string;
  description: string;
  priceInr: number;
  pricingUnit: string;
  availableQuantity: number;
  quantityUnit: string;
  location: string;
}

interface InsightItem {
  id: string;
  commodity: string;
  scope: string;
  detail: string;
  values: string;
  date: string;
  source: string;
  kind: 'spread' | 'high_low' | 'trend' | 'stale';
}

const PAGE_SIZE = 12;

const tooltipStyle: React.CSSProperties = {
  backgroundColor: 'var(--af-tooltip-bg)',
  borderColor: 'var(--af-tooltip-border)',
  borderRadius: '0.75rem',
  color: 'var(--af-text)',
  fontSize: '12px',
  boxShadow: '0 10px 24px -10px rgba(0, 0, 0, 0.35)',
};

const formatInr = (val: number) => `₹${val.toLocaleString('en-IN')}`;

const LiveMarket: React.FC = () => {
  const { t, i18n } = useTranslation();
  const [searchParams] = useSearchParams();
  const initialCrop = searchParams.get('crop') || '';

  const [market, setMarket] = useState<MarketResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Real-data filters
  const [cropFilter, setCropFilter] = useState(initialCrop);
  const [varietyFilter, setVarietyFilter] = useState('');
  const [gradeFilter, setGradeFilter] = useState('');
  const [stateFilter, setStateFilter] = useState('');
  const [districtFilter, setDistrictFilter] = useState('');
  const [mandiFilter, setMandiFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  // Flip (single focused card at a time so enlarge + 180° flip never crowds neighbors)
  const [flippedId, setFlippedId] = useState<string | null>(null);
  const [compareCrop, setCompareCrop] = useState(initialCrop);
  const [page, setPage] = useState(1);

  // Genuine Buy Now / Marketplace Enquiry state (never creates fake checkout or inventory)
  const [buyRecord, setBuyRecord] = useState<MarketRecord | null>(null);
  const [buyStep, setBuyStep] = useState<'loading' | 'none' | 'select' | 'confirm' | 'done'>('loading');
  const [matchedListings, setMatchedListings] = useState<MarketplaceListing[]>([]);
  const [selectedListing, setSelectedListing] = useState<MarketplaceListing | null>(null);
  const [enquiryQty, setEnquiryQty] = useState(1);
  const [enquiryNote, setEnquiryNote] = useState('');
  const [enquiryError, setEnquiryError] = useState<string | null>(null);
  const [enquirySubmitting, setEnquirySubmitting] = useState(false);

  useEffect(() => {
    const paramCrop = searchParams.get('crop');
    if (paramCrop) {
      setCropFilter(paramCrop);
      setCompareCrop(paramCrop);
      setPage(1);
    }
  }, [searchParams]);

  // Escape closes Buy Now modal or returns flipped card
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (buyRecord) setBuyRecord(null);
      else if (flippedId) setFlippedId(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [buyRecord, flippedId]);

  const fetchPrices = useCallback(
    async (forceRefresh = false) => {
      const cacheKey = `agriflux_mkt_${cropFilter}|${stateFilter}|${districtFilter}|${mandiFilter}`;
      let showedCached = false;
      if (!forceRefresh) {
        try {
          const raw = sessionStorage.getItem(cacheKey);
          if (raw) {
            const parsed = JSON.parse(raw) as { savedAt: number; payload: MarketResponse };
            if (parsed?.payload?.isDataAvailable && Date.now() - parsed.savedAt < 10 * 60 * 1000) {
              setMarket(parsed.payload);
              setLoading(false);
              setError(null);
              showedCached = true;
              // Fresh enough (< 2 min): skip network entirely for instant zero-lag load
              if (Date.now() - parsed.savedAt < 2 * 60 * 1000) return;
            }
          }
        } catch {
          /* Ignore storage errors */
        }
      }

      if (!showedCached) setLoading(true);
      setError(null);
      try {
        const res = await axios.get(`${API_URL}/environmental/market/prices`, {
          params: {
            limit: 200,
            ...(forceRefresh ? { refresh: 'true' } : {}),
            ...(cropFilter ? { crop: cropFilter } : {}),
            ...(stateFilter ? { state: stateFilter } : {}),
            ...(districtFilter ? { district: districtFilter } : {}),
            ...(mandiFilter ? { market: mandiFilter } : {}),
          },
          timeout: 12000,
        });
        const payload = res.data as MarketResponse;
        setMarket(payload);
        try {
          sessionStorage.setItem(cacheKey, JSON.stringify({ savedAt: Date.now(), payload }));
        } catch {
          /* Ignore quota errors */
        }
        if (!showedCached) {
          setPage(1);
          setFlippedId(null);
        }
      } catch {
        if (!showedCached) {
          setError(
            t(
              'liveMarketPage.fetchError',
              'Unable to reach market intelligence endpoint. No fabricated prices are displayed.'
            )
          );
          setMarket(null);
        }
      } finally {
        setLoading(false);
      }
    },
    [cropFilter, stateFilter, districtFilter, mandiFilter, t]
  );

  useEffect(() => {
    void fetchPrices(false);
  }, [fetchPrices]);

  // Check real Marketplace seller listings when user clicks Buy Now
  const handleBuyNow = async (record: MarketRecord) => {
    setBuyRecord(record);
    setBuyStep('loading');
    setMatchedListings([]);
    setSelectedListing(null);
    setEnquiryError(null);
    setEnquiryQty(1);
    setEnquiryNote('');
    try {
      const searchToken = record.crop.split('(')[0].trim();
      const res = await axios.get(`${API_URL}/marketplace/listings`, {
        params: { q: searchToken, inStockOnly: true, limit: 6 },
        timeout: 8000,
      });
      const rows: MarketplaceListing[] = Array.isArray(res.data?.data) ? res.data.data : [];
      setMatchedListings(rows);
      if (rows.length > 0) {
        setSelectedListing(rows[0]);
        setBuyStep('select');
      } else {
        setBuyStep('none');
      }
    } catch {
      setEnquiryError('Could not verify seller inventory right now.');
      setBuyStep('none');
    }
  };

  const handleSubmitEnquiry = async () => {
    if (!selectedListing) return;
    setEnquirySubmitting(true);
    setEnquiryError(null);
    try {
      const token = getInMemoryToken() || '';
      await axios.post(
        `${API_URL}/marketplace/enquiries`,
        {
          listingId: selectedListing._id,
          requestedQuantity: enquiryQty,
          notes: enquiryNote.trim() || `Enquiry via Live Market (${buyRecord?.crop || selectedListing.name})`,
        },
        { headers: token ? { Authorization: `Bearer ${token}` } : {}, timeout: 10000 }
      );
      setBuyStep('done');
    } catch (err: unknown) {
      setEnquiryError(
        getFriendlyApiError(err, 'Enquiry submission failed.')
      );
    } finally {
      setEnquirySubmitting(false);
    }
  };

  const rawRecords = useMemo(() => market?.data || [], [market]);

  const options = useMemo(() => {
    const uniq = (vals: Array<string | undefined>) =>
      Array.from(new Set(vals.map((v) => (v || '').trim()).filter(Boolean))).sort();
    return {
      crops: uniq(rawRecords.map((r) => r.crop)),
      varieties: uniq(rawRecords.map((r) => r.variety)),
      grades: uniq(rawRecords.map((r) => r.grade)),
      states: uniq(rawRecords.map((r) => r.state)),
      districts: uniq(rawRecords.map((r) => r.district)),
      mandis: uniq(rawRecords.map((r) => r.market)),
    };
  }, [rawRecords]);

  const filteredRecords = useMemo(() => {
    return rawRecords
      .filter((r) => {
        if (varietyFilter && (r.variety || '') !== varietyFilter) return false;
        if (gradeFilter && (r.grade || '') !== gradeFilter) return false;
        if (fromDate && r.date < fromDate) return false;
        if (toDate && r.date > toDate) return false;
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.modalPrice - a.modalPrice);
  }, [rawRecords, varietyFilter, gradeFilter, fromDate, toDate]);

  const totalPages = Math.max(1, Math.ceil(filteredRecords.length / PAGE_SIZE));
  const pagedRecords = useMemo(
    () => filteredRecords.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    [filteredRecords, page]
  );

  const uniqueCommodities = useMemo(
    () => new Set(filteredRecords.map((r) => r.crop)).size,
    [filteredRecords]
  );
  const uniqueMarkets = useMemo(
    () => new Set(filteredRecords.map((r) => `${r.market}|${r.district}`)).size,
    [filteredRecords]
  );
  const latestModalLead = filteredRecords[0] || null;

  const quantityRecords = useMemo(
    () =>
      filteredRecords.filter(
        (r) => typeof r.arrivalQuantity === 'number' && Number.isFinite(r.arrivalQuantity)
      ),
    [filteredRecords]
  );
  const totalArrivalQty = useMemo(
    () =>
      quantityRecords.length > 0
        ? quantityRecords.reduce((s, r) => s + Number(r.arrivalQuantity || 0), 0)
        : null,
    [quantityRecords]
  );

  const comparableCrops = useMemo(() => {
    const byCrop = new Map<string, Set<string>>();
    filteredRecords.forEach((r) => {
      if (!byCrop.has(r.crop)) byCrop.set(r.crop, new Set());
      byCrop.get(r.crop)!.add(`${r.market}|${r.date}`);
    });
    return Array.from(byCrop.entries())
      .filter(([, s]) => s.size >= 2)
      .sort((a, b) => b[1].size - a[1].size)
      .map(([name]) => name);
  }, [filteredRecords]);

  const effectiveCompareCrop =
    compareCrop && options.crops.includes(compareCrop)
      ? compareCrop
      : comparableCrops[0] || options.crops[0] || '';

  const comparisonRows = useMemo(() => {
    if (!effectiveCompareCrop) return [];
    const subset = filteredRecords.filter((r) => r.crop === effectiveCompareCrop);
    if (subset.length === 0) return [];
    const refUnit = subset[0].unit;
    return subset
      .filter((r) => r.unit === refUnit)
      .sort((a, b) => b.modalPrice - a.modalPrice);
  }, [filteredRecords, effectiveCompareCrop]);

  const trendData = useMemo(() => {
    const map = new Map<string, { sum: number; count: number; min: number; max: number }>();
    comparisonRows.forEach((r) => {
      const prev = map.get(r.date) || { sum: 0, count: 0, min: r.minPrice, max: r.maxPrice };
      map.set(r.date, {
        sum: prev.sum + r.modalPrice,
        count: prev.count + 1,
        min: Math.min(prev.min, r.minPrice),
        max: Math.max(prev.max, r.maxPrice),
      });
    });
    return Array.from(map.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([date, agg]) => ({
        date: date.slice(5, 10),
        avgModal: Math.round(agg.sum / agg.count),
        min: agg.min,
        max: agg.max,
      }));
  }, [comparisonRows]);

  const insights = useMemo<InsightItem[]>(() => {
    const list: InsightItem[] = [];
    if (market?.isStale && market.latestObservationDate) {
      list.push({
        id: 'stale-obs',
        commodity: 'All commodities',
        scope: market.source,
        detail: `Latest persisted observation is dated ${market.latestObservationDate} (older than 7 days). Treat these values as historical reference rather than today's mandi rate.`,
        values: `Latest: ${market.latestObservationDate}`,
        date: market.latestObservationDate,
        source: market.source,
        kind: 'stale',
      });
    }

    const groups = new Map<string, MarketRecord[]>();
    filteredRecords.forEach((r) => {
      const key = `${r.crop}|${r.date}|${r.unit}`;
      const arr = groups.get(key) || [];
      arr.push(r);
      groups.set(key, arr);
    });

    for (const [, rows] of groups) {
      if (rows.length < 2) continue;
      const sorted = [...rows].sort((a, b) => a.modalPrice - b.modalPrice);
      const low = sorted[0];
      const high = sorted[sorted.length - 1];
      if (high.modalPrice <= low.modalPrice) continue;
      const diff = high.modalPrice - low.modalPrice;
      const pct = low.modalPrice > 0 ? Math.round((diff / low.modalPrice) * 100) : 0;

      list.push({
        id: `hl-${low.crop}-${low.date}`,
        commodity: low.crop,
        scope: `${high.market} (${high.district}) vs ${low.market} (${low.district})`,
        detail: `Across ${rows.length} comparable mandis on ${low.date}, modal prices differed by ${formatInr(diff)} (${pct}%). Verify transport and handling costs before comparing net returns.`,
        values: `High: ${formatInr(high.modalPrice)} · Low: ${formatInr(low.modalPrice)} (${low.unit})`,
        date: low.date,
        source: high.source,
        kind: pct >= 20 ? 'spread' : 'high_low',
      });
      if (list.length >= 4) break;
    }

    if (trendData.length >= 2) {
      const first = trendData[0];
      const last = trendData[trendData.length - 1];
      const delta = last.avgModal - first.avgModal;
      if (delta !== 0) {
        list.push({
          id: `trend-${effectiveCompareCrop}`,
          commodity: effectiveCompareCrop,
          scope: `${trendData.length} observed dates`,
          detail: `Observed average modal price moved ${delta > 0 ? 'up' : 'down'} by ${formatInr(Math.abs(delta))} between ${first.date} and ${last.date}. Past movement does not predict future mandi rates.`,
          values: `${formatInr(first.avgModal)} → ${formatInr(last.avgModal)}`,
          date: last.date,
          source: comparisonRows[0]?.source || market?.source || 'AGMARKNET',
          kind: 'trend',
        });
      }
    }

    return list;
  }, [filteredRecords, market, trendData, effectiveCompareCrop, comparisonRows]);

  const usesCeda = filteredRecords.some((r) => r.sourceProvider === 'ceda_agmarknet');
  const activeFiltersCount = [
    cropFilter,
    varietyFilter,
    gradeFilter,
    stateFilter,
    districtFilter,
    mandiFilter,
    fromDate,
    toDate,
  ].filter(Boolean).length;

  const clearFilters = () => {
    setCropFilter('');
    setVarietyFilter('');
    setGradeFilter('');
    setStateFilter('');
    setDistrictFilter('');
    setMandiFilter('');
    setFromDate('');
    setToDate('');
    setPage(1);
    setFlippedId(null);
  };

  const handleExportCsv = () => {
    if (filteredRecords.length === 0) return;
    const header = [
      'commodity', 'variety', 'grade', 'state', 'district', 'market', 'arrival_date',
      'min_price', 'modal_price', 'max_price', 'unit', 'currency',
      'arrival_quantity', 'quantity_unit', 'source', 'fetched_at',
    ];
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = filteredRecords.map((r) =>
      [
        r.crop, r.variety || '', r.grade || '', r.state, r.district, r.market, r.date,
        r.minPrice, r.modalPrice, r.maxPrice, r.unit, r.currency,
        r.arrivalQuantity ?? '', r.quantityUnit ?? '', r.source, r.fetchedAt,
      ]
        .map(esc)
        .join(',')
    );
    const blob = new Blob([[header.join(','), ...rows].join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `agriflux_live_market_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const statusBadge =
    market?.classification === 'latest_verified' && !market.isStale
      ? { label: 'Latest Verified', cls: 'bg-[var(--af-sage-soft)] text-[var(--af-text)]' }
      : market?.classification === 'historical' || (market?.isStale && filteredRecords.length > 0)
        ? { label: 'Historical / Persisted', cls: 'bg-[var(--af-copper-soft)] text-[var(--af-copper)]' }
        : { label: 'Source Unavailable', cls: 'bg-[var(--af-surface-warm)] text-[var(--af-text-muted)]' };

  return (
    <div className="af-dash space-y-6">
      <SEO
        title="Live Market — AgriFlux"
        description="Verified AGMARKNET and CEDA mandi prices with commodity photography, flip-card details, comparisons, and honest seller checks."
      />

      {/* A. Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div>
          <h1 className="page-header flex items-center gap-2.5">
            <TrendingUp size={24} className="shrink-0" style={{ color: 'var(--af-heading-secondary)' }} />
            <span>{t('liveMarketPage.title', 'Live Market')}</span>
          </h1>
          <p className="text-sm font-normal text-[var(--af-text-secondary)] mt-1">
            {t(
              'liveMarketPage.subtitle',
              'Verified mandi reference prices across India. Inspect full source details on flip or check live seller availability.'
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold ${statusBadge.cls}`}>
            <Database size={12} />
            {statusBadge.label}
          </span>
          {market?.lastUpdatedAt && (
            <span className="text-[11px] af-mono text-[var(--af-text-muted)]">
              {new Date(market.lastUpdatedAt).toLocaleString(i18n.language)}
            </span>
          )}
          <button
            type="button"
            onClick={() => void fetchPrices(true)}
            disabled={loading}
            aria-label={t('liveMarketPage.refresh', 'Refresh market data')}
            title={t('liveMarketPage.refresh', 'Refresh market data')}
            className="af-btn-ghost h-9 w-9 rounded-full flex items-center justify-center disabled:opacity-50"
          >
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
          </button>
          {filteredRecords.length > 0 && (
            <button
              type="button"
              onClick={handleExportCsv}
              className="af-btn-ghost h-9 px-3 rounded-xl text-xs font-semibold flex items-center gap-1.5"
            >
              <Download size={14} />
              <span>CSV</span>
            </button>
          )}
        </div>
      </div>

      {/* B. Compact KPI Row (2x2 on mobile) */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-2.5 sm:gap-4">
        <div className="af-jewel-blue p-3 sm:p-5 space-y-1 sm:space-y-1.5 min-w-0">
          <div className="flex items-center justify-between text-[11px] sm:text-xs gap-1">
            <span className="af-jewel-title truncate">{t('liveMarketPage.kpiCommodities', 'Commodities Tracked')}</span>
            <Store size={15} className="text-[#e9c66e] shrink-0" />
          </div>
          <p className="af-jewel-value text-xl sm:text-3xl af-mono leading-none">
            {filteredRecords.length > 0 ? uniqueCommodities : '—'}
          </p>
          <p className="af-jewel-desc text-[11px]">{t('liveMarketPage.kpiRecords', 'Across {{count}} verified record(s)', { count: filteredRecords.length })}</p>
        </div>

        <div className="af-jewel-forest p-3 sm:p-5 space-y-1 sm:space-y-1.5 min-w-0">
          <div className="flex items-center justify-between text-[11px] sm:text-xs gap-1">
            <span className="af-jewel-title truncate">{t('liveMarketPage.kpiMarkets', 'Markets Covered')}</span>
            <Database size={15} className="text-[#e9c66e] shrink-0" />
          </div>
          <p className="af-jewel-value text-xl sm:text-3xl af-mono leading-none">
            {filteredRecords.length > 0 ? uniqueMarkets : '—'}
          </p>
          <p className="af-jewel-desc text-[11px]">{t('liveMarketPage.kpiStates', '{{count}} state(s) in current view', { count: options.states.length })}</p>
        </div>

        <div className="af-jewel-plum p-3 sm:p-5 space-y-1 sm:space-y-1.5 min-w-0">
          <div className="flex items-center justify-between text-[11px] sm:text-xs gap-1">
            <span className="af-jewel-title truncate">{t('liveMarketPage.kpiModal', 'Latest Modal Price')}</span>
            <TrendingUp size={15} className="text-[#e9c66e] shrink-0" />
          </div>
          <p className="af-jewel-value text-xl sm:text-3xl af-mono leading-none truncate">
            {latestModalLead ? formatInr(latestModalLead.modalPrice) : '—'}
          </p>
          <p className="af-jewel-desc text-[11px] truncate">
            {latestModalLead
              ? `${localizeCommodity(latestModalLead.crop, i18n.language)} · ${localizePlace(latestModalLead.market, i18n.language)}`
              : t('liveMarketPage.noObs', 'No observation loaded')}
          </p>
        </div>

        <div className="af-jewel-burgundy p-3 sm:p-5 space-y-1 sm:space-y-1.5 min-w-0">
          <div className="flex items-center justify-between text-[11px] sm:text-xs gap-1">
            <span className="af-jewel-title truncate">{t('liveMarketPage.kpiArrival', 'Arrival Quantity')}</span>
            <Package size={15} className="text-[#e9c66e] shrink-0" />
          </div>
          <p className="af-jewel-value text-xl sm:text-3xl af-mono leading-none truncate">
            {totalArrivalQty !== null ? totalArrivalQty.toLocaleString('en-IN') : 'N/A'}
          </p>
          <p className="text-[11px] text-[var(--af-text-muted)]">
            {totalArrivalQty !== null
              ? `${quantityRecords[0]?.quantityUnit || t('liveMarketPage.sourceUnits', 'source units')} (${quantityRecords.length})`
              : t('liveMarketPage.notSupplied', 'Not supplied by active provider')}
          </p>
        </div>
      </div>

      {/* C. Clean Filter Toolbar */}
      <section className="af-panel-secondary p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-[0.12em] text-[var(--af-text-secondary)] flex items-center gap-1.5">
            <Filter size={14} style={{ color: 'var(--af-gold)' }} />
            {t('liveMarketPage.filterTitle', 'Filter Observations')}{' '}
            {activeFiltersCount > 0
              ? `(${t('liveMarketPage.activeCount', '{{count}} active', { count: activeFiltersCount })})`
              : ''}
          </h2>
          {activeFiltersCount > 0 && (
            <button type="button" onClick={clearFilters} className="text-xs font-semibold af-link hover:underline flex items-center gap-1">
              <X size={13} /> {t('liveMarketPage.clearFilters', 'Clear Filters')}
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-2.5">
          <select value={cropFilter} onChange={(e) => { setCropFilter(e.target.value); setPage(1); }} aria-label={t('liveMarketPage.allCommodities', 'All Commodities')} className="af-input h-9 px-2.5 text-xs">
            <option value="">{t('liveMarketPage.allCommodities', 'All Commodities')}</option>
            {options.crops.map((v) => <option key={v} value={v}>{localizeCommodity(v, i18n.language)}</option>)}
          </select>
          <select value={varietyFilter} onChange={(e) => { setVarietyFilter(e.target.value); setPage(1); }} aria-label={t('liveMarketPage.allVarieties', 'All Varieties')} className="af-input h-9 px-2.5 text-xs">
            <option value="">{t('liveMarketPage.allVarieties', 'All Varieties')}</option>
            {options.varieties.map((v) => <option key={v} value={v}>{v}</option>)}
          </select>
          <select value={gradeFilter} onChange={(e) => { setGradeFilter(e.target.value); setPage(1); }} aria-label={t('liveMarketPage.allGrades', 'All Grades')} className="af-input h-9 px-2.5 text-xs">
            <option value="">{t('liveMarketPage.allGrades', 'All Grades')}</option>
            {options.grades.map((v) => <option key={v} value={v}>{v}</option>)}
          </select>
          <select value={stateFilter} onChange={(e) => { setStateFilter(e.target.value); setDistrictFilter(''); setMandiFilter(''); setPage(1); }} aria-label={t('liveMarketPage.allStates', 'All States')} className="af-input h-9 px-2.5 text-xs">
            <option value="">{t('liveMarketPage.allStates', 'All States')}</option>
            {options.states.map((v) => <option key={v} value={v}>{localizePlace(v, i18n.language)}</option>)}
          </select>
          <select value={districtFilter} onChange={(e) => { setDistrictFilter(e.target.value); setPage(1); }} aria-label={t('liveMarketPage.allDistricts', 'All Districts')} className="af-input h-9 px-2.5 text-xs">
            <option value="">{t('liveMarketPage.allDistricts', 'All Districts')}</option>
            {options.districts.map((v) => <option key={v} value={v}>{localizePlace(v, i18n.language)}</option>)}
          </select>
          <select value={mandiFilter} onChange={(e) => { setMandiFilter(e.target.value); setPage(1); }} aria-label={t('liveMarketPage.allMandis', 'All Mandis')} className="af-input h-9 px-2.5 text-xs">
            <option value="">{t('liveMarketPage.allMandis', 'All Mandis')}</option>
            {options.mandis.map((v) => <option key={v} value={v}>{localizePlace(v, i18n.language)}</option>)}
          </select>
          <div className="flex gap-1.5">
            <input type="date" value={fromDate} onChange={(e) => { setFromDate(e.target.value); setPage(1); }} aria-label="From arrival date" className="af-input h-9 px-2 text-[11px] flex-1 min-w-0 af-mono" />
            <input type="date" value={toDate} onChange={(e) => { setToDate(e.target.value); setPage(1); }} aria-label="To arrival date" className="af-input h-9 px-2 text-[11px] flex-1 min-w-0 af-mono" />
          </div>
        </div>
      </section>

      {error && (
        <div role="alert" className="af-panel p-4 border border-red-500/40 bg-red-500/10 flex items-center justify-between gap-3 text-xs text-red-700 dark:text-red-300">
          <span className="flex items-center gap-2 font-semibold"><AlertCircle size={16} /> {error}</span>
          <button type="button" onClick={() => void fetchPrices(true)} className="af-btn-ghost px-3 py-1 rounded-lg font-semibold shrink-0">{t('liveMarketPage.retry', 'Retry')}</button>
        </div>
      )}

      {loading && !market ? (
        <div className="af-panel py-14 text-center text-sm text-[var(--af-text-muted)]">
          {t('liveMarketPage.loading', 'Loading verified mandi price observations…')}
        </div>
      ) : !error && filteredRecords.length === 0 ? (
        <div className="af-panel p-8 text-center space-y-2">
          <p className="af-display text-base font-bold text-[var(--af-text)]">{t('liveMarketPage.noMatchesTitle', 'No matching verified records')}</p>
          <p className="text-xs text-[var(--af-text-secondary)]">
            {market?.message || t('liveMarketPage.noMatchesDesc', 'Adjust or clear your filters to view available mandi observations.')}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Primary Column — Commodity Photography + 180° Flip Card Grid */}
          <section className="xl:col-span-8 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="section-header text-lg text-[var(--af-heading-primary)]">
                {t('liveMarketPage.mandiDiscovery', 'Mandi Discovery')} ({filteredRecords.length})
              </h2>
              <span className="text-xs af-mono text-[var(--af-text-muted)]">
                {t('liveMarketPage.pageOf', 'Page {{page}} / {{total}}', { page, total: totalPages })}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 2xl:grid-cols-3 gap-4">
              {pagedRecords.map((r, idx) => {
                const cardId = `${r.crop}-${r.market}-${r.date}-${idx}`;
                const flipped = flippedId === cardId;
                const isCompared = effectiveCompareCrop === r.crop;
                const visual = getCommodityVisual(r.crop);

                return (
                  <div key={cardId} className={`af-flip-scene h-[360px] ${flipped ? 'is-flipped-scene' : ''}`}>
                    <div className={`af-flip-card ${flipped ? 'is-flipped' : ''}`}>
                      {/* FRONT FACE */}
                      <article className="af-flip-face af-flip-front" aria-hidden={flipped}>
                        {/* Real Optimized Agricultural Photo Header */}
                        <div className="relative h-36 w-full overflow-hidden bg-[var(--af-card-elevated)] shrink-0">
                          <img
                            src={visual.image}
                            alt={visual.alt}
                            loading="lazy"
                            className="w-full h-full object-cover object-center"
                          />
                          <div
                            className="absolute inset-0 bg-gradient-to-t from-black/55 via-black/10 to-transparent"
                            aria-hidden="true"
                          />
                          <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2">
                            <span className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-md bg-black/55 text-[#f3ebdd] backdrop-blur-sm">
                              {t(`liveMarketPage.cat.${visual.categoryKey}`, visual.category)}
                            </span>
                            <span className="text-[10px] af-mono px-2 py-0.5 rounded-md bg-black/55 text-[#f3ebdd] backdrop-blur-sm">
                              {r.date}
                            </span>
                          </div>
                        </div>

                        {/* Front Body */}
                        <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                          <div className="space-y-1.5 min-w-0">
                            <div>
                              <h3 className="af-display text-base font-bold text-[var(--af-text)] leading-snug truncate">
                                {localizeCommodity(r.crop, i18n.language)}
                              </h3>
                              <p className="text-xs font-normal text-[var(--af-text-secondary)] truncate">
                                {r.variety || t('liveMarketPage.standardVariety', 'Standard variety')}
                              </p>
                            </div>

                            <div className="flex items-baseline justify-between gap-2 pt-0.5">
                              <p className="af-display text-2xl font-bold text-[var(--af-text)] af-mono leading-none">
                                {formatInr(r.modalPrice)}
                              </p>
                              <span className="text-[11px] text-[var(--af-text-muted)] truncate">
                                {r.unit}
                              </span>
                            </div>

                            <p className="text-xs text-[var(--af-text-secondary)] truncate">
                              <strong className="font-medium text-[var(--af-text)]">
                                {localizePlace(r.market, i18n.language)}
                              </strong>{' '}
                              · {localizePlace(r.district, i18n.language)}
                            </p>
                          </div>

                          {/* EXACT Approved Front Buttons: Buy Now (left) | View Details (right) */}
                          <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[var(--af-border)]">
                            <button
                              type="button"
                              onClick={() => void handleBuyNow(r)}
                              className="af-btn-primary h-9 px-2.5 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                            >
                              <ShoppingBag size={13} />
                              {t('liveMarketPage.buyNow', 'Buy Now')}
                            </button>
                            <button
                              type="button"
                              onClick={() => setFlippedId(cardId)}
                              aria-expanded={flipped}
                              className="af-btn-ghost h-9 px-2.5 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                            >
                              <Info size={13} />
                              {t('liveMarketPage.viewDetails', 'View Details')}
                            </button>
                          </div>
                        </div>
                      </article>

                      {/* BACK FACE (Enlarged 180° Flipped View) */}
                      <article className="af-flip-face af-flip-back p-4 justify-between gap-2" aria-hidden={!flipped}>
                        <div className="space-y-2.5 overflow-y-auto af-scrollbar pr-0.5">
                          <div className="flex items-start justify-between gap-2 pb-2 border-b border-[var(--af-border)]">
                            <div className="min-w-0">
                              <h3 className="af-display text-sm font-bold text-[var(--af-text)] truncate">
                                {localizeCommodity(r.crop, i18n.language)}
                              </h3>
                              <p className="text-[11px] text-[var(--af-text-muted)] truncate">
                                {localizePlace(r.market, i18n.language)}, {localizePlace(r.district, i18n.language)}
                              </p>
                            </div>
                            <span className="text-[10px] af-mono text-[var(--af-text-muted)] shrink-0">{r.date}</span>
                          </div>

                          <div className="grid grid-cols-3 gap-1.5 text-center">
                            <div className="p-2 rounded-lg bg-[var(--af-card-botanical)]">
                              <p className="text-[9px] uppercase text-[var(--af-text-muted)]">{t('liveMarketPage.min', 'Min')}</p>
                              <p className="text-xs af-mono font-semibold text-[var(--af-text)]">{formatInr(r.minPrice)}</p>
                            </div>
                            <div className="p-2 rounded-lg bg-[var(--af-sage-soft)]">
                              <p className="text-[9px] uppercase text-[var(--af-text)]">{t('liveMarketPage.modal', 'Modal')}</p>
                              <p className="text-xs af-mono font-bold text-[var(--af-text)]">{formatInr(r.modalPrice)}</p>
                            </div>
                            <div className="p-2 rounded-lg bg-[var(--af-card-botanical)]">
                              <p className="text-[9px] uppercase text-[var(--af-text-muted)]">{t('liveMarketPage.max', 'Max')}</p>
                              <p className="text-xs af-mono font-semibold text-[var(--af-text)]">{formatInr(r.maxPrice)}</p>
                            </div>
                          </div>

                          <dl className="space-y-1.5 text-[11px]">
                            <div className="flex justify-between gap-2">
                              <dt className="text-[var(--af-text-muted)]">{t('liveMarketPage.variety', 'Variety')}</dt>
                              <dd className="font-medium text-[var(--af-text)] text-right truncate">{r.variety || t('liveMarketPage.notSpecified', 'Not specified')}</dd>
                            </div>
                            <div className="flex justify-between gap-2">
                              <dt className="text-[var(--af-text-muted)]">{t('liveMarketPage.grade', 'Grade')}</dt>
                              <dd className="font-medium text-[var(--af-text)] text-right truncate">{r.grade || t('liveMarketPage.notSpecified', 'Not specified')}</dd>
                            </div>
                            <div className="flex justify-between gap-2">
                              <dt className="text-[var(--af-text-muted)]">{t('liveMarketPage.arrivalQty', 'Arrival Qty')}</dt>
                              <dd className="af-mono text-[var(--af-text)]">
                                {typeof r.arrivalQuantity === 'number'
                                  ? `${r.arrivalQuantity} ${r.quantityUnit || ''}`.trim()
                                  : 'N/A'}
                              </dd>
                            </div>
                            <div className="flex justify-between gap-2">
                              <dt className="text-[var(--af-text-muted)]">{t('liveMarketPage.priceUnit', 'Price Unit')}</dt>
                              <dd className="af-mono text-[var(--af-text)] text-right">{r.unit} ({r.currency})</dd>
                            </div>
                            <div className="flex justify-between gap-2">
                              <dt className="text-[var(--af-text-muted)]">{t('liveMarketPage.source', 'Source')}</dt>
                              <dd className="text-[var(--af-text)] text-right truncate max-w-[60%]">{r.source}</dd>
                            </div>
                            <div className="flex justify-between gap-2">
                              <dt className="text-[var(--af-text-muted)]">{t('liveMarketPage.retrieved', 'Retrieved')}</dt>
                              <dd className="af-mono text-[10px] text-[var(--af-text-secondary)] text-right">
                                {new Date(r.fetchedAt).toLocaleString()}
                              </dd>
                            </div>
                          </dl>
                        </div>

                        {/* EXACT Approved Back Buttons: Back to Front | Compare */}
                        <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[var(--af-border)] shrink-0">
                          <button
                            type="button"
                            onClick={() => setFlippedId(null)}
                            className="af-btn-ghost h-9 px-2 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1 whitespace-nowrap"
                          >
                            <RotateCcw size={13} />
                            {t('liveMarketPage.backToFront', 'Back to Front')}
                          </button>
                          <button
                            type="button"
                            onClick={() => setCompareCrop(r.crop)}
                            aria-pressed={isCompared}
                            className={`h-9 px-2 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1 whitespace-nowrap transition-colors ${
                              isCompared
                                ? 'af-btn-primary'
                                : 'bg-[var(--af-card-interactive)] border border-[var(--af-primary)] text-[var(--af-text)]'
                            }`}
                          >
                            <GitCompare size={13} />
                            {isCompared
                              ? t('liveMarketPage.comparing', 'Comparing')
                              : t('liveMarketPage.compare', 'Compare')}
                          </button>
                        </div>
                      </article>
                    </div>
                  </div>
                );
              })}
            </div>

            {totalPages > 1 && (
              <div className="flex items-center justify-between gap-2 pt-2">
                <span className="text-xs text-[var(--af-text-muted)]">
                  Showing {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, filteredRecords.length)} of {filteredRecords.length}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={page === 1}
                    onClick={() => { setPage((p) => Math.max(1, p - 1)); setFlippedId(null); }}
                    className="af-btn-ghost h-9 px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-40"
                  >
                    <ChevronLeft size={14} /> {t('liveMarketPage.prev', 'Prev')}
                  </button>
                  <button
                    type="button"
                    disabled={page === totalPages}
                    onClick={() => { setPage((p) => Math.min(totalPages, p + 1)); setFlippedId(null); }}
                    className="af-btn-ghost h-9 px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-40"
                  >
                    {t('liveMarketPage.next', 'Next')} <ChevronRight size={14} />
                  </button>
                </div>
              </div>
            )}

            <div className="pt-2 border-t border-[var(--af-border)] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--af-text-muted)]">
              <span>
                {market?.attribution || 'Data source: Directorate of Marketing & Inspection (AGMARKNET / data.gov.in).'}
              </span>
              {usesCeda && (
                <span className="af-mono text-[10px] text-[var(--af-text-secondary)]">
                  CEDA Agmarknet (Ashoka University)
                </span>
              )}
            </div>
          </section>

          {/* Secondary Upper-Right Column — Comparison, Trend & Insights */}
          <aside className="xl:col-span-4 space-y-4">
            <section className="af-panel p-5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="section-header text-base text-[var(--af-heading-primary)] truncate">
                    {t('liveMarketPage.priceComparison', 'Price Comparison')}
                  </h2>
                  <p className="text-[11px] text-[var(--af-text-muted)]">
                    {effectiveCompareCrop || '—'} · {comparisonRows[0]?.unit || 'INR/Quintal'}
                  </p>
                </div>
                {options.crops.length > 1 && (
                  <select
                    value={effectiveCompareCrop}
                    onChange={(e) => setCompareCrop(e.target.value)}
                    aria-label="Select commodity to compare"
                    className="af-input h-8 px-2 text-xs max-w-[140px]"
                  >
                    {options.crops.map((c) => <option key={c} value={c}>{localizeCommodity(c, i18n.language)}</option>)}
                  </select>
                )}
              </div>

              {comparisonRows.length === 0 ? (
                <p className="text-xs text-[var(--af-text-muted)]">
                  {t('liveMarketPage.compareHint', 'Flip any card and click Compare to inspect comparable mandis.')}
                </p>
              ) : (
                <>
                  <div className="h-[190px] w-full" role="img" aria-label="Mandi price comparison bar chart">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={comparisonRows.slice(0, 6)}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--af-chart-grid)" />
                        <XAxis dataKey="market" tick={{ fontSize: 9, fill: 'var(--af-chart-axis)' }} axisLine={false} tickLine={false} />
                        <YAxis tick={{ fontSize: 9, fill: 'var(--af-chart-axis)' }} axisLine={false} tickLine={false} width={44} />
                        <Tooltip contentStyle={tooltipStyle} formatter={(v: unknown) => [formatInr(Number(v)), '']} />
                        <Legend wrapperStyle={{ fontSize: '10px' }} />
                        <Bar dataKey="minPrice" name="Min ₹" fill="var(--af-chart-4)" radius={[4, 4, 0, 0]} maxBarSize={14} />
                        <Bar dataKey="modalPrice" name="Modal ₹" fill="var(--af-chart-1)" radius={[4, 4, 0, 0]} maxBarSize={14} />
                        <Bar dataKey="maxPrice" name="Max ₹" fill="var(--af-chart-2)" radius={[4, 4, 0, 0]} maxBarSize={14} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>

                  <div className="overflow-x-auto af-scrollbar border-t border-[var(--af-border)] pt-2">
                    <table className="w-full text-[11px] min-w-[260px]">
                      <thead>
                        <tr className="text-left text-[10px] uppercase text-[var(--af-text-muted)]">
                          <th className="py-1 pr-2">Mandi</th>
                          <th className="py-1 pr-2 text-right">Min</th>
                          <th className="py-1 pr-2 text-right">Modal</th>
                          <th className="py-1 text-right">Max</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--af-border)]">
                        {comparisonRows.slice(0, 5).map((r, i) => (
                          <tr key={`${r.market}-${r.date}-${i}`}>
                            <td className="py-1.5 pr-2">
                              <p className="font-semibold text-[var(--af-text)] truncate max-w-[110px]">{localizePlace(r.market, i18n.language)}</p>
                              <p className="text-[10px] text-[var(--af-text-muted)] af-mono">{r.date}</p>
                            </td>
                            <td className="py-1.5 pr-2 text-right af-mono text-[var(--af-text-secondary)]">{formatInr(r.minPrice)}</td>
                            <td className="py-1.5 pr-2 text-right af-mono font-bold text-[var(--af-text)]">{formatInr(r.modalPrice)}</td>
                            <td className="py-1.5 text-right af-mono text-[var(--af-text-secondary)]">{formatInr(r.maxPrice)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </section>

            <section className="af-panel p-5 space-y-2.5">
              <div>
                  <h2 className="section-header text-base text-[var(--af-heading-primary)]">
                    {t('liveMarketPage.priceTrend', 'Price Trend')} ({effectiveCompareCrop ? localizeCommodity(effectiveCompareCrop, i18n.language) : '—'})
                  </h2>
                  <p className="text-[11px] text-[var(--af-text-muted)]">
                    {t('liveMarketPage.trendNote', 'Real dated observations only — no interpolation')}
                  </p>
              </div>
              {trendData.length >= 2 ? (
                <div className="h-[170px] w-full" role="img" aria-label="Commodity price trend line chart">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={trendData}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--af-chart-grid)" />
                      <XAxis dataKey="date" tick={{ fontSize: 10, fill: 'var(--af-chart-axis)' }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fontSize: 10, fill: 'var(--af-chart-axis)' }} axisLine={false} tickLine={false} width={44} />
                      <Tooltip contentStyle={tooltipStyle} formatter={(v: unknown) => [formatInr(Number(v)), 'Avg Modal']} />
                      <Line type="monotone" dataKey="avgModal" stroke="var(--af-chart-1)" strokeWidth={2.5} dot={{ r: 3, fill: 'var(--af-chart-2)' }} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="af-tile p-3 text-xs text-[var(--af-text-secondary)] flex items-start gap-2">
                  <Info size={15} className="shrink-0 mt-0.5" style={{ color: 'var(--af-teal)' }} />
                  <span>Single observation date returned ({comparisonRows[0]?.date || '—'}). Trend lines activate automatically when multiple dates are persisted.</span>
                </div>
              )}
            </section>

            <section className="af-panel-editorial p-5 space-y-3">
              <div>
                <h2 className="section-header text-base text-[var(--af-heading-primary)]">
                  {t('liveMarketPage.insightsTitle', 'Market Insights')}
                </h2>
                <p className="text-[11px] text-[var(--af-text-secondary)]">
                  {t('liveMarketPage.insightsNote', 'Comparable records only. Never forecasts future mandi prices.')}
                </p>
              </div>
              {insights.length === 0 ? (
                <p className="text-xs text-[var(--af-text-secondary)]">Insufficient comparable data for an evidence-backed insight.</p>
              ) : (
                <div className="space-y-2.5">
                  {insights.map((ins) => (
                    <article key={ins.id} className="af-tile-sub p-3 space-y-1 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-semibold text-[var(--af-text)]">{localizeCommodity(ins.commodity, i18n.language)}</p>
                        <span className="text-[10px] af-mono text-[var(--af-text-muted)] shrink-0">{ins.date}</span>
                      </div>
                      <p className="text-[11px] af-mono font-medium" style={{ color: 'var(--af-primary)' }}>{ins.values}</p>
                      <p className="text-[11px] text-[var(--af-text-secondary)] leading-relaxed">{ins.detail}</p>
                      <p className="text-[10px] text-[var(--af-text-muted)] truncate">{ins.scope}</p>
                    </article>
                  ))}
                </div>
              )}
            </section>
          </aside>
        </div>
      )}

      {/* Honest Two-Step Buy Now / Seller Inventory Modal */}
      {buyRecord && (
        <div
          className="fixed inset-0 z-[120] bg-black/50 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="buy-modal-title"
          onClick={() => setBuyRecord(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-[var(--af-border-strong)] bg-[var(--af-surface-popover)] p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[10px] af-mono uppercase tracking-wider text-[var(--af-text-muted)]">
                  Live Seller Verification
                </p>
                <h2 id="buy-modal-title" className="af-display text-lg font-bold text-[var(--af-text)]">
                  {localizeCommodity(buyRecord.crop, i18n.language)}
                </h2>
                <p className="text-xs text-[var(--af-text-secondary)]">
                  Reference mandi rate: {formatInr(buyRecord.modalPrice)} ({buyRecord.unit})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBuyRecord(null)}
                aria-label="Close purchase enquiry dialog"
                className="p-1.5 rounded-lg text-[var(--af-text-muted)] hover:text-[var(--af-text)] hover:bg-[var(--af-card-botanical)]"
              >
                <X size={18} />
              </button>
            </div>

            {buyStep === 'loading' && (
              <div className="py-6 flex items-center justify-center gap-2 text-xs text-[var(--af-text-secondary)]">
                <Loader2 size={16} className="animate-spin" style={{ color: 'var(--af-primary)' }} />
                Checking active marketplace seller listings…
              </div>
            )}

            {buyStep === 'none' && (
              <div className="space-y-3 text-xs text-[var(--af-text-secondary)] leading-relaxed">
                <div className="p-3.5 rounded-xl bg-[var(--af-copper-soft)] border border-[var(--af-copper)]/35 text-[var(--af-text)] space-y-1">
                  <p className="font-semibold">No verified seller listing available</p>
                  <p className="text-[var(--af-text-secondary)]">
                    {enquiryError ||
                      'AGMARKNET and CEDA price records reflect mandi reference rates — not active seller inventory or purchase availability. No checkout or fake order was created.'}
                  </p>
                </div>
                <div className="flex justify-end">
                  <button type="button" onClick={() => setBuyRecord(null)} className="af-btn-primary h-9 px-4 rounded-xl text-xs font-semibold">
                    Close
                  </button>
                </div>
              </div>
            )}

            {buyStep === 'select' && selectedListing && (
              <div className="space-y-3 text-xs">
                <p className="text-[var(--af-text-secondary)]">
                  Step 1 of 2 — Select a real active seller listing and quantity to send an enquiry.
                </p>
                <div className="space-y-2 max-h-40 overflow-y-auto af-scrollbar">
                  {matchedListings.map((l) => (
                    <button
                      key={l._id}
                      type="button"
                      onClick={() => setSelectedListing(l)}
                      className={`w-full text-left p-3 rounded-xl border transition-colors ${
                        selectedListing._id === l._id
                          ? 'bg-[var(--af-card-interactive)] border-[var(--af-primary)]'
                          : 'bg-[var(--af-card-botanical)] border-[var(--af-border)]'
                      }`}
                    >
                      <p className="font-semibold text-[var(--af-text)]">{l.name}</p>
                      <p className="text-[11px] text-[var(--af-text-secondary)]">
                        Seller: {l.sellerDisplayName} · {l.location}
                      </p>
                      <p className="text-[11px] af-mono mt-0.5 text-[var(--af-text)]">
                        {formatInr(l.priceInr)} / {l.pricingUnit} · {l.availableQuantity} {l.quantityUnit} in stock
                      </p>
                    </button>
                  ))}
                </div>
                <label className="block space-y-1">
                  <span className="font-medium text-[var(--af-text)]">Requested Quantity ({selectedListing.quantityUnit})</span>
                  <input
                    type="number"
                    min={1}
                    max={Math.max(1, selectedListing.availableQuantity)}
                    value={enquiryQty}
                    onChange={(e) => setEnquiryQty(Math.max(1, Number(e.target.value) || 1))}
                    className="af-input w-full h-9 px-3 text-xs af-mono"
                  />
                </label>
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setBuyRecord(null)} className="af-btn-ghost h-9 px-3 rounded-xl font-semibold">Cancel</button>
                  <button type="button" onClick={() => setBuyStep('confirm')} className="af-btn-primary h-9 px-4 rounded-xl font-semibold">Continue</button>
                </div>
              </div>
            )}

            {buyStep === 'confirm' && selectedListing && (
              <div className="space-y-3 text-xs">
                <p className="text-[var(--af-text-secondary)]">
                  Step 2 of 2 — Confirm your seller enquiry. Payment is handled directly with the seller after confirmation.
                </p>
                <div className="p-3 rounded-xl bg-[var(--af-card-botanical)] border border-[var(--af-border)] space-y-1">
                  <p className="font-semibold text-[var(--af-text)]">{selectedListing.name}</p>
                  <p>Seller: {selectedListing.sellerDisplayName}</p>
                  <p className="af-mono">Qty: {enquiryQty} {selectedListing.quantityUnit} · Unit Price: {formatInr(selectedListing.priceInr)}</p>
                </div>
                <textarea
                  rows={2}
                  value={enquiryNote}
                  onChange={(e) => setEnquiryNote(e.target.value)}
                  placeholder="Optional delivery or pickup note…"
                  className="af-input w-full p-2.5 text-xs"
                />
                {enquiryError && (
                  <p className="text-red-600 dark:text-red-400 font-medium">{enquiryError}</p>
                )}
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setBuyStep('select')} className="af-btn-ghost h-9 px-3 rounded-xl font-semibold">Back</button>
                  <button
                    type="button"
                    disabled={enquirySubmitting}
                    onClick={() => void handleSubmitEnquiry()}
                    className="af-btn-primary h-9 px-4 rounded-xl font-semibold disabled:opacity-50"
                  >
                    {enquirySubmitting ? 'Sending…' : 'Send Enquiry'}
                  </button>
                </div>
              </div>
            )}

            {buyStep === 'done' && (
              <div className="space-y-3 text-xs">
                <div className="p-3.5 rounded-xl bg-[var(--af-sage-soft)] text-[var(--af-text)] font-medium">
                  Enquiry recorded with the seller. Track its status in the Marketplace enquiry records.
                </div>
                <div className="flex justify-end">
                  <button type="button" onClick={() => setBuyRecord(null)} className="af-btn-primary h-9 px-4 rounded-xl font-semibold">Done</button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default LiveMarket;
