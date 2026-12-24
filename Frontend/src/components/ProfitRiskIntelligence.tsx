import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { Link } from 'react-router-dom';
import { AlertCircle, Calculator, Wallet } from 'lucide-react';
import { API_URL } from '../config';

interface FinanceSummary {
  totalExpenses: number;
  actualRevenue: number;
  estimatedRevenue: number;
  netRecordedMargin: number;
  lowStockCount: number;
  currency: string;
}

const ProfitRiskIntelligence: React.FC = () => {
  const [summary, setSummary] = useState<FinanceSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const token = localStorage.getItem('agriflux-token');
        if (!token) {
          if (active) setLoading(false);
          return;
        }
        const res = await axios.get(`${API_URL}/finance/summary`, {
          headers: { Authorization: `Bearer ${token}` },
          timeout: 8000,
        });
        if (active && res.data?.data?.summary) {
          setSummary(res.data.data.summary);
        }
      } catch {
        if (active) setError('Could not load persisted financial records.');
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, []);

  const hasData =
    summary !== null &&
    (summary.totalExpenses > 0 || summary.actualRevenue > 0 || summary.estimatedRevenue > 0);

  return (
    <div className="card h-full flex flex-col">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h3 className="section-header">Profit & Risk Intelligence</h3>
          <p className="text-gray-400 dark:text-gray-500 text-xs mt-0.5">
            Grounded strictly in persisted farm finance records
          </p>
        </div>
        <Calculator size={20} className="text-primary-500" />
      </div>

      {loading ? (
        <div className="flex-1 flex items-center justify-center text-xs text-gray-400 py-8">
          Loading financial summary…
        </div>
      ) : error ? (
        <div className="flex-1 flex items-center justify-center text-xs text-red-600 py-8 gap-2">
          <AlertCircle size={14} /> {error}
        </div>
      ) : !hasData || !summary ? (
        <div className="flex-1 flex flex-col items-center justify-center text-center py-8 space-y-2">
          <Wallet size={28} className="text-gray-300" />
          <p className="text-sm font-bold text-gray-700 dark:text-gray-200">
            No financial records yet
          </p>
          <p className="text-xs text-gray-500 max-w-xs">
            We do not show simulated profit margins or random risk scores. Record expenses or
            harvest revenue in Finance to see real figures.
          </p>
          <Link
            to="/finance"
            className="text-xs font-bold text-primary-600 hover:underline pt-1"
          >
            Open Finance →
          </Link>
        </div>
      ) : (
        <div className="space-y-4 flex-1 text-xs">
          <div className="bg-gray-50 dark:bg-gray-900/40 rounded-2xl p-5 border border-gray-100 dark:border-gray-800 space-y-3">
            <div className="flex justify-between text-sm">
              <span className="text-gray-500">Actual Revenue</span>
              <span className="font-bold text-gray-800 dark:text-gray-100">
                ₹{summary.actualRevenue.toLocaleString('en-IN')}
              </span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-gray-500">Recorded Expenses</span>
              <span className="font-bold text-red-500">
                - ₹{summary.totalExpenses.toLocaleString('en-IN')}
              </span>
            </div>
            <div className="h-px bg-gray-200 dark:bg-gray-700" />
            <div className="flex justify-between items-center">
              <span className="text-sm font-black uppercase tracking-tight">
                Net Recorded Margin
              </span>
              <span className="text-xl font-black text-primary-600">
                ₹{summary.netRecordedMargin.toLocaleString('en-IN')}
              </span>
            </div>
            {summary.estimatedRevenue > 0 && (
              <div className="flex justify-between text-[11px] text-amber-700 bg-amber-50 dark:bg-amber-900/20 px-3 py-1.5 rounded-lg">
                <span>Estimated Revenue (excluded from net margin)</span>
                <span className="font-bold">
                  ₹{summary.estimatedRevenue.toLocaleString('en-IN')}
                </span>
              </div>
            )}
          </div>
          <p className="text-[11px] text-gray-500">
            Weather/market risk scores are omitted until sufficient verified weather &amp; market
            observations exist for your farm.
          </p>
        </div>
      )}
    </div>
  );
};

export default ProfitRiskIntelligence;
