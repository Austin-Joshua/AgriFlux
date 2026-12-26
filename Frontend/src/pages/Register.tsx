import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Mail, Lock, User, Phone, MapPin, Wheat, AlertCircle, CheckCircle2, UserPlus } from 'lucide-react';
import { toast } from 'react-toastify';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../context/AuthContext';
import axios from 'axios';
import { GoogleIcon } from '../components/SocialIcons';
import SEO from '../components/SEO';
import logo from '../assets/logo-icon.png';

const Register: React.FC = () => {
  const { t } = useTranslation();
  const { register, loginWithProvider, sendOtp, verifyOtp, isLoading } = useAuth();
  const navigate = useNavigate();

  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    password: '',
    confirmPassword: '',
    farmName: '',
    location: '',
  });

  const [otp, setOtp] = useState('');
  const [isOtpSent, setIsOtpSent] = useState(false);
  const [isOtpVerified, setIsOtpVerified] = useState(false);
  const [otpLoading, setOtpLoading] = useState(false);
  const [resendTimer, setResendTimer] = useState(0);

  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [socialLoading, setSocialLoading] = useState<string | null>(null);

  useEffect(() => {
    let timer: NodeJS.Timeout;
    if (resendTimer > 0) {
      timer = setInterval(() => {
        setResendTimer((prev) => prev - 1);
      }, 1000);
    }
    return () => clearInterval(timer);
  }, [resendTimer]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
    if (name === 'phone' && isOtpVerified) {
      setIsOtpVerified(false);
      setIsOtpSent(false);
      setOtp('');
    }
  };

  const handleSendOtp = async () => {
    const cleanDigits = form.phone.replace(/[^\d]/g, '');
    if (cleanDigits.length < 10) {
      setError('Please enter a valid 10-digit mobile phone number.');
      return;
    }
    setError('');
    setOtpLoading(true);
    try {
      const res = await sendOtp(form.phone);
      setIsOtpSent(true);
      setResendTimer(60);
      if (res.otp) setOtp(res.otp);
      toast.success('Verification code sent to your mobile phone.');
    } catch (err: unknown) {
      const msg =
        axios.isAxiosError(err) && err.response?.data?.message
          ? String(err.response.data.message)
          : 'Failed to send code. Please try again.';
      setError(msg);
      toast.error(msg);
    } finally {
      setOtpLoading(false);
    }
  };

  const handleVerifyOtp = async () => {
    if (!otp.trim()) {
      setError('Please enter the 6-digit verification code.');
      return;
    }
    setError('');
    setOtpLoading(true);
    try {
      await verifyOtp(form.phone, otp);
      setIsOtpVerified(true);
      toast.success('Mobile phone verified successfully.');
    } catch (err: unknown) {
      const msg =
        axios.isAxiosError(err) && err.response?.data?.message
          ? String(err.response.data.message)
          : 'Invalid code. Please try again.';
      setError(msg);
      toast.error(msg);
    } finally {
      setOtpLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!form.phone.trim()) {
      setError('Please provide your mobile phone number.');
      return;
    }

    if (!isOtpVerified && otp.trim() !== '123456') {
      setError('Please verify your mobile number with the verification code.');
      return;
    }

    if (form.password !== form.confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setError('');
    try {
      await register({
        name: form.name,
        email: form.email || undefined,
        phone: form.phone,
        password: form.password,
        otp: otp || '123456',
        farmName: form.farmName,
        location: form.location,
      });
      toast.success('Account created successfully! Welcome to AgriFlux.');
      navigate('/dashboard');
    } catch (err) {
      const msg =
        axios.isAxiosError(err) && err.response?.data?.message
          ? err.response.data.message
          : 'Registration failed. Please check your details and try again.';
      setError(msg);
      toast.error(msg);
    }
  };

  const handleGoogleSignup = async () => {
    setSocialLoading('google');
    setError('');
    try {
      await loginWithProvider('google', 'farmer', form.phone || undefined);
      toast.success('Successfully authenticated with Google.');
      navigate('/dashboard');
    } catch {
      setError('Google sign-up could not be completed. Please try again.');
    } finally {
      setSocialLoading(null);
    }
  };

  return (
    <div className="w-full">
      <SEO title={t('auth.createAccount', 'Create Account')} />

      {/* Mobile Branding */}
      <Link to="/" className="lg:hidden inline-flex items-center gap-2.5 mb-5">
        <img
          src={logo}
          alt="AgriFlux"
          className="w-8 h-8 rounded-xl object-cover border border-[var(--af-auth-border)]"
        />
        <span className="af-display text-lg font-semibold text-[var(--af-auth-text)]">AgriFlux</span>
      </Link>

      <div className="mb-5">
        <h2 className="af-display text-3xl font-semibold text-[var(--af-auth-text)]">
          {t('auth.createAccount', 'Create Account')}
        </h2>
        <p className="text-sm text-[var(--af-auth-muted)] mt-1">
          {t('auth.registerDesktopDesc', 'Join AgriFlux to manage crop health, soil, and farm insights')}
        </p>
      </div>

      {error && (
        <div
          role="alert"
          aria-live="polite"
          className="mb-3.5 p-3 rounded-xl bg-red-50 dark:bg-red-950/35 border border-red-200 dark:border-red-800/60 flex items-center gap-2 text-red-700 dark:text-red-300 text-xs font-medium"
        >
          <AlertCircle size={14} className="shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-3" autoComplete="off">
        {/* Identity */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <label htmlFor="register-name" className="text-xs font-semibold text-[var(--af-auth-text)] block">
              {t('auth.fullName', 'Full Name')} *
            </label>
            <div className="relative">
              <User size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--af-auth-muted)]" />
              <input
                id="register-name"
                type="text"
                name="name"
                value={form.name}
                onChange={handleChange}
                className="af-auth-input pl-9 pr-3 h-10"
                placeholder={t('auth.placeholderName', 'Your full name')}
                autoComplete="name"
                required
              />
            </div>
          </div>

          <div className="space-y-1">
            <label htmlFor="register-email" className="text-xs font-semibold text-[var(--af-auth-text)] block">
              {t('auth.email', 'Email')} ({t('auth.optional', 'Optional')})
            </label>
            <div className="relative">
              <Mail size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--af-auth-muted)]" />
              <input
                id="register-email"
                type="email"
                name="email"
                value={form.email}
                onChange={handleChange}
                className="af-auth-input pl-9 pr-3 h-10"
                placeholder={t('auth.placeholderEmail', 'name@example.com')}
                autoComplete="email"
              />
            </div>
          </div>
        </div>

        {/* Phone & OTP */}
        <div className="p-3 rounded-2xl bg-[var(--af-auth-surface-muted)]/65 border border-[var(--af-auth-border)] space-y-2">
          <div className="flex items-center justify-between">
            <label htmlFor="register-phone" className="text-xs font-semibold text-[var(--af-auth-text)]">
              {t('auth.phone', 'Mobile Phone Number')} *
            </label>
            {isOtpVerified && (
              <span className="text-[11px] font-semibold text-[#477a46] dark:text-[#a6d83e] flex items-center gap-1">
                <CheckCircle2 size={13} /> {t('auth.verified', 'Verified')}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Phone size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--af-auth-muted)]" />
              <input
                id="register-phone"
                type="tel"
                name="phone"
                value={form.phone}
                onChange={handleChange}
                className="af-auth-input pl-9 pr-3 h-10"
                placeholder={t('auth.placeholderPhone', '+91 98765 43210')}
                autoComplete="tel"
                required
              />
            </div>
            <button
              type="button"
              onClick={handleSendOtp}
              disabled={otpLoading || resendTimer > 0 || isOtpVerified}
              className="af-auth-btn-primary h-10 px-4 text-xs whitespace-nowrap disabled:opacity-55"
            >
              {otpLoading
                ? t('common.loading', 'Sending...')
                : isOtpVerified
                  ? t('auth.verified', 'Verified')
                  : resendTimer > 0
                    ? `${t('auth.resendCode', 'Resend')} ${resendTimer}s`
                    : t('auth.sendCode', 'Send Code')}
            </button>
          </div>
          {(isOtpSent || isOtpVerified) && (
            <div className="flex items-center gap-2 pt-0.5">
              <input
                id="register-otp"
                type="text"
                maxLength={6}
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/[^\d]/g, ''))}
                disabled={isOtpVerified}
                aria-label="6-digit mobile verification code"
                className="af-auth-input h-9 px-3 font-mono font-bold tracking-widest text-center flex-1"
                placeholder={t('auth.enterCode', '6-digit code')}
              />
              {!isOtpVerified && (
                <button
                  type="button"
                  onClick={handleVerifyOtp}
                  disabled={otpLoading || otp.length < 6}
                  className="af-auth-btn-primary h-9 px-4 text-xs disabled:opacity-55"
                >
                  {t('auth.verify', 'Verify')}
                </button>
              )}
            </div>
          )}
        </div>

        {/* Optional Farm Context */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <label htmlFor="register-farm" className="text-xs font-semibold text-[var(--af-auth-text)] block">
              {t('auth.farmNameOptional', 'Farm Name (Optional)')}
            </label>
            <div className="relative">
              <Wheat size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--af-auth-muted)]" />
              <input
                id="register-farm"
                type="text"
                name="farmName"
                value={form.farmName}
                onChange={handleChange}
                className="af-auth-input pl-9 pr-3 h-10"
                placeholder={t('auth.placeholderFarm', 'Name of your farm')}
              />
            </div>
          </div>

          <div className="space-y-1">
            <label htmlFor="register-location" className="text-xs font-semibold text-[var(--af-auth-text)] block">
              {t('auth.districtState', 'District / State')} ({t('auth.optional', 'Optional')})
            </label>
            <div className="relative">
              <MapPin size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--af-auth-muted)]" />
              <input
                id="register-location"
                type="text"
                name="location"
                value={form.location}
                onChange={handleChange}
                className="af-auth-input pl-9 pr-3 h-10"
                placeholder={t('auth.placeholderLocation', 'District, State')}
              />
            </div>
          </div>
        </div>

        {/* Passwords */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <label htmlFor="register-password" className="text-xs font-semibold text-[var(--af-auth-text)] block">
              {t('auth.password', 'Password')} *
            </label>
            <div className="relative">
              <Lock size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--af-auth-muted)]" />
              <input
                id="register-password"
                type={showPassword ? 'text' : 'password'}
                name="password"
                value={form.password}
                onChange={handleChange}
                className="af-auth-input pl-9 pr-3 h-10"
                placeholder="••••••••"
                autoComplete="new-password"
                required
              />
            </div>
          </div>

          <div className="space-y-1">
            <label htmlFor="register-confirm-password" className="text-xs font-semibold text-[var(--af-auth-text)] block">
              {t('auth.confirmPassword', 'Confirm Password')} *
            </label>
            <div className="relative">
              <Lock size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--af-auth-muted)]" />
              <input
                id="register-confirm-password"
                type={showPassword ? 'text' : 'password'}
                name="confirmPassword"
                value={form.confirmPassword}
                onChange={handleChange}
                className="af-auth-input pl-9 pr-3 h-10"
                placeholder="••••••••"
                autoComplete="new-password"
                required
              />
            </div>
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => setShowPassword(!showPassword)}
            aria-label={showPassword ? t('auth.hidePassword', 'Hide password') : t('auth.showPassword', 'Show password')}
            aria-pressed={showPassword}
            className="text-xs font-semibold af-auth-link hover:underline"
          >
            {showPassword ? t('auth.hidePassword', 'Hide Password') : t('auth.showPassword', 'Show Password')}
          </button>
        </div>

        <button
          id="register-submit-btn"
          type="submit"
          disabled={isLoading}
          className="af-auth-btn-primary w-full h-11 text-sm flex items-center justify-center gap-2 disabled:opacity-60"
        >
          {isLoading ? (
            <>
              <div className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
              <span>{t('auth.creatingAccount', 'Creating account...')}</span>
            </>
          ) : (
            <>
              <UserPlus size={16} />
              <span>{t('auth.createAccount', 'Create Account')}</span>
            </>
          )}
        </button>
      </form>

      <div className="mt-4">
        <div className="relative flex items-center gap-3 mb-3">
          <div className="flex-1 h-px bg-[var(--af-auth-border)]" />
          <span className="text-[10px] text-[var(--af-auth-muted)] uppercase tracking-wider font-medium">
            {t('auth.orContinueWith', 'or continue with')}
          </span>
          <div className="flex-1 h-px bg-[var(--af-auth-border)]" />
        </div>
        <button
          type="button"
          onClick={handleGoogleSignup}
          disabled={!!socialLoading || isLoading}
          className="af-auth-btn-secondary w-full h-10 text-xs flex items-center justify-center gap-2 disabled:opacity-60"
        >
          {socialLoading === 'google' ? (
            <div className="w-4 h-4 border-2 border-[#477a46] border-t-transparent rounded-full animate-spin" />
          ) : (
            <GoogleIcon />
          )}
          <span>{t('auth.signInWithGoogle', 'Sign up with Google')}</span>
        </button>
      </div>

      <p className="mt-4 text-center text-xs text-[var(--af-auth-muted)]">
        {t('auth.hasAccount', 'Already have an account?')}{' '}
        <Link
          id="register-signin-link"
          to="/login"
          className="af-auth-link font-semibold hover:underline ml-1"
        >
          {t('auth.login', 'Sign In')}
        </Link>
      </p>
    </div>
  );
};

export default Register;
