import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { Wheat, MapPin, Sparkles, ArrowRight, LogOut, AlertCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../context/AuthContext';
import { toast } from 'react-toastify';
import logo from '../assets/logo-icon.png';
import SEO from '../components/SEO';

const Onboarding: React.FC = () => {
  const { user, completeOnboarding, logout, isLoading } = useAuth();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [farmName, setFarmName] = useState('');
  const [location, setLocation] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!farmName.trim() || !location.trim()) {
      const msg = t('onboarding.requiredFields', 'Please provide both farm name and location.');
      setError(msg);
      toast.warning(msg);
      return;
    }

    try {
      await completeOnboarding(farmName, location);
      toast.success(
        t('onboarding.profileSaved', 'Farm profile saved! Welcome, {{name}}.', {
          name: user?.name || '',
        })
      );
      navigate('/dashboard');
    } catch (err) {
      const msg =
        axios.isAxiosError(err) && err.response?.data?.message
          ? err.response.data.message
          : err instanceof Error
            ? err.message
            : t('onboarding.saveFailed', 'Failed to save profile. Please try again.');
      setError(msg);
      toast.error(msg);
    }
  };

  const handleLogout = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      logout();
    } catch (err) {
      console.warn('Logout fallback:', err);
    }
    toast.info(t('auth.signedOutSuccess', 'Signed out successfully.'));
    navigate('/login', { replace: true });
  };

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900 flex items-center justify-center p-6">
      <SEO title={t('onboarding.completeSetup', 'Complete Setup')} />

      <div className="max-w-md w-full">
        {/* Header */}
        <div className="text-center mb-10">
          <div className="w-20 h-20 rounded-3xl overflow-hidden shadow-2xl mx-auto mb-6 flex-shrink-0 animate-pulse-slow">
            <img src={logo} alt="AgriFlux Logo" className="w-full h-full object-cover" />
          </div>
          <h1 className="text-3xl font-black text-gray-900 dark:text-white font-display leading-tight">
            {t('onboarding.title', 'Almost there')}, <span className="text-gradient">{user?.name?.split(' ')[0]}</span>!
          </h1>
          <p className="text-gray-500 dark:text-gray-400 mt-2 text-sm leading-relaxed">
            {t('onboarding.subtitle', 'To personalize your AI insights, we just need a few more details about your farm.')}
          </p>
        </div>

        {/* Form Card */}
        <div className="bg-white dark:bg-gray-800 rounded-[2.5rem] shadow-2xl p-8 border border-gray-100 dark:border-white/5 relative overflow-hidden group">
          <div className="absolute top-0 right-0 p-8 opacity-5 group-hover:scale-110 transition-transform duration-700 pointer-events-none">
            <Sparkles size={120} className="text-primary-500" />
          </div>

          <form onSubmit={handleSubmit} className="space-y-6 relative z-10 text-left">
            {error && (
              <div
                role="alert"
                className="p-3 rounded-xl bg-red-50 dark:bg-red-950/35 border border-red-200 dark:border-red-800/60 flex items-center gap-2 text-red-700 dark:text-red-300 text-xs font-medium"
              >
                <AlertCircle size={15} className="shrink-0" />
                <span>{error}</span>
              </div>
            )}
            <div className="space-y-2">
              <label htmlFor="onboarding-farm-name" className="text-[10px] uppercase tracking-[0.2em] font-black text-gray-600 dark:text-gray-400 ml-1">
                {t('onboarding.farmName', 'Farm Name')}
              </label>
              <div className="relative group/input">
                <Wheat
                  size={18}
                  className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-500 group-focus-within/input:text-primary-500 transition-colors"
                />
                <input
                  id="onboarding-farm-name"
                  type="text"
                  value={farmName}
                  onChange={(e) => setFarmName(e.target.value)}
                  placeholder={t('onboarding.farmNamePlaceholder', 'e.g. Green Valley Farm')}
                  className="w-full pl-12 pr-4 py-4 bg-gray-50 dark:bg-gray-900/50 border border-gray-200 dark:border-white/5 rounded-2xl focus:ring-2 focus:ring-primary-500 outline-none transition-all dark:text-white font-medium"
                  required
                />
              </div>
            </div>

            <div className="space-y-2">
              <label htmlFor="onboarding-farm-location" className="text-[10px] uppercase tracking-[0.2em] font-black text-gray-600 dark:text-gray-400 ml-1">
                {t('onboarding.farmLocation', 'Location')}
              </label>
              <div className="relative group/input">
                <MapPin
                  size={18}
                  className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-500 group-focus-within/input:text-primary-500 transition-colors"
                />
                <input
                  id="onboarding-farm-location"
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder={t('onboarding.locationPlaceholder', 'e.g. Ludhiana, Punjab')}
                  className="w-full pl-12 pr-4 py-4 bg-gray-50 dark:bg-gray-900/50 border border-gray-200 dark:border-white/5 rounded-2xl focus:ring-2 focus:ring-primary-500 outline-none transition-all dark:text-white font-medium"
                  required
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="w-full py-4 bg-gradient-to-r from-primary-600 to-green-500 text-white rounded-2xl font-black uppercase tracking-widest text-sm shadow-xl shadow-primary-500/20 hover:scale-[1.02] active:scale-95 transition-all flex items-center justify-center gap-3 group/btn"
            >
              {isLoading ? (
                <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
              ) : (
                <>
                  {t('onboarding.completeSetup', 'Complete Setup')}
                  <ArrowRight
                    size={18}
                    className="group-hover/btn:translate-x-1 transition-transform"
                  />
                </>
              )}
            </button>
          </form>
        </div>

        {/* Footer */}
        <div className="mt-8 flex justify-center">
          <button
            type="button"
            id="onboarding-logout-btn"
            onClick={handleLogout}
            className="flex items-center gap-2 text-xs font-bold text-gray-600 dark:text-gray-300 hover:text-red-700 dark:hover:text-red-300 transition-colors uppercase tracking-widest cursor-pointer"
          >
            <LogOut size={14} />
            {t('onboarding.cancel', 'Cancel & Sign Out')}
          </button>
        </div>

        <p className="mt-12 text-center text-[10px] text-gray-600 dark:text-gray-400 font-bold uppercase tracking-widest">
          {t('common.securedBy', 'Secured by AgriFlux AI Intelligence')}
        </p>
      </div>
    </div>
  );
};

export default Onboarding;
