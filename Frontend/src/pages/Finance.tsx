import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { Package, Plus, RefreshCw, TrendingUp, Wallet } from 'lucide-react';
import { API_URL } from '../config';
import SEO from '../components/SEO';
import FieldSelector, { SelectedFieldContext } from '../components/FieldSelector';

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

const Finance: React.FC = () => {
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

  const authHeaders = () => ({
    Authorization: `Bearer ${localStorage.getItem('agriflux-token') || ''}`,
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await axios.get(`${API_URL}/finance/summary`, {
        headers: authHeaders(),
        timeout: 8000,
      });
      setData(res.data?.data || null);
    } catch (err: unknown) {
      setError(
        axios.isAxiosError(err) ? err.response?.data?.message || err.message : 'Failed to load data.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCtx.farm?._id) return setError('Select a farm first.');
    setError(null);
    setNotice(null);
    try {
      await axios.post(
        `${API_URL}/finance/expenses`,
        { farmId: selectedCtx.farm._id, ...expForm, amount: Number(expForm.amount) },
        { headers: authHeaders() }
      );
      setExpForm({ ...expForm, description: '', amount: '' });
      setNotice('Expense recorded.');
      await loadData();
    } catch (err: unknown) {
      setError(axios.isAxiosError(err) ? err.response?.data?.message || err.message : 'Error.');
    }
  };

  const handleAddInventory = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      await axios.post(`${API_URL}/finance/inventory`, invForm, { headers: authHeaders() });
      setInvForm({ ...invForm, name: '', quantity: '' });
      setNotice('Inventory item saved.');
      await loadData();
    } catch (err: unknown) {
      setError(axios.isAxiosError(err) ? err.response?.data?.message || err.message : 'Error.');
    }
  };

  const handleAddRevenue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCtx.farm?._id) return setError('Select a farm first.');
    setError(null);
    setNotice(null);
    try {
      await axios.post(
        `${API_URL}/finance/revenues`,
        { farmId: selectedCtx.farm._id, ...revForm },
        { headers: authHeaders() }
      );
      setRevForm({ ...revForm, quantity: '', pricePerUnit: '' });
      setNotice('Revenue recorded.');
      await loadData();
    } catch (err: unknown) {
      setError(axios.isAxiosError(err) ? err.response?.data?.message || err.message : 'Error.');
    }
  };

  const s = data?.summary;

  return (
    <div className="space-y-6">
      <SEO title="Finance & Inventory — AgriFlux" description="Farm expenses, stock, and revenue." />

      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-gray-900 dark:text-white tracking-tight flex items-center gap-2">
            <Wallet className="text-primary-600" size={24} /> Expenses, Inventory &amp; Revenue
          </h1>
          <p className="text-sm text-gray-500">
            Track real farm expenses, stock movements, and actual vs. estimated harvest revenue.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <FieldSelector onChange={setSelectedCtx} />
          <button
            type="button"
            onClick={() => void loadData()}
            className="px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 text-xs font-bold flex items-center gap-1.5"
          >
            <RefreshCw size={14} /> Refresh
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-bold text-red-700">
          {error}
        </div>
      )}
      {notice && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-700">
          {notice}
        </div>
      )}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="card p-4">
          <p className="text-[10px] font-bold uppercase text-gray-400">Total Expenses</p>
          <p className="text-xl font-black text-red-600">₹{s ? s.totalExpenses : 0}</p>
        </div>
        <div className="card p-4">
          <p className="text-[10px] font-bold uppercase text-gray-400">Actual Revenue</p>
          <p className="text-xl font-black text-emerald-600">₹{s ? s.actualRevenue : 0}</p>
        </div>
        <div className="card p-4">
          <p className="text-[10px] font-bold uppercase text-gray-400">Net Margin</p>
          <p className="text-xl font-black text-gray-900 dark:text-white">
            ₹{s ? s.netRecordedMargin : 0}
          </p>
        </div>
        <div className="card p-4">
          <p className="text-[10px] font-bold uppercase text-gray-400">Low-Stock Items</p>
          <p className="text-xl font-black text-amber-600">{s ? s.lowStockCount : 0}</p>
        </div>
      </div>

      <div className="flex gap-1.5 border-b border-gray-200 dark:border-gray-800 pb-2">
        {(
          [
            ['expenses', 'Expenses'],
            ['inventory', 'Inventory'],
            ['revenue', 'Harvest Revenue'],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold ${
              tab === k ? 'bg-primary-600 text-white' : 'text-gray-600 dark:text-gray-300'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {loading && !data ? (
        <div className="card py-8 text-center text-xs text-gray-400">Loading records…</div>
      ) : (
        <>
          {tab === 'expenses' && (
            <div className="card space-y-4">
              <form onSubmit={handleAddExpense} className="grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs">
                <select
                  value={expForm.category}
                  onChange={(e) => setExpForm({ ...expForm, category: e.target.value })}
                  className="px-3 py-2 rounded-xl border bg-white dark:bg-gray-800"
                >
                  {['seeds', 'fertilizer', 'crop_protection', 'labour', 'irrigation', 'machinery', 'equipment_rental', 'transport', 'other'].map((c) => (
                    <option key={c} value={c}>{c.replace(/_/g, ' ')}</option>
                  ))}
                </select>
                <input
                  required
                  placeholder="Description"
                  value={expForm.description}
                  onChange={(e) => setExpForm({ ...expForm, description: e.target.value })}
                  className="px-3 py-2 rounded-xl border bg-white dark:bg-gray-800"
                />
                <input
                  required
                  type="number"
                  min="0"
                  step="any"
                  placeholder="Amount (INR)"
                  value={expForm.amount}
                  onChange={(e) => setExpForm({ ...expForm, amount: e.target.value })}
                  className="px-3 py-2 rounded-xl border bg-white dark:bg-gray-800"
                />
                <button type="submit" className="btn-primary px-4 py-2 rounded-xl font-black flex items-center justify-center gap-1">
                  <Plus size={14} /> Add Expense
                </button>
              </form>
              {data?.expenses.length === 0 ? (
                <p className="text-xs text-gray-400">No expenses recorded yet.</p>
              ) : (
                <div className="space-y-2">
                  {data?.expenses.map((ex) => (
                    <div key={ex._id} className="p-2.5 rounded-xl border text-xs flex justify-between">
                      <span>
                        <strong>{ex.description}</strong> • {ex.category.replace(/_/g, ' ')} •{' '}
                        {new Date(ex.transactionDate).toISOString().slice(0, 10)}
                      </span>
                      <span className="font-bold text-red-600">₹{ex.amount}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'inventory' && (
            <div className="card space-y-4">
              <form onSubmit={handleAddInventory} className="grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs">
                <input
                  required
                  placeholder="Item name (e.g. Paddy Seed)"
                  value={invForm.name}
                  onChange={(e) => setInvForm({ ...invForm, name: e.target.value })}
                  className="px-3 py-2 rounded-xl border bg-white dark:bg-gray-800"
                />
                <input
                  required
                  type="number"
                  min="0"
                  placeholder="Quantity"
                  value={invForm.quantity}
                  onChange={(e) => setInvForm({ ...invForm, quantity: e.target.value })}
                  className="px-3 py-2 rounded-xl border bg-white dark:bg-gray-800"
                />
                <input
                  required
                  placeholder="Unit (kg, litres)"
                  value={invForm.unit}
                  onChange={(e) => setInvForm({ ...invForm, unit: e.target.value })}
                  className="px-3 py-2 rounded-xl border bg-white dark:bg-gray-800"
                />
                <button type="submit" className="btn-primary px-4 py-2 rounded-xl font-black flex items-center justify-center gap-1">
                  <Package size={14} /> Add Stock
                </button>
              </form>
              {data?.inventory.length === 0 ? (
                <p className="text-xs text-gray-400">No inventory items added yet.</p>
              ) : (
                <div className="space-y-2">
                  {data?.inventory.map((it) => (
                    <div key={it._id} className="p-2.5 rounded-xl border text-xs flex justify-between">
                      <span className="font-bold">{it.name}</span>
                      <span>
                        {it.quantity} {it.unit}
                        {it.lowStockThreshold > 0 && it.quantity <= it.lowStockThreshold && (
                          <span className="ml-2 text-amber-600 font-bold">LOW STOCK</span>
                        )}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'revenue' && (
            <div className="card space-y-4">
              <form onSubmit={handleAddRevenue} className="grid grid-cols-1 sm:grid-cols-5 gap-2 text-xs">
                <input
                  required
                  placeholder="Crop"
                  value={revForm.crop}
                  onChange={(e) => setRevForm({ ...revForm, crop: e.target.value })}
                  className="px-3 py-2 rounded-xl border bg-white dark:bg-gray-800"
                />
                <input
                  required
                  type="number"
                  min="0"
                  placeholder="Quantity"
                  value={revForm.quantity}
                  onChange={(e) => setRevForm({ ...revForm, quantity: e.target.value })}
                  className="px-3 py-2 rounded-xl border bg-white dark:bg-gray-800"
                />
                <input
                  required
                  type="number"
                  min="0"
                  placeholder="Price / unit"
                  value={revForm.pricePerUnit}
                  onChange={(e) => setRevForm({ ...revForm, pricePerUnit: e.target.value })}
                  className="px-3 py-2 rounded-xl border bg-white dark:bg-gray-800"
                />
                <select
                  value={revForm.status}
                  onChange={(e) => setRevForm({ ...revForm, status: e.target.value })}
                  className="px-3 py-2 rounded-xl border bg-white dark:bg-gray-800"
                >
                  <option value="actual">Actual Sale</option>
                  <option value="estimated">Estimated</option>
                </select>
                <button type="submit" className="btn-primary px-4 py-2 rounded-xl font-black flex items-center justify-center gap-1">
                  <TrendingUp size={14} /> Record
                </button>
              </form>
              {data?.revenues.length === 0 ? (
                <p className="text-xs text-gray-400">No harvest revenue recorded yet.</p>
              ) : (
                <div className="space-y-2">
                  {data?.revenues.map((r) => (
                    <div key={r._id} className="p-2.5 rounded-xl border text-xs flex justify-between">
                      <span>
                        <strong>{r.crop}</strong> • {r.quantity} {r.unit} ({r.status})
                      </span>
                      <span className="font-bold text-emerald-600">₹{r.totalAmount}</span>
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
