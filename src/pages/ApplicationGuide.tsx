import { useEffect, useState } from 'react';
import { Bookmark, ExternalLink, FileCheck2, Search } from 'lucide-react';
import { useNavigate, useSearch } from '../lib/router';
import { useAuth } from '../lib/context/AuthContext';
import {
  createApplication,
  fetchSavedSchemes,
  fetchSchemeById,
  getSchemeStates,
  queryCatalogSchemes,
  toggleSavedScheme,
  validateOfficialUrl,
  type CatalogScheme,
} from '../lib/saasApi';
import { PageHeader } from '../components/layout/AppShell';
import { Skeleton, cx } from '../components/ui';

export function ApplicationGuide() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const search = useSearch();
  const [schemeId, setSchemeId] = useState(() => new URLSearchParams(search).get('scheme') || '');

  useEffect(() => {
    const nextId = new URLSearchParams(search).get('scheme') || '';
    if (nextId) setSchemeId(nextId);
  }, [search]);
  const [scheme, setScheme] = useState<CatalogScheme | null>(null);
  const [loading, setLoading] = useState(false);
  const [searchQ, setSearchQ] = useState('');
  const [suggestions, setSuggestions] = useState<CatalogScheme[]>([]);
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    fetchSavedSchemes(user)
      .then((rows) => setSavedIds(new Set(rows.map((r) => r.scheme_id))))
      .catch(() => {});
  }, [user]);

  useEffect(() => {
    if (!schemeId) {
      setScheme(null);
      return;
    }
    let active = true;
    setLoading(true);
    fetchSchemeById(schemeId)
      .then((row) => { if (active) setScheme(row); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [schemeId]);

  useEffect(() => {
    if (!searchQ.trim()) {
      setSuggestions([]);
      return;
    }
    const t = window.setTimeout(() => {
      queryCatalogSchemes({ q: searchQ.trim(), limit: 8 })
        .then((res) => setSuggestions(res.items))
        .catch(() => {});
    }, 220);
    return () => window.clearTimeout(t);
  }, [searchQ]);

  const handleTrack = async () => {
    if (!scheme) return;
    await createApplication(user, { scheme_id: scheme.scheme_id, scheme_name: scheme.name, status: 'Ready to Apply' });
    setNotice('Added to My Applications tracker.');
    window.setTimeout(() => navigate('/applications'), 600);
  };

  const handleToggleSave = async () => {
    if (!scheme) return;
    const was = savedIds.has(scheme.scheme_id);
    const now = await toggleSavedScheme(user, { scheme_id: scheme.scheme_id, scheme_name: scheme.name }, was);
    setSavedIds((prev) => {
      const next = new Set(prev);
      if (now) next.add(scheme.scheme_id);
      else next.delete(scheme.scheme_id);
      return next;
    });
  };

  const safeUrl = validateOfficialUrl(scheme?.application_url);
  const states = getSchemeStates(scheme?.criteria);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Application Guide"
        subtitle="Official scheme details, eligibility summaries, required documents, and verified government portal links."
        breadcrumbs={[{ label: 'Overview', to: '/dashboard' }, { label: 'Application Guide' }]}
      />

      {/* Quick Scheme Selector */}
      <div className="relative rounded-xl border border-border/70 bg-card p-4 shadow-[var(--shadow-card)]">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            value={searchQ}
            onChange={(e) => setSearchQ(e.target.value)}
            placeholder="Pick any of 4,699 schemes to inspect its guide..."
            aria-label="Search scheme guide"
            className="h-10 w-full rounded-lg border border-border/70 bg-background pl-9 pr-3 text-sm text-foreground focus:border-emerald-600 focus:outline-none"
          />
        </div>
        {suggestions.length > 0 && (
          <ul className="mt-2 divide-y divide-border/50 overflow-hidden rounded-lg border border-border/70 bg-background">
            {suggestions.map((s) => (
              <li key={s.scheme_id}>
                <button
                  type="button"
                  onClick={() => {
                    setSchemeId(s.scheme_id);
                    setSearchQ('');
                    setSuggestions([]);
                  }}
                  className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs hover:bg-secondary"
                >
                  <span className="truncate font-medium text-foreground">{s.name}</span>
                  <span className="shrink-0 text-[10px] text-muted-foreground">{s.category}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {notice && (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-50 p-3 text-xs text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300">
          {notice}
        </div>
      )}

      {loading ? (
        <Skeleton className="h-80 w-full" />
      ) : !scheme ? (
        <div className="rounded-xl border border-dashed border-border bg-card py-16 text-center">
          <p className="text-sm font-medium text-foreground">Select a scheme above to view its application guide.</p>
          <p className="mt-1 text-xs text-muted-foreground">Or click “View Details” from Dashboard, Discovery, or Eligibility Assessment.</p>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="rounded-xl border border-border/70 bg-card p-6 shadow-[var(--shadow-card)]">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0">
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <span className="rounded border border-border/70 px-2 py-0.5 text-[10px] font-semibold uppercase text-muted-foreground">
                    {states.length === 0 ? 'National Scheme' : `State · ${states.join(', ')}`}
                  </span>
                  <span className="rounded-full bg-secondary px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                    Official Source Data
                  </span>
                </div>
                <h2 className="text-xl font-semibold text-foreground">{scheme.name}</h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  {scheme.ministry || 'Department not stated in source'} · ID: <span className="font-mono">{scheme.scheme_id}</span>
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleToggleSave}
                  className={cx(
                    'inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium',
                    savedIds.has(scheme.scheme_id) ? 'border-emerald-600 bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300' : 'border-border/70 text-foreground hover:bg-secondary'
                  )}
                >
                  <Bookmark className="h-3.5 w-3.5" /> {savedIds.has(scheme.scheme_id) ? 'Saved' : 'Save'}
                </button>
                <button
                  type="button"
                  onClick={handleTrack}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border/70 px-3 text-xs font-medium text-foreground hover:bg-secondary"
                >
                  <FileCheck2 className="h-3.5 w-3.5" /> Track Application
                </button>
                {safeUrl && (
                  <a
                    href={safeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 text-xs font-medium text-white hover:bg-emerald-800"
                  >
                    Official Portal <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
              </div>
            </div>

            <div className="mt-6 grid gap-4 md:grid-cols-2">
              <div className="rounded-lg border border-border/60 bg-background p-4">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Overview &amp; Benefits (Official Source)</p>
                <p className="mt-2 whitespace-pre-line text-xs leading-relaxed text-foreground">
                  {scheme.benefit_summary || scheme.overview || scheme.purpose || 'Not stated in source record.'}
                </p>
              </div>
              <div className="rounded-lg border border-border/60 bg-background p-4">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Eligibility Summary</p>
                {scheme.eligibility_conditions?.length > 0 ? (
                  <ul className="mt-2 space-y-1.5 text-xs text-foreground">
                    {scheme.eligibility_conditions.map((c, i) => (
                      <li key={i} className="flex items-start gap-1.5">
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-600" />
                        <span>{c}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-2 text-xs text-muted-foreground">Structured rules available inside Eligibility Assessment. Verify final criteria on the official portal.</p>
                )}
              </div>
              <div className="rounded-lg border border-border/60 bg-background p-4">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Required Documents</p>
                <p className="mt-2 whitespace-pre-line text-xs leading-relaxed text-foreground">
                  {scheme.required_documents_text || 'Detailed document checklist is not populated for this record yet — verify directly on the official portal.'}
                </p>
              </div>
              <div className="rounded-lg border border-border/60 bg-background p-4">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Application Procedure</p>
                <p className="mt-2 whitespace-pre-line text-xs leading-relaxed text-foreground">
                  {scheme.application_steps_text || 'Follow the official submission instructions on the linked government portal.'}
                </p>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border/50 pt-3 text-[11px] text-muted-foreground">
              <span>Source: {scheme.official_source || 'myscheme'} · Last verified: {scheme.last_verified || 'Not stated'}</span>
              <span>Indicative guidance only — official approval happens solely on government portals.</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
