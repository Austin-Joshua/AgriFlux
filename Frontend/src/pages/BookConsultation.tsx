import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import axios from 'axios';
import {
  Calendar,
  CheckCircle,
  Clock,
  Loader2,
  MapPin,
  PhoneCall,
  RefreshCw,
  ShieldCheck,
  User,
} from 'lucide-react';
import { toast } from 'react-toastify';
import { useAuth } from '../context/AuthContext';
import { API_URL } from '../config';
import SEO from '../components/SEO';
import { formatLocalizedDate } from '../utils/localeFormat';

interface LiveExpert {
  id: string;
  name: string;
  specialization: string;
  location: string;
  expertise: string;
}

interface BookingRow {
  _id: string;
  expertName?: string;
  specialization?: string;
  date?: string;
  time?: string;
  status?: string;
}

const BookConsultation: React.FC = () => {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { user, token } = useAuth();

  const [experts, setExperts] = useState<LiveExpert[]>([]);
  const [loadingExperts, setLoadingExperts] = useState(true);
  const [expertsError, setExpertsError] = useState<string | null>(null);
  const [selectedExpert, setSelectedExpert] = useState<LiveExpert | null>(null);

  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [query, setQuery] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [bookingError, setBookingError] = useState<string | null>(null);
  const [myBookings, setMyBookings] = useState<BookingRow[]>([]);

  const loadData = React.useCallback(async () => {
    if (!user) {
      setLoadingExperts(false);
      return;
    }
    setLoadingExperts(true);
    setExpertsError(null);
    const headers = token ? { Authorization: `Bearer ${token}` } : {};
    try {
      const [expRes, bookRes] = await Promise.allSettled([
        axios.get(`${API_URL}/consultations/experts`, { headers, timeout: 8000 }),
        axios.get(`${API_URL}/consultations/my-bookings`, { headers, timeout: 8000 }),
      ]);
      if (expRes.status === 'fulfilled') {
        const list = Array.isArray(expRes.value.data?.data) ? expRes.value.data.data : [];
        setExperts(list);
      } else {
        setExperts([]);
        setExpertsError(
          t(
            'consultationPage.expertsLoadError',
            'Could not load the live agronomist directory right now.'
          )
        );
      }
      if (bookRes.status === 'fulfilled' && Array.isArray(bookRes.value.data?.data)) {
        setMyBookings(bookRes.value.data.data);
      }
    } finally {
      setLoadingExperts(false);
    }
  }, [user, token, t]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedExpert) return;
    if (query.trim().length < 10) {
      setBookingError(
        t('consultationPage.errQueryLen', 'Please describe your issue in at least 10 characters.')
      );
      return;
    }
    setSubmitting(true);
    setBookingError(null);
    try {
      const res = await axios.post(
        `${API_URL}/consultations/book`,
        {
          expertId: selectedExpert.id,
          expertName: selectedExpert.name,
          specialization: selectedExpert.specialization,
          date,
          time,
          query: query.trim(),
          userId: user?.id,
        },
        {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          timeout: 10000,
        }
      );
      if (res.data?.success !== false) {
        setSubmitted(true);
        toast.success(t('consultationPage.successToast', 'Consultation request submitted.'));
      } else {
        throw new Error(res.data?.message || 'Request could not be confirmed.');
      }
    } catch (err: unknown) {
      const msg = axios.isAxiosError(err)
        ? err.response?.data?.message ||
          t(
            'consultationPage.serviceUnavailable',
            'Live consultation booking service is unavailable. Please try again later.'
          )
        : t('consultationPage.serviceUnavailable', 'Failed to submit consultation request.');
      setBookingError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  if (submitted) {
    return (
      <div className="af-dash max-w-xl mx-auto py-12 text-center space-y-5">
        <SEO title={`${t('consultationPage.confirmedTitle', 'Request Submitted')} — AgriFlux`} />
        <div
          className="w-16 h-16 rounded-2xl mx-auto flex items-center justify-center"
          style={{ backgroundColor: 'var(--af-emerald-soft)', color: 'var(--af-emerald)' }}
        >
          <CheckCircle size={32} />
        </div>
        <h1 className="page-header">
          {t('consultationPage.confirmedTitle', 'Consultation Request Submitted')}
        </h1>
        <p className="text-sm text-[var(--af-text-secondary)]">
          {t(
            'consultationPage.confirmedDesc',
            'Your request with {{expert}} for {{date}} at {{time}} is recorded in-app with pending status. External SMS/WhatsApp reminders are not configured.',
            { expert: selectedExpert?.name, date, time }
          )}
        </p>
        <button
          type="button"
          onClick={() => navigate('/dashboard')}
          className="af-btn-primary px-6 py-2.5 rounded-xl text-xs"
        >
          {t('consultationPage.backDashboard', 'Back to Dashboard')}
        </button>
      </div>
    );
  }

  return (
    <div className="af-dash space-y-6">
      <SEO
        title={`${t('consultationPage.title', 'Expert Consultation')} — AgriFlux`}
        description="Connect with verified registered agronomists on AgriFlux."
      />

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="page-header flex items-center gap-2.5">
            <PhoneCall size={24} style={{ color: 'var(--af-heading-secondary)' }} />
            <span>{t('consultationPage.title', 'Expert Consultation')}</span>
          </h1>
          <p className="text-sm text-[var(--af-text-secondary)] mt-1">
            {t(
              'consultationPage.subtitle',
              'Book requests strictly with live registered agronomist accounts. No placeholder or fictional doctors are displayed.'
            )}
          </p>
        </div>
        <button
          type="button"
          disabled={loadingExperts}
          onClick={() => void loadData()}
          title={t('common.refresh', 'Refresh')}
          aria-label={t('common.refresh', 'Refresh')}
          className="af-btn-ghost h-9 w-9 rounded-full flex items-center justify-center shrink-0 self-start sm:self-auto disabled:opacity-50"
        >
          <RefreshCw size={15} className={loadingExperts ? 'animate-spin' : ''} />
        </button>
      </div>

      {/* Live Agronomist Directory */}
      <section className="af-panel p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="section-header text-base text-[var(--af-heading-primary)] flex items-center gap-2">
            <ShieldCheck size={17} style={{ color: 'var(--af-emerald)' }} />
            <span>{t('consultationPage.liveDirectory', 'Registered Live Agronomists')}</span>
          </h2>
          <span className="af-mono text-xs text-[var(--af-text-muted)]">
            {t('consultationPage.expertCount', '{{count}} live account(s)', {
              count: experts.length,
            })}
          </span>
        </div>

        {expertsError && (
          <div
            role="alert"
            className="p-3 rounded-xl border text-xs font-semibold"
            style={{
              backgroundColor: 'var(--af-burgundy-soft)',
              borderColor: 'var(--af-burgundy-highlight)',
            }}
          >
            {expertsError}
          </div>
        )}

        {loadingExperts ? (
          <div className="py-10 flex items-center justify-center gap-2 text-xs text-[var(--af-text-muted)]">
            <Loader2 size={16} className="animate-spin" />
            <span>{t('consultationPage.loadingExperts', 'Loading live agronomists…')}</span>
          </div>
        ) : experts.length === 0 ? (
          <div className="af-tile p-8 text-center space-y-2">
            <User className="mx-auto text-[var(--af-text-muted)]" size={28} />
            <p className="text-sm font-bold text-[var(--af-text)]">
              {t('consultationPage.noExpertsTitle', 'No verified agronomists are currently registered')}
            </p>
            <p className="text-xs text-[var(--af-text-secondary)] max-w-lg mx-auto leading-relaxed">
              {t(
                'consultationPage.noExpertsDesc',
                'AgriFlux never displays fabricated doctor names, cartoon avatars, phone numbers, or star ratings. Real registered agronomist accounts will appear here automatically.'
              )}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {experts.map((exp) => {
              const active = selectedExpert?.id === exp.id;
              return (
                <button
                  key={exp.id}
                  type="button"
                  onClick={() => setSelectedExpert(exp)}
                  className={`p-4 rounded-xl border text-left space-y-2 transition-colors ${
                    active ? 'af-selectable-active' : 'af-selectable'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-bold text-sm text-[var(--af-text)] truncate">{exp.name}</p>
                      <p className="text-xs font-medium" style={{ color: 'var(--af-gold)' }}>
                        {exp.specialization}
                      </p>
                    </div>
                    <span className="af-badge-gold px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase shrink-0">
                      {t('consultationPage.liveBadge', 'Live Account')}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--af-text-secondary)] leading-relaxed">
                    {exp.expertise}
                  </p>
                  {exp.location && (
                    <p className="text-[11px] text-[var(--af-text-muted)] flex items-center gap-1">
                      <MapPin size={12} /> {exp.location}
                    </p>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Request Form (only active when a real agronomist is selected) */}
      {selectedExpert && (
        <form onSubmit={handleSubmit} className="af-panel p-5 space-y-4 text-xs">
          <h2 className="section-header text-base text-[var(--af-heading-primary)]">
            {t('consultationPage.requestWith', 'Request Session with {{name}}', {
              name: selectedExpert.name,
            })}
          </h2>

          {bookingError && (
            <div
              role="alert"
              className="p-3 rounded-xl border font-semibold"
              style={{
                backgroundColor: 'var(--af-burgundy-soft)',
                borderColor: 'var(--af-burgundy-highlight)',
              }}
            >
              {bookingError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="font-semibold flex items-center gap-1.5">
                <Calendar size={13} /> {t('consultationPage.preferredDate', 'Preferred Date')}
              </span>
              <input
                type="date"
                required
                min={new Date().toISOString().slice(0, 10)}
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="af-input w-full px-3 py-2"
              />
            </label>
            <label className="space-y-1">
              <span className="font-semibold flex items-center gap-1.5">
                <Clock size={13} /> {t('consultationPage.preferredTime', 'Preferred Time')}
              </span>
              <input
                type="time"
                required
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="af-input w-full px-3 py-2"
              />
            </label>
          </div>

          <label className="block space-y-1">
            <span className="font-semibold">
              {t('consultationPage.issueLabel', 'Describe your crop or field question')}
            </span>
            <textarea
              required
              rows={3}
              maxLength={500}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t(
                'consultationPage.issuePlaceholder',
                'Share crop variety, observed symptoms, recent weather, or soil findings (min 10 chars)…'
              )}
              className="af-input w-full p-3"
            />
          </label>

          <button
            type="submit"
            disabled={submitting}
            className="af-btn-primary px-5 py-2.5 rounded-xl inline-flex items-center gap-2 disabled:opacity-50"
          >
            {submitting && <Loader2 size={14} className="animate-spin" />}
            <span>
              {submitting
                ? t('consultationPage.submitting', 'Submitting…')
                : t('consultationPage.submitBtn', 'Submit Request')}
            </span>
          </button>
        </form>
      )}

      {/* Existing Real Bookings */}
      <section className="af-panel p-5 space-y-3">
        <h2 className="section-header text-base text-[var(--af-heading-primary)]">
          {t('consultationPage.myBookings', 'My Consultation Requests')}
        </h2>
        {myBookings.length === 0 ? (
          <p className="text-xs text-[var(--af-text-muted)]">
            {t('consultationPage.noBookings', 'No consultation requests recorded yet.')}
          </p>
        ) : (
          <div className="space-y-2">
            {myBookings.map((b) => (
              <div key={b._id} className="af-tile p-3.5 text-xs flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-bold text-[var(--af-text)]">{b.expertName || 'Agronomist'}</p>
                  <p className="text-[11px] text-[var(--af-text-secondary)] af-mono">
                    {formatLocalizedDate(b.date, i18n.language)} · {b.time || '—'}
                  </p>
                </div>
                <span className="af-badge-gold px-2.5 py-0.5 rounded-full text-[10px] font-semibold uppercase">
                  {b.status || 'pending'}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};

export default BookConsultation;
