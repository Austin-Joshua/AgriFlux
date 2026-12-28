import React, { useState, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import Sidebar from './Sidebar';
import Header from './Header';
import MobileBottomNav from './MobileBottomNav';
import { ArrowLeft } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import '../styles/dashboard.css';

interface LayoutProps {
  children: React.ReactNode;
}

const Layout: React.FC<LayoutProps> = ({ children }) => {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [isFromCitizenOne, setIsFromCitizenOne] = useState(false);
  const location = useLocation();
  const isFarmerShell = (user?.role || 'farmer') === 'farmer';

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (params.get('source') === 'citizenone') {
      localStorage.setItem('agriflux_source', 'citizenone');
      setIsFromCitizenOne(true);
    } else if (localStorage.getItem('agriflux_source') === 'citizenone') {
      setIsFromCitizenOne(true);
    }
  }, [location]);

  // Close sidebar on route change (mobile)
  useEffect(() => {
    setSidebarOpen(false);
  }, [location.pathname]);

  return (
    <div
      className={`min-h-[100dvh] w-full max-w-full flex af-shell overflow-x-clip ${
        isFarmerShell ? 'af-farmer-shell' : ''
      }`}
    >
      {/* Skip to Content link for accessibility */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:top-4 focus:left-4 af-btn-primary px-4 py-2 rounded-lg shadow-lg z-[200] font-semibold text-xs"
      >
        {t('common.skipToContent', 'Skip to main content')}
      </a>

      {/* Accessible Live Region Announcer */}
      <div
        aria-live="polite"
        aria-atomic="true"
        className="sr-only"
        id="accessibility-announcer"
      ></div>

      {isFromCitizenOne && (
        <a
          href="https://citizenone.vercel.app"
          className="fixed top-4 left-1/2 -translate-x-1/2 z-[100] flex items-center gap-2 bg-[#244b32] text-[#f3ebdd] px-5 py-2.5 rounded-full shadow-xl hover:opacity-95 transition-all font-semibold text-xs uppercase tracking-widest border border-white/20"
        >
          <ArrowLeft size={16} />
          {t('common.backToCitizenOne', 'Back to CitizenOne')}
        </a>
      )}

      {/* Desktop Sidebar (Permanent and stable on lg+) */}
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      {/* Main content area — overflow-x-clip preserves position:sticky on the topbar */}
      <div className="flex-1 flex flex-col min-w-0 w-full max-w-full lg:ml-64 transition-all duration-200 overflow-x-clip">
        <Header onMenuClick={() => setSidebarOpen(true)} />
        {user?.isDemo && (
          <div
            id="demo-mode-banner"
            role="status"
            className="mx-3.5 sm:mx-5 lg:mx-6 mt-3 px-4 py-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300/80 dark:border-amber-700/60 text-amber-900 dark:text-amber-200 text-xs font-medium"
          >
            {t(
              'demo.banner',
              'Demo mode (read-only): you are viewing isolated sample data. Editing profiles, passwords, roles, or real farm records is disabled.'
            )}
          </div>
        )}
        {/* Extra top padding if CitizenOne banner is visible; extra bottom padding on mobile for bottom nav */}
        <main
          id="main-content"
          className={`flex-1 w-full max-w-full pb-[calc(7.5rem+env(safe-area-inset-bottom))] lg:pb-8 p-3.5 sm:p-5 lg:p-6 overflow-x-clip ${
            isFromCitizenOne ? 'pt-16' : ''
          }`}
        >
          <div className="w-full mx-auto animate-fade-in max-w-[1600px]">
            {children}
          </div>
        </main>
      </div>

      {/* Mobile Bottom Nav (hidden on lg+) */}
      <MobileBottomNav />
    </div>
  );
};

export default Layout;
