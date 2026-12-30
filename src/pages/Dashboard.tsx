import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Bookmark,
  CheckCircle2,
  Compass,
  ExternalLink,
  FolderLock,
  HelpCircle,
  Layers,
  Scale,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { Link, useNavigate } from '../lib/router';
import { useAuth } from '../lib/context/AuthContext';
import {
  fetchApplications,
  fetchAssessments,
  fetchCatalogBreakdown,
  fetchSavedSchemes,
  loadCompareIds,
  queryCatalogSchemes,
  toggleCompareId,
  toggleSavedScheme,
  validateOfficialUrl,
  type AssessmentSnapshot,
  type CatalogBreakdown,
  type CatalogScheme,
  type SavedScheme,
  type UserApplication,
} from '../lib/saasApi';
import { cx, Skeleton } from '../components/ui';
import { PageHeader } from '../components/layout/AppShell';

export function Dashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [breakdown, setBreakdown] = useState<CatalogBreakdown | null>(null);
  const [assessments, setAssessments] = useState<AssessmentSnapshot[]>([]);
  const [saved, setSaved] = useState<SavedScheme[]>([]);
  const [applications, setApplications] = useState<UserApplication[]>([]);
  const [topNational, setTopNational] = useState<CatalogScheme[]>([]);
  const [compareIds, setCompareIds] = useState<string[]>(loadCompareIds);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetchCatalogBreakdown().catch(() => null),
      fetchAssessments(user).catch(() => []),
      fetchSavedSchemes(user).catch(() => []),
      fetchApplications(user).catch(() => []),
      queryCatalogSchemes({ level: 'national', limit: 6 }).catch(() => ({ items: [], total: 0 })),
    ]).then(([bd, asmt, sv, apps, nat]) => {
      if (!active) return;
      setBreakdown(bd);
      setAssessments(asmt);
      setSaved(sv);
      setApplications(apps);
      setTopNational(nat.items);
      setLoading(false);
    });
    const onCmp = () => setCompareIds(loadCompareIds());
    window.addEventListener('schemeguide_compare_change', onCmp);
    return () => {
      active = false;
      window.removeEventListener('schemeguide_compare_change', onCmp);
    };
  }, [user]);

  const firstName =
    (user?.user_metadata?.full_name as string | undefined)?.split(' ')[0] ||
    user?.email?.split('@')[0] ||
    'there';

  const latest = assessments[0] ?? null;
  const savedSet = new Set(saved.map((s) => s.scheme_id));

  const kpis = [
    {
      label: 'Indexed schemes',
      value: breakdown ? breakdown.total_schemes.toLocaleString('en-IN') : '—',
      sub: breakdown ? `${breakdown.national_count} national · ${breakdown.state_count.toLocaleString('en-IN')} state` : 'Live catalog',
      icon: Layers,
      tone: 'neutral',
    },
    {
      label: 'Schemes evaluated',
      value: latest ? latest.total_evaluated.toLocaleString('en-IN') : '0',
      sub: latest ? `Last run ${new Date(latest.created_at).toLocaleDateString('en-IN')}` : 'Run your first check',
      icon: ShieldCheck,
      tone: 'neutral',
    },
    {
      label: 'Eligible',
      value: latest ? latest.eligible_count.toLocaleString('en-IN') : '0',
      sub: 'All rules passed',
      icon: CheckCircle2,
      tone: 'pass',
    },
    {
      label: 'Needs review',
      value: latest ? latest.review_count.toLocaleString('en-IN') : '0',
      sub: 'Missing information',
      icon: HelpCircle,
      tone: 'review',
    },
    {
      label: 'Not eligible',
      value: latest ? latest.not_eligible_count.toLocaleString('en-IN') : '0',
      sub: 'Mandatory rule failed',
      icon: XCircle,
      tone: 'fail',
    },
    {
      label: 'Saved schemes',
      value: saved.length.toLocaleString('en-IN'),
      sub: `${applications.length} application${applications.length === 1 ? '' : 's'}`,
      icon: Bookmark,
      tone: 'neutral',
    },
  ];

  const handleToggleSave = async (scheme_id: string, scheme_name: string) => {
    const isSaved = savedSet.has(scheme_id);
    const nowSaved = await toggleSavedScheme(user, { scheme_id, scheme_name }, isSaved);
    setSaved((prev) =>
      nowSaved
        ? [{ scheme_id, scheme_name, notes: '', created_at: new Date().toISOString() }, ...prev]
        : prev.filter((s) => s.scheme_id !== scheme_id)
    );
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-16 w-80" />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-24" />)}
        </div>
        <div className="grid gap-6 lg:grid-cols-3">
          <Skeleton className="h-64 lg:col-span-2" />
          <Skeleton className="h-64" />
        </div>
      </div>
    );
  }

  const maxSector = Math.max(1, ...(breakdown?.sectors.map((s) => s.count) ?? [1]));
  const evalTotal = latest ? latest.eligible_count + latest.review_count + latest.not_eligible_count : 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Welcome back, ${firstName}`}
        subtitle="Discover central and state government schemes, evaluate deterministic eligibility rules, and track every application in one workspace."
        actions={
          <>
            <Link
              to="/discover"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-background px-3.5 text-xs font-medium text-foreground transition hover:bg-secondary"
            >
              <Compass className="h-3.5 w-3.5" /> Browse Schemes
            </Link>
            <button
              type="button"
              onClick={() => navigate('/eligibility')}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 text-xs font-medium text-white transition hover:bg-emerald-800"
            >
              <ShieldCheck className="h-3.5 w-3.5" /> New Assessment
            </button>
          </>
        }
      />

      {/* Real KPI cards */}
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6" aria-label="Dashboard metrics">
        {kpis.map((k) => {
          const IconComp = k.icon;
          return (
            <div key={k.label} className="rounded-xl border border-border/70 bg-card p-4 shadow-[var(--shadow-card)]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-muted-foreground">{k.label}</span>
                <IconComp
                  className={cx(
                    'h-4 w-4 shrink-0',
                    k.tone === 'pass' && 'text-emerald-600 dark:text-emerald-400',
                    k.tone === 'review' && 'text-amber-600 dark:text-amber-400',
                    k.tone === 'fail' && 'text-red-600 dark:text-red-400',
                    k.tone === 'neutral' && 'text-muted-foreground'
                  )}
                />
              </div>
              <p className="mt-2 text-2xl font-semibold tracking-tight text-foreground">{k.value}</p>
              <p className="mt-0.5 truncate text-[11px] text-muted-foreground">{k.sub}</p>
            </div>
          );
        })}
      </section>

      {/* Analytics Row */}
      <section className="grid gap-6 lg:grid-cols-3">
        {/* Sector distribution (live PostgreSQL aggregate) */}
        <div className="rounded-xl border border-border/70 bg-card p-5 shadow-[var(--shadow-card)] lg:col-span-2">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-foreground">Scheme sector distribution</h2>
              <p className="text-xs text-muted-foreground">
                Live counts across {breakdown?.total_schemes.toLocaleString('en-IN') ?? 0} indexed records ({breakdown?.with_official_link.toLocaleString('en-IN') ?? 0} with official portal links).
              </p>
            </div>
            <Link to="/discover" className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:underline dark:text-emerald-300">
              Explore all <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <div className="space-y-3">
            {(breakdown?.sectors ?? []).map((s) => (
              <button
                key={s.label}
                type="button"
                onClick={() => navigate(`/discover?sector=${encodeURIComponent(s.label)}`)}
                className="group block w-full text-left"
              >
                <div className="mb-1 flex items-center justify-between text-xs">
                  <span className="font-medium text-foreground group-hover:text-emerald-700 dark:group-hover:text-emerald-300">
                    {s.label}
                  </span>
                  <span className="font-mono text-[11px] text-muted-foreground">{s.count.toLocaleString('en-IN')}</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-200/80 dark:bg-zinc-800">
                  <div
                    className="h-full rounded-full bg-emerald-600 transition-all duration-300 group-hover:bg-emerald-500"
                    style={{ width: `${Math.max(3, Math.round((s.count / maxSector) * 100))}%` }}
                  />
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Eligibility breakdown (real latest assessment) */}
        <div className="rounded-xl border border-border/70 bg-card p-5 shadow-[var(--shadow-card)]">
          <h2 className="text-sm font-semibold text-foreground">Eligibility breakdown</h2>
          <p className="text-xs text-muted-foreground">
            {latest ? `Latest assessment · ${new Date(latest.created_at).toLocaleDateString('en-IN')}` : 'No assessments recorded yet'}
          </p>

          {!latest || evalTotal === 0 ? (
            <div className="mt-6 flex flex-col items-center justify-center rounded-lg border border-dashed border-border py-8 text-center">
              <ShieldCheck className="h-7 w-7 text-muted-foreground" />
              <p className="mt-2 text-xs font-medium text-foreground">No evaluation data yet</p>
              <p className="mt-1 max-w-[200px] text-[11px] text-muted-foreground">
                Run an eligibility check to see your real pass, review, and fail distribution.
              </p>
              <button
                type="button"
                onClick={() => navigate('/eligibility')}
                className="mt-4 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-800"
              >
                Start assessment
              </button>
            </div>
          ) : (
            <div className="mt-4 space-y-4">
              <div className="flex h-3 w-full overflow-hidden rounded-full bg-zinc-200/80 dark:bg-zinc-800" role="img" aria-label={`Eligible ${latest.eligible_count}, Needs review ${latest.review_count}, Not eligible ${latest.not_eligible_count}`}>
                <div className="bg-emerald-600" style={{ width: `${(latest.eligible_count / evalTotal) * 100}%` }} />
                <div className="bg-amber-500" style={{ width: `${(latest.review_count / evalTotal) * 100}%` }} />
                <div className="bg-red-500" style={{ width: `${(latest.not_eligible_count / evalTotal) * 100}%` }} />
              </div>

              {[
                { label: 'Eligible', count: latest.eligible_count, dot: 'bg-emerald-600' },
                { label: 'Needs review', count: latest.review_count, dot: 'bg-amber-500' },
                { label: 'Not eligible', count: latest.not_eligible_count, dot: 'bg-red-500' },
              ].map((row) => (
                <div key={row.label} className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-2 text-foreground">
                    <span className={cx('h-2.5 w-2.5 rounded-full', row.dot)} />
                    {row.label}
                  </span>
                  <span className="font-mono font-medium text-foreground">
                    {row.count.toLocaleString('en-IN')} ({Math.round((row.count / evalTotal) * 100)}%)
                  </span>
                </div>
              ))}

              {/* Real assessment history bar chart */}
              {assessments.length > 1 && (
                <div className="border-t border-border/50 pt-4">
                  <p className="mb-2 text-[11px] font-medium text-muted-foreground">
                    Eligible count across last {Math.min(assessments.length, 6)} runs
                  </p>
                  <div className="flex h-16 items-end gap-1.5">
                    {assessments.slice(0, 6).reverse().map((a) => {
                      const maxElig = Math.max(1, ...assessments.slice(0, 6).map((x) => x.eligible_count));
                      return (
                        <div
                          key={a.id}
                          title={`${new Date(a.created_at).toLocaleDateString('en-IN')}: ${a.eligible_count} eligible`}
                          className="flex-1 rounded-t bg-emerald-600/80 transition hover:bg-emerald-600"
                          style={{ height: `${Math.max(10, Math.round((a.eligible_count / maxElig) * 100))}%` }}
                        />
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Recommended Schemes + Quick Actions / Recent Activity */}
      <section className="grid gap-6 lg:grid-cols-3">
        <div className="rounded-xl border border-border/70 bg-card p-5 shadow-[var(--shadow-card)] lg:col-span-2">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-foreground">
                {latest && latest.top_matches.length > 0 ? 'Matched from your latest assessment' : 'Featured national schemes'}
              </h2>
              <p className="text-xs text-muted-foreground">
                {latest && latest.top_matches.length > 0
                  ? 'Indicative rule-verified matches. Final eligibility is determined by the official authority.'
                  : 'Complete an assessment for personalized deterministic matching.'}
              </p>
            </div>
            <Link to={latest ? '/eligibility' : '/discover'} className="text-xs font-medium text-emerald-700 hover:underline dark:text-emerald-300">
              View all
            </Link>
          </div>

          <div className="divide-y divide-border/50">
            {latest && latest.top_matches.length > 0
              ? latest.top_matches.slice(0, 5).map((m) => {
                  const isSaved = savedSet.has(m.scheme_id);
                  const isCompared = compareIds.includes(m.scheme_id);
                  return (
                    <div key={m.scheme_id} className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="truncate text-sm font-medium text-foreground">{m.scheme_name}</p>
                          <span className={cx(
                            'rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase',
                            m.status === 'eligible' && 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
                            m.status === 'unknown' && 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300',
                            m.status === 'not_eligible' && 'bg-red-50 text-red-700 dark:bg-red-500/15 dark:text-red-300'
                          )}>
                            {m.status === 'unknown' ? 'Needs review' : m.status.replace('_', ' ')}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-xs text-muted-foreground">
                          {m.reasons[0] || `Source: ${m.source}`}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleToggleSave(m.scheme_id, m.scheme_name)}
                          className={cx('rounded-md border px-2 py-1 text-[11px] font-medium transition', isSaved ? 'border-emerald-600 bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300' : 'border-border/60 text-foreground hover:bg-secondary')}
                        >
                          {isSaved ? 'Saved' : 'Save'}
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleCompareId(m.scheme_id)}
                          className={cx('rounded-md border px-2 py-1 text-[11px] font-medium transition', isCompared ? 'border-emerald-600 bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300' : 'border-border/60 text-foreground hover:bg-secondary')}
                        >
                          {isCompared ? 'Comparing' : 'Compare'}
                        </button>
                        <Link
                          to={`/guide?scheme=${encodeURIComponent(m.scheme_id)}`}
                          className="rounded-md border border-border/60 px-2 py-1 text-[11px] font-medium text-foreground hover:bg-secondary"
                        >
                          Details
                        </Link>
                      </div>
                    </div>
                  );
                })
              : topNational.slice(0, 5).map((s) => {
                  const isSaved = savedSet.has(s.scheme_id);
                  const isCompared = compareIds.includes(s.scheme_id);
                  const safeUrl = validateOfficialUrl(s.application_url);
                  return (
                    <div key={s.scheme_id} className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-foreground">{s.name}</p>
                        <p className="mt-0.5 truncate text-xs text-muted-foreground">
                          {s.ministry || 'Central Government'} · {s.benefit_summary || s.purpose || 'National welfare scheme'}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleToggleSave(s.scheme_id, s.name)}
                          className={cx('rounded-md border px-2 py-1 text-[11px] font-medium transition', isSaved ? 'border-emerald-600 bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300' : 'border-border/60 text-foreground hover:bg-secondary')}
                        >
                          {isSaved ? 'Saved' : 'Save'}
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleCompareId(s.scheme_id)}
                          className={cx('rounded-md border px-2 py-1 text-[11px] font-medium transition', isCompared ? 'border-emerald-600 bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300' : 'border-border/60 text-foreground hover:bg-secondary')}
                        >
                          {isCompared ? 'Comparing' : 'Compare'}
                        </button>
                        <Link
                          to={`/guide?scheme=${encodeURIComponent(s.scheme_id)}`}
                          className="rounded-md border border-border/60 px-2 py-1 text-[11px] font-medium text-foreground hover:bg-secondary"
                        >
                          Details
                        </Link>
                        {safeUrl && (
                          <a href={safeUrl} target="_blank" rel="noopener noreferrer" aria-label="Official portal" className="rounded-md border border-border/60 p-1 text-muted-foreground hover:bg-secondary hover:text-foreground">
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        )}
                      </div>
                    </div>
                  );
                })}
          </div>
        </div>

        <div className="space-y-6">
          {/* Quick Actions */}
          <div className="rounded-xl border border-border/70 bg-card p-5 shadow-[var(--shadow-card)]">
            <h2 className="mb-3 text-sm font-semibold text-foreground">Quick actions</h2>
            <div className="grid grid-cols-2 gap-2.5">
              {[
                { label: 'New assessment', to: '/eligibility', icon: ShieldCheck },
                { label: 'Find schemes', to: '/discover', icon: Compass },
                { label: 'Upload documents', to: '/vault', icon: FolderLock },
                { label: 'Compare (up to 3)', to: '/compare', icon: Scale },
              ].map((a) => {
                const I = a.icon;
                return (
                  <Link
                    key={a.to}
                    to={a.to}
                    className="flex flex-col gap-2 rounded-lg border border-border/60 bg-background p-3 text-xs font-medium text-foreground transition hover:border-emerald-600/50 hover:bg-secondary/50"
                  >
                    <I className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                    <span>{a.label}</span>
                  </Link>
                );
              })}
            </div>
          </div>

          {/* Recent Activity */}
          <div className="rounded-xl border border-border/70 bg-card p-5 shadow-[var(--shadow-card)]">
            <h2 className="mb-3 text-sm font-semibold text-foreground">Recent activity</h2>
            {assessments.length === 0 && applications.length === 0 && saved.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                Your assessments, saved schemes, and tracked applications will appear here automatically.
              </p>
            ) : (
              <ul className="space-y-2.5 text-xs">
                {assessments.slice(0, 2).map((a) => (
                  <li key={a.id} className="flex items-start justify-between gap-2">
                    <span className="text-foreground">Evaluated {a.total_evaluated.toLocaleString('en-IN')} schemes ({a.eligible_count} eligible)</span>
                    <span className="shrink-0 text-[11px] text-muted-foreground">{new Date(a.created_at).toLocaleDateString('en-IN')}</span>
                  </li>
                ))}
                {applications.slice(0, 2).map((app) => (
                  <li key={app.id} className="flex items-start justify-between gap-2">
                    <span className="truncate text-foreground">{app.scheme_name} · {app.status}</span>
                    <span className="shrink-0 text-[11px] text-muted-foreground">{new Date(app.updated_at).toLocaleDateString('en-IN')}</span>
                  </li>
                ))}
                {saved.slice(0, 2).map((sv) => (
                  <li key={sv.scheme_id} className="flex items-start justify-between gap-2">
                    <span className="truncate text-foreground">Saved {sv.scheme_name}</span>
                    <span className="shrink-0 text-[11px] text-muted-foreground">{new Date(sv.created_at).toLocaleDateString('en-IN')}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </section>

      <p className="text-center text-[11px] text-muted-foreground">
        Eligibility assessments are indicative. Final approval is determined by the respective government department or scheme authority.
      </p>
    </div>
  );
}
