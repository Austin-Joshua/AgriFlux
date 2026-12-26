import React from 'react';
import { Helmet } from 'react-helmet-async';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../context/ThemeContext';
import LandingNav from '../components/landing/LandingNav';
import LandingHero from '../components/landing/LandingHero';
import PlatformGallery from '../components/landing/PlatformGallery';
import LandingSections from '../components/landing/LandingSections';
import '../styles/landing.css';

const LANDING_TITLE = 'AgriFlux | Smart Farming Platform';

const LandingPage: React.FC = () => {
  const { t } = useTranslation();
  const { theme, toggleTheme } = useTheme();

  const description = t(
    'landing.heroSubtitle',
    'AgriFlux unites field mapping, satellite crop monitoring, disease diagnostics, weather intelligence, and farm operations in one role-aware platform for growers.'
  );

  return (
    <div className="af-landing">
      <Helmet>
        <title>{LANDING_TITLE}</title>
        <meta name="description" content={description} />
        <meta property="og:title" content={LANDING_TITLE} />
        <meta property="og:description" content={description} />
        <meta property="og:type" content="website" />
      </Helmet>

      <LandingNav theme={theme} onToggleTheme={toggleTheme} />

      <main>
        <LandingHero />
        <PlatformGallery />
        <LandingSections />
      </main>
    </div>
  );
};

export default LandingPage;
