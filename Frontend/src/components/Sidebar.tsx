import React, { useRef, useLayoutEffect, useMemo } from 'react';
import { NavLink, useNavigate, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  LayoutDashboard,
  TrendingUp,
  Droplets,
  FlaskConical,
  Satellite,
  CloudLightning,
  Award,
  Settings,
  Info,
  X,
  LogOut,
  Landmark,
  BarChart3,
  Map,
  PhoneCall,
  Wind,
  Shield,
  Microscope,
  Users,
  Cpu,
  ToggleRight,
  Activity,
  ShieldCheck,
  Calendar,
  Target,
  BookOpen,
  LucideIcon,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { toast } from 'react-toastify';
import logo from '../assets/logo-icon.png';

interface SidebarProps {
  isOpen: boolean;
  collapsed?: boolean;
  onClose: () => void;
}

interface NavItemData {
  to: string;
  icon: LucideIcon;
  labelKey: string;
  fallback: string;
  badge?: string;
  badgeColor?: string;
}

interface NavGroupData {
  id: string;
  label: string;
  items: NavItemData[];
}

const farmerNavGroups: NavGroupData[] = [
  {
    id: 'overview',
    label: 'Overview',
    items: [
      { to: '/dashboard', icon: LayoutDashboard, labelKey: 'nav.dashboard', fallback: 'Dashboard' },
    ],
  },
  {
    id: 'farm-management',
    label: 'Farm Management',
    items: [
      { to: '/farms', icon: Map, labelKey: 'nav.farms', fallback: 'My Farms & Devices' },
      { to: '/operations', icon: Calendar, labelKey: 'nav.operations', fallback: 'Farm Operations' },
      { to: '/schedules', icon: Calendar, labelKey: 'nav.schedules', fallback: 'Schedules' },
      { to: '/finance', icon: TrendingUp, labelKey: 'nav.finance', fallback: 'Expenses & Inventory' },
    ],
  },
  {
    id: 'intelligence',
    label: 'Agricultural Intelligence',
    items: [
      { to: '/crop-health', icon: Satellite, labelKey: 'nav.cropHealth', fallback: 'Satellite & Crop Health' },
      { to: '/intelligence', icon: Target, labelKey: 'nav.intelligence', fallback: 'Predictive Intelligence' },
      { to: '/disease-diagnosis', icon: Microscope, labelKey: 'nav.diseaseDiagnosis', fallback: 'Crop Disease Diagnosis' },
      { to: '/soil', icon: FlaskConical, labelKey: 'nav.soilIntelligence', fallback: 'Soil Intelligence' },
      { to: '/irrigation', icon: Droplets, labelKey: 'nav.irrigation', fallback: 'Irrigation' },
      { to: '/live-market', icon: BarChart3, labelKey: 'nav.liveMarket', fallback: 'Live Market' },
    ],
  },
  {
    id: 'resources',
    label: 'Resources & Services',
    items: [
      { to: '/knowledge', icon: BookOpen, labelKey: 'nav.knowledge', fallback: 'Knowledge Centre' },
      { to: '/reports', icon: Award, labelKey: 'nav.reports', fallback: 'Advisory Reports' },
      { to: '/book-consultation', icon: PhoneCall, labelKey: 'nav.bookConsultation', fallback: 'Expert Consultation' },
      { to: '/subsidies', icon: Landmark, labelKey: 'nav.subsidies', fallback: 'Government Subsidies' },
    ],
  },
];

// Account links — About AgriFlux intentionally placed above Settings
const bottomItems: NavItemData[] = [
  { to: '/about', icon: Info, labelKey: 'nav.about', fallback: 'About AgriFlux' },
  { to: '/settings', icon: Settings, labelKey: 'nav.settings', fallback: 'Settings' },
];

const agronomistNavItems: NavItemData[] = [
  {
    to: '/agronomist',
    icon: LayoutDashboard,
    labelKey: 'nav.dashboard',
    fallback: 'Dashboard',
  },
  {
    to: '/agronomist?tab=consultations',
    icon: PhoneCall,
    labelKey: 'nav.consultationTriage',
    fallback: 'Consultation & Triage',
  },
  {
    to: '/agronomist?tab=fieldDecisions',
    icon: Target,
    labelKey: 'nav.decisionReviews',
    fallback: 'Decision Reviews',
  },
  {
    to: '/agronomist?tab=soilReports',
    icon: FlaskConical,
    labelKey: 'nav.soilAndAdvisory',
    fallback: 'Soil & Regional Advisory',
  },
  {
    to: '/yield',
    icon: TrendingUp,
    labelKey: 'nav.yieldPrediction',
    fallback: 'Yield Forecasting',
  },
  {
    to: '/climate',
    icon: CloudLightning,
    labelKey: 'nav.climateRisk',
    fallback: 'Climate Risk Analysis',
  },
  { to: '/simulator', icon: Wind, labelKey: 'nav.climateSimulator', fallback: 'Climate Simulator' },
  {
    to: '/sustainability',
    icon: Award,
    labelKey: 'nav.sustainability',
    fallback: 'Sustainability Index',
  },
];

const adminNavItems: NavItemData[] = [
  { to: '/admin', icon: Shield, labelKey: 'nav.adminConsole', fallback: 'Admin Console' },
  { to: '/admin?tab=users', icon: Users, labelKey: 'nav.adminUsers', fallback: 'User Governance' },
  {
    to: '/admin?tab=blockchain',
    icon: ShieldCheck,
    labelKey: 'nav.adminBlockchain',
    fallback: 'Cryptographic Audit Ledger',
    badge: 'SHA-256 Merkle',
    badgeColor: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300',
  },
  {
    to: '/admin?tab=system',
    icon: Cpu,
    labelKey: 'nav.adminSystem',
    fallback: 'Cloud & Infrastructure',
  },
  {
    to: '/admin?tab=actuators',
    icon: ToggleRight,
    labelKey: 'nav.adminActuators',
    fallback: 'Actuator Overrides',
  },
  {
    to: '/admin?tab=activity',
    icon: Activity,
    labelKey: 'nav.adminActivity',
    fallback: 'Security Audit Logs',
  },
];

const adminDirectPortals: NavItemData[] = [
  {
    to: '/agronomist',
    icon: Microscope,
    labelKey: 'nav.agronomistPortal',
    fallback: 'Diagnostic Portal',
    badge: 'PORTAL',
    badgeColor: 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300',
  },
  {
    to: '/dashboard',
    icon: LayoutDashboard,
    labelKey: 'nav.farmerPreview',
    fallback: 'Farmer View',
    badge: 'PREVIEW',
    badgeColor: 'bg-primary-100 text-primary-700 dark:bg-primary-900/40 dark:text-primary-300',
  },
];

const adminNavBottomRemovedDuplicate = null;
void adminNavBottomRemovedDuplicate;

// Standalone memoized NavItem component: declared outside Sidebar so DOM elements are reconciled
// without unmounting and remounting on each route change, completely preserving scroll position.
interface NavItemProps extends NavItemData {
  collapsed: boolean;
  onClick: () => void;
  currentPath: string;
  currentSearch: string;
  farmerTheme?: boolean;
}

const NavItem: React.FC<NavItemProps> = React.memo(
  ({
    to,
    icon: Icon,
    labelKey,
    fallback,
    badge,
    badgeColor,
    collapsed,
    onClick,
    currentPath,
    currentSearch,
    farmerTheme = false,
  }) => {
    const { t } = useTranslation();

    const isItemActive = useMemo(() => {
      const [targetPath, targetQuery] = to.split('?');
      if (currentPath !== targetPath) return false;
      if (!targetQuery) {
        const currentParams = new URLSearchParams(currentSearch);
        const tab = currentParams.get('tab');
        return !tab || tab === 'overview';
      }
      const currentParams = new URLSearchParams(currentSearch);
      const targetParams = new URLSearchParams(targetQuery);
      for (const [k, v] of targetParams.entries()) {
        if (currentParams.get(k) !== v) return false;
      }
      return true;
    }, [currentPath, currentSearch, to]);

    const label = t(labelKey, fallback);

    if (farmerTheme) {
      return (
        <NavLink
          to={to}
          onClick={onClick}
          title={collapsed ? label : undefined}
          className={`flex items-center gap-3 px-3 py-2 rounded-xl font-medium text-[13px] transition-colors duration-150 cursor-pointer group relative select-none
            ${collapsed ? 'justify-center' : ''}
            ${
              isItemActive
                ? 'bg-[var(--af-sidebar-active-bg)] text-[var(--af-sidebar-active-text)] font-semibold shadow-sm'
                : 'text-[var(--af-sidebar-text)] hover:bg-[var(--af-sidebar-hover-bg)] hover:text-[var(--af-sidebar-hover-text)]'
            }`}
        >
          {isItemActive && !collapsed && (
            <span className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-4 rounded-r-full bg-[var(--af-gold)]" />
          )}
          <Icon
            size={19}
            strokeWidth={1.9}
            className={`flex-shrink-0 transition-colors ${
              isItemActive
                ? 'text-[var(--af-sidebar-active-icon)]'
                : 'text-[var(--af-sidebar-icon)] group-hover:text-[var(--af-gold)]'
            }`}
          />
          {!collapsed && <span className="truncate flex-1 text-left">{label}</span>}
          {!collapsed && badge && (
            <span
              className={`text-[9px] font-mono font-semibold tracking-wide px-1.5 py-0.5 rounded uppercase shrink-0 ${
                badgeColor || 'bg-white/15 text-[#f3ebdd]'
              }`}
            >
              {badge}
            </span>
          )}
        </NavLink>
      );
    }

    return (
      <NavLink
        to={to}
        onClick={onClick}
        title={collapsed ? label : undefined}
        className={`flex items-center gap-3 px-3 py-2.5 rounded-xl font-medium text-sm transition-all duration-200 cursor-pointer group relative overflow-hidden select-none
          ${collapsed ? 'justify-center' : ''}
          ${
            isItemActive
              ? 'bg-gradient-to-r from-primary-500/20 to-teal-500/10 text-primary-700 dark:text-primary-300 shadow-sm border border-primary-200/50 dark:border-primary-700/30 font-semibold'
              : 'text-gray-600 dark:text-gray-400 hover:bg-white/60 dark:hover:bg-gray-700/40 hover:text-primary-700 dark:hover:text-primary-300'
          }`}
      >
        {isItemActive && (
          <span className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-5 bg-gradient-to-b from-primary-500 to-teal-500 rounded-r-full" />
        )}
        <Icon
          size={18}
          className={`flex-shrink-0 transition-transform duration-200 group-hover:scale-110 ${
            isItemActive ? 'text-primary-600 dark:text-primary-400' : ''
          }`}
        />
        {!collapsed && (
          <span className="truncate max-w-[145px] xl:max-w-[165px] flex-1 text-left">{label}</span>
        )}
        {!collapsed && badge && (
          <span
            className={`text-[9px] font-black tracking-widest px-1.5 py-0.5 rounded-md uppercase ${
              badgeColor ||
              'bg-primary-100 text-primary-700 dark:bg-primary-900/40 dark:text-primary-300'
            }`}
          >
            {badge}
          </span>
        )}
      </NavLink>
    );
  }
);

NavItem.displayName = 'NavItem';

const Sidebar: React.FC<SidebarProps> = ({ isOpen, collapsed = false, onClose }) => {
  const { t } = useTranslation();
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const navRef = useRef<HTMLElement>(null);

  // Restore sidebar scroll position across navigation and clicks
  useLayoutEffect(() => {
    const saved = sessionStorage.getItem('agriflux_sidebar_scroll');
    if (saved && navRef.current) {
      navRef.current.scrollTop = Number(saved);
    }
  }, [location.pathname, location.search]);

  const handleNavScroll = () => {
    if (navRef.current) {
      sessionStorage.setItem('agriflux_sidebar_scroll', String(navRef.current.scrollTop));
    }
  };

  const handleNavClick = () => {
    // Preserve scroll position
    if (navRef.current) {
      sessionStorage.setItem('agriflux_sidebar_scroll', String(navRef.current.scrollTop));
    }
    // Only close drawer overlay on mobile / small screens
    if (window.innerWidth < 1024) {
      onClose();
    }
  };

  const handleLogout = (e?: React.MouseEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    if (window.innerWidth < 1024) {
      onClose();
    }
    try {
      logout();
    } catch (err) {
      console.warn('Logout fallback:', err);
    }
    toast.info(t('auth.signedOutSuccess', 'Signed out successfully.'));
    navigate('/login', { replace: true, state: null });
  };

  const w = 'w-72 sm:w-80 lg:w-64 max-w-[85vw]';

  // Role-specific navigation items selection
  const userRole = user?.role || 'farmer';
  const isFarmer = userRole === 'farmer';
  const roleNavItems =
    userRole === 'admin'
      ? adminNavItems
      : userRole === 'agronomist'
        ? agronomistNavItems
        : [];

  const roleBadge =
    userRole === 'admin'
      ? {
          label: '🛡️ ADMIN',
          color:
            'bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-400 border border-red-200/50',
        }
      : userRole === 'agronomist'
        ? {
            label: '🔬 AGRONOMIST',
            color:
              'bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-400 border border-blue-200/50',
          }
        : {
            label: '🌾 FARMER',
            color:
              'bg-primary-100 dark:bg-primary-900/30 text-primary-700 dark:text-primary-400 border border-primary-200/50',
          };

  return (
    <>
      {/* Mobile Backdrop */}
      {isOpen && (
        <div
          className="fixed inset-0 bg-black/40 backdrop-blur-sm z-40 lg:hidden"
          onClick={onClose}
        />
      )}

      {/* Sidebar Panel — Unified Botanical Forest Sidebar across ALL roles */}
      <aside
        style={{
          paddingTop: 'max(env(safe-area-inset-top), 0px)',
          paddingBottom: 'max(env(safe-area-inset-bottom), 0px)',
        }}
        className={`fixed top-0 left-0 h-[100dvh] pb-6 lg:pb-0 lg:h-screen ${w} af-sidebar z-50 transform transition-all duration-300 ease-in-out flex flex-col
        ${isOpen ? 'translate-x-0' : '-translate-x-full'} lg:translate-x-0`}
      >
        {/* Seamless Brand Region — NO horizontal divider below logo */}
        <div className="flex items-center justify-between px-4 h-16 flex-shrink-0 af-sidebar-header">
          <div
            onClick={() => {
              if (userRole === 'admin') navigate('/admin');
              else if (userRole === 'agronomist') navigate('/agronomist');
              else navigate('/dashboard');
              onClose();
            }}
            className="flex items-center gap-2.5 cursor-pointer group"
          >
            <div className="w-8 h-8 rounded-xl overflow-hidden shadow-sm ring-1 ring-white/20 group-hover:scale-105 transition-transform flex-shrink-0">
              <img src={logo} alt="AgriFlux Logo" className="h-full w-full object-cover" />
            </div>
            {!collapsed && (
              <div className="flex flex-col text-left">
                <span className="text-[15px] font-bold leading-none tracking-tight af-display text-[#f6f1e8]">
                  Agri<span className="text-[#e9c66e]">Flux</span>
                </span>
                <span className="text-[9.5px] font-semibold uppercase tracking-[0.14em] mt-1 text-[#e9c66e]/85">
                  {userRole === 'admin'
                    ? t('nav.roleSubtitleAdmin', 'Admin Command')
                    : userRole === 'agronomist'
                      ? t('nav.roleSubtitleAgronomist', 'Consulting Suite')
                      : t('nav.roleSubtitleFarmer', 'Farm Intelligence')}
                </span>
              </div>
            )}
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg transition-colors lg:hidden text-[#f3ebdd]/80 hover:bg-white/10"
            aria-label={t('common.close', 'Close menu')}
          >
            <X size={18} />
          </button>
        </div>

        {/* Primary Role-Aware Nav Links Container with Hidden Scrollbar & Scroll Persistence */}
        <nav
          ref={navRef}
          onScroll={handleNavScroll}
          aria-label="Primary navigation"
          className="flex-1 px-3 pt-1 pb-3 overflow-y-auto overflow-x-hidden space-y-4 af-no-scrollbar"
        >
          {isFarmer ? (
            farmerNavGroups.map((group) => (
              <div key={group.id} className="space-y-0.5">
                {!collapsed && (
                  <p className="px-3 pb-1 text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--af-sidebar-heading)] opacity-90">
                    {t(`nav.groups.${group.id}`, group.label)}
                  </p>
                )}
                {group.items.map((item) => (
                  <NavItem
                    key={item.to}
                    {...item}
                    farmerTheme
                    collapsed={collapsed}
                    onClick={handleNavClick}
                    currentPath={location.pathname}
                    currentSearch={location.search}
                  />
                ))}
              </div>
            ))
          ) : (
            <div className="space-y-0.5">
              {!collapsed && (
                <p className="px-3 pb-1 text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--af-sidebar-heading)] opacity-90">
                  {userRole === 'admin'
                    ? t('nav.groups.governance', 'Governance')
                    : t('nav.groups.agronomy', 'Agronomy')}
                </p>
              )}
              {roleNavItems.map((item) => (
                <NavItem
                  key={item.to}
                  {...item}
                  farmerTheme
                  collapsed={collapsed}
                  onClick={handleNavClick}
                  currentPath={location.pathname}
                  currentSearch={location.search}
                />
              ))}

              {/* Admin Direct Inspection Portals */}
              {userRole === 'admin' && (
                <>
                  <div className="pt-4 pb-1 px-3">
                    <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--af-sidebar-heading)] opacity-90">
                      {!collapsed ? t('nav.groups.directPortals', 'Direct Portals') : '•••'}
                    </p>
                  </div>
                  {adminDirectPortals.map((item) => (
                    <NavItem
                      key={item.to}
                      {...item}
                      farmerTheme
                      collapsed={collapsed}
                      onClick={handleNavClick}
                      currentPath={location.pathname}
                      currentSearch={location.search}
                    />
                  ))}
                </>
              )}
            </div>
          )}
        </nav>

        {/* Bottom Account Links — About AgriFlux above Settings */}
        <div className="px-3 py-3 space-y-0.5 border-t border-[var(--af-sidebar-border)]">
          {!collapsed && (
            <p className="px-3 pb-1 text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--af-sidebar-heading)] opacity-90">
              {t('nav.groups.account', 'Account')}
            </p>
          )}
          {bottomItems.map((item) => (
            <NavItem
              key={item.to}
              {...item}
              farmerTheme
              collapsed={collapsed}
              onClick={handleNavClick}
              currentPath={location.pathname}
              currentSearch={location.search}
            />
          ))}

          {/* Compact profile + logout retained only for admin role; Farmer & Agronomist share the unified sidebar */}
          {userRole === 'admin' &&
            (!collapsed ? (
              <div className="mt-2.5 flex items-center gap-2.5 px-3 py-2 rounded-xl bg-white/10 border border-white/10">
                <div className="w-8 h-8 bg-[#e9c66e] rounded-full flex items-center justify-center text-[#171d2b] text-xs font-bold flex-shrink-0">
                  {user?.name?.charAt(0).toUpperCase() || 'U'}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-semibold text-[#f6f1e8] truncate">
                    {user?.name || 'AgriFlux User'}
                  </p>
                  <span className="text-[9px] font-mono uppercase tracking-wider text-[#e9c66e]">
                    {roleBadge.label.replace(/^[^\w]+/, '').trim()}
                  </span>
                </div>
                <button
                  onClick={handleLogout}
                  className="p-1.5 rounded-lg text-[#f3ebdd]/70 hover:text-red-300 hover:bg-red-500/20 transition-colors flex-shrink-0"
                  title={t('auth.logout', 'Logout')}
                  aria-label={t('auth.logout', 'Logout')}
                >
                  <LogOut size={16} />
                </button>
              </div>
            ) : (
              <button
                onClick={handleLogout}
                title={t('auth.logout', 'Logout')}
                aria-label={t('auth.logout', 'Logout')}
                className="w-full flex justify-center p-2 rounded-xl text-[#f3ebdd]/70 hover:text-red-300 hover:bg-red-500/20 transition-colors"
              >
                <LogOut size={18} />
              </button>
            ))}
        </div>
      </aside>
    </>
  );
};

export default Sidebar;
