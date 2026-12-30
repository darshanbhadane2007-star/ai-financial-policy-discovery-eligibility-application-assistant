import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Bell,
  BookOpen,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Compass,
  FileCheck2,
  FolderLock,
  HelpCircle,
  LayoutDashboard,
  LogOut,
  Menu,
  Scale,
  Search,
  Settings,
  ShieldCheck,
  User as UserIcon,
  X,
} from 'lucide-react';
import { Link, useLocation, useNavigate, useSearch } from '../../lib/router';
import { useAuth } from '../../lib/context/AuthContext';
import { LANG_OPTIONS, useLanguage, type AppLang } from '../../lib/i18n';
import { supabase, isSupabaseConfigured } from '../../lib/supabase';
import { isRealSupabaseUser } from '../../lib/settingsApi';
import {
  fetchNotifications,
  loadCompareIds,
  queryCatalogSchemes,
  type CatalogScheme,
} from '../../lib/saasApi';
import { Icon, cx, useToast } from '../ui';

const NAV_PRIMARY = [
  { to: '/dashboard', label: 'Overview', icon: LayoutDashboard },
  { to: '/discover', label: 'Scheme Discovery', icon: Compass },
  { to: '/eligibility', label: 'Eligibility Assessment', icon: ShieldCheck },
  { to: '/compare', label: 'Compare Schemes', icon: Scale },
  { to: '/applications', label: 'My Applications', icon: FileCheck2 },
  { to: '/guide', label: 'Application Guide', icon: BookOpen },
  { to: '/vault', label: 'Document Vault', icon: FolderLock },
  { to: '/saved', label: 'Saved Schemes', icon: Bookmark },
];

const NAV_SECONDARY = [
  { to: '/notifications', label: 'Notifications', icon: Bell },
  { to: '/settings', label: 'Settings', icon: Settings },
  { to: '/settings?tab=support', label: 'Help & Support', icon: HelpCircle },
];

export function Wordmark({ compact }: { compact?: boolean }) {
  return (
    <Link to="/dashboard" className="flex items-center gap-2.5 overflow-hidden">
      <img
        src="/logo.svg"
        alt="SchemeGuide"
        className="h-8 w-8 shrink-0 rounded-lg border border-border bg-white object-contain p-0.5"
      />
      {!compact && (
        <span className="min-w-0 leading-tight">
          <span className="block truncate text-[14px] font-semibold tracking-tight text-foreground">
            SchemeGuide
          </span>
          <span className="block truncate text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
            Benefits Intelligence
          </span>
        </span>
      )}
    </Link>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const path = useLocation();
  const search = useSearch();
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const pushToast = useToast();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem('schemeguide_sidebar') === 'collapsed';
    } catch {
      return false;
    }
  });
  const [unreadCount, setUnreadCount] = useState(0);
  const [compareCount, setCompareCount] = useState(() => loadCompareIds().length);

  useEffect(() => {
    try {
      localStorage.setItem('schemeguide_sidebar', collapsed ? 'collapsed' : 'open');
    } catch {
      // ignore
    }
  }, [collapsed]);

  useEffect(() => {
    let active = true;
    const loadNotifs = () => {
      fetchNotifications(user)
        .then((rows) => {
          if (active) setUnreadCount(rows.filter((r) => !r.read).length);
        })
        .catch(() => {});
    };
    const loadCmp = () => setCompareCount(loadCompareIds().length);
    loadNotifs();
    loadCmp();
    window.addEventListener('schemeguide_notifications_change', loadNotifs);
    window.addEventListener('schemeguide_compare_change', loadCmp);

    // Real-time Supabase channel scoped to current user (no re-subscribe on route change)
    const realUser = isRealSupabaseUser(user);
    const channel = isSupabaseConfigured
      ? supabase
          .channel(`sg-realtime-bell-${realUser ? user!.id : 'anon'}`)
          .on(
            'postgres_changes',
            { event: 'INSERT', schema: 'public', table: 'scheme_updates' },
            (payload) => {
              const row = payload.new as { scheme_name?: string; change_type?: string };
              if (active) {
                pushToast({
                  msg: `Scheme ${row.change_type === 'added' ? 'added' : 'updated'}: ${row.scheme_name || 'Catalog updated'}`,
                  tone: 'info',
                });
                window.dispatchEvent(new Event('schemeguide_scheme_updates_change'));
              }
            }
          )
          .on(
            'postgres_changes',
            realUser
              ? { event: 'INSERT', schema: 'public', table: 'user_notifications', filter: `user_id=eq.${user!.id}` }
              : { event: 'INSERT', schema: 'public', table: 'user_notifications' },
            () => {
              if (realUser) loadNotifs();
            }
          )
          .subscribe()
      : null;

    return () => {
      active = false;
      window.removeEventListener('schemeguide_notifications_change', loadNotifs);
      window.removeEventListener('schemeguide_compare_change', loadCmp);
      if (channel) void supabase.removeChannel(channel);
    };
  }, [user]);

  const userDisplayName =
    user?.user_metadata?.full_name || user?.email?.split('@')[0] || 'Citizen';
  const userEmail = user?.email || '';
  const userInitials = userDisplayName
    .split(' ')
    .map((n: string) => n[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const renderNavItem = (
    n: { to: string; label: string; icon: typeof LayoutDashboard },
    isCompact: boolean
  ) => {
    const isSupport = n.to.includes('tab=support');
    const isActive = isSupport
      ? path === '/settings' && search.includes('tab=support')
      : n.to === '/settings'
        ? path === '/settings' && !search.includes('tab=support')
        : path === n.to || (n.to !== '/dashboard' && path.startsWith(n.to + '/'));
    const IconComp = n.icon;
    const badge =
      n.to === '/notifications' && unreadCount > 0
        ? unreadCount
        : n.to === '/compare' && compareCount > 0
          ? compareCount
          : null;

    return (
      <Link
        key={n.to}
        to={n.to}
        onClick={() => setMobileOpen(false)}
        title={isCompact ? n.label : undefined}
        className={cx(
          'group flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors',
          isCompact && 'justify-center px-2',
          isActive
            ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300'
            : 'text-foreground/75 hover:bg-secondary hover:text-foreground'
        )}
      >
        <IconComp
          className={cx(
            'h-4 w-4 shrink-0',
            isActive
              ? 'text-emerald-700 dark:text-emerald-300'
              : 'text-muted-foreground group-hover:text-foreground'
          )}
        />
        {!isCompact && <span className="flex-1 truncate">{n.label}</span>}
        {!isCompact && badge !== null && (
          <span className="rounded-full bg-emerald-600 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-white">
            {badge}
          </span>
        )}
      </Link>
    );
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Desktop Sidebar */}
      <aside
        className={cx(
          'fixed inset-y-0 left-0 z-30 hidden flex-col border-r border-border/60 bg-sidebar transition-[width] duration-200 lg:flex',
          collapsed ? 'w-[72px]' : 'w-64'
        )}
      >
        <div className={cx('flex h-16 items-center border-b border-border/40 px-4', collapsed ? 'justify-center px-2' : 'justify-between')}>
          <Wordmark compact={collapsed} />
          {!collapsed && (
            <button
              type="button"
              onClick={() => setCollapsed(true)}
              aria-label="Collapse sidebar"
              className="rounded-md p-1 text-muted-foreground transition hover:bg-secondary hover:text-foreground"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
          )}
        </div>
        {collapsed && (
          <div className="flex justify-center pt-2">
            <button
              type="button"
              onClick={() => setCollapsed(false)}
              aria-label="Expand sidebar"
              className="rounded-md p-1 text-muted-foreground transition hover:bg-secondary hover:text-foreground"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        )}

        <div className="flex flex-1 flex-col gap-5 overflow-y-auto px-3 py-4">
          <nav className="flex flex-col gap-0.5" aria-label="Primary navigation">
            {!collapsed && (
              <p className="mb-1.5 px-2.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Workspace
              </p>
            )}
            {NAV_PRIMARY.map((n) => renderNavItem(n, collapsed))}
          </nav>

          <nav className="flex flex-col gap-0.5" aria-label="Account navigation">
            {!collapsed && (
              <p className="mb-1.5 px-2.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Account
              </p>
            )}
            {NAV_SECONDARY.map((n) => renderNavItem(n, collapsed))}
          </nav>
        </div>

        {/* User profile footer */}
        <div className="border-t border-border/40 p-3">
          <div className={cx('flex items-center gap-2.5 rounded-lg p-1.5', collapsed && 'justify-center')}>
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-xs font-semibold text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300">
              {userInitials}
            </span>
            {!collapsed && (
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-foreground">{userDisplayName}</p>
                {userEmail && <p className="truncate text-[11px] text-muted-foreground">{userEmail}</p>}
              </div>
            )}
            {!collapsed && (
              <button
                type="button"
                onClick={async () => {
                  await signOut();
                  navigate('/');
                }}
                aria-label="Sign out"
                title="Sign out"
                className="rounded-md p-1.5 text-muted-foreground transition hover:bg-secondary hover:text-foreground"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-black/50 backdrop-blur-[1px]" onClick={() => setMobileOpen(false)} />
          <aside className="relative flex h-full w-72 flex-col border-r border-border/60 bg-sidebar">
            <div className="flex h-16 items-center justify-between border-b border-border/40 px-4">
              <Wordmark />
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close menu"
                className="rounded-md p-1.5 text-muted-foreground hover:bg-secondary"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex flex-1 flex-col gap-5 overflow-y-auto px-3 py-4">
              <nav className="flex flex-col gap-0.5">{NAV_PRIMARY.map((n) => renderNavItem(n, false))}</nav>
              <nav className="flex flex-col gap-0.5">{NAV_SECONDARY.map((n) => renderNavItem(n, false))}</nav>
            </div>
          </aside>
        </div>
      )}

      {/* Main content */}
      <div className={cx('transition-[padding] duration-200', collapsed ? 'lg:pl-[72px]' : 'lg:pl-64')}>
        <TopBar onMenu={() => setMobileOpen(true)} unreadCount={unreadCount} />
        <main className="mx-auto max-w-[1360px] px-4 py-6 sm:px-6 lg:px-8">{children}</main>
      </div>
    </div>
  );
}

function TopBar({ onMenu, unreadCount }: { onMenu: () => void; unreadCount: number }) {
  const navigate = useNavigate();
  const { user, signOut } = useAuth();
  const { lang, setLang, t } = useLanguage();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  const userDisplayName =
    user?.user_metadata?.full_name || user?.email?.split('@')[0] || 'Citizen';
  const userInitials = userDisplayName
    .split(' ')
    .map((n: string) => n[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-border/50 bg-background/90 px-4 backdrop-blur sm:px-6 lg:px-8">
      <button
        type="button"
        onClick={onMenu}
        className="rounded-md p-2 text-foreground/80 hover:bg-secondary lg:hidden"
        aria-label="Open menu"
      >
        <Menu className="h-5 w-5" />
      </button>
      <div className="lg:hidden">
        <Wordmark compact />
      </div>

      {/* Global Search across live 4,699 catalog */}
      <div className="flex flex-1 justify-start">
        <SchemeSearch />
      </div>

      <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
        <select
          aria-label="Select application language"
          value={lang}
          onChange={(e) => setLang(e.target.value as AppLang)}
          className="hidden h-9 rounded-lg border border-border/60 bg-background px-2.5 text-xs font-medium text-foreground focus:border-emerald-600 focus:outline-none sm:inline-flex"
        >
          {LANG_OPTIONS.map((opt) => (
            <option key={opt.code} value={opt.code}>
              {opt.native}
            </option>
          ))}
        </select>

        <Link
          to="/notifications"
          aria-label="Notifications"
          className="relative flex h-9 w-9 items-center justify-center rounded-lg border border-border/60 bg-background text-foreground/80 transition hover:bg-secondary hover:text-foreground"
        >
          <Bell className="h-4 w-4" />
          {unreadCount > 0 && (
            <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-emerald-600 px-1 text-[10px] font-bold text-white">
              {unreadCount > 9 ? '9+' : unreadCount}
            </span>
          )}
        </Link>

        {/* User profile dropdown */}
        <div ref={menuRef} className="relative">
          <button
            type="button"
            onClick={() => setMenuOpen((o) => !o)}
            aria-expanded={menuOpen}
            className="flex h-9 items-center gap-2 rounded-lg border border-border/60 bg-background px-2 text-xs font-medium text-foreground transition hover:bg-secondary"
          >
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-100 text-[11px] font-semibold text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300">
              {userInitials}
            </span>
            <span className="hidden max-w-[120px] truncate sm:inline">{userDisplayName}</span>
          </button>

          {menuOpen && (
            <div className="absolute right-0 top-[calc(100%+6px)] z-50 w-56 rounded-xl border border-border/70 bg-popover p-1.5 shadow-[var(--shadow-lift)]">
              <div className="border-b border-border/50 px-2.5 py-2">
                <p className="truncate text-xs font-semibold text-foreground">{userDisplayName}</p>
                {user?.email && <p className="truncate text-[11px] text-muted-foreground">{user.email}</p>}
              </div>
              <button
                type="button"
                onClick={() => { setMenuOpen(false); navigate('/settings'); }}
                className="mt-1 flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-foreground hover:bg-secondary"
              >
                <UserIcon className="h-3.5 w-3.5 text-muted-foreground" /> Profile & Settings
              </button>
              <button
                type="button"
                onClick={() => { setMenuOpen(false); navigate('/payment/history'); }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-foreground hover:bg-secondary"
              >
                <FileCheck2 className="h-3.5 w-3.5 text-muted-foreground" /> Payment Receipts
              </button>
              <button
                type="button"
                onClick={async () => {
                  setMenuOpen(false);
                  await signOut();
                  navigate('/');
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10"
              >
                <LogOut className="h-3.5 w-3.5" /> {t.nav.signOut}
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}

/* Global scheme search — debounced against all 4,699 Supabase rows + ⌘K */
export function SchemeSearch() {
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [items, setItems] = useState<CatalogScheme[]>([]);
  const [active, setActive] = useState(0);
  const wrapRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open || !q.trim()) {
      setItems([]);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    const timer = window.setTimeout(async () => {
      try {
        const res = await queryCatalogSchemes({ q: q.trim(), limit: 6 });
        if (!cancelled) {
          setItems(res.items);
          setActive(0);
        }
      } catch {
        if (!cancelled) setItems([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 220);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [q, open]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('mousedown', onClick);
    return () => window.removeEventListener('mousedown', onClick);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
        setOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const go = (schemeId: string) => {
    setOpen(false);
    setQ('');
    navigate(`/guide?scheme=${encodeURIComponent(schemeId)}`);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((a) => Math.min(a + 1, Math.max(items.length - 1, 0)));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (!loading && items[active]) go(items[active].scheme_id);
      else if (q.trim()) {
        setOpen(false);
        navigate(`/discover?q=${encodeURIComponent(q.trim())}`);
      }
    } else if (e.key === 'Escape') {
      setOpen(false);
      inputRef.current?.blur();
    }
  };

  return (
    <div ref={wrapRef} className="relative w-full max-w-md">
      <div
        className={cx(
          'flex h-9 items-center gap-2 rounded-lg border bg-background px-3 transition-colors',
          open ? 'border-emerald-600 ring-2 ring-emerald-600/15' : 'border-border/60 hover:border-border'
        )}
      >
        <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        <input
          ref={inputRef}
          value={q}
          onChange={(e) => { setQ(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          placeholder="Search 4,699 schemes, ministries..."
          aria-label="Global scheme search"
          className="w-full bg-transparent text-xs text-foreground placeholder:text-muted-foreground focus:outline-none"
        />
        <kbd className="hidden shrink-0 rounded border border-border/70 bg-zinc-100 px-1.5 py-0.5 font-mono text-[10px] font-medium text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300 sm:block">
          ⌘K
        </kbd>
      </div>

      {open && q.trim().length > 0 && (
        <div className="absolute left-0 right-0 top-[calc(100%+6px)] z-50 overflow-hidden rounded-xl border border-border/70 bg-popover shadow-[var(--shadow-lift)]">
          <p className="border-b border-border/50 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            {loading ? 'Searching catalog…' : `${items.length} quick result${items.length === 1 ? '' : 's'}`}
          </p>
          {!loading && items.length === 0 ? (
            <div className="px-3 py-4 text-center text-xs text-muted-foreground">
              No matches for “{q}”. Press Enter to search Discovery.
            </div>
          ) : (
            <ul className="max-h-72 overflow-y-auto py-1">
              {items.map((s, i) => (
                <li key={s.scheme_id}>
                  <button
                    type="button"
                    onMouseEnter={() => setActive(i)}
                    onMouseDown={(e) => { e.preventDefault(); go(s.scheme_id); }}
                    className={cx(
                      'flex w-full items-start justify-between gap-3 px-3 py-2 text-left transition-colors',
                      i === active ? 'bg-emerald-50 dark:bg-emerald-500/15' : 'hover:bg-secondary'
                    )}
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-xs font-medium text-foreground">{s.name}</span>
                      <span className="block truncate text-[11px] text-muted-foreground">
                        {s.ministry || s.category || 'Government Scheme'}
                      </span>
                    </span>
                    <span className="shrink-0 rounded border border-border/60 px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                      {s.category === 'National Scheme' ? 'National' : 'State'}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              setOpen(false);
              navigate(`/discover?q=${encodeURIComponent(q.trim())}`);
            }}
            className="flex w-full items-center justify-between border-t border-border/50 px-3 py-2 text-[11px] font-medium text-emerald-700 hover:bg-secondary dark:text-emerald-300"
          >
            <span>Open full results in Scheme Discovery</span>
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}

/* Reusable PageHeader with breadcrumbs */
export function PageHeader({
  title,
  subtitle,
  breadcrumbs,
  actions,
}: {
  title: string;
  subtitle?: string;
  breadcrumbs?: { label: string; to?: string }[];
  actions?: ReactNode;
}) {
  return (
    <div className="mb-6">
      {breadcrumbs && (
        <nav className="mb-1.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground" aria-label="Breadcrumb">
          {breadcrumbs.map((b, i) => (
            <span key={i} className="flex items-center gap-1.5">
              {b.to ? (
                <Link to={b.to} className="hover:text-foreground">{b.label}</Link>
              ) : (
                <span className="font-medium text-foreground">{b.label}</span>
              )}
              {i < breadcrumbs.length - 1 && <ChevronRight className="h-3 w-3 opacity-60" />}
            </span>
          ))}
        </nav>
      )}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">{title}</h1>
          {subtitle && <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{subtitle}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </div>
  );
}

/* Legacy assessment workflow stepper (kept for /assessment/* routes) */
const STEPS = [
  { key: 'upload', label: 'Upload' },
  { key: 'processing', label: 'Processing' },
  { key: 'extraction', label: 'Review facts' },
  { key: 'schemes', label: 'Schemes' },
];
export function Stepper({ current, caseId }: { current: string; caseId: string }) {
  const navigate = useNavigate();
  const curIdx = STEPS.findIndex((s) => s.key === current);
  return (
    <ol className="mb-6 flex items-center gap-2 overflow-x-auto rounded-xl border border-border/60 bg-card p-2">
      {STEPS.map((s, i) => {
        const done = i < curIdx;
        const active = i === curIdx;
        return (
          <li key={s.key} className="flex flex-1 items-center gap-2">
            <button
              type="button"
              onClick={() => done && navigate(`/assessment/${caseId}/${s.key}`)}
              className={cx(
                'flex flex-1 items-center gap-2 rounded-lg px-3 py-2 text-sm transition-colors',
                active && 'bg-emerald-50 font-semibold text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300',
                done && 'text-foreground hover:bg-secondary',
                !active && !done && 'text-muted-foreground'
              )}
            >
              <span
                className={cx(
                  'flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold',
                  done && 'bg-emerald-600 text-white',
                  active && 'bg-emerald-700 text-white',
                  !active && !done && 'border border-border text-muted-foreground'
                )}
              >
                {done ? <Icon name="check" size={13} /> : i + 1}
              </span>
              <span className="whitespace-nowrap">{s.label}</span>
            </button>
            {i < STEPS.length - 1 && <Icon name="chevron" size={14} className="shrink-0 text-muted-foreground" />}
          </li>
        );
      })}
    </ol>
  );
}
