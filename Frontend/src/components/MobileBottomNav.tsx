import React, { useState } from 'react';
import { NavLink, useNavigate, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  LayoutDashboard,
  Store,
  Leaf,
  Sparkles,
  Shield,
  Users,
  Activity,
  FileText,
  Microscope,
  Calendar,
  Satellite,
  CloudLightning,
  ToggleRight,
  TrendingUp,
  Wind,
  LucideIcon,
} from 'lucide-react';
import SmartFarmReport from './SmartFarmReport';
import { useAuth } from '../context/AuthContext';
import { isOwnerAdminUser } from '../config';

interface BottomTab {
  to: string;
  icon: LucideIcon;
  label: string;
}

/**
 * Mobile-only bottom navigation bar.
 * Rendered inside Layout, visible on screens < lg.
 * Native iOS / Material 3 dock aesthetics with role-aware tabs and a central floating action button (FAB).
 */
const MobileBottomNav: React.FC = () => {
  const { t } = useTranslation();
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [reportOpen, setReportOpen] = useState(false);

  const role = isOwnerAdminUser(user)
    ? 'admin'
    : user?.role === 'agronomist'
      ? 'agronomist'
      : 'farmer';

  // Role-specific bottom items (2 left, 1 center FAB, 2 right = 5 items total for perfect bilateral symmetry)
  let leftItems: BottomTab[];
  let rightItems: BottomTab[];
  let fabConfig: {
    icon: LucideIcon;
    label: string;
    onClick: () => void;
    isActive: boolean;
  };

  if (role === 'admin') {
    leftItems = [
      { to: '/admin', icon: Shield, label: t('nav.bottomConsole', 'Console') },
      { to: '/admin?tab=users', icon: Users, label: t('nav.bottomUsers', 'Users') },
    ];
    rightItems = [
      { to: '/admin?tab=system', icon: Activity, label: t('nav.bottomSystem', 'System') },
      { to: '/admin?tab=activity', icon: FileText, label: t('nav.bottomAudit', 'Audit') },
    ];
    fabConfig = {
      icon: ToggleRight,
      label: t('nav.bottomActuators', 'Actuators'),
      onClick: () => navigate('/admin?tab=actuators'),
      isActive: location.pathname === '/admin' && location.search.includes('tab=actuators'),
    };
  } else if (role === 'agronomist') {
    leftItems = [
      { to: '/agronomist', icon: Microscope, label: t('nav.bottomPortal', 'Portal') },
      { to: '/yield', icon: TrendingUp, label: t('nav.bottomYield', 'Yield') },
    ];
    rightItems = [
      { to: '/climate', icon: CloudLightning, label: t('nav.bottomClimate', 'Climate') },
      { to: '/simulator', icon: Wind, label: t('nav.bottomSimulator', 'Simulator') },
    ];
    fabConfig = {
      icon: Calendar,
      label: t('nav.bottomAdvisory', 'Advisory'),
      onClick: () => navigate('/agronomist?tab=consultations'),
      isActive:
        location.pathname === '/agronomist' && location.search.includes('tab=consultations'),
    };
  } else {
    // Farmer
    leftItems = [
      { to: '/dashboard', icon: LayoutDashboard, label: t('nav.bottomHome', 'Home') },
      { to: '/soil', icon: Leaf, label: t('nav.bottomSoil', 'Soil') },
    ];
    rightItems = [
      { to: '/crop-health', icon: Satellite, label: t('nav.bottomHealth', 'Health') },
      { to: '/live-market', icon: Store, label: t('nav.bottomMarket', 'Market') },
    ];
    fabConfig = {
      icon: Sparkles,
      label: t('nav.bottomAiReport', 'AI Report'),
      onClick: () => setReportOpen(true),
      isActive: reportOpen,
    };
  }

  const checkIsActive = (to: string) => {
    const [targetPath, targetQuery] = to.split('?');
    if (location.pathname !== targetPath) return false;
    if (!targetQuery) {
      const currentParams = new URLSearchParams(location.search);
      const tab = currentParams.get('tab');
      return !tab || tab === 'overview';
    }
    const currentParams = new URLSearchParams(location.search);
    const targetParams = new URLSearchParams(targetQuery);
    for (const [k, v] of targetParams.entries()) {
      if (currentParams.get(k) !== v) return false;
    }
    return true;
  };

  const renderTab = ({ to, icon: Icon, label }: BottomTab) => {
    const active = checkIsActive(to);

    return (
      <NavLink
        key={to}
        to={to}
        className={`flex-1 min-w-0 flex flex-col items-center justify-center py-1 px-1 transition-all duration-150 active:scale-95 select-none ${
          active
            ? 'text-primary-600 dark:text-primary-400 font-bold'
            : 'text-gray-400 dark:text-gray-500 hover:text-gray-600 dark:hover:text-gray-300'
        }`}
      >
        <div
          className={`px-3 py-1 rounded-full flex items-center justify-center transition-all duration-200 ${
            active
              ? 'bg-primary-50 dark:bg-primary-900/40 text-primary-600 dark:text-primary-300 shadow-xs'
              : 'hover:text-gray-600 dark:hover:text-gray-200'
          }`}
        >
          <Icon
            size={19}
            className={`transition-transform duration-150 ${active ? 'scale-110' : ''}`}
          />
        </div>
        <span
          className={`text-[9.5px] leading-tight mt-0.5 truncate max-w-full tracking-tight ${
            active ? 'font-bold' : 'font-medium'
          }`}
        >
          {label}
        </span>
        {active && (
          <span className="w-1 h-1 rounded-full bg-primary-600 dark:bg-primary-400 mt-0.5" />
        )}
      </NavLink>
    );
  };

  const FabIcon = fabConfig.icon;

  return (
    <>
      <SmartFarmReport isOpen={reportOpen} onClose={() => setReportOpen(false)} />

      {/* Mobile/Tablet Bottom Navigation Bar — hidden on desktop (lg:hidden) */}
      <nav
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 w-full max-w-full overflow-visible pointer-events-auto bg-white dark:bg-gray-950"
        style={{ paddingBottom: 'max(env(safe-area-inset-bottom), 6px)' }}
        aria-label={t('nav.mobileNav', 'Mobile Navigation')}
      >
        <div className="bg-white/98 dark:bg-gray-950/98 border-t border-gray-200/90 dark:border-gray-800/90 shadow-[0_-6px_25px_rgba(0,0,0,0.1)] dark:shadow-[0_-8px_30px_rgba(0,0,0,0.6)] px-2 pt-1 pb-1 flex items-center justify-between w-full max-w-full sm:max-w-2xl sm:mx-auto relative">
          {/* Left 2 Tabs */}
          {leftItems.map(renderTab)}

          {/* Central Elevated Floating Action Button (100% fully visible round button) */}
          <button
            onClick={fabConfig.onClick}
            className="flex flex-col items-center -mt-6 group px-2 flex-shrink-0 active:scale-95 transition-transform duration-150 focus:outline-none relative z-50"
            aria-label={fabConfig.label}
          >
            <div
              className={`w-[52px] h-[52px] rounded-full flex items-center justify-center transition-all duration-200 border-[3.5px] border-white dark:border-gray-950 shadow-xl ${
                fabConfig.isActive
                  ? 'bg-gradient-to-tr from-emerald-600 via-primary-600 to-teal-500 shadow-emerald-500/50 ring-2 ring-emerald-500/30'
                  : 'bg-gradient-to-tr from-emerald-500 via-primary-500 to-teal-400 shadow-primary-500/40 hover:scale-105'
              }`}
            >
              <FabIcon size={23} className="text-white drop-shadow-sm" />
            </div>
            <span className="text-[10px] font-black tracking-tight text-primary-700 dark:text-primary-300 mt-0.5 whitespace-nowrap">
              {fabConfig.label}
            </span>
          </button>

          {/* Right 2 Tabs */}
          {rightItems.map(renderTab)}
        </div>
      </nav>
    </>
  );
};

export default MobileBottomNav;
