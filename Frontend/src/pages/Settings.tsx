import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import { signInWithPopup } from 'firebase/auth';
import {
  Bell,
  CheckCircle,
  Copy,
  Cpu,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  Moon,
  RefreshCw,
  Save,
  Shield,
  SlidersHorizontal,
  Sun,
  User,
} from 'lucide-react';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { auth, googleProvider } from '../lib/firebase';
import { API_URL, isOwnerAdminUser } from '../config';
import {
  getFriendlyApiError,
  isTransientGatewayError,
  retryOnGatewayBlip,
} from '../utils/apiError';
import SEO from '../components/SEO';
import { getOptionalAuthHeaders } from '../lib/authToken';

const LANGUAGES = [
  { code: 'en', label: 'English', native: 'English' },
  { code: 'hi', label: 'Hindi', native: 'हिंदी' },
  { code: 'ta', label: 'Tamil', native: 'தமிழ்' },
  { code: 'te', label: 'Telugu', native: 'తెలుగు' },
  { code: 'kn', label: 'Kannada', native: 'ಕನ್ನಡ' },
  { code: 'ml', label: 'Malayalam', native: 'മലയാളം' },
];

interface FarmDeviceRow {
  _id: string;
  deviceId: string;
  deviceType: string;
  status: string;
  fieldName?: string | null;
}

interface ProfileForm {
  name: string;
  email: string;
  phone: string;
  farmName: string;
  location: string;
  cropTypes: string;
  farmSize: string;
  soilType: string;
}

const stripIndianPhone = (raw: string): string => {
  const digits = raw.replace(/[^\d]/g, '');
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  return digits.slice(0, 10);
};

const Settings: React.FC = () => {
  const { t, i18n } = useTranslation();
  const { isDark, toggleTheme } = useTheme();
  const { user, logout, updateUserLocal } = useAuth();
  const navigate = useNavigate();

  const [loadingProfile, setLoadingProfile] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [syncingGoogle, setSyncingGoogle] = useState(false);

  const [plan, setPlan] = useState<string>(user?.plan || 'free');
  const [avatarUrl, setAvatarUrl] = useState<string>(user?.avatar || '');
  const [googleLinked, setGoogleLinked] = useState<boolean>(false);
  const [emailVerified, setEmailVerified] = useState<boolean>(Boolean(user?.emailVerified));
  const [phoneVerified, setPhoneVerified] = useState<boolean>(Boolean(user?.phoneVerified));
  const [farmsCount, setFarmsCount] = useState<number>(0);
  const [fieldsCount, setFieldsCount] = useState<number>(0);
  const [devices, setDevices] = useState<FarmDeviceRow[]>([]);
  const [loadingDevices, setLoadingDevices] = useState(false);

  const isAdmin = isOwnerAdminUser(user);
  const [mobileTab, setMobileTab] = useState<'profile' | 'prefs' | 'security' | 'extra'>('profile');
  const isDemo = Boolean(user?.isDemo);
  const demoReadOnlyReason = t(
    'demo.writeDisabledReason',
    'Disabled in demo mode: demo accounts cannot change profiles, passwords, or roles.'
  );
  const [adminUsers, setAdminUsers] = useState<
    {
      id: string;
      name: string;
      email: string;
      role: 'farmer' | 'agronomist' | 'admin';
      isOwnerAdmin?: boolean;
    }[]
  >([]);
  const [loadingAdminUsers, setLoadingAdminUsers] = useState(false);
  const [updatingRoleId, setUpdatingRoleId] = useState<string | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [generatingCodes, setGeneratingCodes] = useState(false);

  const handleGenerateRecoveryCodes = async () => {
    setGeneratingCodes(true);
    try {
      const res = await axios.post(
        `${API_URL}/auth/recovery-codes/generate`,
        {},
        {
          headers: getOptionalAuthHeaders(),
          timeout: 15000,
        }
      );
      if (Array.isArray(res.data?.codes)) {
        // Keep plaintext recovery codes in React memory only — never persist to browser storage.
        setRecoveryCodes(res.data.codes);
        toast.success(
          t('settingsPage.recoveryGenerated', '8 offline recovery codes created. Save them now.')
        );
      }
    } catch {
      toast.error(
        t('settingsPage.recoveryError', 'Could not generate recovery codes. Please try again.')
      );
    } finally {
      setGeneratingCodes(false);
    }
  };

  const fetchAdminUsers = useCallback(async () => {
    if (!isAdmin) return;
    setLoadingAdminUsers(true);
    try {
      const res = await axios.get(`${API_URL}/auth/users`, {
        headers: getOptionalAuthHeaders(),
        timeout: 10000,
      });
      if (Array.isArray(res.data?.users)) {
        setAdminUsers(res.data.users);
      }
    } catch {
      // Quietly keep previous list when offline
    } finally {
      setLoadingAdminUsers(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    void fetchAdminUsers();
  }, [fetchAdminUsers]);

  const handleAdminRoleChange = async (
    targetId: string,
    nextRole: 'farmer' | 'agronomist' | 'admin'
  ) => {
    setUpdatingRoleId(targetId);
    try {
      const res = await axios.patch(
        `${API_URL}/auth/users/${targetId}/role`,
        { role: nextRole },
        {
          headers: getOptionalAuthHeaders(),
          timeout: 10000,
        }
      );
      if (res.data?.success) {
        setAdminUsers((prev) => prev.map((u) => (u.id === targetId ? { ...u, role: nextRole } : u)));
        toast.success(`Access updated to ${nextRole}.`);
      }
    } catch {
      toast.error('Failed to update user access.');
    } finally {
      setUpdatingRoleId(null);
    }
  };

  const [profile, setProfile] = useState<ProfileForm>({
    name: user?.name || '',
    email: user?.email || '',
    phone: stripIndianPhone(user?.phone || ''),
    farmName: user?.farmName || '',
    location: user?.location || '',
    cropTypes: '',
    farmSize: '',
    soilType: '',
  });

  const [notifications, setNotifications] = useState({
    yieldAlerts: true,
    irrigationReminders: true,
    climateRiskAlerts: true,
    soilHealthReports: false,
    marketPriceUpdates: true,
    consultationReminders: true,
    weeklyDigest: false,
    pushNotifications: true,
  });

  const [privacy, setPrivacy] = useState({
    shareAnonymized: false,
    locationAccess: true,
    marketingComm: false,
  });

  const [pwForm, setPwForm] = useState({
    currentPassword: '',
    newPassword: '',
    confirmNewPassword: '',
  });
  const [showPw, setShowPw] = useState(false);
  const [pwSaving, setPwSaving] = useState(false);
  const [pwError, setPwError] = useState<string | null>(null);
  const [pwSuccess, setPwSuccess] = useState<string | null>(null);

  const authHeaders = () => getOptionalAuthHeaders();

  const fetchAccountData = useCallback(async () => {
    setLoadingProfile(true);
    setLoadError(null);
    setLoadingDevices(true);
    try {
      const [meRes, overviewRes] = await Promise.allSettled([
        retryOnGatewayBlip(() =>
          axios.get(`${API_URL}/auth/me`, { headers: authHeaders(), timeout: 8000 })
        ),
        retryOnGatewayBlip(() =>
          axios.get(`${API_URL}/dashboard/overview`, { headers: authHeaders(), timeout: 8000 })
        ),
      ]);

      const fbUser = auth?.currentUser || null;
      const isFbGoogle = Boolean(
        fbUser?.providerData?.some((p) => p.providerId === 'google.com')
      );
      if (isFbGoogle) setGoogleLinked(true);

      if (meRes.status === 'fulfilled' && meRes.value.data?.user) {
        const u = meRes.value.data.user;
        const prefs = u.preferences || {};
        setProfile({
          name: u.name || fbUser?.displayName || '',
          email: u.email || fbUser?.email || '',
          phone: stripIndianPhone(u.phone || ''),
          farmName: u.farmName || '',
          location: u.location || '',
          cropTypes: typeof prefs.cropTypes === 'string' ? prefs.cropTypes : '',
          farmSize:
            prefs.farmSize !== undefined && prefs.farmSize !== null ? String(prefs.farmSize) : '',
          soilType: typeof prefs.soilType === 'string' ? prefs.soilType : '',
        });
        if (fbUser?.photoURL) setAvatarUrl(fbUser.photoURL);
        setPlan(u.plan || 'free');
        setEmailVerified(Boolean(u.emailVerified || fbUser?.emailVerified));
        setPhoneVerified(Boolean(u.phoneVerified));
        if (prefs.notifications && typeof prefs.notifications === 'object') {
          setNotifications((prev) => ({ ...prev, ...prefs.notifications }));
        }
        if (prefs.privacy && typeof prefs.privacy === 'object') {
          setPrivacy((prev) => ({ ...prev, ...prefs.privacy }));
        }
        updateUserLocal({
          name: u.name,
          phone: u.phone || '',
          farmName: u.farmName || '',
          location: u.location || '',
          plan: u.plan || 'free',
          emailVerified: Boolean(u.emailVerified),
          phoneVerified: Boolean(u.phoneVerified),
          avatar: fbUser?.photoURL || user?.avatar || '',
          preferences: prefs,
        });
      } else if (meRes.status === 'rejected') {
        const err = meRes.reason;
        setLoadError(
          getFriendlyApiError(
            err,
            t('settingsPage.loadError', 'Could not load your account profile from the server.')
          )
        );
      }

      if (overviewRes.status === 'fulfilled' && overviewRes.value.data?.data) {
        const d = overviewRes.value.data.data;
        setFarmsCount(Number(d.summary?.farmsCount || 0));
        setFieldsCount(Number(d.summary?.fieldsCount || 0));
        setDevices(Array.isArray(d.devices) ? d.devices : []);
      }
    } finally {
      setLoadingProfile(false);
      setLoadingDevices(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t]);

  useEffect(() => {
    void fetchAccountData();
  }, [fetchAccountData]);

  // Extract real verified details from Google Sign-In (never fabricates anything)
  const handleSyncFromGoogle = async () => {
    if (!auth) {
      toast.error(t('settingsPage.googleUnavailable', 'Google sign-in is not configured in this environment.'));
      return;
    }
    setSyncingGoogle(true);
    try {
      let fbUser = auth.currentUser;
      if (!fbUser || !fbUser.providerData?.some((p) => p.providerId === 'google.com')) {
        const res = await signInWithPopup(auth, googleProvider);
        fbUser = res.user;
      }
      if (fbUser) {
        setGoogleLinked(true);
        if (fbUser.photoURL) setAvatarUrl(fbUser.photoURL);
        if (fbUser.emailVerified) setEmailVerified(true);
        setProfile((prev) => ({
          ...prev,
          name: prev.name.trim() || fbUser!.displayName || prev.name,
          email: fbUser!.email || prev.email,
        }));
        if (fbUser.photoURL) updateUserLocal({ avatar: fbUser.photoURL });
        toast.success(
          t(
            'settingsPage.googleSynced',
            'Google details loaded. Click Save Changes to persist updates.'
          )
        );
      }
    } catch (err) {
      const e = err as { code?: string };
      if (e.code !== 'auth/popup-closed-by-user' && e.code !== 'auth/cancelled-popup-request') {
        toast.error(t('settingsPage.googleSyncErr', 'Could not sync Google profile details.'));
      }
    } finally {
      setSyncingGoogle(false);
    }
  };

  const validateProfile = (): Record<string, string> => {
    const errs: Record<string, string> = {};
    const name = profile.name.trim();
    if (name.length < 2 || name.length > 100) {
      errs.name = t('settingsPage.errName', 'Full name must be between 2 and 100 characters.');
    }
    const rawPhone = profile.phone.trim();
    if (rawPhone) {
      const clean = stripIndianPhone(rawPhone);
      if (!/^\d{10}$/.test(clean)) {
        errs.phone = t('settingsPage.errPhone', 'Enter a valid 10-digit mobile number.');
      }
    }
    if (profile.farmName.trim().length > 150) {
      errs.farmName = t('settingsPage.errFarmName', 'Farm name must be 150 characters or fewer.');
    }
    if (profile.location.trim().length > 200) {
      errs.location = t('settingsPage.errLocation', 'Location must be 200 characters or fewer.');
    }
    if (profile.farmSize.trim()) {
      const n = Number(profile.farmSize);
      if (!Number.isFinite(n) || n < 0 || n > 100000) {
        errs.farmSize = t(
          'settingsPage.errFarmSize',
          'Farm size must be a number between 0 and 100,000 ha.'
        );
      }
    }
    return errs;
  };

  const persistPreferences = async (
    patch: Record<string, unknown>,
    successMsg?: string,
    options?: { silentOnTransient?: boolean }
  ) => {
    setSaving(true);
    setSavedNotice(null);
    setLoadError(null);
    try {
      const res = await retryOnGatewayBlip(() =>
        axios.patch(
          `${API_URL}/auth/profile`,
          { preferences: patch },
          { headers: authHeaders(), timeout: 8000 }
        )
      );
      if (res.data?.user) {
        updateUserLocal({ preferences: res.data.user.preferences });
      }
      if (successMsg) {
        setSavedNotice(successMsg);
        toast.success(successMsg);
      }
    } catch (err: unknown) {
      if (options?.silentOnTransient && isTransientGatewayError(err)) {
        // Theme & language are already applied and persisted locally; never alarm the user on a brief gateway blip.
        return;
      }
      const msg = getFriendlyApiError(
        err,
        t('settingsPage.saveError', 'Failed to save preferences.')
      );
      setLoadError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveProfile = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const errs = validateProfile();
    setFieldErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setSaving(true);
    setSavedNotice(null);
    setLoadError(null);
    try {
      const cleanPhone = profile.phone.trim() ? stripIndianPhone(profile.phone.trim()) : '';
      const res = await axios.patch(
        `${API_URL}/auth/profile`,
        {
          name: profile.name.trim(),
          phone: cleanPhone,
          farmName: profile.farmName.trim(),
          location: profile.location.trim(),
          preferences: {
            cropTypes: profile.cropTypes.trim(),
            soilType: profile.soilType.trim(),
            farmSize: profile.farmSize.trim() === '' ? '' : Number(profile.farmSize),
          },
        },
        { headers: authHeaders(), timeout: 8000 }
      );
      const u = res.data?.user;
      if (u) {
        setProfile((prev) => ({
          ...prev,
          name: u.name || '',
          phone: stripIndianPhone(u.phone || ''),
          farmName: u.farmName || '',
          location: u.location || '',
        }));
        updateUserLocal({
          name: u.name,
          phone: u.phone || '',
          farmName: u.farmName || '',
          location: u.location || '',
          preferences: u.preferences,
        });
      }
      const msg = t('settingsPage.profileSaved', 'Profile saved and verified on server.');
      setSavedNotice(msg);
      toast.success(msg);
    } catch (err: unknown) {
      if (axios.isAxiosError(err)) {
        const srvErrors = err.response?.data?.errors;
        if (srvErrors && typeof srvErrors === 'object') setFieldErrors(srvErrors);
        const field = err.response?.data?.field;
        const msg = getFriendlyApiError(
          err,
          t('settingsPage.saveError', 'Failed to save changes.')
        );
        if (field) setFieldErrors({ [field]: msg });
        setLoadError(msg);
        toast.error(msg);
      } else {
        const msg = getFriendlyApiError(
          err,
          t('settingsPage.saveError', 'Failed to save changes.')
        );
        setLoadError(msg);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError(null);
    setPwSuccess(null);
    if (!pwForm.currentPassword) {
      return setPwError(t('settingsPage.errCurrentPw', 'Enter your current password.'));
    }
    if (
      pwForm.newPassword.length < 8 ||
      !/[A-Za-z]/.test(pwForm.newPassword) ||
      !/\d/.test(pwForm.newPassword)
    ) {
      return setPwError(
        t(
          'settingsPage.errNewPw',
          'New password must be at least 8 characters with letters and numbers.'
        )
      );
    }
    if (pwForm.newPassword !== pwForm.confirmNewPassword) {
      return setPwError(t('settingsPage.errConfirmPw', 'New passwords do not match.'));
    }
    setPwSaving(true);
    try {
      await axios.post(
        `${API_URL}/auth/change-password`,
        {
          currentPassword: pwForm.currentPassword,
          newPassword: pwForm.newPassword,
        },
        { headers: authHeaders(), timeout: 8000 }
      );
      setPwForm({ currentPassword: '', newPassword: '', confirmNewPassword: '' });
      const msg = t('settingsPage.pwUpdated', 'Password updated successfully.');
      setPwSuccess(msg);
      toast.success(msg);
    } catch (err: unknown) {
      const msg = getFriendlyApiError(
        err,
        t('settingsPage.pwError', 'Could not update password.')
      );
      setPwError(msg);
    } finally {
      setPwSaving(false);
    }
  };

  const handleLanguageChange = async (code: string) => {
    await i18n.changeLanguage(code);
    await persistPreferences(
      { preferredLanguage: code },
      t('settingsPage.langSaved', 'Language preference saved.'),
      { silentOnTransient: true }
    );
  };

  const handleThemeSelect = async (target: 'light' | 'dark') => {
    if ((isDark ? 'dark' : 'light') !== target) toggleTheme();
    await persistPreferences({ theme: target }, undefined, { silentOnTransient: true });
  };

  const handleLogout = (e?: React.MouseEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    try {
      logout();
    } catch (err) {
      console.warn('Logout fallback:', err);
    }
    toast.info(t('auth.signedOutSuccess', 'Signed out successfully.'));
    navigate('/login', { replace: true, state: null });
  };

  const notifItems: Array<{ key: keyof typeof notifications; label: string }> = [
    { key: 'yieldAlerts', label: t('settings.yieldAlerts', 'Yield Prediction Alerts') },
    { key: 'irrigationReminders', label: t('settings.irrigationReminders', 'Irrigation Reminders') },
    { key: 'climateRiskAlerts', label: t('settings.climateRiskAlerts', 'Climate Risk Alerts') },
    { key: 'consultationReminders', label: t('settings.consultationReminders', 'Consultation Reminders') },
    { key: 'marketPriceUpdates', label: t('settings.marketPriceUpdates', 'Market Price Updates') },
    { key: 'pushNotifications', label: t('settings.pushNotifications', 'In-App Smart Alerts') },
  ];

  const privacyItems: Array<{ key: keyof typeof privacy; label: string }> = [
    { key: 'shareAnonymized', label: t('settings.shareAnonymized', 'Share anonymized data for AI') },
    { key: 'locationAccess', label: t('settings.locationAccess', 'Location for Satellite Mapping') },
    { key: 'marketingComm', label: t('settings.marketingComm', 'Product updates') },
  ];

  return (
    <div className="af-dash max-w-5xl mx-auto space-y-5 pb-10">
      <SEO
        title={`${t('settings.title', 'Settings')} — AgriFlux`}
        description="Unified account profile, preferences, security, and device settings."
      />

      {/* Page Header — icon-only Refresh */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="page-header">{t('settings.title', 'Settings')}</h1>
          <p className="text-sm text-[var(--af-text-secondary)] mt-0.5">
            {t(
              'settingsPage.subtitle',
              'Verified account details, preferences, and security controls synced with the server.'
            )}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="af-badge-gold px-3 py-1 rounded-full text-xs font-semibold uppercase af-mono">
            {plan}
          </span>
          <button
            type="button"
            disabled={loadingProfile}
            onClick={() => void fetchAccountData()}
            className="af-btn-ghost h-9 w-9 rounded-full flex items-center justify-center disabled:opacity-50"
            title={t('common.refresh', 'Refresh')}
            aria-label={t('common.refresh', 'Refresh')}
          >
            <RefreshCw size={15} className={loadingProfile ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {loadError && (
        <div
          role="alert"
          className="px-4 py-3 rounded-xl border text-xs font-semibold"
          style={{
            backgroundColor: 'var(--af-burgundy-soft)',
            borderColor: 'var(--af-burgundy-highlight)',
            color: 'var(--af-text)',
          }}
        >
          {loadError}
        </div>
      )}
      {savedNotice && (
        <div
          role="status"
          className="px-4 py-3 rounded-xl border text-xs font-semibold flex items-center gap-2"
          style={{
            backgroundColor: 'var(--af-emerald-soft)',
            borderColor: 'var(--af-emerald)',
            color: 'var(--af-text)',
          }}
        >
          <CheckCircle size={15} style={{ color: 'var(--af-emerald)' }} />
          <span>{savedNotice}</span>
        </div>
      )}

      {loadingProfile && !profile.name ? (
        <div className="af-panel py-14 flex items-center justify-center gap-2 text-xs text-[var(--af-text-muted)]">
          <Loader2 size={16} className="animate-spin" />
          <span>{t('settingsPage.loading', 'Loading verified account profile…')}</span>
        </div>
      ) : (
        <>
          {/* Compact mobile-only tab strip so /settings stays <=2 swipes on phones */}
          <div className="grid grid-cols-4 gap-1.5 md:hidden" role="tablist" aria-label="Settings sections">
            {([
              { id: 'profile', label: t('settingsPage.tabProfile', 'Profile') },
              { id: 'prefs', label: t('settingsPage.tabPrefs', 'Prefs') },
              { id: 'security', label: t('settingsPage.tabSecurity', 'Security') },
              { id: 'extra', label: isAdmin ? t('settingsPage.tabAccess', 'Access') : t('settingsPage.tabDevices', 'Devices') },
            ] as const).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={mobileTab === tab.id}
                onClick={() => setMobileTab(tab.id)}
                className={`px-2 py-2 rounded-xl text-[11px] font-semibold transition-colors ${
                  mobileTab === tab.id
                    ? 'bg-[#1f4d36] text-[#f6f1e8] dark:bg-emerald-400 dark:text-[#0b1b13]'
                    : 'bg-[var(--af-card-elevated)] text-[var(--af-text-secondary)] border border-[var(--af-border)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* 1. UNIFIED PROFILE + ACCOUNT DATA */}
          <section className={`af-panel p-4 sm:p-6 space-y-4 sm:space-y-5 ${mobileTab !== 'profile' ? 'hidden md:block' : ''}`}>
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-[var(--af-border)]">
              <div className="flex items-center gap-3.5 min-w-0">
                {avatarUrl ? (
                  <img
                    src={avatarUrl}
                    alt={profile.name || 'Account avatar'}
                    className="w-14 h-14 rounded-2xl object-cover border border-[#e9c66e]/40 shrink-0"
                  />
                ) : (
                  <div
                    className="w-14 h-14 rounded-2xl flex items-center justify-center text-xl font-bold shrink-0"
                    style={{
                      backgroundColor: 'var(--af-jewel-blue)',
                      color: '#e9c66e',
                      border: '1px solid rgba(233,198,110,0.4)',
                    }}
                  >
                    {(profile.name || user?.name || 'U').charAt(0).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <h2 className="section-header text-lg text-[var(--af-heading-primary)] flex items-center gap-2">
                    <User size={17} style={{ color: 'var(--af-gold)' }} />
                    <span className="truncate">{profile.name || user?.name}</span>
                  </h2>
                  <p className="text-xs text-[var(--af-text-secondary)] truncate af-mono">
                    {profile.email || '—'}
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                    <span className="af-badge-gold px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase">
                      {user?.role || 'farmer'}
                    </span>
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full border border-[var(--af-border)] text-[var(--af-text-secondary)]">
                      {emailVerified
                        ? t('settingsPage.emailVerified', 'Email verified')
                        : t('settingsPage.emailUnverified', 'Email not verified')}
                    </span>
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full border border-[var(--af-border)] text-[var(--af-text-secondary)]">
                      {phoneVerified
                        ? t('settingsPage.phoneVerified', 'Phone verified')
                        : t('settingsPage.phoneUnverified', 'Phone not verified')}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <div className="af-tile px-3 py-1.5 text-center">
                  <p className="text-[10px] text-[var(--af-text-muted)]">
                    {t('settingsPage.registeredFarms', 'Farms / Fields')}
                  </p>
                  <p className="af-mono text-sm font-bold text-[var(--af-text)]">
                    {farmsCount} / {fieldsCount}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={syncingGoogle}
                  onClick={() => void handleSyncFromGoogle()}
                  className="af-btn-ghost h-9 px-3 rounded-xl text-xs inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  {syncingGoogle ? (
                    <Loader2 size={13} className="animate-spin" />
                  ) : (
                    <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 shrink-0" aria-hidden="true">
                      <path
                        fill="#4285F4"
                        d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
                      />
                      <path
                        fill="#34A853"
                        d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 000 10.76l3.98-3.09z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
                      />
                    </svg>
                  )}
                  <span>
                    {googleLinked
                      ? t('settingsPage.syncGoogle', 'Sync Google')
                      : t('settingsPage.connectGoogle', 'Import from Google')}
                  </span>
                </button>
              </div>
            </div>

            <form onSubmit={handleSaveProfile} className="space-y-4" noValidate>
              {/* Compact 3-col grid on desktop so the form never feels tall/distended */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 text-xs">
                <div>
                  <label htmlFor="settings-name" className="block font-semibold mb-1 text-[var(--af-text)]">
                    {t('settings.fullName', 'Full Name')} *
                  </label>
                  <input
                    id="settings-name"
                    required
                    value={profile.name}
                    onChange={(e) => {
                      setProfile((p) => ({ ...p, name: e.target.value }));
                      setFieldErrors((fe) => ({ ...fe, name: '' }));
                    }}
                    className="af-input w-full h-9 px-3"
                  />
                  {fieldErrors.name && (
                    <p className="mt-1 text-[10.5px]" style={{ color: 'var(--af-burgundy-highlight)' }}>
                      {fieldErrors.name}
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="settings-email" className="block font-semibold mb-1 text-[var(--af-text)]">
                    {t('settings.email', 'Email')}
                  </label>
                  <input
                    id="settings-email"
                    type="email"
                    value={profile.email}
                    disabled
                    className="af-input af-mono w-full h-9 px-3 opacity-75 cursor-not-allowed"
                  />
                </div>

                <div>
                  <label htmlFor="settings-phone" className="block font-semibold mb-1 text-[var(--af-text)]">
                    {t('settings.phone', 'Phone')}
                  </label>
                  <div className="flex items-stretch">
                    <span className="inline-flex items-center px-2.5 h-9 rounded-l-xl border border-r-0 border-[var(--af-border-strong)] bg-[var(--af-card-elevated)] af-mono text-[11px] font-semibold text-[var(--af-text-secondary)] shrink-0">
                      +91
                    </span>
                    <input
                      id="settings-phone"
                      type="tel"
                      inputMode="numeric"
                      maxLength={10}
                      value={profile.phone}
                      placeholder="XXXXX XXXXX"
                      onChange={(e) => {
                        setProfile((p) => ({ ...p, phone: stripIndianPhone(e.target.value) }));
                        setFieldErrors((fe) => ({ ...fe, phone: '' }));
                      }}
                      className="af-input af-mono w-full h-9 px-3 rounded-l-none"
                    />
                  </div>
                  {fieldErrors.phone && (
                    <p className="mt-1 text-[10.5px]" style={{ color: 'var(--af-burgundy-highlight)' }}>
                      {fieldErrors.phone}
                    </p>
                  )}
                </div>

                {!isAdmin && (
                  <>
                    <div>
                      <label htmlFor="settings-farm-name" className="block font-semibold mb-1 text-[var(--af-text)]">
                        {t('settings.farmName', 'Farm Name')}
                      </label>
                      <input
                        id="settings-farm-name"
                        value={profile.farmName}
                        onChange={(e) => {
                          setProfile((p) => ({ ...p, farmName: e.target.value }));
                          setFieldErrors((fe) => ({ ...fe, farmName: '' }));
                        }}
                        className="af-input w-full h-9 px-3"
                      />
                    </div>
                  </>
                )}

                <div>
                  <label htmlFor="settings-location" className="block font-semibold mb-1 text-[var(--af-text)]">
                    {t('settings.location', 'Location')}
                  </label>
                  <input
                    id="settings-location"
                    value={profile.location}
                    onChange={(e) => {
                      setProfile((p) => ({ ...p, location: e.target.value }));
                      setFieldErrors((fe) => ({ ...fe, location: '' }));
                    }}
                    className="af-input w-full h-9 px-3"
                  />
                </div>

                {!isAdmin && (
                  <>
                    <div>
                      <label htmlFor="settings-farm-size" className="block font-semibold mb-1 text-[var(--af-text)]">
                        {t('settings.farmSize', 'Farm Size (ha)')}
                      </label>
                      <input
                        id="settings-farm-size"
                        type="number"
                        min="0"
                        step="any"
                        value={profile.farmSize}
                        onChange={(e) => {
                          setProfile((p) => ({ ...p, farmSize: e.target.value }));
                          setFieldErrors((fe) => ({ ...fe, farmSize: '' }));
                        }}
                        className="af-input af-mono w-full h-9 px-3"
                      />
                      {fieldErrors.farmSize && (
                        <p className="mt-1 text-[10.5px]" style={{ color: 'var(--af-burgundy-highlight)' }}>
                          {fieldErrors.farmSize}
                        </p>
                      )}
                    </div>

                    <div className="sm:col-span-2 lg:col-span-2">
                      <label htmlFor="settings-crop-types" className="block font-semibold mb-1 text-[var(--af-text)]">
                        {t('settings.cropTypes', 'Primary Crops')}
                      </label>
                      <input
                        id="settings-crop-types"
                        value={profile.cropTypes}
                        onChange={(e) => setProfile((p) => ({ ...p, cropTypes: e.target.value }))}
                        className="af-input w-full h-9 px-3"
                      />
                    </div>

                    <div>
                      <label htmlFor="settings-soil-type" className="block font-semibold mb-1 text-[var(--af-text)]">
                        {t('settings.soilType', 'Primary Soil Type')}
                      </label>
                      <input
                        id="settings-soil-type"
                        value={profile.soilType}
                    onChange={(e) => setProfile((p) => ({ ...p, soilType: e.target.value }))}
                    className="af-input w-full h-9 px-3"
                  />
                </div>
                  </>
                )}
              </div>

              {/* Integrated Privacy Switches + Save Row */}
              <div className="pt-3 border-t border-[var(--af-border)] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[11px]">
                  {privacyItems.map((item) => {
                    const on = privacy[item.key];
                    return (
                      <label key={item.key} className="inline-flex items-center gap-2 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={on}
                          onChange={() => {
                            const next = { ...privacy, [item.key]: !on };
                            setPrivacy(next);
                            void persistPreferences({ privacy: next });
                          }}
                          className="accent-[var(--af-gold)] rounded"
                        />
                        <span className="text-[var(--af-text-secondary)]">{item.label}</span>
                      </label>
                    );
                  })}
                </div>
                <button
                  type="submit"
                  disabled={saving || isDemo}
                  title={isDemo ? demoReadOnlyReason : undefined}
                  className="af-btn-primary px-5 py-2 rounded-xl text-xs inline-flex items-center justify-center gap-2 shrink-0 disabled:opacity-50"
                >
                  {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                  <span>
                    {saving
                      ? t('settingsPage.saving', 'Saving…')
                      : t('settings.saveChanges', 'Save Changes')}
                  </span>
                </button>
              </div>
            </form>

            <p className="text-[11px] text-[var(--af-text-muted)]">
              {t(
                'settingsPage.honestBillingNote',
                'Account billing history and automated self-service account deletion are not configured in this free-tier deployment. Contact an administrator for data erasure requests.'
              )}
            </p>
          </section>

          {/* 2. UNIFIED PREFERENCES — Appearance + Language + Notifications in ONE card */}
          <section className={`af-panel p-4 sm:p-6 space-y-4 sm:space-y-5 ${mobileTab !== 'prefs' ? 'hidden md:block' : ''}`}>
            <h2 className="section-header text-base text-[var(--af-heading-primary)] flex items-center gap-2">
              <SlidersHorizontal size={17} style={{ color: 'var(--af-gold)' }} />
              <span>{t('settingsPage.preferencesHeading', 'Appearance, Language & Notifications')}</span>
            </h2>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Appearance */}
              <div className="lg:col-span-4 space-y-2.5">
                <p className="text-xs font-semibold text-[var(--af-text-secondary)] flex items-center gap-1.5">
                  {isDark ? <Moon size={13} /> : <Sun size={13} />}
                  {t('settings.theme', 'Appearance')}
                </p>
                <div className="grid grid-cols-2 gap-2.5">
                  {(
                    [
                      { value: 'light', icon: Sun, label: t('settings.lightMode', 'Light') },
                      { value: 'dark', icon: Moon, label: t('settings.darkMode', 'Dark') },
                    ] as const
                  ).map((opt) => {
                    const selected = isDark ? opt.value === 'dark' : opt.value === 'light';
                    const Icon = opt.icon;
                    return (
                      <button
                        key={opt.value}
                        id={`theme-${opt.value}`}
                        type="button"
                        onClick={() => void handleThemeSelect(opt.value)}
                        className={`p-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 transition-colors ${
                          selected ? 'af-selectable-active' : 'af-selectable'
                        }`}
                      >
                        <Icon size={15} style={{ color: selected ? 'var(--af-gold)' : 'var(--af-text-muted)' }} />
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Language */}
              <div className="lg:col-span-8 space-y-2.5">
                <p className="text-xs font-semibold text-[var(--af-text-secondary)] flex items-center gap-1.5">
                  <Globe size={13} />
                  {t('settings.language', 'Language')}
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {LANGUAGES.map((lang) => {
                    const selected = i18n.language?.startsWith(lang.code);
                    return (
                      <button
                        key={lang.code}
                        id={`lang-${lang.code}`}
                        type="button"
                        onClick={() => void handleLanguageChange(lang.code)}
                        className={`px-3 py-2 rounded-xl border text-left flex items-center justify-between gap-2 transition-colors ${
                          selected ? 'af-selectable-active' : 'af-selectable'
                        }`}
                      >
                        <span className="min-w-0">
                          <span className="block text-xs font-bold text-[var(--af-text)] truncate">
                            {lang.native}
                          </span>
                          <span className="block text-[10px] text-[var(--af-text-muted)]">
                            {lang.label}
                          </span>
                        </span>
                        {selected && <CheckCircle size={14} style={{ color: 'var(--af-gold)' }} className="shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Notifications (combined in the same card) */}
            <div className="pt-4 border-t border-[var(--af-border)] space-y-2.5">
              <p className="text-xs font-semibold text-[var(--af-text-secondary)] flex items-center gap-1.5">
                <Bell size={13} />
                {t('settings.notificationPreferences', 'Notification Preferences')}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {notifItems.map((n) => {
                  const on = notifications[n.key];
                  return (
                    <div
                      key={n.key}
                      className="af-tile px-3.5 py-2.5 flex items-center justify-between gap-2"
                    >
                      <span className="text-xs font-medium text-[var(--af-text)] truncate">
                        {n.label}
                      </span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={on}
                        aria-label={n.label}
                        onClick={() => {
                          const next = { ...notifications, [n.key]: !on };
                          setNotifications(next);
                          void persistPreferences({ notifications: next });
                        }}
                        className="relative inline-flex h-5 w-9 items-center rounded-full transition-colors shrink-0"
                        style={{ backgroundColor: on ? 'var(--af-emerald)' : 'var(--af-border-strong)' }}
                      >
                        <span
                          className={`inline-block h-3.5 w-3.5 transform rounded-full bg-[#fffcf6] transition-transform ${
                            on ? 'translate-x-5' : 'translate-x-0.5'
                          }`}
                        />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>

          {/* 3. SECURITY — Compact Horizontal Password Form */}
          <section className={`af-panel p-4 sm:p-6 space-y-4 ${mobileTab !== 'security' ? 'hidden md:block' : ''}`}>
            <h2 className="section-header text-base text-[var(--af-heading-primary)] flex items-center gap-2">
              <Shield size={17} style={{ color: 'var(--af-gold)' }} />
              <span>{t('settings.securitySettings', 'Security Settings')}</span>
            </h2>
            <form onSubmit={handleChangePassword} className="space-y-3 text-xs" noValidate>
              {pwError && (
                <div
                  role="alert"
                  className="p-2.5 rounded-xl border font-semibold"
                  style={{
                    backgroundColor: 'var(--af-burgundy-soft)',
                    borderColor: 'var(--af-burgundy-highlight)',
                  }}
                >
                  {pwError}
                </div>
              )}
              {pwSuccess && (
                <div
                  role="status"
                  className="p-2.5 rounded-xl border font-semibold"
                  style={{
                    backgroundColor: 'var(--af-emerald-soft)',
                    borderColor: 'var(--af-emerald)',
                  }}
                >
                  {pwSuccess}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="relative">
                  <label htmlFor="settings-current-password" className="block font-semibold mb-1">
                    {t('settings.currentPassword', 'Current Password')}
                  </label>
                  <input
                    type={showPw ? 'text' : 'password'}
                    id="settings-current-password"
                    value={pwForm.currentPassword}
                    onChange={(e) => setPwForm({ ...pwForm, currentPassword: e.target.value })}
                    className="af-input w-full h-9 px-3 pr-9"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw((v) => !v)}
                    aria-label={showPw ? 'Hide password' : 'Show password'}
                    className="absolute right-1 bottom-1 h-7 w-7 flex items-center justify-center rounded-md text-[var(--af-text-muted)]"
                  >
                    {showPw ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
                <div>
                  <label htmlFor="settings-new-password" className="block font-semibold mb-1">
                    {t('settings.newPassword', 'New Password')}
                  </label>
                  <input
                    type={showPw ? 'text' : 'password'}
                    id="settings-new-password"
                    value={pwForm.newPassword}
                    onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })}
                    className="af-input w-full h-9 px-3"
                  />
                </div>
                <div>
                  <label htmlFor="settings-confirm-password" className="block font-semibold mb-1">
                    {t('settings.confirmNewPassword', 'Confirm New Password')}
                  </label>
                  <input
                    type={showPw ? 'text' : 'password'}
                    id="settings-confirm-password"
                    value={pwForm.confirmNewPassword}
                    onChange={(e) => setPwForm({ ...pwForm, confirmNewPassword: e.target.value })}
                    className="af-input w-full h-9 px-3"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={pwSaving || isDemo}
                title={isDemo ? demoReadOnlyReason : undefined}
                className="af-btn-primary px-4 py-2 rounded-xl inline-flex items-center gap-2 disabled:opacity-50"
              >
                {pwSaving ? <Loader2 size={14} className="animate-spin" /> : <Lock size={14} />}
                <span>{t('settings.updatePassword', 'Update Password')}</span>
              </button>
              {isDemo && (
                <p className="text-[11px] text-amber-600 dark:text-amber-300 mt-1">
                  {demoReadOnlyReason}
                </p>
              )}
            </form>

            {/* Offline Recovery Codes (zero-cost alternative to email/SMS reset) */}
            <div className="pt-4 mt-4 border-t border-[var(--af-border)] space-y-3 text-xs">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="font-bold text-[var(--af-text)] flex items-center gap-1.5">
                    <KeyRound size={14} style={{ color: 'var(--af-gold)' }} />
                    <span>{t('settingsPage.recoveryTitle', 'Offline Recovery Codes')}</span>
                  </h3>
                  <p className="text-[11px] text-[var(--af-text-secondary)] mt-0.5">
                    {t(
                      'settingsPage.recoveryDesc',
                      'Generate 8 one-time codes to reset your password for free — no email or SMS needed.'
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  id="generate-recovery-codes"
                  disabled={generatingCodes || isDemo}
                  title={isDemo ? demoReadOnlyReason : undefined}
                  onClick={() => void handleGenerateRecoveryCodes()}
                  className="af-btn-ghost px-3 py-2 rounded-xl border border-[var(--af-border)] font-semibold inline-flex items-center gap-1.5 shrink-0 disabled:opacity-50"
                >
                  {generatingCodes ? (
                    <Loader2 size={13} className="animate-spin" />
                  ) : (
                    <KeyRound size={13} />
                  )}
                  <span>
                    {t('settingsPage.recoveryGenerateBtn', 'Generate 8 Recovery Codes')}
                  </span>
                </button>
              </div>

              {recoveryCodes && (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-2.5">
                  <p className="text-[11px] font-semibold text-amber-800 dark:text-amber-200">
                    {t(
                      'settingsPage.recoveryOnceWarning',
                      'Save or write down these codes now. Each works once and they will never be shown again.'
                    )}
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono text-xs">
                    {recoveryCodes.map((c) => (
                      <code
                        key={c}
                        className="px-2.5 py-1.5 rounded-lg bg-[var(--af-card-botanical)] border border-[var(--af-border)] text-center text-[var(--af-text)] select-all"
                      >
                        {c}
                      </code>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard
                        .writeText(recoveryCodes.join('\n'))
                        .then(() =>
                          toast.success(
                            t('settingsPage.recoveryCopied', 'Recovery codes copied.')
                          )
                        )
                        .catch(() => {});
                    }}
                    className="af-btn-primary px-3 py-1.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1.5"
                  >
                    <Copy size={12} />
                    <span>{t('settingsPage.recoveryCopyAll', 'Copy All Codes')}</span>
                  </button>
                </div>
              )}
            </div>
          </section>

          {/* 4. ADMIN ACCESS & ROLE MANAGEMENT (Admin-only) */}
          {isAdmin ? (
            <section className={`af-panel p-4 sm:p-6 space-y-3 ${mobileTab !== 'extra' ? 'hidden md:block' : ''}`}>
              <div className="flex items-center justify-between gap-2">
                <h2 className="section-header text-base text-[var(--af-heading-primary)] flex items-center gap-2">
                  <Shield size={17} style={{ color: 'var(--af-gold)' }} />
                  <span>Admin Access & Role Management ({adminUsers.length})</span>
                </h2>
                <button
                  type="button"
                  onClick={() => void fetchAdminUsers()}
                  disabled={loadingAdminUsers}
                  className="af-btn-ghost px-3 py-1.5 rounded-lg text-xs inline-flex items-center gap-1.5"
                >
                  <RefreshCw size={13} className={loadingAdminUsers ? 'animate-spin' : ''} />
                  <span>Refresh</span>
                </button>
              </div>
              <p className="text-xs text-[var(--af-text-secondary)]">
                Grant or revoke platform administrator privileges for registered accounts.
              </p>
              {loadingAdminUsers ? (
                <p className="text-xs text-[var(--af-text-muted)]">Loading accounts…</p>
              ) : adminUsers.length === 0 ? (
                <p className="text-xs text-[var(--af-text-muted)]">No registered users returned.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-[var(--af-border)] text-[var(--af-text-muted)] text-[10px] uppercase tracking-wider">
                        <th className="text-left py-2 px-2">Name</th>
                        <th className="text-left py-2 px-2">Email</th>
                        <th className="text-left py-2 px-2">Current Role</th>
                        <th className="text-right py-2 px-2">Access Level</th>
                      </tr>
                    </thead>
                    <tbody>
                      {adminUsers.map((au) => (
                        <tr key={au.id} className="border-b border-[var(--af-border)]/60">
                          <td className="py-2 px-2 font-semibold text-[var(--af-text)] whitespace-nowrap">
                            {au.name}
                          </td>
                          <td className="py-2 px-2 af-mono text-[var(--af-text-secondary)] whitespace-nowrap">
                            {au.email || '—'}
                          </td>
                          <td className="py-2 px-2 whitespace-nowrap">
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-[var(--af-gold-soft)] text-[var(--af-heading-primary)]">
                              {au.role}
                            </span>
                          </td>
                          <td className="py-2 px-2 text-right whitespace-nowrap">
                            {au.isOwnerAdmin ? (
                              <span className="h-8 px-2.5 rounded-lg border border-[var(--af-border)] bg-[var(--af-gold-soft)] text-[11px] font-bold text-[var(--af-heading-primary)] inline-flex items-center">
                                Owner Admin
                              </span>
                            ) : (
                              <select
                                aria-label={`Role for ${au.email || au.name}`}
                                value={au.role === 'admin' ? 'farmer' : au.role}
                                disabled={updatingRoleId === au.id || isDemo}
                                title={isDemo ? demoReadOnlyReason : undefined}
                                onChange={(e) =>
                                  void handleAdminRoleChange(
                                    au.id,
                                    e.target.value as 'farmer' | 'agronomist'
                                  )
                                }
                                className="af-input h-8 px-2 text-xs rounded-lg"
                              >
                                <option value="farmer">Farmer</option>
                                <option value="agronomist">Agronomist</option>
                              </select>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          ) : (
          /* 4. CONNECTED IOT DEVICES (Farmer / Agronomist) */
          <section className={`af-panel p-4 sm:p-6 space-y-3 ${mobileTab !== 'extra' ? 'hidden md:block' : ''}`}>
            <div className="flex items-center justify-between gap-2">
              <h2 className="section-header text-base text-[var(--af-heading-primary)] flex items-center gap-2">
                <Cpu size={17} style={{ color: 'var(--af-teal)' }} />
                <span>{t('settings.connectedDevices', 'Connected IoT Devices')}</span>
              </h2>
              <button
                type="button"
                onClick={() => navigate('/farms')}
                className="af-btn-ghost px-3 py-1.5 rounded-lg text-xs"
              >
                {t('settingsPage.manageDevices', 'Manage in My Farms')}
              </button>
            </div>
            {loadingDevices ? (
              <p className="text-xs text-[var(--af-text-muted)]">
                {t('settingsPage.loadingDevices', 'Loading registered devices…')}
              </p>
            ) : devices.length === 0 ? (
              <div className="af-tile p-4 text-xs text-[var(--af-text-secondary)]">
                {t('settingsPage.noDevices', 'No IoT devices registered yet')} —{' '}
                {t(
                  'settingsPage.noDevicesDesc',
                  'Register ESP32 sensors inside My Farms & Devices to monitor live telemetry here.'
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {devices.map((d) => (
                  <div
                    key={d._id}
                    className="af-tile p-3 text-xs flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="font-bold af-mono text-[var(--af-text)] truncate">{d.deviceId}</p>
                      <p className="text-[11px] text-[var(--af-text-secondary)] truncate">
                        {d.deviceType} · {d.fieldName || t('settingsPage.unassigned', 'Unassigned')}
                      </p>
                    </div>
                    <span
                      className={
                        d.status === 'active' || d.status === 'online'
                          ? 'af-badge-gold px-2.5 py-0.5 rounded-full text-[10px] font-semibold uppercase shrink-0'
                          : 'af-badge-burgundy px-2.5 py-0.5 rounded-full text-[10px] font-semibold uppercase shrink-0'
                      }
                    >
                      {d.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
          )}

          {/* 5. SIGN OUT FOOTER (Moved cleanly to bottom of scrollable page) */}
          <footer className="af-panel p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs">
              <p className="font-bold text-[var(--af-text)]">
                {t('settings.activeSession', 'Active Session')}
              </p>
              <p className="text-[var(--af-text-secondary)]">
                {t('settings.signedInAs', 'Signed in as')}{' '}
                <span className="af-mono font-semibold text-[var(--af-text)]">
                  {profile.email || profile.name}
                </span>
              </p>
            </div>
            <button
              id="settings-logout-btn"
              type="button"
              onClick={handleLogout}
              className="af-badge-burgundy px-5 py-2.5 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-2 hover:opacity-90 shrink-0"
            >
              <LogOut size={15} />
              <span>{t('settings.signOutNow', 'Sign Out')}</span>
            </button>
          </footer>
        </>
      )}
    </div>
  );
};

export default Settings;
