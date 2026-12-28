import React, { Suspense, lazy, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, Outlet, useLocation } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';
import { ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';

import { ThemeProvider, useTheme } from './context/ThemeContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { isOwnerAdminUser } from './config';
import Layout from './components/Layout';
import LandingNav from './components/landing/LandingNav';
import ProtectedRoute from './components/ProtectedRoute';
import PageLoader from './components/PageLoader';
import ErrorBoundary from './components/ErrorBoundary';
import ScrollToTop from './components/ScrollToTop';
import './styles/landing.css';

// Layouts
import AuthLayout from './layouts/AuthLayout';

// Pages — eagerly loaded (auth screens must be instant)
import Login from './pages/Login';
import Register from './pages/Register';
import ForgotPassword from './pages/ForgotPassword';
import Onboarding from './pages/Onboarding';
import LandingPage from './pages/LandingPage';

// Pages — lazy loaded (code-splitting for performance)
const Dashboard = lazy(() => import('./pages/Dashboard'));
const FarmManagement = lazy(() => import('./pages/FarmManagement'));
const PredictiveIntelligence = lazy(() => import('./pages/PredictiveIntelligence'));
const DiseaseDiagnosis = lazy(() => import('./pages/DiseaseDiagnosis'));
const Reports = lazy(() => import('./pages/Reports'));
const FarmOperations = lazy(() => import('./pages/FarmOperations'));
const Finance = lazy(() => import('./pages/Finance'));
const KnowledgeCentre = lazy(() => import('./pages/KnowledgeCentre'));
const YieldPrediction = lazy(() => import('./pages/YieldPrediction'));
const IrrigationIntelligence = lazy(() => import('./pages/IrrigationIntelligence'));
const SoilAdvisor = lazy(() => import('./pages/SoilAdvisor'));
const CropHealthMonitoring = lazy(() => import('./pages/CropHealthMonitoring'));
const ClimateRisk = lazy(() => import('./pages/ClimateRisk'));
const ClimateSimulator = lazy(() => import('./pages/ClimateSimulator'));
const SustainabilityScore = lazy(() => import('./pages/SustainabilityScore'));
const Settings = lazy(() => import('./pages/Settings'));
const About = lazy(() => import('./pages/About'));
const GovernmentSubsidies = lazy(() => import('./pages/GovernmentSubsidies'));
const LiveMarket = lazy(() => import('./pages/LiveMarket'));
const EquipmentRental = lazy(() => import('./pages/EquipmentRental'));
const AgronomistDashboard = lazy(() => import('./pages/AgronomistDashboard'));
const AdminDashboard = lazy(() => import('./pages/AdminDashboard'));
const BookConsultation = lazy(() => import('./pages/BookConsultation'));
const Schedules = lazy(() => import('./pages/Schedules'));
const NotFoundPage = lazy(() => import('./pages/NotFoundPage'));

// Idle-time chunk prefetcher is managed inside RoutePrefetcher so initial mobile TBT stays low.

const RoutePrefetcher: React.FC = () => {
  const { isAuthenticated } = useAuth();
  useEffect(() => {
    if (!isAuthenticated) return;
    // Defer sibling chunk prefetching past initial load/TBT window so mobile LCP and interactivity stay crisp.
    let cancelled = false;
    const loaders = [
      () => import('./pages/Dashboard'),
      () => import('./pages/FarmManagement'),
      () => import('./pages/FarmOperations'),
      () => import('./pages/Finance'),
      () => import('./pages/IrrigationIntelligence'),
      () => import('./pages/SoilAdvisor'),
      () => import('./pages/CropHealthMonitoring'),
      () => import('./pages/DiseaseDiagnosis'),
      () => import('./pages/LiveMarket'),
      () => import('./pages/PredictiveIntelligence'),
      () => import('./pages/Reports'),
      () => import('./pages/KnowledgeCentre'),
      () => import('./pages/GovernmentSubsidies'),
      () => import('./pages/EquipmentRental'),
      () => import('./pages/BookConsultation'),
      () => import('./pages/Schedules'),
      () => import('./pages/Settings'),
      () => import('./pages/AgronomistDashboard'),
      () => import('./pages/AdminDashboard'),
    ];
    let idx = 0;
    let stepTimer: number | undefined;
    const loadNext = () => {
      if (cancelled || idx >= loaders.length) return;
      void loaders[idx++]().catch(() => {});
      stepTimer = window.setTimeout(loadNext, 250);
    };
    const startTimer = window.setTimeout(() => {
      const w = window as Window & {
        requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      };
      if (typeof w.requestIdleCallback === 'function') {
        w.requestIdleCallback(loadNext, { timeout: 2000 });
      } else {
        loadNext();
      }
    }, 5500);
    return () => {
      cancelled = true;
      window.clearTimeout(startTimer);
      if (stepTimer) window.clearTimeout(stepTimer);
    };
  }, [isAuthenticated]);
  return null;
};

const PublicOrProtectedAbout: React.FC = () => {
  const { isAuthenticated, isLoading } = useAuth();
  const { theme, toggleTheme } = useTheme();

  if (isLoading) return <PageLoader />;
  if (isAuthenticated) {
    return (
      <ProtectedRoute>
        <Layout>
          <RoutePrefetcher />
          <Suspense fallback={<div className="min-h-[120px]" aria-busy="true" />}>
            <About />
          </Suspense>
        </Layout>
      </ProtectedRoute>
    );
  }
  return (
    <div className="af-landing min-h-screen">
      <LandingNav theme={theme} onToggleTheme={toggleTheme} />
      <main className="af-shell max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12" style={{ background: 'transparent' }}>
        <Suspense fallback={<PageLoader />}>
          <About />
        </Suspense>
      </main>
    </div>
  );
};

// Helper: Wrap protected lazy routes (minimal fallback so prefetched switches show no flash)
const P = () => (
  <ProtectedRoute>
    <Layout>
      <RoutePrefetcher />
      <Suspense fallback={<div className="min-h-[120px]" aria-busy="true" />}>
        <Outlet />
      </Suspense>
    </Layout>
  </ProtectedRoute>
);

// Helper: Root home route redirect based on user role
/** Redirects legacy URLs while preserving query parameters (e.g. ?fieldId=...). */
const RedirectPreserveSearch: React.FC<{ to: string }> = ({ to }) => {
  const { search } = useLocation();
  if (!search) return <Navigate to={to} replace />;
  const hasQuery = to.includes('?');
  return <Navigate to={`${to}${hasQuery ? `&${search.slice(1)}` : search}`} replace />;
};

const HomeRedirect: React.FC = () => {
  const { isAuthenticated, user, isLoading } = useAuth();

  if (isLoading) {
    return <PageLoader />;
  }

  if (!isAuthenticated || !user) {
    return <Navigate to="/login" replace />;
  }

  if (isOwnerAdminUser(user)) {
    return <Navigate to="/admin" replace />;
  }
  if (user.role === 'agronomist') {
    return <Navigate to="/agronomist" replace />;
  }
  return <Navigate to="/dashboard" replace />;
};

const App: React.FC = () => {
  return (
    <HelmetProvider>
      <ThemeProvider>
        <AuthProvider>
          <ErrorBoundary>
            <BrowserRouter>
              <ScrollToTop />
              <Routes>
                {/* Authentication */}
                <Route element={<AuthLayout />}>
                  <Route path="/login" element={<Login />} />
                  <Route path="/register" element={<Register />} />
                  <Route path="/forgot-password" element={<ForgotPassword />} />
                </Route>
                <Route
                  path="/onboarding"
                  element={
                    <ProtectedRoute>
                      <Onboarding />
                    </ProtectedRoute>
                  }
                />

                {/* Public/Shared About page (matches robots.txt, sitemap.xml, llms.txt) */}
                <Route path="/about" element={<PublicOrProtectedAbout />} />

                {/* Protected lazy routes */}
                <Route element={<P />}>
                  {/* Common Shared Routes */}
                  <Route path="/settings" element={<Settings />} />

                  {/* Distinct Farmer Features */}
                  <Route
                    path="/dashboard"
                    element={
                      <ProtectedRoute allowedRoles={['farmer', 'admin']}>
                        <Dashboard />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/farms"
                    element={
                      <ProtectedRoute allowedRoles={['farmer', 'admin']}>
                        <FarmManagement />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/intelligence"
                    element={
                      <ProtectedRoute allowedRoles={['farmer', 'admin']}>
                        <PredictiveIntelligence />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/disease-diagnosis"
                    element={
                      <ProtectedRoute allowedRoles={['farmer', 'admin']}>
                        <DiseaseDiagnosis />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/reports"
                    element={
                      <ProtectedRoute allowedRoles={['farmer', 'admin']}>
                        <Reports />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/operations"
                    element={
                      <ProtectedRoute allowedRoles={['farmer', 'admin']}>
                        <FarmOperations />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/finance"
                    element={
                      <ProtectedRoute allowedRoles={['farmer', 'admin']}>
                        <Finance />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/knowledge"
                    element={
                      <ProtectedRoute allowedRoles={['farmer', 'admin', 'agronomist']}>
                        <KnowledgeCentre />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/crop-health"
                    element={
                      <ProtectedRoute allowedRoles={['farmer', 'admin']}>
                        <CropHealthMonitoring />
                      </ProtectedRoute>
                    }
                  />
                  {/* Alias redirect (Phase 05.3) */}
                  <Route
                    path="/crop-health-monitoring"
                    element={<RedirectPreserveSearch to="/crop-health" />}
                  />
                  <Route
                    path="/schedules"
                    element={
                      <ProtectedRoute allowedRoles={['farmer', 'agronomist', 'admin']}>
                        <Schedules />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/soil"
                    element={
                      <ProtectedRoute allowedRoles={['farmer', 'admin']}>
                        <SoilAdvisor />
                      </ProtectedRoute>
                    }
                  />
                  {/* Alias redirects (Phase 05.3) */}
                  <Route path="/soil-advisor" element={<RedirectPreserveSearch to="/soil" />} />
                  <Route
                    path="/soil-intelligence"
                    element={<RedirectPreserveSearch to="/soil" />}
                  />
                  {/* Consolidated Crop Switching → Predictive Intelligence tab (Phase 05.3) */}
                  <Route
                    path="/crop-switching"
                    element={<RedirectPreserveSearch to="/intelligence?tab=crop-switching" />}
                  />
                  <Route
                    path="/crop-resilience"
                    element={<RedirectPreserveSearch to="/intelligence?tab=crop-switching" />}
                  />
                  <Route
                    path="/irrigation"
                    element={
                      <ProtectedRoute allowedRoles={['farmer', 'admin']}>
                        <IrrigationIntelligence />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/irrigation-intelligence"
                    element={<RedirectPreserveSearch to="/irrigation" />}
                  />
                  {/* Consolidated Land Intelligence → Farms (real boundary editor lives in /farms) */}
                  <Route
                    path="/land-intelligence"
                    element={<RedirectPreserveSearch to="/farms" />}
                  />
                  {/* Equipment Rental preserved separately — NOT redirected to Live Market */}
                  <Route
                    path="/equipment-rental"
                    element={
                      <ProtectedRoute allowedRoles={['farmer', 'admin']}>
                        <EquipmentRental />
                      </ProtectedRoute>
                    }
                  />
                  {/* Legacy Commerce/Marketplace farmer routes redirected cleanly (backend APIs preserved) */}
                  <Route path="/commerce" element={<Navigate to="/live-market" replace />} />
                  <Route
                    path="/commerce/marketplace"
                    element={<Navigate to="/live-market" replace />}
                  />
                  <Route
                    path="/commerce/equipment-rental"
                    element={<RedirectPreserveSearch to="/equipment-rental" />}
                  />
                  <Route path="/marketplace" element={<Navigate to="/live-market" replace />} />
                  <Route
                    path="/subsidies"
                    element={
                      <ProtectedRoute allowedRoles={['farmer', 'admin']}>
                        <GovernmentSubsidies />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/government-subsidies"
                    element={<RedirectPreserveSearch to="/subsidies" />}
                  />
                  {/* Canonical Unified Live Market (Phase 05.4) */}
                  <Route
                    path="/live-market"
                    element={
                      <ProtectedRoute allowedRoles={['farmer', 'admin']}>
                        <LiveMarket />
                      </ProtectedRoute>
                    }
                  />
                  <Route path="/market" element={<RedirectPreserveSearch to="/live-market" />} />
                  <Route
                    path="/market-analysis"
                    element={<RedirectPreserveSearch to="/live-market" />}
                  />
                  {/* Investors Hub removed from Farmer role (component preserved on disk) */}
                  <Route path="/investors" element={<Navigate to="/dashboard" replace />} />
                  <Route path="/investors-hub" element={<Navigate to="/dashboard" replace />} />
                  <Route
                    path="/book-consultation"
                    element={
                      <ProtectedRoute allowedRoles={['farmer', 'admin']}>
                        <BookConsultation />
                      </ProtectedRoute>
                    }
                  />

                  {/* Distinct Agronomist Features */}
                  <Route
                    path="/agronomist"
                    element={
                      <ProtectedRoute allowedRoles={['agronomist', 'admin']}>
                        <AgronomistDashboard />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/yield"
                    element={
                      <ProtectedRoute allowedRoles={['agronomist', 'admin']}>
                        <YieldPrediction />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/yield-prediction"
                    element={
                      <ProtectedRoute allowedRoles={['agronomist', 'admin']}>
                        <YieldPrediction />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/climate"
                    element={
                      <ProtectedRoute allowedRoles={['agronomist', 'admin']}>
                        <ClimateRisk />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/climate-risk"
                    element={
                      <ProtectedRoute allowedRoles={['agronomist', 'admin']}>
                        <ClimateRisk />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/simulator"
                    element={
                      <ProtectedRoute allowedRoles={['agronomist', 'admin']}>
                        <ClimateSimulator />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/climate-simulator"
                    element={
                      <ProtectedRoute allowedRoles={['agronomist', 'admin']}>
                        <ClimateSimulator />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/sustainability"
                    element={
                      <ProtectedRoute allowedRoles={['agronomist', 'admin']}>
                        <SustainabilityScore />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/sustainability-score"
                    element={
                      <ProtectedRoute allowedRoles={['agronomist', 'admin']}>
                        <SustainabilityScore />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/sustainability-index"
                    element={
                      <ProtectedRoute allowedRoles={['agronomist', 'admin']}>
                        <SustainabilityScore />
                      </ProtectedRoute>
                    }
                  />

                  {/* Distinct Admin Features */}
                  <Route
                    path="/admin"
                    element={
                      <ProtectedRoute allowedRoles={['admin']}>
                        <AdminDashboard />
                      </ProtectedRoute>
                    }
                  />
                </Route>

                {/* Base Landing Page & Redirects */}
                <Route path="/" element={<LandingPage />} />
                <Route path="/home" element={<LandingPage />} />
                <Route path="/app" element={<HomeRedirect />} />
                <Route
                  path="/404"
                  element={
                    <Suspense fallback={<PageLoader />}>
                      <NotFoundPage />
                    </Suspense>
                  }
                />
                <Route path="*" element={<Navigate to="/404" replace />} />
              </Routes>
            </BrowserRouter>
          </ErrorBoundary>
          <ThemedToastContainer />
        </AuthProvider>
      </ThemeProvider>
    </HelmetProvider>
  );
};

const ThemedToastContainer: React.FC = () => {
  const { theme } = useTheme();
  return (
    <ToastContainer
      position="top-center"
      autoClose={2600}
      hideProgressBar
      icon={false}
      closeButton={false}
      newestOnTop
      closeOnClick
      rtl={false}
      pauseOnFocusLoss={false}
      draggable={false}
      pauseOnHover
      theme={theme === 'dark' ? 'dark' : 'light'}
      limit={2}
      className="af-toast-container"
      toastClassName="af-toast"
    />
  );
};

export default App;
