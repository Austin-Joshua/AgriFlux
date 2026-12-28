import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { useTranslation } from 'react-i18next';
import {
  Ban,
  Calendar,
  CheckCircle2,
  MapPin,
  Plus,
  Search,
  Tractor,
  Wallet,
  X,
} from 'lucide-react';
import { toast } from 'react-toastify';
import { API_URL } from '../config';
import { useAuth } from '../context/AuthContext';
import SEO from '../components/SEO';
import { getInMemoryToken } from '../lib/authToken';

type Tab = 'browse' | 'my-equipment' | 'requests';

interface Equipment {
  _id: string;
  ownerId: string;
  ownerDisplayName: string;
  name: string;
  description: string;
  category: string;
  make?: string | null;
  modelName?: string | null;
  specifications?: string | null;
  rentalRateInr: number;
  pricingUnit: 'hour' | 'day' | 'week';
  location: string;
  availabilityStatus: 'available' | 'unavailable';
  unavailableReason?: string | null;
  status: 'active' | 'paused' | 'archived';
  verificationStatus: 'unverified' | 'verified' | 'rejected';
}

interface RentalRequest {
  _id: string;
  equipmentId: string;
  ownerId: string;
  renterId: string;
  renterDisplayName: string;
  equipmentNameSnapshot: string;
  rentalRateInrSnapshot: number;
  pricingUnitSnapshot: string;
  startDate: string;
  endDate: string;
  durationDays: number;
  estimatedTotalInr: number;
  purpose?: string;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled' | 'completed';
  paymentStatus: 'unpaid' | 'recorded_in_finance';
  createdAt: string;
}

interface FarmItem {
  _id: string;
  name: string;
}

const CATEGORY_VALUES = [
  'all',
  'tractor',
  'rotavator',
  'harvester',
  'seed_drill',
  'sprayer',
  'water_pump',
  'tillage_equipment',
  'irrigation_equipment',
  'other',
] as const;

const authHeaders = () => {
  const token = getInMemoryToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
};

const statusBadge = (s: string) => {
  const map: Record<string, string> = {
    available: 'bg-emerald-100/90 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-200',
    unavailable: 'bg-rose-100/90 dark:bg-rose-950/50 text-rose-900 dark:text-rose-200',
    pending: 'bg-amber-100/90 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200',
    approved: 'bg-emerald-100/90 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-200',
    completed: 'bg-emerald-100/90 dark:bg-emerald-950/50 text-emerald-900 dark:text-emerald-200',
    rejected: 'bg-rose-100/90 dark:bg-rose-950/50 text-rose-900 dark:text-rose-200',
    cancelled: 'bg-gray-100 dark:bg-gray-800 text-gray-800 dark:text-gray-200',
  };
  return map[s] || 'bg-gray-100 dark:bg-gray-800 text-gray-800 dark:text-gray-200';
};

const EquipmentRental: React.FC<{ embedded?: boolean }> = ({ embedded = false }) => {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [tab, setTab] = useState<Tab>('browse');

  const [equipment, setEquipment] = useState<Equipment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [locationFilter, setLocationFilter] = useState('');
  const [availableOnly, setAvailableOnly] = useState(false);

  const [myEquipment, setMyEquipment] = useState<Equipment[]>([]);
  const [requests, setRequests] = useState<RentalRequest[]>([]);
  const [farms, setFarms] = useState<FarmItem[]>([]);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [bookingTarget, setBookingTarget] = useState<Equipment | null>(null);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [purpose, setPurpose] = useState('');
  const [expenseTarget, setExpenseTarget] = useState<RentalRequest | null>(null);
  const [expenseFarmId, setExpenseFarmId] = useState('');
  const [expenseAmount, setExpenseAmount] = useState('');

  const [form, setForm] = useState({
    name: '',
    description: '',
    category: 'tractor',
    make: '',
    modelName: '',
    specifications: '',
    rentalRateInr: '',
    pricingUnit: 'day',
    location: '',
  });

  const categoryLabel = (val: string) => {
    const map: Record<string, string> = {
      all: t('equipmentRental.catAll', 'All Categories'),
      tractor: t('equipmentRental.catTractor', 'Tractor'),
      rotavator: t('equipmentRental.catRotavator', 'Rotavator'),
      harvester: t('equipmentRental.catHarvester', 'Harvester'),
      seed_drill: t('equipmentRental.catSeedDrill', 'Seed Drill'),
      sprayer: t('equipmentRental.catSprayer', 'Sprayer'),
      water_pump: t('equipmentRental.catWaterPump', 'Water Pump'),
      tillage_equipment: t('equipmentRental.catTillage', 'Tillage Equipment'),
      irrigation_equipment: t('equipmentRental.catIrrigation', 'Irrigation Equipment'),
      other: t('equipmentRental.catOther', 'Other Machinery'),
    };
    return map[val] || val.replace(/_/g, ' ');
  };

  const statusLabel = (s: string) => {
    const map: Record<string, string> = {
      available: t('equipmentRental.statusAvailable', 'Available'),
      unavailable: t('equipmentRental.statusUnavailable', 'Unavailable'),
      pending: t('equipmentRental.statusPending', 'Pending'),
      approved: t('equipmentRental.statusApproved', 'Approved'),
      completed: t('equipmentRental.statusCompleted', 'Completed'),
      rejected: t('equipmentRental.statusRejected', 'Rejected'),
      cancelled: t('equipmentRental.statusCancelled', 'Cancelled'),
    };
    return map[s] || s;
  };

  const unitLabel = (u: string) => {
    if (u === 'hour') return t('equipmentRental.unitHour', 'hour');
    if (u === 'week') return t('equipmentRental.unitWeek', 'week');
    return t('equipmentRental.unitDay', 'day');
  };

  const loadEquipment = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params: Record<string, string | boolean> = { availableOnly };
      if (search.trim()) params.q = search.trim();
      if (category !== 'all') params.category = category;
      if (locationFilter.trim()) params.location = locationFilter.trim();
      const res = await axios.get(`${API_URL}/equipment/listings`, { params, timeout: 8000 });
      setEquipment(Array.isArray(res.data?.data) ? res.data.data : []);
    } catch (err: unknown) {
      const msg = axios.isAxiosError(err) ? err.response?.data?.message : null;
      setError(msg || t('equipmentRental.errLoadListings', 'Could not load equipment listings.'));
    } finally {
      setLoading(false);
    }
  }, [search, category, locationFilter, availableOnly, t]);

  const loadUserData = useCallback(async () => {
    if (!user) return;
    try {
      const [mineRes, reqRes, farmsRes] = await Promise.all([
        axios.get(`${API_URL}/equipment/my-listings`, { headers: authHeaders(), timeout: 8000 }),
        axios.get(`${API_URL}/equipment/rental-requests`, { headers: authHeaders(), timeout: 8000 }),
        axios.get(`${API_URL}/farms`, { headers: authHeaders(), timeout: 8000 }).catch(() => null),
      ]);
      setMyEquipment(Array.isArray(mineRes.data?.data) ? mineRes.data.data : []);
      setRequests(Array.isArray(reqRes.data?.data) ? reqRes.data.data : []);
      if (farmsRes?.data?.data) {
        const list = Array.isArray(farmsRes.data.data) ? farmsRes.data.data : [];
        setFarms(list);
        if (list.length > 0 && !expenseFarmId) setExpenseFarmId(list[0]._id);
      }
    } catch {
      toast.error(t('equipmentRental.errLoadRequests', 'Could not load your equipment records.'));
    }
  }, [user, expenseFarmId, t]);

  useEffect(() => {
    void loadEquipment();
  }, [loadEquipment]);

  useEffect(() => {
    if (user && (tab === 'my-equipment' || tab === 'requests')) {
      void loadUserData();
    }
  }, [user, tab, loadUserData]);

  const handleCreateEquipment = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await axios.post(
        `${API_URL}/equipment/listings`,
        { ...form, rentalRateInr: Number(form.rentalRateInr) },
        { headers: authHeaders() }
      );
      toast.success(
        t('equipmentRental.toastListed', 'Equipment listed (unverified until reviewed).')
      );
      setShowCreateModal(false);
      setForm({
        name: '',
        description: '',
        category: 'tractor',
        make: '',
        modelName: '',
        specifications: '',
        rentalRateInr: '',
        pricingUnit: 'day',
        location: '',
      });
      void loadEquipment();
      void loadUserData();
    } catch (err: unknown) {
      const msg = axios.isAxiosError(err) ? err.response?.data?.message : null;
      toast.error(msg || t('equipmentRental.errCreate', 'Failed to list equipment.'));
    }
  };

  const handleToggleAvailability = async (eq: Equipment) => {
    try {
      if (eq.availabilityStatus === 'available') {
        await axios.post(
          `${API_URL}/equipment/listings/${eq._id}/unavailable`,
          { reason: 'Marked unavailable by owner' },
          { headers: authHeaders() }
        );
      } else {
        await axios.patch(
          `${API_URL}/equipment/listings/${eq._id}`,
          { availabilityStatus: 'available' },
          { headers: authHeaders() }
        );
      }
      toast.success(t('equipmentRental.toastAvailabilityUpdated', 'Availability updated.'));
      void loadEquipment();
      void loadUserData();
    } catch (err: unknown) {
      const msg = axios.isAxiosError(err) ? err.response?.data?.message : null;
      toast.error(msg || t('equipmentRental.errAvailability', 'Could not update availability.'));
    }
  };

  const handleSubmitBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bookingTarget) return;
    try {
      await axios.post(
        `${API_URL}/equipment/rental-requests`,
        { equipmentId: bookingTarget._id, startDate, endDate, purpose },
        { headers: authHeaders() }
      );
      toast.success(
        t(
          'equipmentRental.toastBookingSubmitted',
          'Rental request submitted (pending owner approval).'
        )
      );
      setBookingTarget(null);
      setStartDate('');
      setEndDate('');
      setPurpose('');
      setTab('requests');
      void loadUserData();
    } catch (err: unknown) {
      const msg = axios.isAxiosError(err) ? err.response?.data?.message : null;
      toast.error(msg || t('equipmentRental.errBooking', 'Failed to submit booking request.'));
    }
  };

  const handleUpdateRequestStatus = async (id: string, status: string) => {
    try {
      await axios.patch(
        `${API_URL}/equipment/rental-requests/${id}/status`,
        { status },
        { headers: authHeaders() }
      );
      toast.success(
        t('equipmentRental.toastRequestUpdated', 'Rental request marked {{status}}.', {
          status: statusLabel(status),
        })
      );
      void loadUserData();
    } catch (err: unknown) {
      const msg = axios.isAxiosError(err) ? err.response?.data?.message : null;
      toast.error(msg || t('equipmentRental.errUpdateRequest', 'Could not update request.'));
    }
  };

  const handleRecordExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!expenseTarget) return;
    try {
      await axios.post(
        `${API_URL}/equipment/rental-requests/${expenseTarget._id}/record-expense`,
        { farmId: expenseFarmId, actualAmount: Number(expenseAmount) },
        { headers: authHeaders() }
      );
      toast.success(
        t('equipmentRental.toastExpenseRecorded', 'Actual rental expense recorded in Finance.')
      );
      setExpenseTarget(null);
      void loadUserData();
    } catch (err: unknown) {
      const msg = axios.isAxiosError(err) ? err.response?.data?.message : null;
      toast.error(msg || t('equipmentRental.errRecordExpense', 'Could not record expense.'));
    }
  };

  return (
    <div className={embedded ? 'space-y-4' : 'af-dash space-y-5'}>
      {!embedded && (
        <SEO
          title={t('equipmentRental.seoTitle', 'Equipment Rental — AgriFlux')}
          description={t(
            'equipmentRental.seoDesc',
            'Real database-backed farm equipment rental with overlap-protected booking workflows.'
          )}
        />
      )}

      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          {embedded ? (
            <h2 className="af-display text-lg font-semibold text-[var(--af-text)] flex items-center gap-2">
              <Tractor style={{ color: 'var(--af-copper)' }} size={18} />
              <span>{t('equipmentRental.title', 'Equipment Rental')}</span>
            </h2>
          ) : (
            <h1 className="text-2xl font-black text-gray-900 dark:text-white tracking-tight flex items-center gap-2">
              <Tractor className="text-primary-600" size={24} />{' '}
              {t('equipmentRental.title', 'Equipment Rental')}
            </h1>
          )}
          <p className="text-xs sm:text-sm text-[var(--af-text-secondary)]">
            {t(
              'equipmentRental.subtitle',
              'Real machinery listings and overlap-checked rental requests. Pending requests are not confirmed bookings.'
            )}
          </p>
        </div>
        {user && (
          <button
            onClick={() => setShowCreateModal(true)}
            className="btn-primary inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold shrink-0"
          >
            <Plus size={15} /> {t('equipmentRental.listEquipment', 'List Equipment')}
          </button>
        )}
      </div>

      {/* Tabs */}
      <div className="flex gap-2 border-b border-gray-200 dark:border-gray-700">
        {(
          [
            { id: 'browse', label: t('equipmentRental.tabBrowse', 'Browse Equipment') },
            { id: 'my-equipment', label: t('equipmentRental.tabMine', 'My Equipment') },
            { id: 'requests', label: t('equipmentRental.tabRequests', 'Booking Requests') },
          ] as { id: Tab; label: string }[]
        ).map((item) => (
          <button
            key={item.id}
            onClick={() => setTab(item.id)}
            className={`px-4 py-2.5 text-xs font-bold border-b-2 transition-colors ${
              tab === item.id
                ? 'border-[var(--af-heading-primary)] text-[var(--af-heading-primary)]'
                : 'border-transparent text-[var(--af-text-secondary)] hover:text-[var(--af-text)]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'browse' && (
        <div className="space-y-4">
          <div className="card grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
            <div className="flex items-center gap-2 px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800">
              <Search size={14} className="text-gray-500 dark:text-gray-400" />
              <input
                aria-label={t('equipmentRental.searchPlaceholder', 'Search name, make, model...')}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t('equipmentRental.searchPlaceholder', 'Search name, make, model...')}
                className="w-full bg-transparent outline-none"
              />
            </div>
            <select
              aria-label={t('equipmentRental.catAll', 'All Categories')}
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800"
            >
              {CATEGORY_VALUES.map((val) => (
                <option key={val} value={val}>
                  {categoryLabel(val)}
                </option>
              ))}
            </select>
            <input
              aria-label={t('equipmentRental.locationPlaceholder', 'Location / district')}
              value={locationFilter}
              onChange={(e) => setLocationFilter(e.target.value)}
              placeholder={t('equipmentRental.locationPlaceholder', 'Location / district')}
              className="px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800"
            />
            <label className="inline-flex items-center gap-2 px-2">
              <input
                type="checkbox"
                checked={availableOnly}
                onChange={(e) => setAvailableOnly(e.target.checked)}
              />
              {t('equipmentRental.availableOnly', 'Available only')}
            </label>
          </div>

          {error && (
            <div role="alert" className="p-3 rounded-xl bg-red-50 text-xs text-red-700">
              {error}
            </div>
          )}

          {loading ? (
            <div className="card py-12 text-center text-xs text-gray-400">
              {t('equipmentRental.loading', 'Loading equipment…')}
            </div>
          ) : equipment.length === 0 ? (
            <div className="card py-12 text-center space-y-2">
              <Tractor className="mx-auto text-gray-300" size={32} />
              <p className="text-sm font-bold text-gray-700 dark:text-gray-200">
                {t('equipmentRental.emptyTitle', 'No equipment listings available yet')}
              </p>
              <p className="text-xs text-gray-500">
                {t(
                  'equipmentRental.emptyDesc',
                  'We do not display fictional machinery. List your real equipment to begin receiving rental requests.'
                )}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {equipment.map((eq) => (
                <div key={eq._id} className="card space-y-3 text-xs flex flex-col justify-between">
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-[10px] font-bold uppercase tracking-wider text-primary-600">
                          {categoryLabel(eq.category)}
                        </span>
                        <h3 className="text-sm font-black text-gray-900 dark:text-white">
                          {eq.name}
                        </h3>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${statusBadge(eq.availabilityStatus)}`}
                      >
                        {statusLabel(eq.availabilityStatus)}
                      </span>
                    </div>
                    <p className="text-gray-600 dark:text-gray-300">{eq.description}</p>
                    {(eq.make || eq.modelName) && (
                      <p className="text-[11px] text-gray-500">
                        {[eq.make, eq.modelName].filter(Boolean).join(' · ')}
                      </p>
                    )}
                    <div className="flex items-center gap-1 text-gray-500">
                      <MapPin size={12} /> {eq.location}
                    </div>
                    <div className="text-[11px] text-gray-500">
                      {t('equipmentRental.ownerLabel', 'Owner')}:{' '}
                      <span className="font-semibold">{eq.ownerDisplayName}</span>
                    </div>
                  </div>
                  <div className="pt-2 border-t border-gray-100 dark:border-gray-700 flex items-center justify-between">
                    <div className="text-base font-black text-gray-900 dark:text-white">
                      ₹{eq.rentalRateInr.toLocaleString('en-IN')}{' '}
                      <span className="text-[10px] font-normal text-gray-500">
                        / {unitLabel(eq.pricingUnit)}
                      </span>
                    </div>
                    {user &&
                      String(user.id) !== String(eq.ownerId) &&
                      eq.availabilityStatus === 'available' && (
                        <button
                          onClick={() => setBookingTarget(eq)}
                          className="btn-primary px-3 py-1.5 rounded-xl text-[11px] font-bold inline-flex items-center gap-1"
                        >
                          <Calendar size={12} />{' '}
                          {t('equipmentRental.requestBooking', 'Request Booking')}
                        </button>
                      )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'my-equipment' && (
        <div className="space-y-3">
          {!user ? (
            <div className="card py-8 text-center text-xs text-gray-500">
              {t('equipmentRental.signInMine', 'Sign in to manage your listed equipment.')}
            </div>
          ) : myEquipment.length === 0 ? (
            <div className="card py-8 text-center text-xs text-gray-500">
              {t('equipmentRental.noMine', 'You have not listed any equipment yet.')}
            </div>
          ) : (
            myEquipment.map((eq) => (
              <div
                key={eq._id}
                className="card flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-sm">{eq.name}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${statusBadge(eq.availabilityStatus)}`}
                    >
                      {statusLabel(eq.availabilityStatus)}
                    </span>
                  </div>
                  <p className="text-gray-500">
                    ₹{eq.rentalRateInr}/{unitLabel(eq.pricingUnit)} · {eq.location}
                  </p>
                </div>
                <button
                  onClick={() => void handleToggleAvailability(eq)}
                  className="px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 inline-flex items-center gap-1 font-semibold"
                >
                  <Ban size={12} />
                  {eq.availabilityStatus === 'available'
                    ? t('equipmentRental.markUnavailable', 'Mark Unavailable')
                    : t('equipmentRental.markAvailable', 'Mark Available')}
                </button>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'requests' && (
        <div className="space-y-3">
          {!user ? (
            <div className="card py-8 text-center text-xs text-gray-500">
              {t('equipmentRental.signInRequests', 'Sign in to view rental booking requests.')}
            </div>
          ) : requests.length === 0 ? (
            <div className="card py-8 text-center text-xs text-gray-500">
              {t('equipmentRental.noRequests', 'No rental booking requests yet.')}
            </div>
          ) : (
            requests.map((r) => {
              const isOwner = String(r.ownerId) === String(user.id);
              const isRenter = String(r.renterId) === String(user.id);
              return (
                <div key={r._id} className="card space-y-2 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm">{r.equipmentNameSnapshot}</span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${statusBadge(r.status)}`}
                      >
                        {statusLabel(r.status)}
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100/90 dark:bg-blue-950/50 text-blue-900 dark:text-blue-200">
                        {r.paymentStatus === 'recorded_in_finance'
                          ? t('equipmentRental.paidRecorded', 'Recorded in Finance')
                          : t('equipmentRental.unpaidNoGateway', 'Unpaid / No gateway')}
                      </span>
                    </div>
                    <span className="text-[11px] font-semibold text-gray-500">
                      {isOwner
                        ? t('equipmentRental.incomingFrom', 'Incoming from {{name}}', {
                            name: r.renterDisplayName,
                          })
                        : t('equipmentRental.myRentalRequest', 'My Rental Request')}
                    </span>
                  </div>
                  <p className="text-gray-600 dark:text-gray-300">
                    {new Date(r.startDate).toLocaleDateString()} →{' '}
                    {new Date(r.endDate).toLocaleDateString()} ({r.durationDays}{' '}
                    {t('equipmentRental.days', 'days')}) · {t('equipmentRental.estPrefix', 'Est.')}{' '}
                    ₹{r.estimatedTotalInr.toLocaleString('en-IN')}
                  </p>
                  {r.purpose && <p className="text-gray-500 italic">“{r.purpose}”</p>}
                  <div className="flex flex-wrap gap-2 pt-1">
                    {isOwner && r.status === 'pending' && (
                      <>
                        <button
                          onClick={() => void handleUpdateRequestStatus(r._id, 'approved')}
                          className="px-3 py-1 rounded-lg bg-green-600 text-white font-bold inline-flex items-center gap-1"
                        >
                          <CheckCircle2 size={12} /> {t('equipmentRental.approve', 'Approve')}
                        </button>
                        <button
                          onClick={() => void handleUpdateRequestStatus(r._id, 'rejected')}
                          className="px-3 py-1 rounded-lg bg-red-600 text-white font-bold"
                        >
                          {t('equipmentRental.reject', 'Reject')}
                        </button>
                      </>
                    )}
                    {isOwner && r.status === 'approved' && (
                      <button
                        onClick={() => void handleUpdateRequestStatus(r._id, 'completed')}
                        className="px-3 py-1 rounded-lg bg-emerald-600 text-white font-bold"
                      >
                        {t('equipmentRental.markCompleted', 'Mark Completed')}
                      </button>
                    )}
                    {isRenter && ['pending', 'approved'].includes(r.status) && (
                      <button
                        onClick={() => void handleUpdateRequestStatus(r._id, 'cancelled')}
                        className="px-3 py-1 rounded-lg border border-gray-300 font-bold"
                      >
                        {t('equipmentRental.cancel', 'Cancel')}
                      </button>
                    )}
                    {isRenter &&
                      ['approved', 'completed'].includes(r.status) &&
                      r.paymentStatus === 'unpaid' &&
                      farms.length > 0 && (
                        <button
                          onClick={() => {
                            setExpenseTarget(r);
                            setExpenseAmount(String(r.estimatedTotalInr));
                          }}
                          className="px-3 py-1 rounded-lg bg-primary-600 text-white font-bold inline-flex items-center gap-1"
                        >
                          <Wallet size={12} />{' '}
                          {t('equipmentRental.recordExpense', 'Record Actual Expense in Finance')}
                        </button>
                      )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* List Equipment Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleCreateEquipment}
            className="rounded-2xl max-w-lg w-full p-5 space-y-3 text-xs max-h-[90vh] overflow-y-auto border shadow-2xl"
            style={{
              backgroundColor: 'var(--af-surface-popover)',
              borderColor: 'var(--af-border-strong)',
              color: 'var(--af-text)',
            }}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-black">
                {t('equipmentRental.modalListTitle', 'List Farm Equipment')}
              </h2>
              <button type="button" onClick={() => setShowCreateModal(false)} aria-label={t('common.close', 'Close')}>
                <X size={18} />
              </button>
            </div>
            <input
              required
              aria-label={t('equipmentRental.phName', 'Equipment name')}
              placeholder={t('equipmentRental.phName', 'Equipment name')}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border dark:bg-gray-800 dark:border-gray-700"
            />
            <textarea
              required
              rows={3}
              aria-label={t('equipmentRental.phDescription', 'Description')}
              placeholder={t('equipmentRental.phDescription', 'Description')}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border dark:bg-gray-800 dark:border-gray-700"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                aria-label={t('equipmentRental.catAll', 'Category')}
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className="px-3 py-2 rounded-xl border dark:bg-gray-800 dark:border-gray-700"
              >
                {CATEGORY_VALUES.filter((v) => v !== 'all').map((val) => (
                  <option key={val} value={val}>
                    {categoryLabel(val)}
                  </option>
                ))}
              </select>
              <input
                aria-label={t('equipmentRental.phMake', 'Make (optional)')}
                placeholder={t('equipmentRental.phMake', 'Make (optional)')}
                value={form.make}
                onChange={(e) => setForm({ ...form, make: e.target.value })}
                className="px-3 py-2 rounded-xl border dark:bg-gray-800 dark:border-gray-700"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                required
                type="number"
                min="0"
                step="0.01"
                aria-label={t('equipmentRental.phRate', 'Rental rate (INR)')}
                placeholder={t('equipmentRental.phRate', 'Rental rate (INR)')}
                value={form.rentalRateInr}
                onChange={(e) => setForm({ ...form, rentalRateInr: e.target.value })}
                className="px-3 py-2 rounded-xl border dark:bg-gray-800 dark:border-gray-700"
              />
              <select
                aria-label={t('equipmentRental.perDay', 'Pricing unit')}
                value={form.pricingUnit}
                onChange={(e) => setForm({ ...form, pricingUnit: e.target.value })}
                className="px-3 py-2 rounded-xl border dark:bg-gray-800 dark:border-gray-700"
              >
                <option value="hour">{t('equipmentRental.perHour', 'Per Hour')}</option>
                <option value="day">{t('equipmentRental.perDay', 'Per Day')}</option>
                <option value="week">{t('equipmentRental.perWeek', 'Per Week')}</option>
              </select>
            </div>
            <input
              required
              aria-label={t('equipmentRental.phLocation', 'Location')}
              placeholder={t(
                'equipmentRental.phLocation',
                'Location (e.g. Thiruvallur, Tamil Nadu)'
              )}
              value={form.location}
              onChange={(e) => setForm({ ...form, location: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border dark:bg-gray-800 dark:border-gray-700"
            />
            <button type="submit" className="btn-primary w-full py-2.5 rounded-xl font-black">
              {t('equipmentRental.publish', 'Publish Equipment')}
            </button>
          </form>
        </div>
      )}

      {/* Booking Modal */}
      {bookingTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleSubmitBooking}
            className="rounded-2xl max-w-md w-full p-5 space-y-3 text-xs border shadow-2xl"
            style={{
              backgroundColor: 'var(--af-surface-popover)',
              borderColor: 'var(--af-border-strong)',
              color: 'var(--af-text)',
            }}
          >
            <div className="flex items-center justify-between">
              <h2 className="section-header text-base text-[var(--af-heading-primary)]">
                {t('equipmentRental.requestBooking', 'Request Booking')}
              </h2>
              <button type="button" onClick={() => setBookingTarget(null)} aria-label={t('common.close', 'Close')}>
                <X size={18} />
              </button>
            </div>
            <p className="text-gray-600 dark:text-gray-300">
              {bookingTarget.name} — ₹{bookingTarget.rentalRateInr}/
              {unitLabel(bookingTarget.pricingUnit)}
            </p>
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="font-semibold">{t('equipmentRental.startDate', 'Start Date')}</span>
                <input
                  required
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border dark:bg-gray-800 dark:border-gray-700"
                />
              </label>
              <label className="space-y-1">
                <span className="font-semibold">{t('equipmentRental.endDate', 'End Date')}</span>
                <input
                  required
                  type="date"
                  value={endDate}
                  min={startDate || undefined}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border dark:bg-gray-800 dark:border-gray-700"
                />
              </label>
            </div>
            <textarea
              rows={2}
              aria-label={t('equipmentRental.phPurpose', 'Purpose')}
              placeholder={t('equipmentRental.phPurpose', 'Purpose / field details (optional)')}
              value={purpose}
              onChange={(e) => setPurpose(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border dark:bg-gray-800 dark:border-gray-700"
            />
            <p className="text-[11px] text-amber-900 dark:text-amber-200 bg-amber-100/90 dark:bg-amber-950/50 p-2 rounded-lg">
              {t(
                'equipmentRental.pendingNotice',
                'Pending requests are not confirmed bookings until approved by the owner.'
              )}
            </p>
            <button type="submit" className="btn-primary w-full py-2.5 rounded-xl font-black">
              {t('equipmentRental.submitRequest', 'Submit Request')}
            </button>
          </form>
        </div>
      )}

      {/* Confirm Actual Expense Modal */}
      {expenseTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleRecordExpense}
            className="rounded-2xl max-w-md w-full p-5 space-y-3 text-xs border shadow-2xl"
            style={{
              backgroundColor: 'var(--af-surface-popover)',
              borderColor: 'var(--af-border-strong)',
              color: 'var(--af-text)',
            }}
          >
            <div className="flex items-center justify-between">
              <h2 className="section-header text-base text-[var(--af-heading-primary)]">
                {t('equipmentRental.modalExpenseTitle', 'Confirm Actual Rental Expense')}
              </h2>
              <button type="button" onClick={() => setExpenseTarget(null)} aria-label={t('common.close', 'Close')}>
                <X size={18} />
              </button>
            </div>
            <select
              aria-label={t('farmsPage.fieldLabel', 'Farm')}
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
              aria-label={t('equipmentRental.phActualAmount', 'Actual amount paid (INR)')}
              value={expenseAmount}
              onChange={(e) => setExpenseAmount(e.target.value)}
              placeholder={t('equipmentRental.phActualAmount', 'Actual amount paid (INR)')}
              className="w-full px-3 py-2 rounded-xl border dark:bg-gray-800 dark:border-gray-700"
            />
            <button type="submit" className="btn-primary w-full py-2.5 rounded-xl font-black">
              {t('equipmentRental.saveFinance', 'Save to Farm Finance')}
            </button>
          </form>
        </div>
      )}
    </div>
  );
};

export default EquipmentRental;
