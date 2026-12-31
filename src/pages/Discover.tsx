import { useEffect, useState } from 'react';
import { Bookmark, ExternalLink, Scale, Search } from 'lucide-react';
import { Link, useSearch } from '../lib/router';
import { useAuth } from '../lib/context/AuthContext';
import {
  INDIAN_STATES,
  SECTOR_QUERIES,
  fetchAssessments,
  fetchSavedSchemes,
  getSchemeStates,
  loadCompareIds,
  queryCatalogSchemes,
  toggleCompareId,
  toggleSavedScheme,
  validateOfficialUrl,
  type CatalogScheme,
} from '../lib/saasApi';
import { PageHeader } from '../components/layout/AppShell';
import { Skeleton, cx } from '../components/ui';

const SECTORS = Object.keys(SECTOR_QUERIES);
const PAGE_SIZE = 18;

export function Discover() {
  const { user } = useAuth();
  const search = useSearch();
  const initialParams = new URLSearchParams(search);

  const [query, setQuery] = useState(initialParams.get('q') || '');
  const [debouncedQ, setDebouncedQ] = useState(query);
  const [sector, setSector] = useState(initialParams.get('sector') || '');

  useEffect(() => {
    const p = new URLSearchParams(search);
    const nextQ = p.get('q');
    const nextSec = p.get('sector');
    if (nextQ !== null) { setQuery(nextQ); setDebouncedQ(nextQ); setPage(0); }
    if (nextSec !== null) { setSector(nextSec); setPage(0); }
  }, [search]);
  const [level, setLevel] = useState<'all' | 'national' | 'state'>('all');
  const [stateFilter, setStateFilter] = useState('');
  const [sort, setSort] = useState<'relevance' | 'name' | 'verified'>('relevance');
  const [page, setPage] = useState(0);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [items, setItems] = useState<CatalogScheme[]>([]);
  const [total, setTotal] = useState(0);
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
  const [compareIds, setCompareIds] = useState<string[]>(loadCompareIds);
  const [statusMap, setStatusMap] = useState<Record<string, 'eligible' | 'unknown' | 'not_eligible'>>({});

  useEffect(() => {
    const t = window.setTimeout(() => {
      setDebouncedQ(query);
      setPage(0);
    }, 260);
    return () => window.clearTimeout(t);
  }, [query]);

  useEffect(() => {
    let active = true;
    fetchSavedSchemes(user)
      .then((rows) => { if (active) setSavedIds(new Set(rows.map((r) => r.scheme_id))); })
      .catch(() => {});
    fetchAssessments(user)
      .then((rows) => {
        if (!active || !rows[0]) return;
        const map: Record<string, 'eligible' | 'unknown' | 'not_eligible'> = {};
        for (const m of rows[0].top_matches) map[m.scheme_id] = m.status;
        setStatusMap(map);
      })
      .catch(() => {});
    const onCmp = () => setCompareIds(loadCompareIds());
    window.addEventListener('schemeguide_compare_change', onCmp);
    return () => {
      active = false;
      window.removeEventListener('schemeguide_compare_change', onCmp);
    };
  }, [user]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    queryCatalogSchemes({
      q: debouncedQ,
      sector,
      level,
      state: stateFilter,
      sort,
      limit: PAGE_SIZE,
      offset: page * PAGE_SIZE,
    })
      .then((res) => {
        if (!active) return;
        setItems(res.items);
        setTotal(res.total);
      })
      .catch((err) => {
        if (active) setError((err as Error).message || 'Could not load schemes.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [debouncedQ, sector, level, stateFilter, sort, page]);

  const handleSave = async (s: CatalogScheme) => {
    const wasSaved = savedIds.has(s.scheme_id);
    const nowSaved = await toggleSavedScheme(user, { scheme_id: s.scheme_id, scheme_name: s.name }, wasSaved);
    setSavedIds((prev) => {
      const next = new Set(prev);
      if (nowSaved) next.add(s.scheme_id);
      else next.delete(s.scheme_id);
      return next;
    });
  };

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Scheme Discovery"
        subtitle="Search across all 4,699 central and state government welfare schemes by keyword, ministry, benefit, sector, or state."
        breadcrumbs={[{ label: 'Overview', to: '/dashboard' }, { label: 'Scheme Discovery' }]}
        actions={
          compareIds.length > 0 ? (
            <Link
              to="/compare"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 text-xs font-medium text-white hover:bg-emerald-800"
            >
              <Scale className="h-3.5 w-3.5" /> Compare ({compareIds.length}/3)
            </Link>
          ) : undefined
        }
      />

      {/* Search + Filters */}
      <div className="space-y-3 rounded-xl border border-border/70 bg-card p-4 shadow-[var(--shadow-card)]">
        <div className="flex flex-col gap-3 md:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search scheme name, ministry, or benefit..."
              aria-label="Search schemes"
              className="h-10 w-full rounded-lg border border-border/70 bg-background pl-9 pr-3 text-sm text-foreground focus:border-emerald-600 focus:outline-none"
            />
          </div>
          <select
            aria-label="Filter by level"
            value={level}
            onChange={(e) => { setLevel(e.target.value as 'all' | 'national' | 'state'); setPage(0); }}
            className="h-10 shrink-0 rounded-lg border border-border/70 bg-background px-3 text-sm text-foreground focus:border-emerald-600 focus:outline-none md:w-44"
          >
            <option value="all">National + State</option>
            <option value="national">National only</option>
            <option value="state">State only</option>
          </select>
          <select
            aria-label="Filter by state"
            value={stateFilter}
            onChange={(e) => { setStateFilter(e.target.value); setPage(0); }}
            className="h-10 shrink-0 rounded-lg border border-border/70 bg-background px-3 text-sm text-foreground focus:border-emerald-600 focus:outline-none md:w-48"
          >
            <option value="">All States / UTs</option>
            {INDIAN_STATES.map((st) => (
              <option key={st} value={st}>{st}</option>
            ))}
          </select>
          <select
            aria-label="Sort schemes"
            value={sort}
            onChange={(e) => { setSort(e.target.value as 'relevance' | 'name' | 'verified'); setPage(0); }}
            className="h-10 shrink-0 rounded-lg border border-border/70 bg-background px-3 text-sm text-foreground focus:border-emerald-600 focus:outline-none md:w-40"
          >
            <option value="relevance">Relevance</option>
            <option value="name">Name (A–Z)</option>
            <option value="verified">Recently verified</option>
          </select>
        </div>

        {/* Sector chips */}
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => { setSector(''); setPage(0); }}
            className={cx(
              'rounded-full border px-3 py-1 text-xs font-medium transition',
              !sector
                ? 'border-emerald-700 bg-emerald-700 text-white'
                : 'border-border/70 bg-background text-foreground hover:bg-secondary'
            )}
          >
            All sectors
          </button>
          {SECTORS.map((sec) => (
            <button
              key={sec}
              type="button"
              onClick={() => { setSector(sec === sector ? '' : sec); setPage(0); }}
              className={cx(
                'rounded-full border px-3 py-1 text-xs font-medium transition',
                sector === sec
                  ? 'border-emerald-700 bg-emerald-700 text-white'
                  : 'border-border/70 bg-background text-foreground hover:bg-secondary'
              )}
            >
              {sec}
            </button>
          ))}
        </div>
      </div>

      {/* Results count */}
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span className="tabular-nums">
          {loading ? 'Loading schemes…' : `${total.toLocaleString('en-IN')} matching scheme${total === 1 ? '' : 's'}`}
        </span>
        {(query || sector || stateFilter || level !== 'all') && (
          <button
            type="button"
            onClick={() => { setQuery(''); setSector(''); setStateFilter(''); setLevel('all'); setPage(0); }}
            className="font-medium text-emerald-700 hover:underline"
          >
            Clear filters
          </button>
        )}
      </div>

      {error && (
        <div className="rounded-xl border border-red-500/30 bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-48" />)}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-card py-14 text-center">
          <p className="text-sm font-medium text-foreground">No schemes match these filters.</p>
          <p className="mt-1 text-xs text-muted-foreground">Try broadening your keyword, state, or sector.</p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {items.map((s) => {
            const states = getSchemeStates(s.criteria);
            const isNat = states.length === 0;
            const isSaved = savedIds.has(s.scheme_id);
            const isCompared = compareIds.includes(s.scheme_id);
            const safeUrl = validateOfficialUrl(s.application_url);
            const evalStatus = statusMap[s.scheme_id];
            return (
              <article
                key={s.scheme_id}
                className="flex flex-col rounded-xl border border-border/70 bg-card p-5 shadow-[var(--shadow-card)] transition hover:border-emerald-600/40"
              >
                <div className="mb-2 flex flex-wrap items-center gap-1.5">
                  <span className="rounded border border-border/70 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-muted-foreground">
                    {isNat ? 'National' : `State · ${states[0]}`}
                  </span>
                  {evalStatus && (
                    <span className={cx(
                      'rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase',
                      evalStatus === 'eligible' && 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
                      evalStatus === 'unknown' && 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300',
                      evalStatus === 'not_eligible' && 'bg-red-50 text-red-700 dark:bg-red-500/15 dark:text-red-300'
                    )}>
                      {evalStatus === 'unknown' ? 'Needs review' : evalStatus.replace('_', ' ')}
                    </span>
                  )}
                </div>

                <Link
                  to={`/schemes/${encodeURIComponent(s.scheme_id)}`}
                  className="line-clamp-2 text-sm font-semibold text-foreground hover:text-emerald-700"
                >
                  {s.name}
                </Link>
                <p className="mt-1 truncate text-xs text-muted-foreground">
                  {s.ministry || s.category || 'Government department'}
                </p>
                <p className="mt-2 line-clamp-3 flex-1 text-xs leading-relaxed text-foreground/80">
                  {s.benefit_summary || s.purpose || s.overview || 'View guide for official eligibility rules and documentation.'}
                </p>

                <div className="mt-4 flex flex-wrap items-center gap-1.5 border-t border-border/50 pt-3">
                  <Link
                    to={`/schemes/${encodeURIComponent(s.scheme_id)}`}
                    className="rounded-md bg-emerald-700 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-emerald-800"
                  >
                    View Details
                  </Link>
                  <button
                    type="button"
                    onClick={() => handleSave(s)}
                    className={cx(
                      'inline-flex items-center gap-1 rounded-md border px-2 py-1.5 text-[11px] font-medium transition',
                      isSaved
                        ? 'border-emerald-600 bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                        : 'border-border/70 text-foreground hover:bg-secondary'
                    )}
                  >
                    <Bookmark className="h-3 w-3" /> {isSaved ? 'Saved' : 'Save'}
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleCompareId(s.scheme_id)}
                    className={cx(
                      'inline-flex items-center gap-1 rounded-md border px-2 py-1.5 text-[11px] font-medium transition',
                      isCompared
                        ? 'border-emerald-600 bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                        : 'border-border/70 text-foreground hover:bg-secondary'
                    )}
                  >
                    <Scale className="h-3 w-3" /> {isCompared ? 'Added' : 'Compare'}
                  </button>
                  {safeUrl && (
                    <a
                      href={safeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Open official portal"
                      className="ml-auto inline-flex items-center gap-1 rounded-md border border-border/70 px-2 py-1.5 text-[11px] text-muted-foreground hover:bg-secondary hover:text-foreground"
                    >
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between border-t border-border/50 pt-4 text-xs">
          <span className="text-muted-foreground">
            Page {page + 1} of {totalPages}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={page === 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              className="rounded-lg border border-border/70 bg-background px-3 py-1.5 font-medium text-foreground hover:bg-secondary disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={page + 1 >= totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="rounded-lg border border-border/70 bg-background px-3 py-1.5 font-medium text-foreground hover:bg-secondary disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
