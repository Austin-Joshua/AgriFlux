import React, { useState, useEffect, useCallback } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import axios from 'axios';
import { Eye, EyeOff, User, Lock, AlertCircle, LogIn } from 'lucide-react';
import { toast } from 'react-toastify';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../context/AuthContext';
import { GoogleIcon } from '../components/SocialIcons';
import SEO from '../components/SEO';
import logo from '../assets/logo-icon.png';

const DEMO_ACCOUNTS = {
  farmer: {
    identifier: 'farmer@agriflux.com',
    password: 'password123',
    roleLabelKey: 'auth.roleFarmer',
    roleFallback: 'Farmer',
  },
  agronomist: {
    identifier: 'agronomist@agriflux.com',
    password: 'agro123',
    roleLabelKey: 'auth.roleAgronomist',
    roleFallback: 'Agronomist',
  },
};

type PublicRole = keyof typeof DEMO_ACCOUNTS;

const Login: React.FC = () => {
  const { t } = useTranslation();
  const { login, loginWithProvider, isLoading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [selectedRole, setSelectedRole] = useState<PublicRole>('farmer');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [socialLoading, setSocialLoading] = useState<string | null>(null);
  const [demoLoading, setDemoLoading] = useState(false);

  const getSafeRedirect = useCallback(
    (userRole: string): string => {
      const stateObj = location.state as { from?: { pathname?: string } } | null;
      const fromPath = stateObj?.from?.pathname;
      if (
        typeof fromPath === 'string' &&
        fromPath.startsWith('/') &&
        !fromPath.startsWith('//') &&
        fromPath !== '/login' &&
        fromPath !== '/'
      ) {
        if (userRole === 'admin') {
          return fromPath.startsWith('/admin') ? fromPath : '/admin';
        }
        if (userRole === 'agronomist') {
          return fromPath.startsWith('/agronomist') ? fromPath : '/agronomist';
        }
        if (fromPath.startsWith('/admin') || fromPath.startsWith('/agronomist')) {
          return '/dashboard';
        }
        return fromPath;
      }
      return userRole === 'admin'
        ? '/admin'
        : userRole === 'agronomist'
          ? '/agronomist'
          : '/dashboard';
    },
    [location.state]
  );

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const prefillUser = params.get('identifier');
    if (prefillUser) setIdentifier(prefillUser);
  }, [location.search]);

  const handleRoleSelect = (role: PublicRole) => {
    setSelectedRole(role);
    setError('');
  };

  const handleTryDemo = async () => {
    const acc = DEMO_ACCOUNTS[selectedRole];
    setDemoLoading(true);
    setError('');
    try {
      const loggedInUser = await login(acc.identifier, acc.password);
      const role = loggedInUser?.role || selectedRole;
      toast.info(
        t('auth.demoModeToast', 'Signed in to read-only demo mode ({{role}}).', {
          role: t(acc.roleLabelKey, acc.roleFallback),
        })
      );
      navigate(getSafeRedirect(role));
    } catch (err: unknown) {
      const msg =
        axios.isAxiosError(err) && err.response?.data?.message
          ? String(err.response.data.message)
          : t('auth.demoUnavailable', 'Demo login is unavailable right now. Please try again.');
      setError(msg);
    } finally {
      setDemoLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!identifier.trim() || !password) {
      setError(t('auth.invalidCredentials', 'Please enter your email or phone number, and password.'));
      return;
    }

    setError('');
    try {
      const loggedInUser = await login(identifier.trim(), password);
      const role = loggedInUser?.role || selectedRole;
      toast.success(`${t('common.welcome', 'Welcome back')}, ${loggedInUser?.name || t('common.farmer', 'User')}!`);
      navigate(getSafeRedirect(role));
    } catch (err: unknown) {
      if (axios.isAxiosError(err)) {
        const status = err.response?.status;
        if (err.code === 'ECONNABORTED') {
          setError('The server is waking up or took too long to respond. Please try again in a few seconds.');
        } else if (status === 401) {
          setError(t('auth.invalidCredentials', 'Invalid credentials. Please verify your email/phone and password.'));
        } else if (status === 429) {
          const msg = (err.response?.data as { message?: string } | undefined)?.message;
          setError(msg || 'Too many login attempts. Please wait a few minutes and try again.');
        } else if (status && status >= 500) {
          setError('Authentication service is temporarily unavailable. Please try again shortly.');
        } else if (!err.response) {
          setError('Unable to reach the server. Please check your connection and try again.');
        } else {
          const msg = (err.response?.data as { message?: string } | undefined)?.message;
          setError(msg || t('auth.invalidCredentials', 'Invalid credentials. Please verify your email/phone and password.'));
        }
      } else {
        setError(t('auth.invalidCredentials', 'Invalid credentials. Please verify your email/phone and password.'));
      }
    }
  };

  const handleGoogleLogin = async () => {
    setSocialLoading('google');
    setError('');
    try {
      const result = await loginWithProvider('google', selectedRole);
      const role = result?.user?.role || selectedRole;
      const needsOnboarding = Boolean(result?.requiresOnboarding);
      toast.success(t('auth.loginSuccess', 'Successfully signed in with Google.'));
      if (needsOnboarding && role !== 'admin') {
        navigate('/onboarding');
      } else {
        navigate(getSafeRedirect(role));
      }
    } catch {
      setError('Google sign-in could not be completed. Please try again.');
    } finally {
      setSocialLoading(null);
    }
  };

  return (
    <div className="w-full">
      <SEO title={t('auth.login', 'Sign In')} />

      {/* Mobile Branding */}
      <Link to="/" className="lg:hidden inline-flex items-center gap-2.5 mb-6">
        <img
          src={logo}
          alt="AgriFlux"
          className="w-8 h-8 rounded-xl object-cover border border-[var(--af-auth-border)]"
        />
        <span className="af-display text-lg font-semibold text-[var(--af-auth-text)]">AgriFlux</span>
      </Link>

      <div className="mb-6">
        <h2 className="af-display text-3xl font-semibold text-[var(--af-auth-text)]">
          {t('auth.login', 'Sign In')}
        </h2>
        <p className="text-sm text-[var(--af-auth-muted)] mt-1.5">
          {t('auth.loginSubtitle', 'Sign in to access your farm intelligence and advisory')}
        </p>
      </div>

      {/* Role quick-select tabs — Farmer and Agronomist only (Admin is hidden) */}
      <div
        role="tablist"
        aria-label={t('admin.role', 'User Account Role')}
        className="flex gap-1.5 rounded-full p-1 mb-5 bg-[var(--af-auth-surface-muted)] border border-[var(--af-auth-border)]"
      >
        {(['farmer', 'agronomist'] as const).map((role) => {
          const acc = DEMO_ACCOUNTS[role];
          const isSelected = selectedRole === role;
          return (
            <button
              key={role}
              id={`login-role-${role}`}
              role="tab"
              aria-selected={isSelected}
              type="button"
              onClick={() => handleRoleSelect(role)}
              className={`flex-1 py-2 px-3 min-h-[38px] rounded-full text-xs font-semibold whitespace-nowrap transition-all ${
                isSelected
                  ? 'bg-[var(--af-auth-tab-active-bg)] text-[var(--af-auth-tab-active-text)] shadow-sm'
                  : 'text-[var(--af-auth-muted)] hover:text-[var(--af-auth-text)]'
              }`}
            >
              {t(acc.roleLabelKey, acc.roleFallback)}
            </button>
          );
        })}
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

      <form onSubmit={handleSubmit} className="space-y-4" autoComplete="off">
        <div className="space-y-1.5">
          <label
            htmlFor="identifier-input"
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
              id="identifier-input"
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

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label
              htmlFor="password-input"
              className="text-xs font-semibold text-[var(--af-auth-text)] block"
            >
              {t('auth.password', 'Password')}
            </label>
            <Link
              to="/forgot-password"
              className="text-xs font-semibold af-auth-link hover:underline"
            >
              {t('auth.forgotPassword', 'Forgot Password?')}
            </Link>
          </div>
          <div className="relative">
            <Lock
              size={16}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--af-auth-muted)]"
            />
            <input
              id="password-input"
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="af-auth-input pl-10 pr-10 h-11"
              placeholder="••••••••"
              autoComplete="current-password"
              required
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--af-auth-muted)] hover:text-[var(--af-auth-text)] p-1"
              aria-label={showPassword ? t('auth.hidePassword', 'Hide password') : t('auth.showPassword', 'Show password')}
              aria-pressed={showPassword}
            >
              {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
        </div>

        <button
          id="login-submit"
          type="submit"
          disabled={isLoading}
          className="af-auth-btn-primary w-full h-11 text-sm flex items-center justify-center gap-2 mt-2 disabled:opacity-60"
        >
          {isLoading ? (
            <>
              <div className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
              <span>{t('auth.authenticating', 'Signing in...')}</span>
            </>
          ) : (
            <>
              <LogIn size={16} />
              <span>{t('auth.login', 'Sign In')}</span>
            </>
          )}
        </button>
        <button
          id="login-try-demo"
          type="button"
          onClick={handleTryDemo}
          disabled={demoLoading || isLoading || !!socialLoading}
          className="af-auth-btn-secondary w-full h-11 text-xs sm:text-sm flex items-center justify-center gap-2 mt-2.5 disabled:opacity-60"
        >
          {demoLoading ? (
            <div className="w-4 h-4 border-2 border-[#477a46] border-t-transparent rounded-full animate-spin" />
          ) : null}
          <span>
            {t('auth.tryDemo', 'Try demo')} (
            {t(DEMO_ACCOUNTS[selectedRole].roleLabelKey, DEMO_ACCOUNTS[selectedRole].roleFallback)})
          </span>
        </button>
      </form>

      <div className="mt-6">
        <div className="relative flex items-center gap-3 mb-4">
          <div className="flex-1 h-px bg-[var(--af-auth-border)]" />
          <span className="text-[11px] text-[var(--af-auth-muted)] uppercase tracking-wider font-medium">
            {t('auth.orContinueWith', 'or continue with')}
          </span>
          <div className="flex-1 h-px bg-[var(--af-auth-border)]" />
        </div>
        <button
          type="button"
          onClick={handleGoogleLogin}
          disabled={!!socialLoading || isLoading}
          className="af-auth-btn-secondary w-full h-11 text-xs sm:text-sm flex items-center justify-center gap-2.5 disabled:opacity-60"
        >
          {socialLoading === 'google' ? (
            <div className="w-4 h-4 border-2 border-[#477a46] border-t-transparent rounded-full animate-spin" />
          ) : (
            <GoogleIcon />
          )}
          <span>{t('auth.signInWithGoogle', 'Sign in with Google')}</span>
        </button>
      </div>

      <p className="mt-6 text-center text-xs sm:text-sm text-[var(--af-auth-muted)]">
        {t('auth.noAccount', "Don't have an account?")}{' '}
        <Link
          id="login-register-link"
          to="/register"
          className="af-auth-link font-semibold hover:underline ml-1"
        >
          {t('auth.createAccount', 'Sign Up')}
        </Link>
      </p>
    </div>
  );
};

export default Login;
