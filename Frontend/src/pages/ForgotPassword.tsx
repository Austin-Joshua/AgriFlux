import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { User, KeyRound, Lock, ArrowLeft, CheckCircle2, AlertCircle, Eye, EyeOff } from 'lucide-react';
import axios from 'axios';
import { useTranslation } from 'react-i18next';
import { API_URL } from '../config';
import SEO from '../components/SEO';
import logo from '../assets/logo-icon.png';

const ForgotPassword: React.FC = () => {
  const { t } = useTranslation();
  const [identifier, setIdentifier] = useState('');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (newPassword !== confirmPassword) {
      setError(t('auth.passwordsDoNotMatch', 'Passwords do not match.'));
      return;
    }
    if (newPassword.length < 8 || !/[A-Za-z]/.test(newPassword) || !/\d/.test(newPassword)) {
      setError(
        t(
          'auth.passwordStrengthRule',
          'New password must be at least 8 characters and include both letters and numbers.'
        )
      );
      return;
    }

    setIsLoading(true);
    try {
      await axios.post(
        `${API_URL}/auth/reset-with-code`,
        {
          identifier: identifier.trim(),
          code: code.trim(),
          newPassword,
        },
        { timeout: 25000 }
      );
      setDone(true);
    } catch (err) {
      const errorMsg =
        axios.isAxiosError(err) && err.response?.data?.message
          ? String(err.response.data.message)
          : t('auth.resetCodeInvalid', 'Invalid or expired recovery code.');
      setError(errorMsg);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="w-full">
      <SEO title={t('auth.forgotPassword', 'Reset Password')} />

      {/* Mobile Branding */}
      <Link to="/" className="lg:hidden inline-flex items-center gap-2.5 mb-6">
        <img
          src={logo}
          alt="AgriFlux"
          className="w-8 h-8 rounded-xl object-cover border border-[var(--af-auth-border)]"
        />
        <span className="af-display text-lg font-semibold text-[var(--af-auth-text)]">AgriFlux</span>
      </Link>

      {done ? (
        <div className="rounded-2xl p-6 sm:p-8 bg-[var(--af-auth-surface)] border border-[var(--af-auth-border)] text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-[var(--af-auth-botanical)]">
            <CheckCircle2 size={24} className="af-auth-link" />
          </div>
          <h2 className="af-display text-2xl font-semibold text-[var(--af-auth-text)] mb-2">
            {t('auth.resetSuccessTitle', 'Password Updated')}
          </h2>
          <p className="text-sm text-[var(--af-auth-muted)] leading-relaxed mb-6">
            {t(
              'auth.resetSuccessDesc',
              'Your password has been reset and all older sessions have been signed out.'
            )}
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
          <div className="mb-5">
            <h2 className="af-display text-3xl font-semibold text-[var(--af-auth-text)]">
              {t('auth.forgotPassword', 'Forgot Password?')}
            </h2>
            <p className="text-sm text-[var(--af-auth-muted)] mt-1.5 leading-relaxed">
              {t(
                'auth.resetFreeSubtitle',
                'Enter one of your saved offline recovery codes, or a 30-minute reset code from an administrator. No paid email or SMS is required.'
              )}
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

          <form onSubmit={handleSubmit} className="space-y-3.5" autoComplete="off">
            <div className="space-y-1">
              <label
                htmlFor="forgot-identifier-input"
                className="text-xs font-semibold text-[var(--af-auth-text)] block"
              >
                {t('auth.emailOrPhone', 'Email or Phone Number')}
              </label>
              <div className="relative">
                <User
                  size={16}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--af-auth-muted)]"
                />
                <input
                  id="forgot-identifier-input"
                  type="text"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  className="af-auth-input pl-10 pr-3 h-11"
                  placeholder={t('auth.emailOrPhonePlaceholder', 'e.g. farmer@agriflux.com or 9876543210')}
                  autoComplete="username"
                  required
                />
              </div>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="forgot-code-input"
                className="text-xs font-semibold text-[var(--af-auth-text)] block"
              >
                {t('auth.recoveryCodeLabel', 'Recovery or Admin Reset Code')}
              </label>
              <div className="relative">
                <KeyRound
                  size={16}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--af-auth-muted)]"
                />
                <input
                  id="forgot-code-input"
                  type="text"
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  className="af-auth-input pl-10 pr-3 h-11 font-mono tracking-wider"
                  placeholder="XXXX-XXXX"
                  required
                />
              </div>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="forgot-newpw-input"
                className="text-xs font-semibold text-[var(--af-auth-text)] block"
              >
                {t('settings.newPassword', 'New Password')}
              </label>
              <div className="relative">
                <Lock
                  size={16}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--af-auth-muted)]"
                />
                <input
                  id="forgot-newpw-input"
                  type={showPassword ? 'text' : 'password'}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="af-auth-input pl-10 pr-10 h-11"
                  placeholder="••••••••"
                  autoComplete="new-password"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--af-auth-muted)] p-1"
                  aria-label={showPassword ? t('auth.hidePassword', 'Hide password') : t('auth.showPassword', 'Show password')}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="forgot-confirmpw-input"
                className="text-xs font-semibold text-[var(--af-auth-text)] block"
              >
                {t('settings.confirmNewPassword', 'Confirm New Password')}
              </label>
              <div className="relative">
                <Lock
                  size={16}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--af-auth-muted)]"
                />
                <input
                  id="forgot-confirmpw-input"
                  type={showPassword ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="af-auth-input pl-10 pr-3 h-11"
                  placeholder="••••••••"
                  autoComplete="new-password"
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
                  <span>{t('auth.resettingPassword', 'Updating Password...')}</span>
                </>
              ) : (
                <span>{t('auth.resetWithCodeSubmit', 'Reset Password')}</span>
              )}
            </button>
          </form>

          <p className="mt-4 text-center text-xs text-[var(--af-auth-muted)] leading-relaxed">
            {t(
              'auth.resetAdminHelp',
              'Lost both your password and recovery codes? Ask your AgriFlux administrator to issue a 30-minute reset code.'
            )}
          </p>

          <p className="mt-4 text-center text-xs sm:text-sm text-[var(--af-auth-muted)]">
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
