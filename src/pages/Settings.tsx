import { useEffect, useState } from 'react';
import {
  Bell,
  CreditCard,
  Database,
  LifeBuoy,
  Lock,
  SlidersHorizontal,
  User as UserIcon,
} from 'lucide-react';
import { PageHeader } from '../components/layout/AppShell';
import { Card, Skeleton, cx, useToast } from '../components/ui';
import {
  NotificationsPanel,
  PreferencesPanel,
  ProfilePanel,
  SecurityPanel,
} from '../components/settings/AccountPanels';
import {
  BillingPanel,
  PrivacyPanel,
  SupportPanel,
} from '../components/settings/ServicePanels';
import { useAuth } from '../lib/context/AuthContext';
import { useLanguage } from '../lib/i18n';
import { useNavigate, useSearch } from '../lib/router';
import {
  applyVisualPreferences,
  defaultPreferences,
  defaultProfile,
  fetchUserPreferences,
  fetchUserProfile,
  isRealSupabaseUser,
  purgeOwnAccountData,
  saveUserPreferences,
  saveUserProfile,
  sendPasswordResetEmail,
  signOutEverywhere,
  updateUserPassword,
  type UserPreferencesRecord,
  type UserProfileRecord,
} from '../lib/settingsApi';

type TabId =
  | 'profile'
  | 'security'
  | 'notifications'
  | 'preferences'
  | 'privacy'
  | 'billing'
  | 'support';

const TABS: { id: TabId; label: string; icon: typeof UserIcon }[] = [
  { id: 'profile', label: 'Profile', icon: UserIcon },
  { id: 'security', label: 'Account & Security', icon: Lock },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'preferences', label: 'Preferences', icon: SlidersHorizontal },
  { id: 'privacy', label: 'Privacy & Data', icon: Database },
  { id: 'billing', label: 'Payments & Billing', icon: CreditCard },
  { id: 'support', label: 'Help & Support', icon: LifeBuoy },
];

export function Settings() {
  const { user, session, signOut } = useAuth();
  const { setLang, t } = useLanguage();
  const navigate = useNavigate();
  const search = useSearch();
  const push = useToast();

  const [activeTab, setActiveTab] = useState<TabId>(() => {
    const tabParam = new URLSearchParams(search).get('tab');
    if (tabParam && TABS.some((item) => item.id === tabParam)) return tabParam as TabId;
    if (typeof window !== 'undefined' && window.location.hash.includes('type=recovery')) return 'security';
    return 'profile';
  });

  useEffect(() => {
    const tabParam = new URLSearchParams(search).get('tab');
    if (tabParam && TABS.some((item) => item.id === tabParam)) {
      setActiveTab(tabParam as TabId);
    }
  }, [search]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [profile, setProfile] = useState<UserProfileRecord | null>(null);
  const [savedProfile, setSavedProfile] = useState<UserProfileRecord | null>(null);
  const [prefs, setPrefs] = useState<UserPreferencesRecord | null>(null);
  const [savedPrefs, setSavedPrefs] = useState<UserPreferencesRecord | null>(null);

  const notify = (msg: string, tone: 'pass' | 'fail' = 'pass') => {
    push({ msg, tone: tone === 'pass' ? 'success' : 'error' });
  };

  useEffect(() => {
    if (!user) return;
    let mounted = true;
    setLoading(true);
    setLoadError(null);

    Promise.all([fetchUserProfile(user), fetchUserPreferences(user)])
      .then(([prof, prf]) => {
        if (!mounted) return;
        setProfile(prof);
        setSavedProfile(prof);
        setPrefs(prf);
        setSavedPrefs(prf);
        applyVisualPreferences(prf);
        if (prf.updatedAt && prf.preferredLanguage) setLang(prf.preferredLanguage);
      })
      .catch((err) => {
        if (!mounted) return;
        setLoadError((err as Error).message || 'Failed to load account settings.');
        const fallbackProf = defaultProfile(user);
        const fallbackPrefs = defaultPreferences(user.id);
        setProfile(fallbackProf);
        setSavedProfile(fallbackProf);
        setPrefs(fallbackPrefs);
        setSavedPrefs(fallbackPrefs);
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [user]);

  if (!user) return null;

  const syncedToSupabase = isRealSupabaseUser(user);

  const handleSaveProfile = async () => {
    if (!profile) return;
    setSaving(true);
    try {
      const updated = await saveUserProfile(user, profile);
      setProfile(updated);
      setSavedProfile(updated);
      notify('Profile updated and saved.', 'pass');
    } catch (err) {
      notify((err as Error).message || 'Could not save profile.', 'fail');
    } finally {
      setSaving(false);
    }
  };

  const handleSavePrefs = async () => {
    if (!prefs) return;
    setSaving(true);
    try {
      const updated = await saveUserPreferences(user, prefs);
      setPrefs(updated);
      setSavedPrefs(updated);
      setLang(updated.preferredLanguage);
      notify('Preferences saved.', 'pass');
    } catch (err) {
      notify((err as Error).message || 'Could not save preferences.', 'fail');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fp-fade-in space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageHeader
          title={t.settings.title}
          subtitle={t.settings.subtitle}
          breadcrumbs={[{ label: t.shell.dashboard, to: '/dashboard' }, { label: t.shell.settings }]}
        />
        <span
          className={cx(
            'mt-1 inline-flex shrink-0 items-center rounded-full border px-3 py-1 text-[11px] font-semibold',
            syncedToSupabase
              ? 'border-pass/40 bg-pass-050 text-pass'
              : 'border-review/40 bg-review-050 text-review',
          )}
        >
          {syncedToSupabase ? t.settings.synced : t.settings.localMode}
        </span>
      </div>

      {loadError && (
        <div role="alert" className="rounded-[8px] border border-fail/40 bg-fail-050 px-4 py-3 text-xs text-fail">
          {loadError}
        </div>
      )}

      <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
        {/* Navigation: horizontal scroll on mobile, left sidebar on desktop */}
        <nav
          aria-label="Settings sections"
          className="flex gap-1.5 overflow-x-auto pb-1 lg:w-64 lg:shrink-0 lg:flex-col lg:overflow-visible lg:pb-0"
        >
          {TABS.map(({ id, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                aria-current={active ? 'page' : undefined}
                className={cx(
                  'flex shrink-0 items-center gap-2.5 rounded-[8px] px-3.5 py-2.5 text-left text-sm font-medium transition-colors',
                  active
                    ? 'bg-brand-050 text-brand'
                    : 'text-ink-700 hover:bg-surface-sunken',
                )}
              >
                <Icon className={cx('h-4 w-4 shrink-0', active ? 'text-brand' : 'text-faint')} aria-hidden="true" />
                <span className="whitespace-nowrap">{t.settings.tabs[id]}</span>
              </button>
            );
          })}
        </nav>

        {/* Active Panel */}
        <Card className="min-w-0 flex-1 p-5 sm:p-6">
          {loading || !profile || !savedProfile || !prefs || !savedPrefs ? (
            <div className="space-y-4">
              <Skeleton className="h-6 w-48" />
              <Skeleton className="h-4 w-80" />
              <div className="grid gap-4 pt-2 sm:grid-cols-2">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            </div>
          ) : (
            <>
              {activeTab === 'profile' && (
                <ProfilePanel
                  profile={profile}
                  savedProfile={savedProfile}
                  user={user}
                  saving={saving}
                  onChange={setProfile}
                  onSave={handleSaveProfile}
                  onReset={() => setProfile(savedProfile)}
                />
              )}

              {activeTab === 'security' && (
                <SecurityPanel
                  user={user}
                  session={session}
                  onChangePassword={async (pw) => {
                    await updateUserPassword(pw);
                    notify('Password updated successfully.', 'pass');
                  }}
                  onResetPassword={async () => {
                    await sendPasswordResetEmail(user.email || '');
                    notify('Password reset link sent to your email.', 'pass');
                  }}
                  onSignOutCurrent={async () => {
                    await signOut();
                    navigate('/');
                  }}
                  onSignOutAll={async () => {
                    await signOutEverywhere();
                    notify('Signed out from all active sessions.', 'pass');
                    navigate('/');
                  }}
                  onPurgeData={async () => {
                    await purgeOwnAccountData(user);
                    notify('Your account data has been cleared.', 'pass');
                    navigate('/');
                  }}
                />
              )}

              {activeTab === 'notifications' && (
                <NotificationsPanel
                  prefs={prefs}
                  savedPrefs={savedPrefs}
                  saving={saving}
                  onChange={setPrefs}
                  onSave={handleSavePrefs}
                  onReset={() => setPrefs(savedPrefs)}
                />
              )}

              {activeTab === 'preferences' && (
                <PreferencesPanel
                  prefs={prefs}
                  savedPrefs={savedPrefs}
                  saving={saving}
                  onChange={setPrefs}
                  onSave={handleSavePrefs}
                  onReset={() => setPrefs(savedPrefs)}
                />
              )}

              {activeTab === 'privacy' && (
                <PrivacyPanel
                  user={user}
                  onToast={notify}
                  onOpenSecurity={() => setActiveTab('security')}
                />
              )}

              {activeTab === 'billing' && (
                <BillingPanel
                  prefs={prefs}
                  onToast={notify}
                  onSaveUpiVpa={async (vpa) => {
                    const next = { ...prefs, preferredUpiVpa: vpa };
                    const updated = await saveUserPreferences(user, next);
                    setPrefs(updated);
                    setSavedPrefs(updated);
                    notify(vpa ? 'Preferred UPI ID saved for YouPI.' : 'Preferred UPI ID removed.', 'pass');
                  }}
                />
              )}

              {activeTab === 'support' && <SupportPanel user={user} onToast={notify} />}
            </>
          )}
        </Card>
      </div>
    </div>
  );
}
