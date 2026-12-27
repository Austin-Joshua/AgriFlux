import React, { useState, useRef, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Menu,
  Sun,
  Moon,
  Search,
  Bell,
  Globe,
  Settings,
  X,
  TrendingUp,
  Droplets,
  Leaf,
  AlertTriangle,
  CheckCircle,
  LogOut,
  ChevronRight,
  Wind,
  Sprout,
  BarChart3,
  Landmark,
  LayoutDashboard,
  FileText,
  ArrowLeft,
} from 'lucide-react';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { isOwnerAdminUser } from '../config';
import logo from '../assets/logo-icon.png';
import SmartFarmReport from './SmartFarmReport';
import GlobalSearch from './GlobalSearch';

interface HeaderProps {
  onMenuClick: () => void;
  onCollapseToggle?: () => void;
}

const LANGUAGES = [
  { code: 'en', label: 'English', flag: '🇬🇧' },
  { code: 'hi', label: 'हिंदी', flag: '🇮🇳' },
  { code: 'ta', label: 'தமிழ்', flag: '🇮🇳' },
  { code: 'te', label: 'తెలుగు', flag: '🇮🇳' },
  { code: 'kn', label: 'ಕನ್ನಡ', flag: '🇮🇳' },
  { code: 'ml', label: 'മലയാളം', flag: '🇮🇳' },
];

const NOTIFICATIONS = [
  {
    id: 1,
    icon: CheckCircle,
    color: 'text-[var(--af-primary)]',
    bg: 'bg-[var(--af-sage-soft)]',
    titleKey: 'notifications.yieldReadyTitle',
    bodyKey: 'notifications.yieldReadyMsg',
    timeKey: 'notifications.time2m',
    title: 'Yield Prediction Ready',
    body: 'Your Rice crop yield forecast is available.',
    time: '2 min ago',
    unread: true,
  },
  {
    id: 2,
    icon: AlertTriangle,
    color: 'text-[var(--af-copper)]',
    bg: 'bg-[var(--af-copper-soft)]',
    titleKey: 'notifications.heatwaveTitle',
    bodyKey: 'notifications.heatwaveMsg',
    timeKey: 'notifications.time15m',
    title: 'Heatwave Alert',
    body: 'Extreme heat expected Thursday in your region.',
    time: '15 min ago',
    unread: true,
  },
  {
    id: 3,
    icon: Droplets,
    color: 'text-[var(--af-teal)]',
    bg: 'bg-[var(--af-teal-soft)]',
    titleKey: 'notifications.wateringTitle',
    bodyKey: 'notifications.wateringMsg',
    timeKey: 'notifications.time1h',
    title: 'Irrigation Optimized',
    body: 'Schedule updated — saving 18mm water this week.',
    time: '1 hr ago',
    unread: false,
  },
  {
    id: 4,
    icon: Leaf,
    color: 'text-[var(--af-primary)]',
    bg: 'bg-[var(--af-sage-soft)]',
    titleKey: 'notifications.soilPhTitle',
    bodyKey: 'notifications.soilPhMsg',
    timeKey: 'notifications.time1h',
    title: 'Soil Report Generated',
    body: 'AI detected low Potassium levels in Zone B.',
    time: '3 hr ago',
    unread: false,
  },
];

interface ExploringLink {
  labelKey: string;
  fallbackLabel: string;
  route: string;
  icon: React.ElementType;
}

const ROLE_EXPLORING_LINKS: Record<string, ExploringLink[]> = {
  farmer: [
    { labelKey: 'nav.irrigation', fallbackLabel: 'Smart Irrigation', route: '/irrigation', icon: Droplets },
    { labelKey: 'nav.soilIntelligence', fallbackLabel: 'Soil Intelligence', route: '/soil', icon: Leaf },
    { labelKey: 'nav.cropSwitching', fallbackLabel: 'Crop Resilience Advisor', route: '/intelligence?tab=crop-switching', icon: Sprout },
    { labelKey: 'nav.cropHealth', fallbackLabel: 'Crop Health Monitoring', route: '/crop-health', icon: Leaf },
    { labelKey: 'nav.liveMarket', fallbackLabel: 'Live Market', route: '/live-market', icon: BarChart3 },
  ],
  agronomist: [
    { labelKey: 'nav.yieldPrediction', fallbackLabel: 'Yield Forecasting', route: '/yield', icon: TrendingUp },
    { labelKey: 'nav.climateRisk', fallbackLabel: 'Climate Risk Analysis', route: '/climate', icon: AlertTriangle },
    { labelKey: 'nav.climateSimulator', fallbackLabel: 'Climate Stress Simulator', route: '/simulator', icon: Wind },
    { labelKey: 'nav.sustainability', fallbackLabel: 'Sustainability Index', route: '/sustainability', icon: CheckCircle },
    { labelKey: 'nav.farmerPreview', fallbackLabel: 'Farmer Field Preview', route: '/dashboard', icon: LayoutDashboard },
  ],
  admin: [
    { labelKey: 'nav.adminConsole', fallbackLabel: 'Admin Control Console', route: '/admin', icon: Landmark },
    { labelKey: 'nav.settings', fallbackLabel: 'System Settings', route: '/settings', icon: Settings },
  ],
};

const Header: React.FC<HeaderProps> = ({ onMenuClick }) => {
  const { isDark, toggleTheme } = useTheme();
  const { user, logout } = useAuth();
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();

  const [langOpen, setLangOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);

  const notifRef = useRef<HTMLDivElement>(null);
  const accountRef = useRef<HTMLDivElement>(null);
  const langRef = useRef<HTMLDivElement>(null);

  const [notifications, setNotifications] = useState(user?.role === 'admin' ? [] : NOTIFICATIONS);
  const [selectedNotif, setSelectedNotif] = useState<(typeof NOTIFICATIONS)[0] | null>(null);

  useEffect(() => {
    setNotifications(user?.role === 'admin' ? [] : NOTIFICATIONS);
    setSelectedNotif(null);
  }, [user?.role]);

  const currentLang = LANGUAGES.find((l) => l.code === i18n.language) || LANGUAGES[0];
  const unreadCount = notifications.filter((n) => n.unread).length;

  const isOwnerAdmin = isOwnerAdminUser(user);
  const userRole: 'farmer' | 'agronomist' | 'admin' = isOwnerAdmin
    ? 'admin'
    : user?.role === 'agronomist'
      ? 'agronomist'
      : 'farmer';
  const workspaceRoute =
    userRole === 'admin'
      ? '/admin'
      : userRole === 'agronomist'
        ? '/agronomist'
        : '/dashboard';

  const handleMarkAsRead = (id: number) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, unread: false } : n)));
  };

  const handleMarkAllRead = () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, unread: false })));
  };

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) setNotifOpen(false);
      if (accountRef.current && !accountRef.current.contains(e.target as Node)) setAccountOpen(false);
      if (langRef.current && !langRef.current.contains(e.target as Node)) setLangOpen(false);
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  return (
    <header
      style={{ paddingTop: 'max(env(safe-area-inset-top), 0.5rem)' }}
      className="af-header sticky top-0 z-30 h-16 px-3.5 sm:px-5 pb-2 flex items-center justify-between gap-3 w-full max-w-full select-none"
    >
      {mobileSearchOpen ? (
        <div className="flex md:hidden items-center gap-2 w-full animate-fade-in">
          <button
            type="button"
            onClick={() => setMobileSearchOpen(false)}
            className="af-control-btn h-9 w-9 rounded-full flex items-center justify-center shrink-0"
            aria-label={t('common.back', 'Back')}
          >
            <ArrowLeft size={17} />
          </button>
          <div className="flex-1 min-w-0">
            <GlobalSearch
              role={userRole}
              autoFocus
              inputId="mobile-global-search"
              onNavigate={() => setMobileSearchOpen(false)}
            />
          </div>
        </div>
      ) : (
        <>
          {/* Left: Mobile Drawer Trigger + Mobile Brand */}
          <div className="flex items-center gap-2 flex-shrink-0">
            <button
              id="mobile-menu-toggle"
              type="button"
              onClick={onMenuClick}
              className="af-control-btn h-9 w-9 rounded-full flex items-center justify-center lg:hidden flex-shrink-0"
              aria-label={t('header.openMenu', 'Open mobile menu')}
            >
              <Menu size={18} />
            </button>

            <button
              type="button"
              onClick={() => navigate(workspaceRoute)}
              className="flex lg:hidden items-center gap-2 cursor-pointer flex-shrink-0"
            >
              <div className="w-7 h-7 rounded-lg overflow-hidden shadow-sm">
                <img src={logo} alt="AgriFlux Logo" className="h-full w-full object-cover" />
              </div>
              <span className="text-sm font-bold af-display text-[var(--af-text)] tracking-tight leading-none">
                Agri<span style={{ color: 'var(--af-primary)' }}>Flux</span>
              </span>
            </button>
          </div>

          {/* Center: Application-Wide Global Search (Desktop & Tablet) */}
          <div className="hidden md:flex flex-1 max-w-2xl">
            <GlobalSearch role={userRole} inputId="global-search-input" />
          </div>

          {/* Right: Actions */}
          <div className="flex items-center gap-1.5 sm:gap-2 flex-shrink-0">
            <button
              id="mobile-search-toggle"
              type="button"
              onClick={() => setMobileSearchOpen(true)}
              className="af-control-btn h-9 w-9 rounded-full flex md:hidden items-center justify-center flex-shrink-0"
              aria-label={t('common.search', 'Search')}
            >
              <Search size={16} />
            </button>

            {/* Quick AI Report Trigger (Desktop — non-admin roles only) */}
            {userRole !== 'admin' && (
              <button
                id="header-ai-report-btn"
                type="button"
                onClick={() => setReportOpen(true)}
                className="hidden lg:inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl af-btn-primary text-xs font-semibold flex-shrink-0"
                title={t('header.generateReportTooltip', 'Generate Smart Farm Report')}
              >
                <FileText size={15} />
                <span>{t('header.aiReport', 'AI Report')}</span>
              </button>
            )}

            {/* Notifications */}
            <div ref={notifRef} className="relative flex-shrink-0">
              <button
                id="notification-bell"
                type="button"
                onClick={() => {
                  setNotifOpen(!notifOpen);
                  setAccountOpen(false);
                  setLangOpen(false);
                }}
                className="af-control-btn h-9 w-9 rounded-full flex items-center justify-center relative flex-shrink-0"
                aria-label={t('notifications.title', 'Notifications')}
              >
                <Bell size={16} />
                {unreadCount > 0 && (
                  <span
                    className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full ring-2 ring-[var(--af-surface)]"
                    style={{ backgroundColor: 'var(--af-primary)' }}
                  />
                )}
              </button>

              {notifOpen && (
                <>
                  <div
                    className="fixed inset-0 z-[90] bg-black/25 backdrop-blur-[2px] sm:hidden"
                    onClick={() => setNotifOpen(false)}
                  />
                  <div className="fixed left-3 right-3 top-[calc(max(env(safe-area-inset-top),0.5rem)+3.75rem)] w-auto max-w-md mx-auto sm:absolute sm:left-auto sm:right-0 sm:top-full sm:mt-2 sm:mx-0 sm:w-80 sm:max-w-none glass-panel rounded-2xl shadow-2xl overflow-hidden animate-slide-down z-[100] border border-[var(--af-border-strong)]">
                    <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--af-border)] bg-[var(--af-card-botanical)]">
                      <div className="flex items-center gap-2">
                        <h3 className="font-semibold text-[var(--af-text)] text-sm af-display">
                          {t('notifications.title', 'Notifications')}
                        </h3>
                        {unreadCount > 0 && (
                          <span className="px-1.5 py-0.5 text-[10px] font-mono font-semibold rounded-full bg-[var(--af-sage-soft)] text-[var(--af-text)]">
                            {unreadCount}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={handleMarkAllRead}
                          className="text-[10px] font-semibold af-link hover:underline"
                        >
                          {t('notifications.markAllRead', 'Mark all read')}
                        </button>
                        <button
                          type="button"
                          onClick={() => setNotifOpen(false)}
                          className="p-1 rounded-lg text-[var(--af-text-muted)] hover:text-[var(--af-text)]"
                          aria-label="Close notifications"
                        >
                          <X size={15} />
                        </button>
                      </div>
                    </div>

                    <div className="max-h-80 overflow-y-auto divide-y divide-[var(--af-border)] af-scrollbar">
                      {!selectedNotif ? (
                        notifications.length === 0 ? (
                          <div className="py-8 text-center text-xs text-[var(--af-text-muted)]">
                            {t('notifications.empty', 'No notifications.')}
                          </div>
                        ) : (
                          notifications.map((n) => (
                            <button
                              type="button"
                              key={n.id}
                              onClick={() => {
                                setSelectedNotif(n);
                                handleMarkAsRead(n.id);
                              }}
                              className={`w-full text-left flex gap-3 px-4 py-3 transition-colors hover:bg-[var(--af-card-botanical)] ${
                                n.unread ? 'bg-[var(--af-card-elevated)]/60' : ''
                              }`}
                            >
                              <div className={`w-9 h-9 rounded-xl ${n.bg} flex items-center justify-center flex-shrink-0`}>
                                <n.icon size={17} className={n.color} />
                              </div>
                              <div className="flex-1 min-w-0">
                                <div className="flex items-start justify-between gap-2">
                                  <p className={`text-xs ${n.unread ? 'font-semibold text-[var(--af-text)]' : 'font-medium text-[var(--af-text-secondary)]'}`}>
                                    {n.titleKey ? t(n.titleKey, n.title) : n.title}
                                  </p>
                                  {n.unread && (
                                    <span className="w-2 h-2 rounded-full flex-shrink-0 mt-1" style={{ backgroundColor: 'var(--af-primary)' }} />
                                  )}
                                </div>
                                <p className="text-[11px] text-[var(--af-text-secondary)] mt-0.5 line-clamp-1">
                                  {n.bodyKey ? t(n.bodyKey, n.body) : n.body}
                                </p>
                                <p className="text-[10px] font-mono text-[var(--af-text-muted)] mt-1">
                                  {n.timeKey ? t(n.timeKey, n.time) : n.time}
                                </p>
                              </div>
                            </button>
                          ))
                        )
                      ) : (
                        <div className="p-4 space-y-3 animate-fade-in">
                          <button
                            type="button"
                            onClick={() => setSelectedNotif(null)}
                            className="flex items-center gap-1 text-[11px] font-semibold text-[var(--af-text-secondary)] hover:text-[var(--af-text)]"
                          >
                            <ChevronRight size={14} className="rotate-180" /> {t('notifications.back', 'Back')}
                          </button>
                          <div className="flex gap-3 items-start">
                            <div className={`w-10 h-10 rounded-xl ${selectedNotif.bg} flex items-center justify-center shrink-0`}>
                              <selectedNotif.icon size={19} className={selectedNotif.color} />
                            </div>
                            <div>
                              <h4 className="font-semibold text-sm text-[var(--af-text)] af-display">
                                {selectedNotif.titleKey ? t(selectedNotif.titleKey, selectedNotif.title) : selectedNotif.title}
                              </h4>
                              <p className="text-[10px] font-mono text-[var(--af-text-muted)] mt-0.5">
                                {selectedNotif.timeKey ? t(selectedNotif.timeKey, selectedNotif.time) : selectedNotif.time}
                              </p>
                            </div>
                          </div>
                          <div className="p-3 rounded-xl bg-[var(--af-card-botanical)] border border-[var(--af-border)] text-xs text-[var(--af-text-secondary)] leading-relaxed">
                            {selectedNotif.bodyKey ? t(selectedNotif.bodyKey, selectedNotif.body) : selectedNotif.body}
                          </div>
                          <button
                            type="button"
                            onClick={() => setSelectedNotif(null)}
                            className="af-btn-primary w-full py-2 rounded-xl text-xs font-semibold"
                          >
                            {t('common.gotIt', 'Got it')}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* Language Selector (hidden on mobile — managed in Settings) */}
            <div ref={langRef} className="relative hidden md:block flex-shrink-0">
              <button
                id="language-selector"
                type="button"
                onClick={() => {
                  setLangOpen(!langOpen);
                  setNotifOpen(false);
                  setAccountOpen(false);
                }}
                className="af-control-btn h-9 w-9 rounded-full flex items-center justify-center flex-shrink-0"
                aria-label={t('header.selectLanguage', `Language: ${currentLang.label}`)}
                title={currentLang.label}
                aria-expanded={langOpen}
                aria-haspopup="menu"
              >
                <Globe size={16} />
              </button>
              {langOpen && (
                <>
                  <div
                    className="fixed inset-0 z-[90] bg-black/25 backdrop-blur-[2px] sm:hidden"
                    onClick={() => setLangOpen(false)}
                  />
                  <div
                    role="menu"
                    aria-label="Select language"
                    className="absolute right-0 top-full mt-2 w-48 rounded-2xl p-1.5 shadow-2xl overflow-hidden animate-slide-down z-[100] border border-[var(--af-border-strong)] bg-[var(--af-surface-popover)]"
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
                        className={`w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl text-xs text-left transition-colors ${
                          i18n.language === lang.code
                            ? 'bg-[var(--af-card-interactive)] text-[var(--af-text)] font-semibold'
                            : 'text-[var(--af-text-secondary)] hover:bg-[var(--af-card-botanical)] hover:text-[var(--af-text)]'
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <span>{lang.flag}</span>
                          <span>{lang.label}</span>
                        </span>
                        <span className="text-[10px] font-mono opacity-65 uppercase">{lang.code}</span>
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>

            {/* Theme Toggle (hidden on mobile — managed in Settings) */}
            <button
              id="theme-toggle"
              type="button"
              onClick={toggleTheme}
              className="af-control-btn h-9 w-9 rounded-full hidden md:flex items-center justify-center flex-shrink-0"
              aria-label={t('header.toggleTheme', 'Toggle theme')}
              title={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
            >
              {isDark ? <Sun size={16} className="text-[#c58a62]" /> : <Moon size={16} />}
            </button>

            {/* Account Avatar Menu */}
            <div ref={accountRef} className="relative flex-shrink-0">
              <button
                id="profile-dropdown-btn"
                type="button"
                onClick={() => {
                  setAccountOpen(!accountOpen);
                  setNotifOpen(false);
                  setLangOpen(false);
                }}
                className="h-9 w-9 rounded-full flex items-center justify-center font-bold text-xs shadow-sm transition-transform hover:scale-105 bg-[#244b32] text-[#f3ebdd] dark:bg-[#8baf63] dark:text-[#171b19] flex-shrink-0"
                aria-label={t('header.accountSettings', 'User profile and account settings')}
                title={user?.name || 'User Profile'}
              >
                {user?.name ? user.name.charAt(0).toUpperCase() : 'U'}
              </button>

              {accountOpen && (
                <>
                  <div
                    className="fixed inset-0 z-[90] bg-black/25 backdrop-blur-[2px] sm:hidden"
                    onClick={() => setAccountOpen(false)}
                  />
                  <div
                    id="profile-dropdown-menu"
                    className="fixed left-3 right-3 top-[calc(max(env(safe-area-inset-top),0.5rem)+3.75rem)] w-auto max-w-md mx-auto sm:absolute sm:left-auto sm:right-0 sm:top-full sm:mt-2 sm:mx-0 sm:w-80 sm:max-w-none max-h-[calc(100dvh-5rem)] overflow-y-auto glass-panel rounded-2xl shadow-2xl animate-slide-down z-[100] border border-[var(--af-border-strong)]"
                  >
                    <div className="p-4 bg-[var(--af-card-botanical)] border-b border-[var(--af-border)] relative">
                      <button
                        type="button"
                        onClick={() => setAccountOpen(false)}
                        className="sm:hidden absolute top-3 right-3 p-1 rounded-lg text-[var(--af-text-muted)]"
                        aria-label="Close profile menu"
                      >
                        <X size={16} />
                      </button>
                      <div className="flex items-center gap-3 pr-6 sm:pr-0">
                        <div className="w-10 h-10 rounded-full bg-[#244b32] text-[#f3ebdd] dark:bg-[#8baf63] dark:text-[#171b19] flex items-center justify-center font-bold text-sm flex-shrink-0">
                          {user?.name ? user.name.charAt(0).toUpperCase() : 'U'}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-[var(--af-text)] truncate af-display">
                            {user?.name || 'AgriFlux User'}
                          </p>
                          <p className="text-xs text-[var(--af-text-secondary)] truncate">
                            {user?.email || user?.phone || 'farmer@agriflux.com'}
                          </p>
                          <span className="inline-block mt-1 text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 rounded bg-[var(--af-sage-soft)] text-[var(--af-text)]">
                            {userRole}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="p-2 border-b border-[var(--af-border)]">
                      <Link
                        id="header-workspace-link"
                        to={workspaceRoute}
                        onClick={() => setAccountOpen(false)}
                        className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl bg-[var(--af-card-elevated)] hover:bg-[var(--af-card-interactive)] text-[var(--af-text)] text-xs font-semibold transition-colors"
                      >
                        <LayoutDashboard size={16} style={{ color: 'var(--af-primary)' }} />
                        <span className="flex-1 truncate">
                          {userRole === 'admin'
                            ? t('nav.adminConsole', 'Admin Control Console')
                            : userRole === 'agronomist'
                              ? t('nav.agronomistPortal', 'Agronomist Console')
                              : t('nav.dashboard', 'Farmer Dashboard')}
                        </span>
                        <ChevronRight size={14} className="text-[var(--af-text-muted)]" />
                      </Link>
                    </div>

                    <div className="p-2 border-b border-[var(--af-border)] space-y-0.5">
                      <p className="px-2 pt-1 pb-1 text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--af-text-muted)]">
                        {t('header.exploreTools', 'Explore Tools')}
                      </p>
                      {(ROLE_EXPLORING_LINKS[userRole] || ROLE_EXPLORING_LINKS.farmer).map((tool) => (
                        <Link
                          key={tool.route}
                          to={tool.route}
                          onClick={() => setAccountOpen(false)}
                          className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl text-xs font-medium text-[var(--af-text-secondary)] hover:bg-[var(--af-card-botanical)] hover:text-[var(--af-text)] transition-colors"
                        >
                          <tool.icon size={15} style={{ color: 'var(--af-primary)' }} />
                          <span className="truncate flex-1">{t(tool.labelKey, tool.fallbackLabel)}</span>
                          <ChevronRight size={13} className="text-[var(--af-text-muted)]" />
                        </Link>
                      ))}
                    </div>

                    <div className="p-1.5">
                      <Link
                        id="header-settings-link"
                        to="/settings"
                        onClick={() => setAccountOpen(false)}
                        className="w-full flex items-center gap-3 px-3 py-2 rounded-xl hover:bg-[var(--af-card-botanical)] text-[var(--af-text)] text-xs font-semibold transition-colors"
                      >
                        <Settings size={16} className="text-[var(--af-text-secondary)]" />
                        <span className="flex-1 text-left">{t('header.accountPreferences', 'Account & Preferences')}</span>
                        <ChevronRight size={13} className="text-[var(--af-text-muted)]" />
                      </Link>
                    </div>

                    <div className="p-1.5 border-t border-[var(--af-border)] bg-[var(--af-card-botanical)]/60">
                      <button
                        id="header-logout-btn"
                        type="button"
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setAccountOpen(false);
                          try {
                            logout();
                          } catch (err) {
                            console.warn('Logout fallback:', err);
                          }
                          navigate('/login', { replace: true, state: null });
                        }}
                        className="w-full flex items-center gap-3 px-3 py-2 rounded-xl hover:bg-red-500/10 text-red-700 dark:text-red-400 text-xs font-semibold transition-colors"
                      >
                        <LogOut size={16} />
                        <span>{t('common.signOut', 'Sign Out')}</span>
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </>
      )}

      <SmartFarmReport isOpen={reportOpen} onClose={() => setReportOpen(false)} />
    </header>
  );
};

export default Header;
