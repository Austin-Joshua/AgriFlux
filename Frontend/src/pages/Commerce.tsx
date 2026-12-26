import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ShoppingBag, Tractor } from 'lucide-react';
import SEO from '../components/SEO';
import Marketplace from './Marketplace';
import EquipmentRental from './EquipmentRental';

export type CommerceTab = 'marketplace' | 'equipment-rental';

interface CommerceProps {
  initialTab?: CommerceTab;
}

const Commerce: React.FC<CommerceProps> = ({ initialTab = 'marketplace' }) => {
  const location = useLocation();
  const navigate = useNavigate();

  const activeTab: CommerceTab = location.pathname.includes('equipment-rental')
    ? 'equipment-rental'
    : initialTab;

  // Mount tabs lazily on first visit and keep them mounted via CSS hidden so switching
  // tabs never loses unsaved listing/enquiry/rental form state or triggers duplicate reloads.
  const [visited, setVisited] = useState<Record<CommerceTab, boolean>>({
    marketplace: activeTab === 'marketplace',
    'equipment-rental': activeTab === 'equipment-rental',
  });

  useEffect(() => {
    setVisited((prev) => (prev[activeTab] ? prev : { ...prev, [activeTab]: true }));
  }, [activeTab]);

  const switchTab = (tab: CommerceTab) => {
    const target = tab === 'equipment-rental' ? '/commerce/equipment-rental' : '/commerce/marketplace';
    if (location.pathname !== target) {
      navigate(target);
    }
  };

  return (
    <div className="af-dash space-y-4">
      <SEO
        title={
          activeTab === 'equipment-rental'
            ? 'Equipment Rental — Commerce | AgriFlux'
            : 'Marketplace — Commerce | AgriFlux'
        }
        description="Unified Farmer Commerce hub for agricultural marketplace listings and machinery rentals."
      />

      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div>
          <h1 className="page-header leading-tight">
            Commerce
          </h1>
          <p className="text-xs sm:text-sm text-[var(--af-text-secondary)] mt-0.5">
            Agricultural marketplace listings and farm equipment rentals in one workspace. Both
            workflows retain their separate backend records and ownership checks.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Commerce sections"
          className="inline-flex items-center gap-1 p-1 rounded-xl bg-[var(--af-secondary)] border border-[var(--af-border)] self-start md:self-auto"
        >
          <button
            type="button"
            role="tab"
            id="commerce-tab-marketplace"
            aria-selected={activeTab === 'marketplace'}
            onClick={() => switchTab('marketplace')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors ${
              activeTab === 'marketplace'
                ? 'bg-[var(--af-btn-primary-bg)] text-[var(--af-btn-primary-text)] shadow-sm'
                : 'text-[var(--af-text-secondary)] hover:text-[var(--af-text)]'
            }`}
          >
            <ShoppingBag size={14} />
            <span>Marketplace</span>
          </button>
          <button
            type="button"
            role="tab"
            id="commerce-tab-equipment"
            aria-selected={activeTab === 'equipment-rental'}
            onClick={() => switchTab('equipment-rental')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors ${
              activeTab === 'equipment-rental'
                ? 'bg-[var(--af-btn-primary-bg)] text-[var(--af-btn-primary-text)] shadow-sm'
                : 'text-[var(--af-text-secondary)] hover:text-[var(--af-text)]'
            }`}
          >
            <Tractor size={14} />
            <span>Equipment Rental</span>
          </button>
        </div>
      </div>

      {visited.marketplace && (
        <div
          role="tabpanel"
          aria-labelledby="commerce-tab-marketplace"
          className={activeTab === 'marketplace' ? 'block' : 'hidden'}
        >
          <Marketplace embedded />
        </div>
      )}

      {visited['equipment-rental'] && (
        <div
          role="tabpanel"
          aria-labelledby="commerce-tab-equipment"
          className={activeTab === 'equipment-rental' ? 'block' : 'hidden'}
        >
          <EquipmentRental embedded />
        </div>
      )}
    </div>
  );
};

export default Commerce;
