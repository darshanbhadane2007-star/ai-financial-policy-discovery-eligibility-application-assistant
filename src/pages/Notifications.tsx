import { useEffect, useState } from 'react';
import { Bell, CheckCheck, Trash2 } from 'lucide-react';
import { Link } from '../lib/router';
import { useAuth } from '../lib/context/AuthContext';
import {
  deleteNotification,
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  type UserNotification,
} from '../lib/saasApi';
import { PageHeader } from '../components/layout/AppShell';
import { Skeleton, cx } from '../components/ui';

export function Notifications() {
  const { user } = useAuth();
  const [rows, setRows] = useState<UserNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [onlyUnread, setOnlyUnread] = useState(false);

  const load = () => {
    fetchNotifications(user)
      .then(setRows)
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
    window.addEventListener('schemeguide_notifications_change', load);
    return () => window.removeEventListener('schemeguide_notifications_change', load);
  }, [user]);

  const filtered = onlyUnread ? rows.filter((r) => !r.read) : rows;
  const unread = rows.filter((r) => !r.read).length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notifications"
        subtitle="Real updates from your assessments, saved schemes, and tracked applications. No fabricated government alerts."
        breadcrumbs={[{ label: 'Overview', to: '/dashboard' }, { label: 'Notifications' }]}
        actions={
          <>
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

      <div className="flex gap-2">
        <button type="button" onClick={() => setOnlyUnread(false)} className={cx('rounded-full border px-3 py-1 text-xs font-medium', !onlyUnread ? 'border-emerald-700 bg-emerald-700 text-white' : 'border-border/70 bg-background text-foreground')}>
          All ({rows.length})
        </button>
        <button type="button" onClick={() => setOnlyUnread(true)} className={cx('rounded-full border px-3 py-1 text-xs font-medium', onlyUnread ? 'border-emerald-700 bg-emerald-700 text-white' : 'border-border/70 bg-background text-foreground')}>
          Unread ({unread})
        </button>
      </div>

      {loading ? (
        <Skeleton className="h-44 w-full" />
      ) : filtered.length === 0 ? (
        <div className="flex flex-col items-center rounded-xl border border-dashed border-border bg-card py-16 text-center">
          <Bell className="h-7 w-7 text-muted-foreground" />
          <p className="mt-2 text-sm font-medium text-foreground">No notifications</p>
          <p className="mt-1 text-xs text-muted-foreground">Completed assessments and tracked reminders will show up here.</p>
        </div>
      ) : (
        <div className="divide-y divide-border/50 rounded-xl border border-border/70 bg-card shadow-[var(--shadow-card)]">
          {filtered.map((n) => (
            <div key={n.id} className={cx('flex items-start justify-between gap-4 p-4', !n.read && 'bg-emerald-50/40 dark:bg-emerald-500/5')}>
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
                <button type="button" onClick={() => deleteNotification(user, n.id)} aria-label="Delete notification" className="rounded-md p-1.5 text-muted-foreground hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/10">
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
