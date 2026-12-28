import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import axios from 'axios';
import {
  ArrowLeft,
  Bookmark,
  BookOpen,
  Droplets,
  ExternalLink,
  FlaskConical,
  Leaf,
  Microscope,
  Search,
  Sparkles,
  Store,
  X,
} from 'lucide-react';
import { API_URL } from '../config';
import SEO from '../components/SEO';

interface GuideItem {
  id: string;
  title: string;
  source: string;
  url: string;
  content: string;
  tags?: string[];
  publishedAt?: string;
}

const BOOKMARK_KEY = 'agriflux_saved_guides';

function getGuideVisual(guide: GuideItem): {
  icon: React.ElementType;
  bg: string;
  label: string;
  image?: string;
  alt?: string;
} {
  const hay = `${guide.title} ${(guide.tags || []).join(' ')}`.toLowerCase();
  // Disease / IPM guides retain honest botanical icon fallback (no unrelated imagery)
  if (/disease|blast|blight|pest|fungal|virus|pathogen|ipm/.test(hay)) {
    return {
      icon: Microscope,
      bg: 'linear-gradient(135deg, rgba(197,138,98,0.28) 0%, rgba(232,222,203,0.58) 100%)',
      label: guide.tags?.[0] || 'Crop Health',
    };
  }
  if (/soil|npk|ph|nutrient|fertilizer|compost/.test(hay)) {
    return {
      icon: FlaskConical,
      bg: 'linear-gradient(135deg, rgba(111,166,154,0.28) 0%, rgba(233,239,228,0.65) 100%)',
      label: guide.tags?.[0] || 'Soil Science',
      image: '/images/knowledge/soil_health.webp',
      alt: `${guide.title} — fertile soil and young rice sprouts`,
    };
  }
  if (/water|irrigat|drip|moisture|evapotranspir|et0|fao/.test(hay)) {
    return {
      icon: Droplets,
      bg: 'linear-gradient(135deg, rgba(111,166,154,0.34) 0%, rgba(184,208,165,0.45) 100%)',
      label: guide.tags?.[0] || 'Water Management',
      image: '/images/knowledge/irrigation_water.webp',
      alt: `${guide.title} — rice paddy irrigation channels`,
    };
  }
  if (/satellite|sentinel|ndvi|heat|drought|stress|climate/.test(hay)) {
    return {
      icon: Leaf,
      bg: 'linear-gradient(135deg, rgba(71,122,70,0.22) 0%, rgba(184,208,165,0.46) 100%)',
      label: guide.tags?.[0] || 'Climate & Satellite',
      image: '/images/knowledge/climate_satellite.webp',
      alt: `${guide.title} — aerial view of agricultural fields`,
    };
  }
  if (/market|price|mandi|enam|agmarknet|yield|apy|statistics/.test(hay)) {
    return {
      icon: Store,
      bg: 'linear-gradient(135deg, rgba(139,175,99,0.28) 0%, rgba(232,222,203,0.55) 100%)',
      label: guide.tags?.[0] || 'Markets & Statistics',
      image: '/images/knowledge/market_statistics.webp',
      alt: `${guide.title} — harvested grain sacks for market`,
    };
  }
  return {
    icon: Leaf,
    bg: 'linear-gradient(135deg, rgba(71,122,70,0.22) 0%, rgba(184,208,165,0.46) 100%)',
    label: guide.tags?.[0] || 'Agronomy',
  };
}

const KnowledgeCentre: React.FC = () => {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const initialQuery = searchParams.get('q') || '';

  const [query, setQuery] = useState(initialQuery);
  const [activeTopic, setActiveTopic] = useState<string>('All');
  const [guides, setGuides] = useState<GuideItem[]>([]);
  const [readerGuide, setReaderGuide] = useState<GuideItem | null>(null);
  const [savedIds, setSavedIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(BOOKMARK_KEY);
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });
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
    void loadGuides(initialQuery);
  }, [loadGuides, initialQuery]);

  // Escape closes reader
  useEffect(() => {
    if (!readerGuide) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setReaderGuide(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [readerGuide]);

  const toggleBookmark = (id: string) => {
    setSavedIds((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      try {
        localStorage.setItem(BOOKMARK_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
      return next;
    });
  };

  const topics = useMemo(() => {
    const set = new Set<string>();
    guides.forEach((g) => {
      (g.tags || []).forEach((tag) => {
        if (tag.trim()) set.add(tag.trim());
      });
    });
    const base = ['All', ...Array.from(set).slice(0, 8)];
    if (savedIds.length > 0) base.push('Saved');
    return base;
  }, [guides, savedIds.length]);

  const visibleGuides = useMemo(() => {
    if (activeTopic === 'All') return guides;
    if (activeTopic === 'Saved') return guides.filter((g) => savedIds.includes(g.id));
    return guides.filter((g) => (g.tags || []).some((t) => t.trim() === activeTopic));
  }, [guides, activeTopic, savedIds]);

  const featuredGuide =
    activeTopic === 'All' && !query.trim() && visibleGuides.length > 0
      ? visibleGuides[0]
      : null;

  const gridGuides = featuredGuide ? visibleGuides.slice(1) : visibleGuides;

  const relatedGuides = useMemo(() => {
    if (!readerGuide) return [];
    const tags = new Set((readerGuide.tags || []).map((t) => t.toLowerCase()));
    return guides
      .filter((g) => g.id !== readerGuide.id)
      .filter(
        (g) =>
          g.source === readerGuide.source ||
          (g.tags || []).some((t) => tags.has(t.toLowerCase()))
      )
      .slice(0, 3);
  }, [readerGuide, guides]);

  const handleClearSearch = () => {
    setQuery('');
    setActiveTopic('All');
    void loadGuides('');
  };

  // Dedicated Editorial Reader View
  if (readerGuide) {
    const visual = getGuideVisual(readerGuide);
    const VisIcon = visual.icon;
    const isSaved = savedIds.includes(readerGuide.id);

    return (
      <div className="af-dash space-y-5 max-w-4xl mx-auto">
        <SEO
          title={`${readerGuide.title} — Knowledge Centre`}
          description={readerGuide.content.slice(0, 150)}
        />

        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setReaderGuide(null)}
            className="af-btn-ghost h-9 px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <ArrowLeft size={15} /> {t('knowledgePage.backToLibrary', 'Back to Knowledge Centre')}
          </button>
          <button
            type="button"
            onClick={() => toggleBookmark(readerGuide.id)}
            aria-pressed={isSaved}
            className={`h-9 px-3.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
              isSaved
                ? 'bg-[var(--af-gold-soft)] border-[var(--af-gold)] text-[var(--af-gold)]'
                : 'bg-[var(--af-card-botanical)] border-[var(--af-border-strong)] text-[var(--af-text)]'
            }`}
          >
            <Bookmark size={14} fill={isSaved ? 'currentColor' : 'none'} />
            {isSaved ? t('knowledgePage.saved', 'Saved') : t('knowledgePage.saveArticle', 'Save Article')}
          </button>
        </div>

        <article className="af-panel-editorial overflow-hidden">
          <div className="p-6 sm:p-8 flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[var(--af-border)]" style={{ background: visual.bg }}>
            <div className="space-y-2.5 max-w-2xl">
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                <span className="px-2.5 py-0.5 rounded-md bg-[var(--af-surface-popover)]/85 text-[var(--af-text)] uppercase tracking-wider">
                  {t(`knowledgePage.topics.${visual.label}`, visual.label)}
                </span>
                <span style={{ color: 'var(--af-teal)' }}>{readerGuide.source}</span>
                {readerGuide.publishedAt && (
                  <span className="af-mono text-[var(--af-text-muted)]">{readerGuide.publishedAt}</span>
                )}
              </div>
              <h1 className="page-header text-2xl sm:text-3xl leading-tight">
                {t(`knowledgeArticles.${readerGuide.id}.title`, readerGuide.title)}
              </h1>
            </div>
            <VisIcon size={44} strokeWidth={1.5} className="shrink-0 opacity-70" style={{ color: 'var(--af-forest)' }} aria-hidden="true" />
          </div>

          <div className="p-6 sm:p-8 space-y-6">
            <div className="space-y-4 text-[15px] text-[var(--af-text)] leading-relaxed whitespace-pre-line">
              {t(`knowledgeArticles.${readerGuide.id}.content`, readerGuide.content)}
            </div>

            {readerGuide.tags && readerGuide.tags.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-4 border-t border-[var(--af-border)]">
                {readerGuide.tags.map((tag) => (
                  <span
                    key={tag}
                    className="text-xs font-medium px-2.5 py-1 rounded-lg bg-[var(--af-card-botanical)] border border-[var(--af-border)] text-[var(--af-text-secondary)]"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            )}

            <div className="p-4 rounded-xl bg-[var(--af-card-botanical)] border border-[var(--af-border)] flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--af-text-muted)]">
                  {t('knowledgePage.sourceCitation', 'Source & Citation')}
                </p>
                <p className="text-sm font-semibold text-[var(--af-text)] mt-0.5">{readerGuide.source}</p>
              </div>
              <a
                href={readerGuide.url}
                target="_blank"
                rel="noopener noreferrer"
                className="af-btn-primary h-9 px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5"
              >
                {t('subsidiesPage.openOfficial', 'Open Official Portal')} <ExternalLink size={13} />
              </a>
            </div>
          </div>
        </article>

        {relatedGuides.length > 0 && (
          <section className="space-y-3">
            <h2 className="section-header text-lg text-[var(--af-heading-primary)]">
              {t('knowledgePage.relatedGuides', 'Related Guides')}
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {relatedGuides.map((rel) => (
                <button
                  key={rel.id}
                  type="button"
                  onClick={() => setReaderGuide(rel)}
                  className="af-panel p-4 text-left space-y-1.5 hover:border-[var(--af-gold)] transition-colors"
                >
                  <p className="text-[10px] font-semibold uppercase tracking-wider" style={{ color: 'var(--af-teal)' }}>
                    {rel.source}
                  </p>
                  <p className="af-display text-sm font-bold text-[var(--af-text)] leading-snug">
                    {t(`knowledgeArticles.${rel.id}.title`, rel.title)}
                  </p>
                </button>
              ))}
            </div>
          </section>
        )}
      </div>
    );
  }

  return (
    <div className="af-dash space-y-6">
      <SEO
        title="Knowledge Centre — AgriFlux"
        description="Verified agricultural discovery library sourced from TNAU, FAO, and ICAR."
      />

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="page-header flex items-center gap-2.5 leading-tight">
            <BookOpen size={24} style={{ color: 'var(--af-heading-secondary)' }} />
            <span>{t('knowledgePage.title', 'Knowledge Centre')}</span>
          </h1>
          <p className="text-sm text-[var(--af-text-secondary)] mt-1">
            {t(
              'knowledgePage.subtitle',
              'Verified agronomy guides and reference articles from TNAU, FAO, ICAR, and official portals.'
            )}
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 text-xs af-mono font-semibold px-3 py-1.5 rounded-xl bg-[var(--af-card-elevated)] border border-[var(--af-border)] text-[var(--af-text)] self-start sm:self-auto">
          {t('knowledgePage.count', '{{visible}} / {{total}} guides', {
            visible: visibleGuides.length,
            total: guides.length,
          })}
        </span>
      </div>

      {/* Discovery Search & Category Navigation */}
      <section className="af-panel-secondary p-4 space-y-3">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setActiveTopic('All');
            void loadGuides(query);
          }}
          className="flex flex-col sm:flex-row gap-2.5"
        >
          <div className="relative flex-1">
            <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--af-text-muted)]" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t(
                'knowledgePage.searchPlaceholder',
                'Search rice blast, soil pH, drip irrigation, nutrients, market portals…'
              )}
              aria-label={t('knowledgePage.searchPlaceholder', 'Search agricultural guides')}
              className="af-input w-full h-10 pl-10 pr-9 text-sm"
            />
            {query && (
              <button
                type="button"
                onClick={handleClearSearch}
                aria-label={t('search.clear', 'Clear search')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded text-[var(--af-text-muted)] hover:text-[var(--af-text)]"
              >
                <X size={14} />
              </button>
            )}
          </div>
          <button
            type="submit"
            className="af-btn-primary h-10 px-5 rounded-xl text-xs font-semibold shrink-0"
          >
            {t('knowledgePage.searchBtn', 'Search Library')}
          </button>
        </form>

        <div className="flex flex-wrap gap-2 min-h-[34px]" role="tablist" aria-label="Filter guides by category">
          {topics.length > 1 && topics.map((topic) => (
            <button
              key={topic}
              type="button"
              role="tab"
              aria-selected={activeTopic === topic}
              onClick={() => setActiveTopic(topic)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors border ${
                activeTopic === topic
                  ? 'bg-[var(--af-btn-primary-bg)] text-[var(--af-btn-primary-text)] border-transparent'
                  : 'bg-[var(--af-card-botanical)] border-[var(--af-border)] text-[var(--af-text-secondary)] hover:bg-[var(--af-card-interactive)] hover:text-[var(--af-text)]'
              }`}
            >
              {t(`knowledgePage.topics.${topic}`, topic)}
              {topic === 'Saved' ? ` (${savedIds.length})` : ''}
            </button>
          ))}
        </div>
      </section>

      {error && (
        <div role="alert" className="px-4 py-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs font-semibold text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="af-panel min-h-[280px] flex items-center justify-center py-14 text-center text-sm text-[var(--af-text-muted)]">
          {t('knowledgePage.loading', 'Loading verified agricultural guides…')}
        </div>
      ) : visibleGuides.length === 0 ? (
        <div className="af-panel py-12 text-center space-y-2">
          <p className="af-display text-base font-semibold text-[var(--af-text)]">
            {t('knowledgePage.emptyTitle', 'No matching guides found')}
          </p>
          <p className="text-xs text-[var(--af-text-secondary)]">
            {t('knowledgePage.emptyDesc', 'Try a broader keyword or switch back to All.')}
          </p>
          {(query || activeTopic !== 'All') && (
            <button type="button" onClick={handleClearSearch} className="text-xs font-semibold af-link hover:underline pt-1">
              {t('knowledgePage.resetFilters', 'Reset filters')}
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          {/* Featured Guide Banner */}
          {featuredGuide && (() => {
            const visual = getGuideVisual(featuredGuide);
            const VisIcon = visual.icon;
            const isSaved = savedIds.includes(featuredGuide.id);
            return (
              <article className="af-panel-editorial overflow-hidden grid grid-cols-1 lg:grid-cols-12">
                <div className="lg:col-span-4 relative min-h-[190px] overflow-hidden flex flex-col justify-between" style={{ background: visual.bg }}>
                  {visual.image ? (
                    <>
                      <img
                        src={visual.image}
                        alt={visual.alt || featuredGuide.title}
                        fetchPriority="high"
                        className="absolute inset-0 w-full h-full object-cover object-center"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-black/25" aria-hidden="true" />
                    </>
                  ) : (
                    <VisIcon size={56} strokeWidth={1.4} style={{ color: 'var(--af-forest)' }} className="opacity-75 absolute bottom-5 right-5" aria-hidden="true" />
                  )}
                  <span className="relative z-10 m-4 inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.12em] px-2.5 py-1 rounded-md bg-black/55 text-[#f3ebdd] backdrop-blur-sm w-fit">
                    <Sparkles size={12} className="text-[#e9c66e]" />{' '}
                    {t('knowledgePage.featured', 'Featured Guide')}
                  </span>
                </div>
                <div className="lg:col-span-8 p-6 flex flex-col justify-between gap-4">
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1">
                        <p className="text-xs font-semibold" style={{ color: 'var(--af-teal)' }}>
                          {t(`knowledgePage.topics.${visual.label}`, visual.label)} · {featuredGuide.source}
                        </p>
                        <h2 className="section-header text-xl sm:text-2xl text-[var(--af-heading-primary)] leading-snug">
                          {t(`knowledgeArticles.${featuredGuide.id}.title`, featuredGuide.title)}
                        </h2>
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleBookmark(featuredGuide.id)}
                        aria-label={isSaved ? t('knowledgePage.removeBookmark', 'Remove bookmark') : t('knowledgePage.bookmark', 'Bookmark guide')}
                        aria-pressed={isSaved}
                        className={`p-2 rounded-xl border transition-colors shrink-0 ${
                          isSaved
                            ? 'bg-[var(--af-gold-soft)] border-[var(--af-gold)] text-[var(--af-gold)]'
                            : 'border-[var(--af-border-strong)] bg-[var(--af-surface-popover)] text-[var(--af-text-muted)] hover:text-[var(--af-text)]'
                        }`}
                      >
                        <Bookmark size={16} fill={isSaved ? 'currentColor' : 'none'} />
                      </button>
                    </div>
                    <p className="text-sm text-[var(--af-text-secondary)] leading-relaxed line-clamp-3">
                      {t(`knowledgeArticles.${featuredGuide.id}.content`, featuredGuide.content)}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => setReaderGuide(featuredGuide)}
                      className="af-btn-primary h-9 px-4 rounded-xl text-xs font-semibold"
                    >
                      {t('knowledgePage.readFull', 'Read Full Guide')}
                    </button>
                    <a
                      href={featuredGuide.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-semibold af-link hover:underline"
                    >
                      {t('knowledgePage.officialSource', 'Official Source')} <ExternalLink size={12} />
                    </a>
                  </div>
                </div>
              </article>
            );
          })()}

          {/* Editorial Article Card Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
            {gridGuides.map((g) => {
              const visual = getGuideVisual(g);
              const VisIcon = visual.icon;
              const isSaved = savedIds.includes(g.id);
              return (
                <article
                  key={g.id}
                  className="af-panel overflow-hidden flex flex-col justify-between transition-all hover:border-[var(--af-primary)] hover:-translate-y-0.5"
                >
                  <div>
                    <div className="relative h-36 overflow-hidden flex items-start justify-between" style={{ background: visual.bg }}>
                      {visual.image ? (
                        <>
                          <img
                            src={visual.image}
                            alt={visual.alt || g.title}
                            loading="lazy"
                            className="absolute inset-0 w-full h-full object-cover object-center"
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-black/25" aria-hidden="true" />
                        </>
                      ) : (
                        <VisIcon size={36} strokeWidth={1.5} style={{ color: 'var(--af-forest)' }} className="opacity-75 absolute bottom-3 right-4" aria-hidden="true" />
                      )}
                      <span className="relative z-10 m-3 text-[10px] font-bold uppercase tracking-[0.1em] px-2 py-0.5 rounded-md bg-black/55 text-[#f3ebdd] backdrop-blur-sm">
                        {t(`knowledgePage.topics.${visual.label}`, visual.label)}
                      </span>
                    </div>

                    <div className="p-5 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="af-display text-base font-bold text-[var(--af-text)] leading-snug">
                          {t(`knowledgeArticles.${g.id}.title`, g.title)}
                        </h3>
                        <button
                          type="button"
                          onClick={() => toggleBookmark(g.id)}
                          aria-label={isSaved ? t('knowledgePage.removeBookmark', 'Remove bookmark') : t('knowledgePage.bookmark', 'Bookmark guide')}
                          aria-pressed={isSaved}
                          className={`p-1.5 rounded-lg border transition-colors shrink-0 ${
                            isSaved
                              ? 'bg-[var(--af-gold-soft)] border-[var(--af-gold)] text-[var(--af-gold)]'
                              : 'border-[var(--af-border)] text-[var(--af-text-muted)] hover:text-[var(--af-text)]'
                          }`}
                        >
                          <Bookmark size={14} fill={isSaved ? 'currentColor' : 'none'} />
                        </button>
                      </div>
                      <p className="text-[11px] font-semibold" style={{ color: 'var(--af-teal)' }}>
                        {g.source}
                        {g.publishedAt ? ` · ${g.publishedAt}` : ''}
                      </p>
                      <p className="text-xs text-[var(--af-text-secondary)] leading-relaxed line-clamp-3">
                        {t(`knowledgeArticles.${g.id}.content`, g.content)}
                      </p>
                    </div>
                  </div>

                  <div className="px-5 py-3.5 border-t border-[var(--af-border)] flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setReaderGuide(g)}
                      className="text-xs font-semibold text-[var(--af-text)] hover:text-[var(--af-gold)] transition-colors"
                    >
                      {t('knowledgePage.readMore', 'Read More →')}
                    </button>
                    <a
                      href={g.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-semibold af-link hover:underline"
                    >
                      {t('knowledgePage.source', 'Source')} <ExternalLink size={11} />
                    </a>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

export default KnowledgeCentre;
