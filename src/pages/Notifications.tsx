import { useEffect, useState } from 'react';
import { Bell, CheckCheck, Radio, Trash2 } from 'lucide-react';
import { Link } from '../lib/router';
import { useAuth } from '../lib/context/AuthContext';
import { isRealSupabaseUser } from '../lib/settingsApi';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import {
  deleteNotification,
  fetchNotifications,
  fetchSchemeUpdates,
  markAllNotificationsRead,
  markNotificationRead,
  type SchemeUpdate,
  type UserNotification,
} from '../lib/saasApi';
import { PageHeader } from '../components/layout/AppShell';
import { Skeleton, cx } from '../components/ui';

export function Notifications() {
  const { user } = useAuth();
  const [rows, setRows] = useState<UserNotification[]>([]);
  const [updates, setUpdates] = useState<SchemeUpdate[]>([]);
  const [liveStatus, setLiveStatus] = useState<'connecting' | 'live' | 'offline'>(
    isSupabaseConfigured ? 'connecting' : 'offline'
  );
  const [loading, setLoading] = useState(true);
  const [onlyUnread, setOnlyUnread] = useState(false);

  const loadPersonal = () => {
    fetchNotifications(user)
      .then(setRows)
      .finally(() => setLoading(false));
  };

  const loadUpdates = () => {
    fetchSchemeUpdates(20)
      .then(setUpdates)
      .catch(() => {});
  };

  useEffect(() => {
    loadPersonal();
    loadUpdates();
    window.addEventListener('schemeguide_notifications_change', loadPersonal);
    window.addEventListener('schemeguide_scheme_updates_change', loadUpdates);

    const realUser = isRealSupabaseUser(user);
    const channel = isSupabaseConfigured
      ? supabase
          .channel(`sg-notifications-page-live-${realUser ? user!.id : 'anon'}`)
          .on(
            'postgres_changes',
            { event: 'INSERT', schema: 'public', table: 'scheme_updates' },
            (payload) => {
              const incoming = payload.new as SchemeUpdate;
              setUpdates((prev) => [incoming, ...prev.filter((u) => u.id !== incoming.id)].slice(0, 20));
            }
          )
          .on(
            'postgres_changes',
            realUser
              ? { event: 'INSERT', schema: 'public', table: 'user_notifications', filter: `user_id=eq.${user!.id}` }
              : { event: 'INSERT', schema: 'public', table: 'user_notifications' },
            () => {
              if (realUser) loadPersonal();
            }
          )
          .subscribe((status) => {
            if (status === 'SUBSCRIBED') setLiveStatus('live');
            else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') setLiveStatus('offline');
          })
      : null;

    return () => {
      window.removeEventListener('schemeguide_notifications_change', loadPersonal);
      window.removeEventListener('schemeguide_scheme_updates_change', loadUpdates);
      if (channel) void supabase.removeChannel(channel);
    };
  }, [user]);

  const filtered = onlyUnread ? rows.filter((r) => !r.read) : rows;
  const unread = rows.filter((r) => !r.read).length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notifications"
        subtitle="Real-time scheme catalog updates and personal activity alerts from your assessments and applications."
        breadcrumbs={[{ label: 'Overview', to: '/dashboard' }, { label: 'Notifications' }]}
        actions={
          <>
            <span
              className={cx(
                'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium',
                liveStatus === 'live' && 'border-emerald-200 bg-emerald-50 text-emerald-800',
                liveStatus === 'connecting' && 'border-amber-200 bg-amber-50 text-amber-800',
                liveStatus === 'offline' && 'border-border bg-secondary text-muted-foreground'
              )}
            >
              <Radio className={cx('h-3 w-3', liveStatus === 'live' && 'animate-pulse')} />
              {liveStatus === 'live' ? 'Realtime live' : liveStatus === 'connecting' ? 'Connecting…' : 'Offline'}
            </span>
            <Link to="/settings?tab=notifications" className="rounded-lg border border-border/70 bg-background px-3 py-1.5 text-xs font-medium text-foreground hover:bg-secondary">
              Preferences
            </Link>
            {unread > 0 && (
              <button
                type="button"
                onClick={() => markAllNotificationsRead(user)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-800"
              >
                <CheckCheck className="h-3.5 w-3.5" /> Mark all read
              </button>
            )}
          </>
        }
      />

      {/* Live Scheme Catalog Updates (Supabase Realtime + PostgreSQL trigger) */}
      <section className="rounded-xl border border-border/70 bg-card shadow-[var(--shadow-card)]">
        <div className="flex items-center justify-between border-b border-border/50 px-5 py-3.5">
          <div>
            <h2 className="text-sm font-semibold text-foreground">Live Scheme Updates</h2>
            <p className="text-xs text-muted-foreground">
              Automatically streamed whenever schemes or eligibility rules change in the database.
            </p>
          </div>
          <Link to="/discover" className="text-xs font-medium text-emerald-700 hover:underline">
            Explore catalog
          </Link>
        </div>

        {updates.length === 0 ? (
          <div className="px-5 py-8 text-center text-xs text-muted-foreground">
            Connected to live scheme updates — no catalog additions or rule changes have occurred since this feed was enabled.
          </div>
        ) : (
          <div className="divide-y divide-border/50">
            {updates.map((u) => (
              <div key={u.id} className="flex flex-col gap-2 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={cx(
                      'rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase',
                      u.change_type === 'added' ? 'bg-emerald-50 text-emerald-800' : 'bg-blue-50 text-blue-800'
                    )}>
                      {u.change_type === 'added' ? 'New scheme' : 'Updated'}
                    </span>
                    <p className="truncate text-sm font-medium text-foreground">{u.scheme_name}</p>
                  </div>
                  <p className="mt-0.5 text-xs text-muted-foreground">{u.summary}</p>
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  <span className="text-[11px] text-muted-foreground">{new Date(u.created_at).toLocaleString('en-IN')}</span>
                  <Link
                    to={`/guide?scheme=${encodeURIComponent(u.scheme_id)}`}
                    className="rounded-md border border-border/70 px-2.5 py-1 text-[11px] font-medium text-foreground hover:bg-secondary"
                  >
                    View guide
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Personal Notifications */}
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-foreground">Personal Alerts</h2>
        <div className="flex gap-2">
          <button type="button" onClick={() => setOnlyUnread(false)} className={cx('rounded-full border px-3 py-1 text-xs font-medium', !onlyUnread ? 'border-emerald-700 bg-emerald-700 text-white' : 'border-border/70 bg-background text-foreground')}>
            All ({rows.length})
          </button>
          <button type="button" onClick={() => setOnlyUnread(true)} className={cx('rounded-full border px-3 py-1 text-xs font-medium', onlyUnread ? 'border-emerald-700 bg-emerald-700 text-white' : 'border-border/70 bg-background text-foreground')}>
            Unread ({unread})
          </button>
        </div>
      </div>

      {loading ? (
        <Skeleton className="h-44 w-full" />
      ) : filtered.length === 0 ? (
        <div className="flex flex-col items-center rounded-xl border border-dashed border-border bg-card py-12 text-center">
          <Bell className="h-6 w-6 text-muted-foreground" />
          <p className="mt-2 text-sm font-medium text-foreground">No personal alerts yet</p>
          <p className="mt-1 text-xs text-muted-foreground">Completed eligibility assessments and tracked application updates appear here automatically.</p>
        </div>
      ) : (
        <div className="divide-y divide-border/50 rounded-xl border border-border/70 bg-card shadow-[var(--shadow-card)]">
          {filtered.map((n) => (
            <div key={n.id} className={cx('flex items-start justify-between gap-4 p-4', !n.read && 'bg-emerald-50/40')}>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  {!n.read && <span className="h-2 w-2 rounded-full bg-emerald-600" />}
                  <p className="text-sm font-medium text-foreground">{n.title}</p>
                </div>
                {n.body && <p className="mt-1 text-xs text-muted-foreground">{n.body}</p>}
                <p className="mt-1 text-[11px] text-muted-foreground">{new Date(n.created_at).toLocaleString('en-IN')}</p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {!n.read && (
                  <button type="button" onClick={() => markNotificationRead(user, n.id, true)} className="rounded-md border border-border/70 px-2 py-1 text-[11px] font-medium text-foreground hover:bg-secondary">
                    Mark read
                  </button>
                )}
                <button type="button" onClick={() => deleteNotification(user, n.id)} aria-label="Delete notification" className="rounded-md p-1.5 text-muted-foreground hover:bg-red-50 hover:text-red-600">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
