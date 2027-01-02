import { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Link } from '../lib/router';
import { useAuth } from '../lib/context/AuthContext';
import {
  APPLICATION_STATUSES,
  createApplication,
  deleteApplication,
  fetchApplications,
  updateApplication,
  type ApplicationStatus,
  type UserApplication,
} from '../lib/saasApi';
import { PageHeader } from '../components/layout/AppShell';
import { Skeleton, cx } from '../components/ui';

export function Applications() {
  const { user } = useAuth();
  const [apps, setApps] = useState<UserApplication[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ scheme_id: '', scheme_name: '', reference_no: '', status: 'Draft' as ApplicationStatus, important_date: '', notes: '' });
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchApplications(user)
      .then((rows) => { if (active) setApps(rows); })
      .catch((e) => { if (active) setError((e as Error).message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [user]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.scheme_name.trim()) {
      setError('Scheme name is required.');
      return;
    }
    setError(null);
    try {
      const created = await createApplication(user, {
        scheme_id: form.scheme_id.trim() || form.scheme_name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 48),
        scheme_name: form.scheme_name.trim(),
        reference_no: form.reference_no.trim(),
        status: form.status,
        important_date: form.important_date || null,
        notes: form.notes.trim(),
      });
      setApps((prev) => [created, ...prev]);
      setForm({ scheme_id: '', scheme_name: '', reference_no: '', status: 'Draft', important_date: '', notes: '' });
      setCreating(false);
    } catch (err) {
      setError((err as Error).message || 'Could not save application.');
    }
  };

  const handleStatusChange = async (app: UserApplication, status: ApplicationStatus) => {
    setError(null);
    try {
      const updated = await updateApplication(user, app, { status });
      setApps((prev) => prev.map((a) => (a.id === app.id ? updated : a)));
    } catch (err) {
      setError((err as Error).message || 'Could not update application status.');
    }
  };

  const handleDelete = async (id: string) => {
    setError(null);
    try {
      await deleteApplication(user, id);
      setApps((prev) => prev.filter((a) => a.id !== id));
    } catch (err) {
      setError((err as Error).message || 'Could not delete application.');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Applications"
        subtitle="Personal tracker for applications you submit on official government portals. SchemeGuide does not auto-sync status from government portals."
        breadcrumbs={[{ label: 'Overview', to: '/dashboard' }, { label: 'My Applications' }]}
        actions={
          <button
            type="button"
            onClick={() => setCreating((v) => !v)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 text-xs font-medium text-white hover:bg-emerald-800"
          >
            <Plus className="h-3.5 w-3.5" /> Add application
          </button>
        }
      />

      {creating && (
        <form onSubmit={handleCreate} className="grid gap-3 rounded-xl border border-border/70 bg-card p-5 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label htmlFor="app-name" className="text-xs font-medium text-foreground">Scheme name *</label>
            <input id="app-name" required value={form.scheme_name} onChange={(e) => setForm({ ...form, scheme_name: e.target.value })} placeholder="e.g. PM-KISAN Samman Nidhi" className="mt-1 h-9 w-full rounded-lg border border-border/70 bg-background px-3 text-xs text-foreground" />
          </div>
          <div>
            <label htmlFor="app-ref" className="text-xs font-medium text-foreground">Reference number</label>
            <input id="app-ref" value={form.reference_no} onChange={(e) => setForm({ ...form, reference_no: e.target.value })} placeholder="Optional portal reference" className="mt-1 h-9 w-full rounded-lg border border-border/70 bg-background px-3 text-xs text-foreground" />
          </div>
          <div>
            <label htmlFor="app-status" className="text-xs font-medium text-foreground">Current stage</label>
            <select id="app-status" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as ApplicationStatus })} className="mt-1 h-9 w-full rounded-lg border border-border/70 bg-background px-3 text-xs text-foreground">
              {APPLICATION_STATUSES.map((st) => <option key={st} value={st}>{st}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="app-date" className="text-xs font-medium text-foreground">Important date / deadline</label>
            <input id="app-date" type="date" value={form.important_date} onChange={(e) => setForm({ ...form, important_date: e.target.value })} className="mt-1 h-9 w-full rounded-lg border border-border/70 bg-background px-3 text-xs text-foreground" />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="app-notes" className="text-xs font-medium text-foreground">Notes</label>
            <input id="app-notes" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Missing papers, office visited, follow-up reminder..." className="mt-1 h-9 w-full rounded-lg border border-border/70 bg-background px-3 text-xs text-foreground" />
          </div>
          <div className="flex items-center gap-2 sm:col-span-2 lg:col-span-3">
            <button type="submit" className="h-9 rounded-lg bg-emerald-700 px-4 text-xs font-medium text-white hover:bg-emerald-800">Save entry</button>
            <button type="button" onClick={() => setCreating(false)} className="h-9 rounded-lg border border-border/70 px-3 text-xs text-foreground hover:bg-secondary">Cancel</button>
          </div>
        </form>
      )}

      {error && <div className="rounded-lg border border-red-500/30 bg-red-50 p-3 text-xs text-red-700 dark:bg-red-500/10 dark:text-red-300">{error}</div>}

      {loading ? (
        <Skeleton className="h-48 w-full" />
      ) : apps.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-card py-16 text-center">
          <p className="text-sm font-medium text-foreground">No tracked applications yet.</p>
          <p className="mt-1 text-xs text-muted-foreground">Add an application manually or start from any Application Guide.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {apps.map((app) => (
            <div key={app.id} className="rounded-xl border border-border/70 bg-card p-5 shadow-[var(--shadow-card)]">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-semibold text-foreground">{app.scheme_name}</h3>
                    {app.reference_no && (
                      <span className="rounded border border-border/60 bg-secondary/50 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                        Ref: {app.reference_no}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Updated {new Date(app.updated_at).toLocaleDateString('en-IN')}
                    {app.important_date ? ` · Deadline ${app.important_date}` : ''}
                  </p>
                  {app.notes && <p className="mt-2 text-xs text-foreground/85">{app.notes}</p>}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <select
                    aria-label={`Update status for ${app.scheme_name}`}
                    value={app.status}
                    onChange={(e) => handleStatusChange(app, e.target.value as ApplicationStatus)}
                    className={cx(
                      'h-8 rounded-lg border px-2.5 text-xs font-medium focus:outline-none',
                      app.status === 'Approved' && 'border-emerald-600/40 bg-emerald-50 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300',
                      app.status === 'Rejected' && 'border-red-500/40 bg-red-50 text-red-700 dark:bg-red-500/15 dark:text-red-300',
                      app.status !== 'Approved' && app.status !== 'Rejected' && 'border-border/70 bg-background text-foreground'
                    )}
                  >
                    {APPLICATION_STATUSES.map((st) => <option key={st} value={st}>{st}</option>)}
                  </select>
                  <Link to={`/guide?scheme=${encodeURIComponent(app.scheme_id)}`} className="rounded-lg border border-border/70 px-2.5 py-1.5 text-[11px] font-medium text-foreground hover:bg-secondary">
                    Guide
                  </Link>
                  <button type="button" onClick={() => handleDelete(app.id)} aria-label="Delete application" className="rounded-lg p-1.5 text-muted-foreground hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/10">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
              {app.status_history?.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2 border-t border-border/40 pt-3 text-[11px] text-muted-foreground">
                  {app.status_history.slice(-4).map((h, i) => (
                    <span key={i} className="rounded bg-secondary/60 px-2 py-0.5">
                      {h.status} · {new Date(h.at).toLocaleDateString('en-IN')}
                    </span>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
