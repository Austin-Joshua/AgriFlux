import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, Package, Plus, RefreshCw, TrendingUp, Wallet } from 'lucide-react';
import { API_URL } from '../config';
import { getFriendlyApiError } from '../utils/apiError';
import SEO from '../components/SEO';
import FieldSelector, { SelectedFieldContext } from '../components/FieldSelector';
import {
  formatLocalizedCurrency,
  formatLocalizedDate,
  formatLocalizedNumber,
} from '../utils/localeFormat';
import { getOptionalAuthHeaders } from '../lib/authToken';
import { useAuth } from '../context/AuthContext';

interface FinanceData {
  summary: {
    totalExpenses: number;
    actualRevenue: number;
    estimatedRevenue: number;
    netRecordedMargin: number;
    lowStockCount: number;
    currency: string;
  };
  expenses: Array<{
    _id: string;
    category: string;
    description: string;
    amount: number;
    transactionDate: string;
  }>;
  revenues: Array<{
    _id: string;
    crop: string;
    quantity: number;
    unit: string;
    totalAmount: number;
    status: string;
    saleDate: string;
  }>;
  inventory: Array<{
    _id: string;
    name: string;
    category: string;
    quantity: number;
    unit: string;
    lowStockThreshold: number;
  }>;
}

const EXPENSE_CATEGORIES = [
  'seeds',
  'fertilizer',
  'crop_protection',
  'labour',
  'irrigation',
  'machinery',
  'equipment_rental',
  'transport',
  'other',
];

const FINANCE_CACHE_TTL_MS = 60_000;
let financeSummaryCache: { key: string; at: number; data: FinanceData | null } | null = null;

const Finance: React.FC = () => {
  const { user } = useAuth();
  const { t, i18n } = useTranslation();
  const [selectedCtx, setSelectedCtx] = useState<SelectedFieldContext>({
    farm: null,
    field: null,
    coordinates: null,
  });
  const [data, setData] = useState<FinanceData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [tab, setTab] = useState<'expenses' | 'inventory' | 'revenue'>('expenses');

  const [expForm, setExpForm] = useState({
    category: 'seeds',
    description: '',
    amount: '',
    transactionDate: new Date().toISOString().slice(0, 10),
  });
  const [invForm, setInvForm] = useState({
    name: '',
    category: 'seed',
    quantity: '',
    unit: 'kg',
    lowStockThreshold: '5',
  });
  const [revForm, setRevForm] = useState({
    crop: 'Rice',
    quantity: '',
    unit: 'quintal',
    pricePerUnit: '',
    saleDate: new Date().toISOString().slice(0, 10),
    status: 'actual',
  });

  const authHeaders = () => getOptionalAuthHeaders();

  const loadData = useCallback(async () => {
    const cacheKey = user?.id || 'anon';
    if (
      financeSummaryCache &&
      financeSummaryCache.key === cacheKey &&
      Date.now() - financeSummaryCache.at < FINANCE_CACHE_TTL_MS
    ) {
      setData(financeSummaryCache.data);
      setLoading(false);
    } else {
      setLoading(true);
    }
    setError(null);
    try {
      const res = await axios.get(`${API_URL}/finance/summary`, {
        headers: authHeaders(),
        timeout: 8000,
      });
      const next = res.data?.data || null;
      setData(next);
      financeSummaryCache = { key: cacheKey, at: Date.now(), data: next };
    } catch (err: unknown) {
      setError(getFriendlyApiError(err, t('financePage.loadError', 'Failed to load data.')));
    } finally {
      setLoading(false);
    }
  }, [t, user?.id]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCtx.farm?._id)
      return setError(t('financePage.selectFarmFirst', 'Select a farm first.'));
    setError(null);
    setNotice(null);
    try {
      await axios.post(
        `${API_URL}/finance/expenses`,
        { farmId: selectedCtx.farm._id, ...expForm, amount: Number(expForm.amount) },
        { headers: authHeaders() }
      );
      setExpForm({ ...expForm, description: '', amount: '' });
      setNotice(t('financePage.expenseSaved', 'Expense recorded.'));
      await loadData();
    } catch (err: unknown) {
      setError(getFriendlyApiError(err, t('common.error', 'Error.')));
    }
  };

  const handleAddInventory = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      await axios.post(`${API_URL}/finance/inventory`, invForm, { headers: authHeaders() });
      setInvForm({ ...invForm, name: '', quantity: '' });
      setNotice(t('financePage.inventorySaved', 'Inventory item saved.'));
      await loadData();
    } catch (err: unknown) {
      setError(getFriendlyApiError(err, t('common.error', 'Error.')));
    }
  };

  const handleAddRevenue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCtx.farm?._id)
      return setError(t('financePage.selectFarmFirst', 'Select a farm first.'));
    setError(null);
    setNotice(null);
    try {
      await axios.post(
        `${API_URL}/finance/revenues`,
        { farmId: selectedCtx.farm._id, ...revForm },
        { headers: authHeaders() }
      );
      setRevForm({ ...revForm, quantity: '', pricePerUnit: '' });
      setNotice(t('financePage.revenueSaved', 'Revenue recorded.'));
      await loadData();
    } catch (err: unknown) {
      setError(getFriendlyApiError(err, t('common.error', 'Error.')));
    }
  };

  const s = data?.summary;
  const currency = s?.currency || 'INR';

  const kpis = [
    {
      id: 'fin-expenses',
      label: t('financePage.totalExpenses', 'Total Expenses'),
      value: formatLocalizedCurrency(s ? s.totalExpenses : 0, i18n.language, currency),
      note: t('financePage.outflowNote', 'Recorded input & labour spend'),
      jewel: 'af-jewel-burgundy',
      icon: Wallet,
    },
    {
      id: 'fin-revenue',
      label: t('financePage.actualRevenue', 'Actual Revenue'),
      value: formatLocalizedCurrency(s ? s.actualRevenue : 0, i18n.language, currency),
      note: t('financePage.revenueNote', 'Confirmed harvest sales'),
      jewel: 'af-jewel-forest',
      icon: TrendingUp,
    },
    {
      id: 'fin-margin',
      label: t('financePage.netMargin', 'Net Margin'),
      value: formatLocalizedCurrency(s ? s.netRecordedMargin : 0, i18n.language, currency),
      note:
        s && s.estimatedRevenue > 0
          ? t('financePage.estRevNote', 'Estimated pipeline: {{amt}}', {
              amt: formatLocalizedCurrency(s.estimatedRevenue, i18n.language, currency),
            })
          : t('financePage.marginNote', 'Actual revenue minus expenses'),
      jewel: s && s.netRecordedMargin < 0 ? 'af-jewel-burgundy' : 'af-jewel-blue',
      icon: TrendingUp,
    },
    {
      id: 'fin-lowstock',
      label: t('financePage.lowStock', 'Low-Stock Items'),
      value: formatLocalizedNumber(s ? s.lowStockCount : 0, i18n.language),
      note: t('financePage.lowStockNote', 'At or below reorder threshold'),
      jewel: 'af-jewel-plum',
      icon: AlertTriangle,
    },
  ];

  return (
    <div className="af-dash space-y-5">
      <SEO
        title={`${t('financePage.title', 'Expenses, Inventory & Revenue')} — AgriFlux`}
        description="Farm expenses, stock, and revenue."
      />

      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <h1 className="page-header flex items-center gap-2.5">
            <Wallet style={{ color: 'var(--af-heading-secondary)' }} size={24} />
            <span>{t('financePage.title', 'Expenses, Inventory & Revenue')}</span>
          </h1>
          <p className="text-sm text-[var(--af-text-secondary)] mt-1">
            {t(
              'financePage.subtitle',
              'Track real farm expenses, stock movements, and actual vs. estimated harvest revenue.'
            )}
          </p>
        </div>
        <div className="flex flex-nowrap items-center gap-2 w-full lg:w-auto shrink-0">
          <FieldSelector onChange={setSelectedCtx} className="flex-1 min-w-0" />
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadData()}
            title={t('common.refresh', 'Refresh')}
            aria-label={t('common.refresh', 'Refresh')}
            className="af-btn-ghost h-9 w-9 rounded-full flex items-center justify-center shrink-0 disabled:opacity-50"
          >
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="p-3 rounded-xl border text-xs font-semibold"
          style={{
            backgroundColor: 'var(--af-burgundy-soft)',
            borderColor: 'var(--af-burgundy-highlight)',
            color: 'var(--af-text)',
          }}
        >
          {error}
        </div>
      )}
      {notice && (
        <div
          className="p-3 rounded-xl border text-xs font-semibold"
          style={{
            backgroundColor: 'var(--af-emerald-soft)',
            borderColor: 'var(--af-emerald)',
            color: 'var(--af-text)',
          }}
        >
          {notice}
        </div>
      )}

      {/* Exactly 4 Jewel-Tone KPI Cards (2x2 on mobile) */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-2.5 sm:gap-3">
        {kpis.map((k) => {
          const Icon = k.icon;
          return (
            <div
              key={k.id}
              className={`${k.jewel} p-3 sm:p-4 flex flex-col justify-between gap-1.5 sm:gap-2 min-w-0`}
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="af-jewel-title text-[11px] sm:text-xs truncate">{k.label}</span>
                <Icon size={15} className="text-[#e9c66e] opacity-90 shrink-0" />
              </div>
              <p className="af-jewel-value af-mono text-xl sm:text-2xl leading-none truncate">
                {k.value}
              </p>
              <p className="af-jewel-desc text-[10.5px] sm:text-[11.5px] leading-snug line-clamp-2">
                {k.note}
              </p>
            </div>
          );
        })}
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            ['expenses', t('financePage.tabExpenses', 'Expenses')],
            ['inventory', t('financePage.tabInventory', 'Inventory')],
            ['revenue', t('financePage.tabRevenue', 'Harvest Revenue')],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors ${
              tab === k ? 'af-btn-primary' : 'af-btn-ghost'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {loading && !data ? (
        <div className="af-panel py-10 text-center text-xs text-[var(--af-text-muted)]">
          {t('financePage.loading', 'Loading records…')}
        </div>
      ) : (
        <>
          {tab === 'expenses' && (
            <div className="af-panel p-4 sm:p-5 space-y-4">
              <form
                onSubmit={handleAddExpense}
                className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs"
              >
                <select
                  aria-label={t('financePage.tabExpenses', 'Expenses')}
                  value={expForm.category}
                  onChange={(e) => setExpForm({ ...expForm, category: e.target.value })}
                  className="af-input px-3 py-2 capitalize"
                >
                  {EXPENSE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c.replace(/_/g, ' ')}
                    </option>
                  ))}
                </select>
                <input
                  required
                  aria-label={t('financePage.descPlaceholder', 'Description')}
                  placeholder={t('financePage.descPlaceholder', 'Description')}
                  value={expForm.description}
                  onChange={(e) => setExpForm({ ...expForm, description: e.target.value })}
                  className="af-input px-3 py-2"
                />
                <input
                  required
                  type="number"
                  min="0"
                  step="any"
                  aria-label={t('financePage.amountPlaceholder', 'Amount (INR)')}
                  placeholder={t('financePage.amountPlaceholder', 'Amount (INR)')}
                  value={expForm.amount}
                  onChange={(e) => setExpForm({ ...expForm, amount: e.target.value })}
                  className="af-input af-mono px-3 py-2"
                />
                <button
                  type="submit"
                  className="af-btn-primary px-4 py-2 rounded-xl flex items-center justify-center gap-1.5"
                >
                  <Plus size={14} /> {t('financePage.addExpense', 'Add Expense')}
                </button>
              </form>
              {data?.expenses.length === 0 ? (
                <p className="text-xs text-[var(--af-text-muted)] py-4 text-center">
                  {t('financePage.noExpenses', 'No expenses recorded yet.')}
                </p>
              ) : (
                <div className="space-y-2">
                  {data?.expenses.map((ex) => (
                    <div
                      key={ex._id}
                      className="af-tile px-3.5 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2"
                    >
                      <span className="text-[var(--af-text-secondary)]">
                        <strong className="text-[var(--af-text)]">{ex.description}</strong> ·{' '}
                        <span className="capitalize">{ex.category.replace(/_/g, ' ')}</span> ·{' '}
                        <span className="af-mono">
                          {formatLocalizedDate(ex.transactionDate, i18n.language)}
                        </span>
                      </span>
                      <span
                        className="af-mono font-bold"
                        style={{ color: 'var(--af-burgundy-highlight)' }}
                      >
                        {formatLocalizedCurrency(ex.amount, i18n.language, currency)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'inventory' && (
            <div className="af-panel p-4 sm:p-5 space-y-4">
              <form
                onSubmit={handleAddInventory}
                className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs"
              >
                <input
                  required
                  aria-label={t('financePage.itemPlaceholder', 'Item name (e.g. Paddy Seed)')}
                  placeholder={t('financePage.itemPlaceholder', 'Item name (e.g. Paddy Seed)')}
                  value={invForm.name}
                  onChange={(e) => setInvForm({ ...invForm, name: e.target.value })}
                  className="af-input px-3 py-2"
                />
                <input
                  required
                  type="number"
                  min="0"
                  aria-label={t('financePage.qtyPlaceholder', 'Quantity')}
                  placeholder={t('financePage.qtyPlaceholder', 'Quantity')}
                  value={invForm.quantity}
                  onChange={(e) => setInvForm({ ...invForm, quantity: e.target.value })}
                  className="af-input af-mono px-3 py-2"
                />
                <input
                  required
                  aria-label={t('financePage.unitPlaceholder', 'Unit (kg, litres)')}
                  placeholder={t('financePage.unitPlaceholder', 'Unit (kg, litres)')}
                  value={invForm.unit}
                  onChange={(e) => setInvForm({ ...invForm, unit: e.target.value })}
                  className="af-input px-3 py-2"
                />
                <button
                  type="submit"
                  className="af-btn-primary px-4 py-2 rounded-xl flex items-center justify-center gap-1.5"
                >
                  <Package size={14} /> {t('financePage.addStock', 'Add Stock')}
                </button>
              </form>
              {data?.inventory.length === 0 ? (
                <p className="text-xs text-[var(--af-text-muted)] py-4 text-center">
                  {t('financePage.noInventory', 'No inventory items added yet.')}
                </p>
              ) : (
                <div className="space-y-2">
                  {data?.inventory.map((it) => {
                    const isLow = it.lowStockThreshold > 0 && it.quantity <= it.lowStockThreshold;
                    return (
                      <div
                        key={it._id}
                        className="af-tile px-3.5 py-2.5 text-xs flex items-center justify-between gap-2"
                      >
                        <span className="font-bold text-[var(--af-text)]">{it.name}</span>
                        <span className="af-mono text-[var(--af-text-secondary)] flex items-center gap-2">
                          {formatLocalizedNumber(it.quantity, i18n.language)} {it.unit}
                          {isLow && (
                            <span className="af-badge-gold px-2 py-0.5 rounded-full text-[10px] font-semibold">
                              {t('financePage.lowStockBadge', 'LOW STOCK')}
                            </span>
                          )}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {tab === 'revenue' && (
            <div className="af-panel p-4 sm:p-5 space-y-4">
              <form
                onSubmit={handleAddRevenue}
                className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 text-xs"
              >
                <input
                  required
                  aria-label={t('financePage.cropPlaceholder', 'Crop')}
                  placeholder={t('financePage.cropPlaceholder', 'Crop')}
                  value={revForm.crop}
                  onChange={(e) => setRevForm({ ...revForm, crop: e.target.value })}
                  className="af-input px-3 py-2"
                />
                <input
                  required
                  type="number"
                  min="0"
                  aria-label={t('financePage.qtyPlaceholder', 'Quantity')}
                  placeholder={t('financePage.qtyPlaceholder', 'Quantity')}
                  value={revForm.quantity}
                  onChange={(e) => setRevForm({ ...revForm, quantity: e.target.value })}
                  className="af-input af-mono px-3 py-2"
                />
                <input
                  required
                  type="number"
                  min="0"
                  aria-label={t('financePage.pricePlaceholder', 'Price / unit')}
                  placeholder={t('financePage.pricePlaceholder', 'Price / unit')}
                  value={revForm.pricePerUnit}
                  onChange={(e) => setRevForm({ ...revForm, pricePerUnit: e.target.value })}
                  className="af-input af-mono px-3 py-2"
                />
                <select
                  aria-label={t('financePage.tabRevenue', 'Harvest Revenue')}
                  value={revForm.status}
                  onChange={(e) => setRevForm({ ...revForm, status: e.target.value })}
                  className="af-input px-3 py-2"
                >
                  <option value="actual">{t('financePage.actualSale', 'Actual Sale')}</option>
                  <option value="estimated">{t('financePage.estimated', 'Estimated')}</option>
                </select>
                <button
                  type="submit"
                  className="af-btn-primary px-4 py-2 rounded-xl flex items-center justify-center gap-1.5"
                >
                  <TrendingUp size={14} /> {t('financePage.recordBtn', 'Record')}
                </button>
              </form>
              {data?.revenues.length === 0 ? (
                <p className="text-xs text-[var(--af-text-muted)] py-4 text-center">
                  {t('financePage.noRevenue', 'No harvest revenue recorded yet.')}
                </p>
              ) : (
                <div className="space-y-2">
                  {data?.revenues.map((r) => (
                    <div
                      key={r._id}
                      className="af-tile px-3.5 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2"
                    >
                      <span className="text-[var(--af-text-secondary)]">
                        <strong className="text-[var(--af-text)]">{r.crop}</strong> ·{' '}
                        <span className="af-mono">
                          {formatLocalizedNumber(r.quantity, i18n.language)}
                        </span>{' '}
                        {r.unit} ({r.status})
                      </span>
                      <span className="af-mono font-bold" style={{ color: 'var(--af-emerald)' }}>
                        {formatLocalizedCurrency(r.totalAmount, i18n.language, currency)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default Finance;
