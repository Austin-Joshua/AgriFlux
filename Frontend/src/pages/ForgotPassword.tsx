import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Mail, ArrowLeft, CheckCircle2, AlertCircle } from 'lucide-react';
import axios from 'axios';
import { useTranslation } from 'react-i18next';
import { API_URL } from '../config';
import SEO from '../components/SEO';
import logo from '../assets/logo-icon.png';

const ForgotPassword: React.FC = () => {
  const { t } = useTranslation();
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setIsLoading(true);
    try {
      await axios.post(`${API_URL}/auth/forgot-password`, { email }, { timeout: 25000 });
      setSent(true);
    } catch (err) {
      const errorMsg =
        axios.isAxiosError(err) && err.response?.data?.message
          ? err.response.data.message
          : t(
              'auth.resetUnavailable',
              'Password reset email delivery is currently unavailable. Please contact an administrator for assistance.'
            );
      setError(errorMsg);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="w-full">
      <SEO title={t('auth.forgotPassword', 'Forgot Password')} />

      {/* Mobile Branding */}
      <Link to="/" className="lg:hidden inline-flex items-center gap-2.5 mb-6">
        <img
          src={logo}
          alt="AgriFlux"
          className="w-8 h-8 rounded-xl object-cover border border-[var(--af-auth-border)]"
        />
        <span className="af-display text-lg font-semibold text-[var(--af-auth-text)]">AgriFlux</span>
      </Link>

      {sent ? (
        <div className="rounded-2xl p-6 sm:p-8 bg-[var(--af-auth-surface)] border border-[var(--af-auth-border)] text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-[var(--af-auth-botanical)]">
            <CheckCircle2 size={24} className="af-auth-link" />
          </div>
          <h2 className="af-display text-2xl font-semibold text-[var(--af-auth-text)] mb-2">
            {t('auth.checkYourEmail', 'Check Your Email')}
          </h2>
          <p className="text-sm text-[var(--af-auth-muted)] leading-relaxed mb-6">
            {t('auth.sentResetLinkTo', 'We sent a password reset link to')}{' '}
            <strong className="text-[var(--af-auth-text)] font-semibold">{email}</strong>
          </p>
          <Link
            to="/login"
            className="af-auth-btn-primary inline-flex items-center justify-center gap-2 h-11 px-6 text-sm"
          >
            <ArrowLeft size={16} />
            <span>{t('auth.backToLogin', 'Back to Sign In')}</span>
          </Link>
        </div>
      ) : (
        <>
          <div className="mb-6">
            <h2 className="af-display text-3xl font-semibold text-[var(--af-auth-text)]">
              {t('auth.forgotPassword', 'Forgot Password?')}
            </h2>
            <p className="text-sm text-[var(--af-auth-muted)] mt-1.5">
              {t('auth.enterEmailReset', 'Enter your email to receive a reset link')}
            </p>
          </div>

          {error && (
            <div
              role="alert"
              aria-live="polite"
              className="mb-4 p-3 rounded-xl bg-red-50 dark:bg-red-950/35 border border-red-200 dark:border-red-800/60 flex items-center gap-2 text-red-700 dark:text-red-300 text-xs font-medium"
            >
              <AlertCircle size={15} className="shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="forgot-email-input"
                className="text-xs font-semibold text-[var(--af-auth-text)] block"
              >
                {t('auth.email', 'Email Address')}
              </label>
              <div className="relative">
                <Mail
                  size={16}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--af-auth-muted)]"
                />
                <input
                  id="forgot-email-input"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="af-auth-input pl-10 pr-3 h-11"
                  placeholder={t('auth.placeholderEmail', 'farmer@agriflux.com')}
                  autoComplete="email"
                  required
                />
              </div>
            </div>

            <button
              id="forgot-submit"
              type="submit"
              disabled={isLoading}
              className="af-auth-btn-primary w-full h-11 text-sm flex items-center justify-center gap-2 mt-2 disabled:opacity-60"
            >
              {isLoading ? (
                <>
                  <div className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
                  <span>{t('common.loading', 'Sending Link...')}</span>
                </>
              ) : (
                <span>{t('auth.sendResetLink', 'Send Reset Link')}</span>
              )}
            </button>
          </form>

          <p className="mt-6 text-center text-xs sm:text-sm text-[var(--af-auth-muted)]">
            <Link
              to="/login"
              className="af-auth-link font-semibold hover:underline inline-flex items-center gap-1.5"
            >
              <ArrowLeft size={14} />
              <span>{t('auth.backToLogin', 'Back to Sign In')}</span>
            </Link>
          </p>
        </>
      )}
    </div>
  );
};

export default ForgotPassword;
