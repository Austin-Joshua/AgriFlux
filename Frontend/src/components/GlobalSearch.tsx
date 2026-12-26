import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  BookOpen,
  ChevronRight,
  Compass,
  Cpu,
  FileText,
  Globe,
  Loader2,
  MapPin,
  Search,
  Store,
  X,
} from 'lucide-react';
import {
  runGlobalSearch,
  SearchCategory,
  SearchResultItem,
} from '../services/globalSearch.service';

interface GlobalSearchProps {
  role: 'farmer' | 'agronomist' | 'admin';
  autoFocus?: boolean;
  onNavigate?: () => void;
  inputId?: string;
}

const CATEGORY_META: Record<SearchCategory, { label: string; icon: React.ElementType }> = {
  pages: { label: 'Pages & Tools', icon: Compass },
  farms: { label: 'Farms & Fields', icon: MapPin },
  devices: { label: 'IoT Devices', icon: Cpu },
  market: { label: 'Live Market', icon: Store },
  schemes: { label: 'Government Schemes', icon: Globe },
  knowledge: { label: 'Knowledge Centre', icon: BookOpen },
  reports: { label: 'Advisory Reports', icon: FileText },
};

const CATEGORY_ORDER: SearchCategory[] = [
  'pages',
  'farms',
  'devices',
  'market',
  'schemes',
  'knowledge',
  'reports',
];

const highlightMatch = (text: string, query: string): React.ReactNode => {
  const q = query.trim();
  if (!q) return text;
  const idx = text.toLowerCase().indexOf(q.toLowerCase());
  if (idx === -1) return text;
  return (
    <>
      {text.slice(0, idx)}
      <mark className="bg-[var(--af-sage-soft)] text-[var(--af-text)] rounded px-0.5 font-semibold">
        {text.slice(idx, idx + q.length)}
      </mark>
      {text.slice(idx + q.length)}
    </>
  );
};

const GlobalSearch: React.FC<GlobalSearchProps> = ({
  role,
  autoFocus = false,
  onNavigate,
  inputId = 'global-search-input',
}) => {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [failedSources, setFailedSources] = useState<string[]>([]);
  const [results, setResults] = useState<Record<SearchCategory, SearchResultItem[]>>({
    pages: [],
    farms: [],
    devices: [],
    market: [],
    schemes: [],
    knowledge: [],
    reports: [],
  });

  // Keyboard shortcut Ctrl+K / Cmd+K (desktop primary instance only)
  useEffect(() => {
    if (inputId !== 'global-search-input') return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
        setOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [inputId]);

  // Outside click dismissal
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, []);

  // Debounced cancellable global search
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const timer = window.setTimeout(
      () => {
        setLoading(query.trim().length >= 2);
        void runGlobalSearch(query, role, controller.signal)
          .then((res) => {
            if (controller.signal.aborted) return;
            setResults(res.results);
            setFailedSources(res.failedSources);
            setSelectedIndex(0);
          })
          .finally(() => {
            if (!controller.signal.aborted) setLoading(false);
          });
      },
      query.trim().length >= 2 ? 220 : 0
    );

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, role, open, i18n.language]);

  const flatItems = useMemo(
    () => CATEGORY_ORDER.flatMap((cat) => results[cat]),
    [results]
  );

  const selectItem = (item: SearchResultItem) => {
    navigate(item.route);
    setOpen(false);
    setQuery('');
    onNavigate?.();
  };

  return (
    <div ref={containerRef} className="relative w-full">
      <div
        className={`flex items-center gap-2.5 h-10 px-3.5 rounded-xl transition-all af-search ${
          open ? 'af-search-active' : ''
        }`}
      >
        {loading ? (
          <Loader2 size={16} className="animate-spin text-[var(--af-primary)] shrink-0" />
        ) : (
          <Search size={16} className="text-[var(--af-text-muted)] shrink-0" />
        )}
        <input
          ref={inputRef}
          id={inputId}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={`${inputId}-listbox`}
          aria-label="Global AgriFlux search"
          autoFocus={autoFocus}
          value={query}
          placeholder={t(
            'search.placeholder',
            'Search farms, fields, commodities, guides, reports, pages…'
          )}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              if (flatItems.length > 0) {
                setSelectedIndex((p) => (p + 1) % flatItems.length);
              }
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              if (flatItems.length > 0) {
                setSelectedIndex((p) => (p - 1 + flatItems.length) % flatItems.length);
              }
            } else if (e.key === 'Enter' && flatItems.length > 0) {
              e.preventDefault();
              selectItem(flatItems[selectedIndex] || flatItems[0]);
            } else if (e.key === 'Escape') {
              setOpen(false);
              inputRef.current?.blur();
            }
          }}
          className="bg-transparent text-[13px] text-[var(--af-text)] placeholder:text-[var(--af-text-muted)] focus:outline-none flex-1 min-w-0"
        />
        {query ? (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              inputRef.current?.focus();
            }}
            aria-label="Clear search"
            className="p-1 rounded-md text-[var(--af-text-muted)] hover:text-[var(--af-text)] hover:bg-[var(--af-card-interactive)] transition-colors shrink-0"
          >
            <X size={14} />
          </button>
        ) : (
          <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded border border-[var(--af-border-strong)] bg-[var(--af-card-elevated)] text-[10px] font-mono text-[var(--af-text-muted)] shrink-0">
            Ctrl K
          </kbd>
        )}
      </div>

      {open && (
        <div
          id={`${inputId}-listbox`}
          role="listbox"
          className="absolute top-full left-0 right-0 mt-2 rounded-2xl border border-[var(--af-border-strong)] bg-[var(--af-surface-popover)] shadow-2xl overflow-hidden z-[95] max-h-[26rem] overflow-y-auto af-scrollbar"
        >
          {flatItems.length === 0 && !loading ? (
            <div className="px-4 py-8 text-center space-y-1">
              <p className="text-sm font-semibold text-[var(--af-text)]">
                {query.trim()
                  ? t('search.noMatches', 'No matches for "{{query}}"', { query: query.trim() })
                  : t('search.startTyping', 'Start typing to search')}
              </p>
              <p className="text-xs text-[var(--af-text-muted)]">
                {t(
                  'search.hint',
                  'Try searching for a crop, mandi name, field, advisory guide, or page.'
                )}
              </p>
            </div>
          ) : (
            <div className="py-1.5 divide-y divide-[var(--af-border)]">
              {CATEGORY_ORDER.map((cat) => {
                const items = results[cat];
                if (items.length === 0) return null;
                const { label, icon: CatIcon } = CATEGORY_META[cat];
                return (
                  <div key={cat} className="py-1.5">
                    <p className="px-3.5 pb-1 text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--af-text-muted)] flex items-center gap-1.5">
                      <CatIcon size={12} style={{ color: 'var(--af-gold)' }} />
                      {t(`search.categories.${cat}`, label)}
                    </p>
                    {items.map((item) => {
                      const flatIdx = flatItems.findIndex((f) => f.id === item.id);
                      const active = flatIdx === selectedIndex;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          role="option"
                          aria-selected={active}
                          onMouseDown={(e) => e.preventDefault()}
                          onMouseEnter={() => setSelectedIndex(flatIdx)}
                          onClick={() => selectItem(item)}
                          className={`w-full px-3.5 py-2 flex items-center gap-3 text-left transition-colors ${
                            active
                              ? 'bg-[var(--af-card-interactive)]'
                              : 'hover:bg-[var(--af-card-botanical)]'
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <p className="text-[13px] font-semibold text-[var(--af-text)] truncate">
                              {highlightMatch(item.title, query)}
                            </p>
                            <p className="text-[11px] text-[var(--af-text-secondary)] truncate">
                              {highlightMatch(item.subtitle, query)}
                            </p>
                          </div>
                          {item.meta && (
                            <span className="text-[11px] font-mono font-medium text-[var(--af-primary)] shrink-0">
                              {item.meta}
                            </span>
                          )}
                          <ChevronRight size={14} className="text-[var(--af-text-muted)] shrink-0" />
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          )}

          {failedSources.length > 0 && (
            <div className="px-3.5 py-2 bg-[var(--af-gold-soft)] text-[10px] text-[var(--af-text-secondary)] border-t border-[var(--af-border)]">
              {t(
                'search.sourcesUnavailable',
                'Some live sources were temporarily unavailable: {{sources}}.',
                { sources: failedSources.join(', ') }
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default GlobalSearch;
