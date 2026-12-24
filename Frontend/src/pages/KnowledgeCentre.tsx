import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { BookOpen, ExternalLink, Search } from 'lucide-react';
import { API_URL } from '../config';
import SEO from '../components/SEO';

interface GuideItem {
  id: string;
  title: string;
  source: string;
  url: string;
  content: string;
  tags?: string[];
}

const KnowledgeCentre: React.FC = () => {
  const [query, setQuery] = useState('');
  const [guides, setGuides] = useState<GuideItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadGuides = useCallback(async (q = '') => {
    setLoading(true);
    setError(null);
    try {
      const qs = q.trim() ? `?q=${encodeURIComponent(q.trim())}` : '';
      const res = await axios.get(`${API_URL}/knowledge${qs}`, { timeout: 8000 });
      setGuides(Array.isArray(res.data?.data) ? res.data.data : []);
    } catch {
      setError('Could not load agricultural guides.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadGuides('');
  }, [loadGuides]);

  return (
    <div className="space-y-6">
      <SEO
        title="Knowledge Centre — AgriFlux"
        description="Searchable verified agricultural guides from TNAU, FAO, and ICAR."
      />

      <div>
        <h1 className="text-2xl font-black text-gray-900 dark:text-white tracking-tight flex items-center gap-2">
          <BookOpen className="text-primary-600" size={24} /> Agricultural Knowledge Centre
        </h1>
        <p className="text-sm text-gray-500">
          Verified reference guides from TNAU, FAO, ICAR, and government agricultural portals.
        </p>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void loadGuides(query);
        }}
        className="flex gap-2"
      >
        <div className="flex-1 flex items-center gap-2 px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800">
          <Search size={15} className="text-gray-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search rice blast, irrigation, soil pH, nutrients, market prices…"
            className="w-full bg-transparent text-xs outline-none"
          />
        </div>
        <button type="submit" className="btn-primary px-4 py-2 rounded-xl text-xs font-black">
          Search
        </button>
      </form>

      {error && <div className="p-3 rounded-xl bg-red-50 text-xs text-red-700">{error}</div>}

      {loading ? (
        <div className="card py-10 text-center text-xs text-gray-400">Loading guides…</div>
      ) : guides.length === 0 ? (
        <div className="card py-10 text-center text-xs text-gray-400">
          No matching guides found. Try another keyword.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {guides.map((g) => (
            <div key={g.id} className="card space-y-2 text-xs">
              <div className="flex items-start justify-between gap-2">
                <h2 className="font-bold text-sm text-gray-900 dark:text-white">{g.title}</h2>
              </div>
              <p className="text-[11px] font-semibold text-primary-600">{g.source}</p>
              <p className="text-gray-600 dark:text-gray-300 leading-relaxed">{g.content}</p>
              <a
                href={g.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[11px] font-bold text-primary-600 hover:underline pt-1"
              >
                Open Official Source <ExternalLink size={11} />
              </a>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default KnowledgeCentre;
