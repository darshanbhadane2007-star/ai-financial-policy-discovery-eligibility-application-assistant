import { useEffect, useState } from 'react';
import { Bookmark, Scale, Trash2 } from 'lucide-react';
import { Link } from '../lib/router';
import { useAuth } from '../lib/context/AuthContext';
import {
  fetchSavedSchemes,
  loadCompareIds,
  toggleCompareId,
  toggleSavedScheme,
  updateSavedNote,
  type SavedScheme,
} from '../lib/saasApi';
import { PageHeader } from '../components/layout/AppShell';
import { Skeleton, cx } from '../components/ui';

export function SavedSchemes() {
  const { user } = useAuth();
  const [rows, setRows] = useState<SavedScheme[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [compareIds, setCompareIds] = useState<string[]>(loadCompareIds);

  useEffect(() => {
    let active = true;
    fetchSavedSchemes(user)
      .then((data) => { if (active) setRows(data); })
      .catch((err) => { if (active) setError((err as Error).message || 'Could not load saved schemes.'); })
      .finally(() => { if (active) setLoading(false); });
    const onCmp = () => setCompareIds(loadCompareIds());
    window.addEventListener('schemeguide_compare_change', onCmp);
    return () => {
      active = false;
      window.removeEventListener('schemeguide_compare_change', onCmp);
    };
  }, [user]);

  const handleRemove = async (s: SavedScheme) => {
    setError(null);
    try {
      await toggleSavedScheme(user, { scheme_id: s.scheme_id, scheme_name: s.scheme_name }, true);
      setRows((prev) => prev.filter((r) => r.scheme_id !== s.scheme_id));
    } catch (err) {
      setError((err as Error).message || 'Could not remove saved scheme.');
    }
  };

  const handleNoteBlur = async (s: SavedScheme, note: string) => {
    if (note === s.notes) return;
    setError(null);
    try {
      await updateSavedNote(user, s.scheme_id, note);
      setRows((prev) => prev.map((r) => (r.scheme_id === s.scheme_id ? { ...r, notes: note } : r)));
    } catch (err) {
      setError((err as Error).message || 'Could not save note.');
    }
  };

  return (
    <div className="space-y-6">
      {error && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
          {error}
        </div>
      )}
      <PageHeader
        title="Saved Schemes"
        subtitle="Your shortlisted central and state schemes with personal notes."
        breadcrumbs={[{ label: 'Overview', to: '/dashboard' }, { label: 'Saved Schemes' }]}
        actions={
          compareIds.length > 0 ? (
            <Link to="/compare" className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 text-xs font-medium text-white hover:bg-emerald-800">
              <Scale className="h-3.5 w-3.5" /> Compare ({compareIds.length}/3)
            </Link>
          ) : undefined
        }
      />

      {loading ? (
        <Skeleton className="h-44 w-full" />
      ) : rows.length === 0 ? (
        <div className="flex flex-col items-center rounded-xl border border-dashed border-border bg-card py-16 text-center">
          <Bookmark className="h-7 w-7 text-muted-foreground" />
          <p className="mt-2 text-sm font-medium text-foreground">No saved schemes yet</p>
          <p className="mt-1 text-xs text-muted-foreground">Save schemes from Overview, Discovery, or Eligibility Assessment.</p>
          <Link to="/discover" className="mt-4 inline-flex rounded-lg bg-emerald-700 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-800">
            Browse schemes
          </Link>
        </div>
      ) : (
        <div className="space-y-3">
          {rows.map((s) => {
            const isCompared = compareIds.includes(s.scheme_id);
            return (
              <div key={s.scheme_id} className="rounded-xl border border-border/70 bg-card p-5 shadow-[var(--shadow-card)]">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-foreground">{s.scheme_name || s.scheme_id}</h3>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      Saved {new Date(s.created_at).toLocaleDateString('en-IN')} · ID: <span className="font-mono">{s.scheme_id}</span>
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => toggleCompareId(s.scheme_id)}
                      className={cx('inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-[11px] font-medium', isCompared ? 'border-emerald-600 bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300' : 'border-border/70 text-foreground hover:bg-secondary')}
                    >
                      <Scale className="h-3 w-3" /> {isCompared ? 'Added' : 'Compare'}
                    </button>
                    <Link to={`/guide?scheme=${encodeURIComponent(s.scheme_id)}`} className="rounded-md bg-emerald-700 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-emerald-800">
                      Application Guide
                    </Link>
                    <button type="button" onClick={() => handleRemove(s)} aria-label="Remove saved scheme" className="rounded-md p-1.5 text-muted-foreground hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/10">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <input
                  defaultValue={s.notes}
                  onBlur={(e) => handleNoteBlur(s, e.target.value)}
                  placeholder="Add a personal note (auto-saves on blur)..."
                  aria-label={`Notes for ${s.scheme_name}`}
                  className="mt-3 h-9 w-full rounded-lg border border-border/60 bg-background px-3 text-xs text-foreground focus:border-emerald-600 focus:outline-none"
                />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
