import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, LayoutDashboard, LogIn, Menu, Moon, Sun, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import logo from '../../assets/logo-icon.png';

const LANGUAGES = [
  { code: 'en', label: 'English', short: 'EN' },
  { code: 'hi', label: 'हिंदी', short: 'हि' },
  { code: 'ta', label: 'தமிழ்', short: 'த' },
  { code: 'te', label: 'తెలుగు', short: 'తె' },
  { code: 'kn', label: 'ಕನ್ನಡ', short: 'ಕ' },
  { code: 'ml', label: 'മലയാളം', short: 'മ' },
];

interface LandingNavProps {
  isAuthenticated: boolean;
  dashboardRoute: string;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
}

const LandingNav: React.FC<LandingNavProps> = ({
  isAuthenticated,
  dashboardRoute,
  theme,
  onToggleTheme,
}) => {
  const { t, i18n } = useTranslation();
  const [langOpen, setLangOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const langRef = useRef<HTMLDivElement>(null);

  const currentLang = LANGUAGES.find((l) => l.code === i18n.language) || LANGUAGES[0];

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
    { href: '#gallery', label: t('landing.navPlatform', 'Platform') },
    { href: '#capabilities', label: t('landing.navFeatures', 'Capabilities') },
    { href: '#how-it-works', label: t('landing.navHowItWorks', 'How It Works') },
    { href: '#workspaces', label: t('landing.navWorkspaces', 'Workspaces') },
  ];

  return (
    <header
      style={{ paddingTop: 'max(env(safe-area-inset-top), 0px)' }}
      className="af-glass-nav sticky top-0 z-50"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
        <Link to="/" className="flex items-center gap-2.5 shrink-0 min-w-0">
          <img
            src={logo}
            alt="AgriFlux"
            className="w-8 h-8 rounded-xl object-cover border border-[var(--af-border)]"
          />
          <span className="af-display text-lg font-semibold tracking-tight whitespace-nowrap">
            AgriFlux
          </span>
        </Link>

        <nav
          aria-label="Primary"
          className="hidden lg:flex items-center gap-7 text-sm font-medium text-[var(--af-muted)]"
        >
          {navLinks.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="hover:text-[var(--af-text)] transition-colors whitespace-nowrap"
            >
              {item.label}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          {/* Language switcher */}
          <div ref={langRef} className="relative">
            <button
              type="button"
              onClick={() => setLangOpen((v) => !v)}
              aria-label="Change language"
              aria-expanded={langOpen}
              className="af-glass-pill h-9 px-2.5 rounded-full flex items-center gap-1.5 text-xs font-semibold text-[var(--af-text)]"
            >
              <span>{currentLang.short}</span>
              <span className="hidden sm:inline">{currentLang.label}</span>
              <ChevronDown
                size={13}
                className={`transition-transform ${langOpen ? 'rotate-180' : ''}`}
              />
            </button>
            {langOpen && (
              <div
                role="menu"
                className="af-glass-card absolute right-0 top-full mt-2 w-40 rounded-2xl p-1.5 z-50"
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
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium transition-colors ${
                      i18n.language === lang.code
                        ? 'bg-[var(--af-surface-strong)] text-[var(--af-text)] font-semibold'
                        : 'text-[var(--af-muted)] hover:text-[var(--af-text)] hover:bg-[var(--af-surface)]'
                    }`}
                  >
                    <span>{lang.label}</span>
                    <span className="opacity-65">{lang.code.toUpperCase()}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Theme toggle */}
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="af-glass-pill h-9 w-9 rounded-full flex items-center justify-center text-[var(--af-text)]"
          >
            {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
          </button>

          {/* Desktop Auth CTAs */}
          {isAuthenticated ? (
            <Link
              to={dashboardRoute}
              className="hidden sm:inline-flex af-btn-primary h-9 px-4 rounded-full items-center gap-1.5 text-xs font-semibold whitespace-nowrap"
            >
              <LayoutDashboard size={14} />
              <span>{t('landing.goToWorkspace', 'Go to Workspace')}</span>
            </Link>
          ) : (
            <>
              <Link
                to="/login"
                className="hidden sm:inline-flex af-btn-secondary h-9 px-4 rounded-full items-center gap-1.5 text-xs font-semibold whitespace-nowrap"
              >
                <LogIn size={13} />
                <span>{t('landing.signIn', 'Sign In')}</span>
              </Link>
              <Link
                to="/register"
                className="hidden md:inline-flex af-btn-primary h-9 px-4 rounded-full items-center text-xs font-semibold whitespace-nowrap"
              >
                {t('landing.getStarted', 'Get Started')}
              </Link>
            </>
          )}

          {/* Mobile menu toggle */}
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

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="lg:hidden border-t border-[var(--af-border)] bg-[var(--af-elevated)] px-4 py-4 space-y-2">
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
            {isAuthenticated ? (
              <Link
                to={dashboardRoute}
                onClick={() => setMobileOpen(false)}
                className="af-btn-primary h-10 rounded-full flex items-center justify-center gap-1.5 text-sm font-semibold"
              >
                <LayoutDashboard size={15} />
                {t('landing.goToWorkspace', 'Go to Workspace')}
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  onClick={() => setMobileOpen(false)}
                  className="af-btn-secondary h-10 rounded-full flex items-center justify-center text-sm font-semibold"
                >
                  {t('landing.signIn', 'Sign In')}
                </Link>
                <Link
                  to="/register"
                  onClick={() => setMobileOpen(false)}
                  className="af-btn-primary h-10 rounded-full flex items-center justify-center text-sm font-semibold"
                >
                  {t('landing.getStarted', 'Get Started')}
                </Link>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
};

export default LandingNav;
