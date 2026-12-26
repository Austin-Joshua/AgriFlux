import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import {
  Archive,
  CheckCircle2,
  MapPin,
  Package,
  Pause,
  Play,
  Plus,
  Search,
  ShoppingBag,
  Wallet,
  X,
} from 'lucide-react';
import { toast } from 'react-toastify';
import { API_URL } from '../config';
import { useAuth } from '../context/AuthContext';
import SEO from '../components/SEO';

type Tab = 'browse' | 'my-listings' | 'enquiries';

interface Listing {
  _id: string;
  ownerId: string;
  sellerDisplayName: string;
  name: string;
  description: string;
  category: string;
  brand?: string | null;
  varietyOrSpec?: string | null;
  priceInr: number;
  pricingUnit: string;
  availableQuantity: number;
  quantityUnit: string;
  location: string;
  status: 'active' | 'paused' | 'archived';
  verificationStatus: 'unverified' | 'verified' | 'rejected';
  createdAt: string;
}

interface Enquiry {
  _id: string;
  listingId: string;
  sellerId: string;
  buyerId: string;
  buyerDisplayName: string;
  listingNameSnapshot: string;
  unitPriceInrSnapshot: number;
  pricingUnitSnapshot: string;
  requestedQuantity: number;
  estimatedTotalInr: number;
  message?: string;
  sellerNote?: string;
  status: 'pending' | 'accepted' | 'rejected' | 'cancelled' | 'fulfilled';
  paymentStatus: 'unpaid' | 'recorded_in_finance';
  createdAt: string;
}

interface FarmItem {
  _id: string;
  name: string;
}

const CATEGORIES = [
  { value: 'all', label: 'All Categories' },
  { value: 'seeds', label: 'Seeds' },
  { value: 'fertilizers', label: 'Fertilizers' },
  { value: 'organic_manure', label: 'Organic Manure' },
  { value: 'crop_protection', label: 'Crop Protection' },
  { value: 'farm_tools', label: 'Farm Tools' },
  { value: 'agricultural_machinery', label: 'Machinery' },
  { value: 'irrigation_equipment', label: 'Irrigation' },
  { value: 'agricultural_services', label: 'Services' },
  { value: 'other', label: 'Other Supplies' },
];

const authHeaders = () => {
  const token = localStorage.getItem('agriflux-token');
  return token ? { Authorization: `Bearer ${token}` } : {};
};

const statusBadge = (s: string) => {
  const map: Record<string, string> = {
    active: 'bg-green-100 text-green-700',
    paused: 'bg-amber-100 text-amber-700',
    archived: 'bg-gray-100 text-gray-600',
    pending: 'bg-amber-100 text-amber-700',
    accepted: 'bg-green-100 text-green-700',
    fulfilled: 'bg-emerald-100 text-emerald-700',
    rejected: 'bg-red-100 text-red-700',
    cancelled: 'bg-gray-100 text-gray-600',
  };
  return map[s] || 'bg-gray-100 text-gray-600';
};

const Marketplace: React.FC<{ embedded?: boolean }> = ({ embedded = false }) => {
  const { user } = useAuth();
  const [tab, setTab] = useState<Tab>('browse');

  // Discovery state
  const [listings, setListings] = useState<Listing[]>([]);
  const [pagination, setPagination] = useState({ page: 1, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [locationFilter, setLocationFilter] = useState('');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [inStockOnly, setInStockOnly] = useState(false);
  const [sort, setSort] = useState('latest');

  // User data
  const [myListings, setMyListings] = useState<Listing[]>([]);
  const [enquiries, setEnquiries] = useState<Enquiry[]>([]);
  const [farms, setFarms] = useState<FarmItem[]>([]);

  // Modals
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingListing, setEditingListing] = useState<Listing | null>(null);
  const [enquiryTarget, setEnquiryTarget] = useState<Listing | null>(null);
  const [enquiryQty, setEnquiryQty] = useState('1');
  const [enquiryMsg, setEnquiryMsg] = useState('');
  const [expenseTarget, setExpenseTarget] = useState<Enquiry | null>(null);
  const [expenseFarmId, setExpenseFarmId] = useState('');
  const [expenseAmount, setExpenseAmount] = useState('');

  const [form, setForm] = useState({
    name: '',
    description: '',
    category: 'seeds',
    brand: '',
    varietyOrSpec: '',
    priceInr: '',
    pricingUnit: 'kg',
    availableQuantity: '',
    quantityUnit: 'kg',
    location: '',
  });

  const loadListings = useCallback(
    async (page = 1) => {
      setLoading(true);
      setError(null);
      try {
        const params: Record<string, string | number | boolean> = {
          page,
          limit: 12,
          sort,
          inStockOnly,
        };
        if (search.trim()) params.q = search.trim();
        if (category !== 'all') params.category = category;
        if (locationFilter.trim()) params.location = locationFilter.trim();
        if (minPrice !== '') params.minPrice = minPrice;
        if (maxPrice !== '') params.maxPrice = maxPrice;

        const res = await axios.get(`${API_URL}/marketplace/listings`, { params, timeout: 8000 });
        setListings(Array.isArray(res.data?.data) ? res.data.data : []);
        if (res.data?.pagination) setPagination(res.data.pagination);
      } catch (err: unknown) {
        const msg = axios.isAxiosError(err) ? err.response?.data?.message : null;
        setError(msg || 'Could not load marketplace listings.');
      } finally {
        setLoading(false);
      }
    },
    [search, category, locationFilter, minPrice, maxPrice, inStockOnly, sort]
  );

  const loadUserData = useCallback(async () => {
    if (!user) return;
    try {
      const [mineRes, enqRes, farmsRes] = await Promise.all([
        axios.get(`${API_URL}/marketplace/my-listings`, { headers: authHeaders(), timeout: 8000 }),
        axios.get(`${API_URL}/marketplace/enquiries`, { headers: authHeaders(), timeout: 8000 }),
        axios.get(`${API_URL}/farms`, { headers: authHeaders(), timeout: 8000 }).catch(() => null),
      ]);
      setMyListings(Array.isArray(mineRes.data?.data) ? mineRes.data.data : []);
      setEnquiries(Array.isArray(enqRes.data?.data) ? enqRes.data.data : []);
      if (farmsRes?.data?.data) {
        const list = Array.isArray(farmsRes.data.data) ? farmsRes.data.data : [];
        setFarms(list);
        if (list.length > 0 && !expenseFarmId) setExpenseFarmId(list[0]._id);
      }
    } catch {
      // handled per tab
    }
  }, [user, expenseFarmId]);

  useEffect(() => {
    void loadListings(1);
  }, [loadListings]);

  useEffect(() => {
    if (user && (tab === 'my-listings' || tab === 'enquiries')) {
      void loadUserData();
    }
  }, [user, tab, loadUserData]);

  const openCreateModal = () => {
    setEditingListing(null);
    setForm({
      name: '',
      description: '',
      category: 'seeds',
      brand: '',
      varietyOrSpec: '',
      priceInr: '',
      pricingUnit: 'kg',
      availableQuantity: '',
      quantityUnit: 'kg',
      location: '',
    });
    setShowCreateModal(true);
  };

  const openEditModal = (l: Listing) => {
    setEditingListing(l);
    setForm({
      name: l.name,
      description: l.description,
      category: l.category,
      brand: l.brand || '',
      varietyOrSpec: l.varietyOrSpec || '',
      priceInr: String(l.priceInr),
      pricingUnit: l.pricingUnit,
      availableQuantity: String(l.availableQuantity),
      quantityUnit: l.quantityUnit,
      location: l.location,
    });
    setShowCreateModal(true);
  };

  const handleSaveListing = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload = {
        ...form,
        priceInr: Number(form.priceInr),
        availableQuantity: Number(form.availableQuantity),
      };
      if (editingListing) {
        await axios.patch(`${API_URL}/marketplace/listings/${editingListing._id}`, payload, {
          headers: authHeaders(),
        });
        toast.success('Listing updated.');
      } else {
        await axios.post(`${API_URL}/marketplace/listings`, payload, { headers: authHeaders() });
        toast.success('Listing published (marked unverified until reviewed).');
      }
      setShowCreateModal(false);
      void loadListings(1);
      void loadUserData();
    } catch (err: unknown) {
      const msg = axios.isAxiosError(err) ? err.response?.data?.message : null;
      toast.error(msg || 'Failed to save listing.');
    }
  };

  const handleTogglePause = async (l: Listing) => {
    try {
      const nextStatus = l.status === 'active' ? 'paused' : 'active';
      await axios.patch(
        `${API_URL}/marketplace/listings/${l._id}`,
        { status: nextStatus },
        { headers: authHeaders() }
      );
      toast.success(`Listing ${nextStatus}.`);
      void loadListings(1);
      void loadUserData();
    } catch (err: unknown) {
      const msg = axios.isAxiosError(err) ? err.response?.data?.message : null;
      toast.error(msg || 'Could not update status.');
    }
  };

  const handleArchive = async (l: Listing) => {
    try {
      await axios.post(
        `${API_URL}/marketplace/listings/${l._id}/archive`,
        {},
        { headers: authHeaders() }
      );
      toast.success('Listing archived.');
      void loadListings(1);
      void loadUserData();
    } catch (err: unknown) {
      const msg = axios.isAxiosError(err) ? err.response?.data?.message : null;
      toast.error(msg || 'Could not archive listing.');
    }
  };

  const handleSubmitEnquiry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!enquiryTarget) return;
    try {
      await axios.post(
        `${API_URL}/marketplace/enquiries`,
        {
          listingId: enquiryTarget._id,
          requestedQuantity: Number(enquiryQty),
          message: enquiryMsg,
        },
        { headers: authHeaders() }
      );
      toast.success('Enquiry submitted (no payment has been charged).');
      setEnquiryTarget(null);
      setEnquiryQty('1');
      setEnquiryMsg('');
      setTab('enquiries');
      void loadUserData();
    } catch (err: unknown) {
      const msg = axios.isAxiosError(err) ? err.response?.data?.message : null;
      toast.error(msg || 'Failed to submit enquiry.');
    }
  };

  const handleUpdateEnquiryStatus = async (id: string, status: string) => {
    try {
      await axios.patch(
        `${API_URL}/marketplace/enquiries/${id}/status`,
        { status },
        { headers: authHeaders() }
      );
      toast.success(`Enquiry marked ${status}.`);
      void loadUserData();
      void loadListings(pagination.page);
    } catch (err: unknown) {
      const msg = axios.isAxiosError(err) ? err.response?.data?.message : null;
      toast.error(msg || 'Could not update enquiry.');
    }
  };

  const handleRecordExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!expenseTarget) return;
    try {
      await axios.post(
        `${API_URL}/marketplace/enquiries/${expenseTarget._id}/record-expense`,
        { farmId: expenseFarmId, actualAmount: Number(expenseAmount) },
        { headers: authHeaders() }
      );
      toast.success('Actual expense recorded in Finance.');
      setExpenseTarget(null);
      void loadUserData();
    } catch (err: unknown) {
      const msg = axios.isAxiosError(err) ? err.response?.data?.message : null;
      toast.error(msg || 'Could not record expense.');
    }
  };

  return (
    <div className={embedded ? 'space-y-4' : 'af-dash space-y-5'}>
      {!embedded && (
        <SEO
          title="Agricultural Marketplace — AgriFlux"
          description="Real database-backed agricultural marketplace for seeds, inputs, tools, and services."
        />
      )}

      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          {embedded ? (
            <h2 className="af-display text-lg font-semibold text-[var(--af-text)] flex items-center gap-2">
              <ShoppingBag style={{ color: 'var(--af-primary)' }} size={18} />
              <span>Agricultural Marketplace</span>
            </h2>
          ) : (
            <h1 className="text-2xl font-black text-gray-900 dark:text-white tracking-tight flex items-center gap-2">
              <ShoppingBag className="text-primary-600" size={24} /> Agricultural Marketplace
            </h1>
          )}
          <p className="text-xs sm:text-sm text-[var(--af-text-secondary)]">
            Real listings and purchase enquiries. No simulated payments or placeholder products.
          </p>
        </div>
        {user && (
          <button
            onClick={openCreateModal}
            className="btn-primary inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold shrink-0"
          >
            <Plus size={15} /> Create Listing
          </button>
        )}
      </div>

      {/* Tabs */}
      <div className="flex gap-2 border-b border-gray-200 dark:border-gray-700">
        {(
          [
            { id: 'browse', label: 'Browse Listings' },
            { id: 'my-listings', label: 'My Listings' },
            { id: 'enquiries', label: 'Enquiries & Requests' },
          ] as { id: Tab; label: string }[]
        ).map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`px-4 py-2.5 text-xs font-bold border-b-2 transition-colors ${
              tab === t.id
                ? 'border-primary-600 text-primary-600'
                : 'border-transparent text-gray-500 hover:text-gray-800 dark:hover:text-gray-200'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'browse' && (
        <div className="space-y-4">
          {/* Filters */}
          <div className="card grid grid-cols-1 md:grid-cols-6 gap-3 text-xs">
            <div className="md:col-span-2 flex items-center gap-2 px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800">
              <Search size={14} className="text-gray-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search products, brands..."
                className="w-full bg-transparent outline-none"
              />
            </div>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800"
            >
              {CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
            <input
              value={locationFilter}
              onChange={(e) => setLocationFilter(e.target.value)}
              placeholder="Location / district"
              className="px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800"
            />
            <div className="flex gap-1">
              <input
                type="number"
                min="0"
                value={minPrice}
                onChange={(e) => setMinPrice(e.target.value)}
                placeholder="Min ₹"
                className="w-1/2 px-2 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800"
              />
              <input
                type="number"
                min="0"
                value={maxPrice}
                onChange={(e) => setMaxPrice(e.target.value)}
                placeholder="Max ₹"
                className="w-1/2 px-2 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800"
              />
            </div>
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              className="px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800"
            >
              <option value="latest">Latest First</option>
              <option value="price_asc">Price: Low → High</option>
              <option value="price_desc">Price: High → Low</option>
            </select>
            <label className="md:col-span-6 inline-flex items-center gap-2 text-xs text-gray-600 dark:text-gray-300">
              <input
                type="checkbox"
                checked={inStockOnly}
                onChange={(e) => setInStockOnly(e.target.checked)}
              />
              In-stock listings only
            </label>
          </div>

          {error && <div className="p-3 rounded-xl bg-red-50 text-xs text-red-700">{error}</div>}

          {loading ? (
            <div className="card py-12 text-center text-xs text-gray-400">Loading listings…</div>
          ) : listings.length === 0 ? (
            <div className="card py-12 text-center space-y-2">
              <Package className="mx-auto text-gray-300" size={32} />
              <p className="text-sm font-bold text-gray-700 dark:text-gray-200">
                No active marketplace listings yet
              </p>
              <p className="text-xs text-gray-500">
                We do not display demo products or fabricated sellers. Publish a real listing to get
                started.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {listings.map((l) => (
                <div key={l._id} className="card space-y-3 text-xs flex flex-col justify-between">
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-[10px] font-bold uppercase tracking-wider text-primary-600">
                          {l.category.replace(/_/g, ' ')}
                        </span>
                        <h3 className="text-sm font-black text-gray-900 dark:text-white">
                          {l.name}
                        </h3>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          l.verificationStatus === 'verified'
                            ? 'bg-green-100 text-green-700'
                            : 'bg-gray-100 text-gray-600'
                        }`}
                      >
                        {l.verificationStatus}
                      </span>
                    </div>
                    <p className="text-gray-600 dark:text-gray-300 line-clamp-3">{l.description}</p>
                    <div className="flex items-center gap-1 text-gray-500">
                      <MapPin size={12} /> {l.location}
                    </div>
                    <div className="text-[11px] text-gray-500">
                      Seller: <span className="font-semibold">{l.sellerDisplayName}</span>
                    </div>
                  </div>
                  <div className="pt-2 border-t border-gray-100 dark:border-gray-700 flex items-center justify-between">
                    <div>
                      <div className="text-base font-black text-gray-900 dark:text-white">
                        ₹{l.priceInr.toLocaleString('en-IN')}{' '}
                        <span className="text-[10px] font-normal text-gray-500">
                          / {l.pricingUnit}
                        </span>
                      </div>
                      <div className="text-[10px] text-gray-500">
                        Available: {l.availableQuantity} {l.quantityUnit}
                      </div>
                    </div>
                    {user && String(user.id) !== String(l.ownerId) && l.availableQuantity > 0 && (
                      <button
                        onClick={() => {
                          setEnquiryTarget(l);
                          setEnquiryQty('1');
                        }}
                        className="btn-primary px-3 py-1.5 rounded-xl text-[11px] font-bold"
                      >
                        Request Purchase
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {pagination.totalPages > 1 && (
            <div className="flex justify-center gap-2 text-xs">
              <button
                disabled={pagination.page <= 1}
                onClick={() => void loadListings(pagination.page - 1)}
                className="px-3 py-1.5 rounded-lg border disabled:opacity-40"
              >
                Prev
              </button>
              <span className="py-1.5 px-2">
                Page {pagination.page} of {pagination.totalPages}
              </span>
              <button
                disabled={pagination.page >= pagination.totalPages}
                onClick={() => void loadListings(pagination.page + 1)}
                className="px-3 py-1.5 rounded-lg border disabled:opacity-40"
              >
                Next
              </button>
            </div>
          )}
        </div>
      )}

      {tab === 'my-listings' && (
        <div className="space-y-3">
          {!user ? (
            <div className="card py-8 text-center text-xs text-gray-500">
              Sign in to manage your marketplace listings.
            </div>
          ) : myListings.length === 0 ? (
            <div className="card py-8 text-center text-xs text-gray-500">
              You have not created any listings yet.
            </div>
          ) : (
            myListings.map((l) => (
              <div
                key={l._id}
                className="card flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-sm text-gray-900 dark:text-white">{l.name}</span>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${statusBadge(l.status)}`}>
                      {l.status}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-gray-100 text-gray-600">
                      {l.verificationStatus}
                    </span>
                  </div>
                  <p className="text-gray-500">
                    ₹{l.priceInr}/{l.pricingUnit} · Stock: {l.availableQuantity} {l.quantityUnit} ·{' '}
                    {l.location}
                  </p>
                </div>
                {l.status !== 'archived' && (
                  <div className="flex gap-2">
                    <button
                      onClick={() => openEditModal(l)}
                      className="px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 font-semibold"
                    >
                      Edit
                    </button>
                    <button
                      onClick={() => void handleTogglePause(l)}
                      className="px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 inline-flex items-center gap-1 font-semibold"
                    >
                      {l.status === 'active' ? <Pause size={12} /> : <Play size={12} />}
                      {l.status === 'active' ? 'Pause' : 'Resume'}
                    </button>
                    <button
                      onClick={() => void handleArchive(l)}
                      className="px-3 py-1.5 rounded-lg border border-red-200 text-red-600 inline-flex items-center gap-1 font-semibold"
                    >
                      <Archive size={12} /> Archive
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'enquiries' && (
        <div className="space-y-3">
          {!user ? (
            <div className="card py-8 text-center text-xs text-gray-500">
              Sign in to view your purchase enquiries and requests.
            </div>
          ) : enquiries.length === 0 ? (
            <div className="card py-8 text-center text-xs text-gray-500">
              No enquiries or order requests yet.
            </div>
          ) : (
            enquiries.map((eq) => {
              const isSeller = String(eq.sellerId) === String(user.id);
              const isBuyer = String(eq.buyerId) === String(user.id);
              return (
                <div key={eq._id} className="card space-y-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm text-gray-900 dark:text-white">
                        {eq.listingNameSnapshot}
                      </span>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${statusBadge(eq.status)}`}>
                        {eq.status}
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700">
                        {eq.paymentStatus === 'recorded_in_finance'
                          ? 'Recorded in Finance'
                          : 'Unpaid / No gateway'}
                      </span>
                    </div>
                    <span className="text-[11px] font-semibold text-gray-500">
                      {isSeller ? `Incoming from ${eq.buyerDisplayName}` : 'Outgoing Request'}
                    </span>
                  </div>
                  <p className="text-gray-600 dark:text-gray-300">
                    Qty: {eq.requestedQuantity} × ₹{eq.unitPriceInrSnapshot}/{eq.pricingUnitSnapshot}{' '}
                    = <span className="font-bold">Est. ₹{eq.estimatedTotalInr.toLocaleString('en-IN')}</span>
                  </p>
                  {eq.message && <p className="text-gray-500 italic">“{eq.message}”</p>}
                  <div className="flex flex-wrap gap-2 pt-1">
                    {isSeller && eq.status === 'pending' && (
                      <>
                        <button
                          onClick={() => void handleUpdateEnquiryStatus(eq._id, 'accepted')}
                          className="px-3 py-1 rounded-lg bg-green-600 text-white font-bold inline-flex items-center gap-1"
                        >
                          <CheckCircle2 size={12} /> Accept
                        </button>
                        <button
                          onClick={() => void handleUpdateEnquiryStatus(eq._id, 'rejected')}
                          className="px-3 py-1 rounded-lg bg-red-600 text-white font-bold"
                        >
                          Reject
                        </button>
                      </>
                    )}
                    {isSeller && eq.status === 'accepted' && (
                      <button
                        onClick={() => void handleUpdateEnquiryStatus(eq._id, 'fulfilled')}
                        className="px-3 py-1 rounded-lg bg-emerald-600 text-white font-bold"
                      >
                        Mark Fulfilled
                      </button>
                    )}
                    {isBuyer && eq.status === 'pending' && (
                      <button
                        onClick={() => void handleUpdateEnquiryStatus(eq._id, 'cancelled')}
                        className="px-3 py-1 rounded-lg border border-gray-300 font-bold"
                      >
                        Cancel Request
                      </button>
                    )}
                    {isBuyer &&
                      ['accepted', 'fulfilled'].includes(eq.status) &&
                      eq.paymentStatus === 'unpaid' &&
                      farms.length > 0 && (
                        <button
                          onClick={() => {
                            setExpenseTarget(eq);
                            setExpenseAmount(String(eq.estimatedTotalInr));
                          }}
                          className="px-3 py-1 rounded-lg bg-primary-600 text-white font-bold inline-flex items-center gap-1"
                        >
                          <Wallet size={12} /> Record Actual Expense in Finance
                        </button>
                      )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Create / Edit Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleSaveListing}
            className="bg-white dark:bg-gray-900 rounded-2xl max-w-lg w-full p-5 space-y-3 text-xs max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-black">
                {editingListing ? 'Edit Listing' : 'Create Marketplace Listing'}
              </h2>
              <button type="button" onClick={() => setShowCreateModal(false)}>
                <X size={18} />
              </button>
            </div>
            <input
              required
              placeholder="Product / service name"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border dark:bg-gray-800 dark:border-gray-700"
            />
            <textarea
              required
              rows={3}
              placeholder="Description"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border dark:bg-gray-800 dark:border-gray-700"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className="px-3 py-2 rounded-xl border dark:bg-gray-800 dark:border-gray-700"
              >
                {CATEGORIES.filter((c) => c.value !== 'all').map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
              <input
                placeholder="Brand (optional)"
                value={form.brand}
                onChange={(e) => setForm({ ...form, brand: e.target.value })}
                className="px-3 py-2 rounded-xl border dark:bg-gray-800 dark:border-gray-700"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                required
                type="number"
                min="0"
                step="0.01"
                placeholder="Price (INR)"
                value={form.priceInr}
                onChange={(e) => setForm({ ...form, priceInr: e.target.value })}
                className="px-3 py-2 rounded-xl border dark:bg-gray-800 dark:border-gray-700"
              />
              <input
                required
                placeholder="Pricing unit (e.g. kg, bag)"
                value={form.pricingUnit}
                onChange={(e) => setForm({ ...form, pricingUnit: e.target.value })}
                className="px-3 py-2 rounded-xl border dark:bg-gray-800 dark:border-gray-700"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                required
                type="number"
                min="0"
                step="0.01"
                placeholder="Available quantity"
                value={form.availableQuantity}
                onChange={(e) => setForm({ ...form, availableQuantity: e.target.value })}
                className="px-3 py-2 rounded-xl border dark:bg-gray-800 dark:border-gray-700"
              />
              <input
                required
                placeholder="Quantity unit (e.g. kg, bag)"
                value={form.quantityUnit}
                onChange={(e) => setForm({ ...form, quantityUnit: e.target.value })}
                className="px-3 py-2 rounded-xl border dark:bg-gray-800 dark:border-gray-700"
              />
            </div>
            <input
              required
              placeholder="Location (e.g. Thiruvallur, Tamil Nadu)"
              value={form.location}
              onChange={(e) => setForm({ ...form, location: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border dark:bg-gray-800 dark:border-gray-700"
            />
            <button type="submit" className="btn-primary w-full py-2.5 rounded-xl font-black">
              {editingListing ? 'Save Changes' : 'Publish Listing'}
            </button>
          </form>
        </div>
      )}

      {/* Enquiry Modal */}
      {enquiryTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleSubmitEnquiry}
            className="bg-white dark:bg-gray-900 rounded-2xl max-w-md w-full p-5 space-y-3 text-xs"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-black">Purchase Request</h2>
              <button type="button" onClick={() => setEnquiryTarget(null)}>
                <X size={18} />
              </button>
            </div>
            <p className="text-gray-600 dark:text-gray-300">
              {enquiryTarget.name} — ₹{enquiryTarget.priceInr}/{enquiryTarget.pricingUnit} (Max{' '}
              {enquiryTarget.availableQuantity} {enquiryTarget.quantityUnit})
            </p>
            <input
              required
              type="number"
              min="0.01"
              max={enquiryTarget.availableQuantity}
              step="0.01"
              value={enquiryQty}
              onChange={(e) => setEnquiryQty(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border dark:bg-gray-800 dark:border-gray-700"
            />
            <textarea
              rows={2}
              placeholder="Message to seller (optional)"
              value={enquiryMsg}
              onChange={(e) => setEnquiryMsg(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border dark:bg-gray-800 dark:border-gray-700"
            />
            <p className="text-[11px] text-amber-700 bg-amber-50 p-2 rounded-lg">
              No online payment gateway is configured. Submitting creates a purchase enquiry only.
            </p>
            <button type="submit" className="btn-primary w-full py-2.5 rounded-xl font-black">
              Submit Request
            </button>
          </form>
        </div>
      )}

      {/* Confirm Actual Expense Modal */}
      {expenseTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleRecordExpense}
            className="bg-white dark:bg-gray-900 rounded-2xl max-w-md w-full p-5 space-y-3 text-xs"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-black">Confirm Actual Expense</h2>
              <button type="button" onClick={() => setExpenseTarget(null)}>
                <X size={18} />
              </button>
            </div>
            <p className="text-gray-600">
              Only confirm after payment has actually occurred for{' '}
              <span className="font-bold">{expenseTarget.listingNameSnapshot}</span>.
            </p>
            <select
              value={expenseFarmId}
              onChange={(e) => setExpenseFarmId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border dark:bg-gray-800 dark:border-gray-700"
            >
              {farms.map((f) => (
                <option key={f._id} value={f._id}>
                  {f.name}
                </option>
              ))}
            </select>
            <input
              required
              type="number"
              min="0"
              step="0.01"
              value={expenseAmount}
              onChange={(e) => setExpenseAmount(e.target.value)}
              placeholder="Actual amount paid (INR)"
              className="w-full px-3 py-2 rounded-xl border dark:bg-gray-800 dark:border-gray-700"
            />
            <button type="submit" className="btn-primary w-full py-2.5 rounded-xl font-black">
              Save to Farm Finance
            </button>
          </form>
        </div>
      )}
    </div>
  );
};

export default Marketplace;
