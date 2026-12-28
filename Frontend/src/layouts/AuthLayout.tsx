import React, { useEffect, useRef, useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Globe, Moon, Sun } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../context/ThemeContext';
import logo from '../assets/logo-icon.png';
import '../styles/auth.css';

const LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'hi', label: 'हिंदी' },
  { code: 'ta', label: 'தமிழ்' },
  { code: 'te', label: 'తెలుగు' },
  { code: 'kn', label: 'ಕನ್ನಡ' },
  { code: 'ml', label: 'മലയാളം' },
];

const SLIDE_EASE = [0.22, 1, 0.36, 1] as const;

const AuthLayout: React.FC = () => {
  const location = useLocation();
  const { i18n } = useTranslation();
  const { theme, toggleTheme } = useTheme();
  const isRegister = location.pathname === '/register';
  const isForgot = location.pathname === '/forgot-password';
  const panelOnLeft = !isRegister;

  const [isDesktop, setIsDesktop] = useState(
    () => (typeof window !== 'undefined' ? window.innerWidth >= 1024 : true)
  );
  const [langOpen, setLangOpen] = useState(false);
  const langRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const onChange = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    setIsDesktop(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (langRef.current && !langRef.current.contains(e.target as Node)) {
        setLangOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLangOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  const panelCopy = isRegister
    ? {
        key: 'register-copy',
        title: 'Start managing every acre with clarity.',
        body: 'Create your AgriFlux account for field mapping, leaf disease screening, weather context, and advisory tools.',
      }
    : isForgot
      ? {
          key: 'forgot-copy',
          title: 'Restore access without losing momentum.',
          body: 'Enter your registered email address and we will send a secure link to help you regain access to your AgriFlux account.',
        }
      : {
          key: 'login-copy',
          title: 'Welcome back to your living fields.',
          body: 'Sign in to review field conditions, satellite crop context, weather insights, and scheduled operations.',
        };

  return (
    <div className="af-auth relative min-h-screen w-full grid grid-cols-1 lg:grid-cols-12">
      {/* Top Floating Controls — Language Icon + Theme Icon */}
      <div className="fixed top-4 right-4 sm:top-5 sm:right-6 z-[120] flex items-center gap-2">
        <div ref={langRef} className="relative">
          <button
            type="button"
            onClick={() => setLangOpen((v) => !v)}
            aria-label="Change language"
            aria-expanded={langOpen}
            aria-haspopup="menu"
            title="Change language"
            className="af-auth-icon-btn h-9 w-9 flex items-center justify-center"
          >
            <Globe size={16} />
          </button>
          {langOpen && (
            <div
              role="menu"
              aria-label="Select language"
              className="af-auth-dropdown absolute right-0 top-full mt-2 w-48 rounded-2xl p-1.5 z-[130]"
            >
              {LANGUAGES.map((lang) => (
                <button
                  key={lang.code}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    i18n.changeLanguage(lang.code);
                    setLangOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-medium transition-colors ${
                    i18n.language === lang.code
                      ? 'bg-[var(--af-auth-botanical)] text-[var(--af-auth-text)] font-semibold'
                      : 'text-[var(--af-auth-muted)] hover:text-[var(--af-auth-text)] hover:bg-[var(--af-auth-surface-muted)]'
                  }`}
                >
                  <span>{lang.label}</span>
                  <span className="opacity-70">{lang.code.toUpperCase()}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={toggleTheme}
          aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          title={theme === 'dark' ? 'Light theme' : 'Dark theme'}
          className="af-auth-icon-btn h-9 w-9 flex items-center justify-center"
        >
          {theme === 'dark' ? <Moon size={16} /> : <Sun size={16} />}
        </button>
      </div>

      {/* Sliding Full-Viewport Agricultural Imagery Panel (Desktop) */}
      <motion.aside
        initial={false}
        animate={{ x: panelOnLeft ? '0%' : '100%' }}
        transition={{ duration: 0.6, ease: SLIDE_EASE }}
        className="hidden lg:flex lg:fixed lg:inset-y-0 lg:left-0 lg:w-1/2 z-20 flex-col justify-between p-10 xl:p-14 overflow-hidden bg-[#173322] dark:bg-[#171b19] text-[#f3ebdd] border-r border-transparent dark:border-[rgba(243,235,221,0.08)]"
      >
        <img
          src="/hero-fields.webp"
          srcSet="/hero-fields-mobile.webp 768w, /hero-fields.webp 1344w"
          sizes="50vw"
          width={1344}
          height={756}
          decoding="async"
          alt=""
          aria-hidden="true"
          className="absolute inset-0 w-full h-full object-cover object-center opacity-55 dark:opacity-45"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#173322]/95 via-[#173322]/55 to-[#173322]/75 dark:from-[#171b19]/96 dark:via-[#171b19]/62 dark:to-[#171b19]/80"
        />

        <div className="relative z-10 flex items-center">
          <Link to="/" className="inline-flex items-center gap-2.5 group">
            <img
              src={logo}
              alt="AgriFlux"
              width={36}
              height={36}
              className="w-9 h-9 rounded-xl object-cover border border-white/25"
            />
            <span className="af-display text-xl font-semibold text-[#f3ebdd]">AgriFlux</span>
          </Link>
        </div>

        <AnimatePresence mode="wait">
          <motion.div
            key={panelCopy.key}
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            transition={{ duration: 0.35, ease: SLIDE_EASE }}
            className="relative z-10 max-w-md"
          >
            <h1 className="af-display text-3xl xl:text-4xl font-semibold leading-[1.1] text-[#f3ebdd]">
              {panelCopy.title}
            </h1>
            <p className="mt-4 text-sm leading-relaxed text-[#d9cbb5] dark:text-[#c1b9a8]">
              {panelCopy.body}
            </p>
          </motion.div>
        </AnimatePresence>

        <p className="relative z-10 text-xs text-[#b8d0a5]/85">
          © {new Date().getFullYear()} AgriFlux · English, हिंदी, தமிழ், తెలుగు, ಕನ್ನಡ, മലയാളം
        </p>
      </motion.aside>

      {/* Form Column — glides smoothly opposite the imagery panel on desktop */}
      <motion.main
        initial={false}
        animate={{
          marginLeft: isDesktop ? (panelOnLeft ? '50%' : '0%') : '0%',
        }}
        transition={{ duration: 0.6, ease: SLIDE_EASE }}
        className="lg:col-span-12 lg:w-1/2 min-h-screen flex items-center justify-center px-5 py-20 sm:px-10 lg:px-12"
      >
        <div className="w-full max-w-md">
          <AnimatePresence mode="wait">
            <motion.div
              key={location.pathname}
              initial={{ opacity: 0, x: panelOnLeft ? -18 : 18 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: panelOnLeft ? 18 : -18 }}
              transition={{ duration: 0.34, ease: SLIDE_EASE }}
            >
              <Outlet />
            </motion.div>
          </AnimatePresence>
        </div>
      </motion.main>
    </div>
  );
};

export default AuthLayout;
