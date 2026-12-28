import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Globe, LogIn, Menu, Moon, Sun, UserPlus, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import logo from '../../assets/logo-icon.png';

const LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'hi', label: 'हिंदी' },
  { code: 'ta', label: 'தமிழ்' },
  { code: 'te', label: 'తెలుగు' },
  { code: 'kn', label: 'ಕನ್ನಡ' },
  { code: 'ml', label: 'മലയാളം' },
];

interface LandingNavProps {
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
}

const LandingNav: React.FC<LandingNavProps> = ({ theme, onToggleTheme }) => {
  const { t, i18n } = useTranslation();
  const [langOpen, setLangOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const langRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (langRef.current && !langRef.current.contains(e.target as Node)) {
        setLangOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLangOpen(false);
        setMobileOpen(false);
      }
    };
    const onResize = () => {
      if (window.innerWidth >= 1024) setMobileOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  const navLinks = [
    { href: '#gallery', label: t('landing.navModules', 'Modules') },
    { href: '#capabilities', label: t('landing.navCapabilities', 'Capabilities') },
    { href: '#trust', label: t('landing.navTrust', 'Trust') },
  ];

  return (
    <header
      style={{ paddingTop: 'max(env(safe-area-inset-top), 0px)' }}
      className="af-glass-nav sticky top-0 z-[100]"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
        <Link
          to="/"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          className="flex items-center gap-2.5 shrink-0 min-w-0"
        >
          <img
            src={logo}
            alt="AgriFlux"
            width={32}
            height={32}
            className="w-8 h-8 rounded-xl object-cover border border-[var(--af-border)]"
          />
          <span className="af-display text-lg font-semibold tracking-tight text-[var(--af-primary-deep)] whitespace-nowrap">
            AgriFlux
          </span>
        </Link>

        <nav
          aria-label="Primary"
          className="hidden lg:flex items-center gap-8 text-sm font-medium text-[var(--af-muted)]"
        >
          {navLinks.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="hover:text-[var(--af-primary-deep)] transition-colors whitespace-nowrap"
            >
              {item.label}
            </a>
          ))}
        </nav>

        {/* Exact required order: 1. Language icon, 2. Theme icon, 3. Sign In, 4. Sign Up */}
        <div className="flex items-center gap-2 shrink-0">
          <div ref={langRef} className="relative z-[120]">
            <button
              type="button"
              onClick={() => setLangOpen((v) => !v)}
              aria-label={t('landing.changeLanguage', 'Change language')}
              aria-expanded={langOpen}
              aria-haspopup="menu"
              title={t('landing.changeLanguage', 'Change language')}
              className="af-glass-pill h-9 w-9 rounded-full flex items-center justify-center text-[var(--af-text)] hover:bg-[var(--af-surface)] transition-colors shrink-0"
            >
              <Globe size={16} />
            </button>
            {langOpen && (
              <div
                role="menu"
                aria-label="Select language"
                className="af-dropdown-surface absolute right-0 top-full mt-2 w-48 rounded-2xl p-1.5 z-[130]"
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
                        ? 'bg-[var(--af-botanical)] text-[var(--af-text)] font-semibold'
                        : 'text-[var(--af-muted)] hover:text-[var(--af-text)] hover:bg-[var(--af-surface)]'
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
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            title={theme === 'dark' ? 'Light theme' : 'Dark theme'}
            className="af-glass-pill h-9 w-9 rounded-full flex items-center justify-center text-[var(--af-text)] hover:bg-[var(--af-surface)] transition-colors shrink-0"
          >
            {theme === 'dark' ? <Moon size={16} /> : <Sun size={16} />}
          </button>

          <Link
            to="/login"
            className="hidden sm:inline-flex af-btn-secondary h-9 px-4 rounded-full items-center gap-1.5 text-xs font-semibold whitespace-nowrap"
          >
            <LogIn size={14} />
            <span>{t('landing.signIn', 'Sign In')}</span>
          </Link>
          <Link
            to="/register"
            className="hidden md:inline-flex af-btn-primary h-9 px-4 rounded-full items-center gap-1.5 text-xs font-semibold whitespace-nowrap"
          >
            <UserPlus size={14} />
            <span>{t('landing.signUp', 'Sign Up')}</span>
          </Link>

          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
            className="lg:hidden af-glass-pill h-9 w-9 rounded-full flex items-center justify-center text-[var(--af-text)]"
          >
            {mobileOpen ? <X size={16} /> : <Menu size={16} />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="lg:hidden border-t border-[var(--af-border)] bg-[var(--af-bg)] px-4 py-4 space-y-2">
          {navLinks.map((item) => (
            <a
              key={item.href}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              className="block px-3 py-2.5 rounded-xl text-sm font-medium text-[var(--af-text)] hover:bg-[var(--af-surface)]"
            >
              {item.label}
            </a>
          ))}
          <div className="pt-2 border-t border-[var(--af-border)] flex flex-col gap-2">
            <Link
              to="/login"
              onClick={() => setMobileOpen(false)}
              className="af-btn-secondary h-10 rounded-full flex items-center justify-center gap-2 text-sm font-semibold"
            >
              <LogIn size={15} />
              {t('landing.signIn', 'Sign In')}
            </Link>
            <Link
              to="/register"
              onClick={() => setMobileOpen(false)}
              className="af-btn-primary h-10 rounded-full flex items-center justify-center gap-2 text-sm font-semibold"
            >
              <UserPlus size={15} />
              {t('landing.signUp', 'Sign Up')}
            </Link>
          </div>
        </div>
      )}
    </header>
  );
};

export default LandingNav;
