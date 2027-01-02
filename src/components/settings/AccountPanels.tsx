import { useEffect, useRef, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import {
  AlertTriangle,
  Camera,
  Check,
  KeyRound,
  LogOut,
  Mail,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { Button, Card, cx } from '../ui';
import {
  INDIAN_STATES,
  SCHEME_CATEGORIES,
  type FontScale,
  type PreferredLanguage,
  type UserPreferencesRecord,
  type UserProfileRecord,
  validateProfile,
} from '../../lib/settingsApi';
import { LANG_OPTIONS, hasFullTranslationPack } from '../../lib/i18n';
import { isSupabaseConfigured } from '../../lib/supabase';

const INPUT_CLS =
  'w-full rounded-[6px] border border-line/60 bg-canvas px-3 py-2 text-sm text-ink placeholder:text-faint transition focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20 disabled:cursor-not-allowed disabled:bg-surface-sunken disabled:text-muted';

export function ToggleRow({
  id,
  title,
  description,
  checked,
  onChange,
}: {
  id: string;
  title: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <div className="flex items-start justify-between gap-4 py-3.5">
      <label htmlFor={id} className="cursor-pointer pr-2">
        <span className="block text-sm font-medium text-ink">{title}</span>
        <span className="mt-0.5 block text-xs leading-relaxed text-muted">{description}</span>
      </label>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={cx(
          'relative mt-0.5 inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
          checked ? 'border-brand bg-brand' : 'border-line/50 bg-surface-sunken',
        )}
      >
        <span
          className={cx(
            'inline-block h-4 w-4 rounded-full bg-white shadow transition-transform',
            checked ? 'translate-x-5' : 'translate-x-1',
          )}
        />
      </button>
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  requireText,
  danger,
  busy,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  requireText?: string;
  danger?: boolean;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const [typed, setTyped] = useState('');
  useEffect(() => {
    if (!open) {
      setTyped('');
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, busy, onCancel]);
  if (!open) return null;
  const disabled = busy || (requireText ? typed.trim() !== requireText : false);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs" role="dialog" aria-modal="true" aria-labelledby="confirm-dialog-title">
      <Card className="w-full max-w-md border border-line bg-canvas p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            {danger && (
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-fail-050 text-fail">
                <AlertTriangle className="h-4 w-4" aria-hidden="true" />
              </span>
            )}
            <h3 id="confirm-dialog-title" className="text-base font-semibold text-ink">{title}</h3>
          </div>
          <button type="button" onClick={onCancel} aria-label="Close dialog" className="rounded p-1 text-muted hover:bg-surface-sunken hover:text-ink">
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-3 text-sm leading-relaxed text-muted">{description}</p>

        {requireText && (
          <div className="mt-4">
            <label htmlFor="confirm-typed-input" className="block text-xs font-medium text-ink-700">
              Type <span className="font-mono font-semibold text-ink">{requireText}</span> to confirm
            </label>
            <input
              id="confirm-typed-input"
              type="text"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              placeholder={requireText}
              className={cx(INPUT_CLS, 'mt-1.5 font-mono')}
              autoComplete="off"
            />
          </div>
        )}

        <div className="mt-6 flex justify-end gap-2">
          <Button variant="secondary" onClick={onCancel} disabled={busy}>Cancel</Button>
          <Button
            onClick={() => {
              setTyped('');
              onConfirm();
            }}
            disabled={disabled}
            className={danger ? 'border-fail bg-fail text-white hover:bg-fail/90' : undefined}
          >
            {busy ? 'Processing…' : confirmLabel}
          </Button>
        </div>
      </Card>
    </div>
  );
}

// ─── A. Profile Settings ───────────────────────────────────────────────────
export function ProfilePanel({
  profile,
  savedProfile,
  user,
  saving,
  onChange,
  onSave,
  onReset,
}: {
  profile: UserProfileRecord;
  savedProfile: UserProfileRecord;
  user: User;
  saving: boolean;
  onChange: (next: UserProfileRecord) => void;
  onSave: () => void;
  onReset: () => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const isOAuth = Boolean(user.app_metadata?.provider && user.app_metadata.provider !== 'email');
  const dirty = JSON.stringify(profile) !== JSON.stringify(savedProfile);

  const initials = (profile.fullName || user.email || 'U')
    .split(/\s+/)
    .map((n) => n[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const handleAvatar = (file?: File | null) => {
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setErrors((e) => ({ ...e, avatarUrl: 'Upload a PNG, JPEG, or WebP image.' }));
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setErrors((e) => ({ ...e, avatarUrl: 'Image must be 2 MB or smaller.' }));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setErrors((e) => ({ ...e, avatarUrl: '' }));
        onChange({ ...profile, avatarUrl: reader.result });
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const errs = validateProfile(profile);
    setErrors(errs);
    if (Object.keys(errs).length === 0) onSave();
  };

  const field = (key: keyof UserProfileRecord, label: string, opts?: { type?: string; placeholder?: string; disabled?: boolean; span?: boolean; helper?: string }) => (
    <div className={cx('space-y-1', opts?.span && 'sm:col-span-2')}>
      <label htmlFor={`profile-${key}`} className="block text-xs font-semibold text-ink-700">
        {label}
      </label>
      <input
        id={`profile-${key}`}
        type={opts?.type || 'text'}
        value={profile[key] || ''}
        disabled={opts?.disabled}
        placeholder={opts?.placeholder}
        onChange={(e) => {
          onChange({ ...profile, [key]: e.target.value });
          if (errors[key]) setErrors((prev) => ({ ...prev, [key]: '' }));
        }}
        className={cx(INPUT_CLS, errors[key] && 'border-fail focus:border-fail focus:ring-fail/20')}
      />
      {errors[key] && <p className="text-xs text-fail">{errors[key]}</p>}
      {!errors[key] && opts?.helper && <p className="text-xs text-muted">{opts.helper}</p>}
    </div>
  );

  return (
    <form onSubmit={handleSubmit} className="space-y-6" noValidate>
      <div>
        <h2 className="font-display text-lg font-semibold text-ink">Profile Settings</h2>
        <p className="mt-1 text-sm text-muted">Manage your personal details, contact number, and residential location.</p>
      </div>

      {/* Avatar row */}
      <div className="flex flex-wrap items-center gap-4 border-b border-line/30 pb-5">
        {profile.avatarUrl ? (
          <img src={profile.avatarUrl} alt="Profile avatar" className="h-16 w-16 rounded-full border border-line object-cover" />
        ) : (
          <span className="flex h-16 w-16 items-center justify-center rounded-full border border-line bg-brand-050 font-display text-lg font-bold text-brand">
            {initials}
          </span>
        )}
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => handleAvatar(e.target.files?.[0])} />
            <Button type="button" variant="secondary" size="sm" onClick={() => fileRef.current?.click()}>
              <Camera className="h-3.5 w-3.5" aria-hidden="true" /> Upload photo
            </Button>
            {profile.avatarUrl && (
              <Button type="button" variant="ghost" size="sm" onClick={() => onChange({ ...profile, avatarUrl: '' })}>
                Remove
              </Button>
            )}
          </div>
          <p className="text-xs text-muted">PNG, JPEG, or WebP · Max 2 MB.</p>
          {errors.avatarUrl && <p className="text-xs text-fail">{errors.avatarUrl}</p>}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {field('fullName', 'Full name *', { placeholder: 'Enter your full legal name' })}
        {field('email', 'Email address', {
          type: 'email',
          disabled: isOAuth,
          helper: isOAuth ? 'Managed by your Google sign-in account.' : undefined,
        })}
        {field('phone', 'Mobile number', { type: 'tel', placeholder: '+91 9876543210' })}
        {field('dateOfBirth', 'Date of birth', { type: 'date' })}

        <div className="space-y-1">
          <label htmlFor="profile-gender" className="block text-xs font-semibold text-ink-700">Gender</label>
          <select
            id="profile-gender"
            value={profile.gender}
            onChange={(e) => onChange({ ...profile, gender: e.target.value })}
            className={INPUT_CLS}
          >
            <option value="">Prefer not to say</option>
            <option value="female">Female</option>
            <option value="male">Male</option>
            <option value="other">Other</option>
          </select>
        </div>

        {field('occupation', 'Occupation', { placeholder: 'e.g., Farmer, Student, Artisan' })}
        {field('addressLine', 'Address line', { span: true, placeholder: 'House/Flat no., Street, Village or Locality' })}
        {field('district', 'District', { placeholder: 'e.g., Pune' })}

        <div className="space-y-1">
          <label htmlFor="profile-state" className="block text-xs font-semibold text-ink-700">State / UT</label>
          <select
            id="profile-state"
            value={profile.state}
            onChange={(e) => onChange({ ...profile, state: e.target.value })}
            className={INPUT_CLS}
          >
            <option value="">Select state</option>
            {INDIAN_STATES.filter((s) => s !== 'All India').map((st) => (
              <option key={st} value={st}>{st}</option>
            ))}
          </select>
        </div>

        {field('pincode', 'PIN code', { placeholder: '411001' })}
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line/30 pt-4">
        <Button type="button" variant="secondary" disabled={!dirty || saving} onClick={() => { setErrors({}); onReset(); }}>
          Cancel
        </Button>
        <Button type="submit" disabled={!dirty || saving}>
          {saving ? 'Saving…' : 'Save profile'}
        </Button>
      </div>
    </form>
  );
}

// ─── B. Account & Security ─────────────────────────────────────────────────
export function SecurityPanel({
  user,
  session,
  onChangePassword,
  onResetPassword,
  onSignOutCurrent,
  onSignOutAll,
  onPurgeData,
}: {
  user: User;
  session: Session | null;
  onChangePassword: (newPassword: string) => Promise<void>;
  onResetPassword: () => Promise<void>;
  onSignOutCurrent: () => Promise<void>;
  onSignOutAll: () => Promise<void>;
  onPurgeData: () => Promise<void>;
}) {
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwError, setPwError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmGlobal, setConfirmGlobal] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const provider = String(user.app_metadata?.provider || 'email');
  const isEmailProvider = provider === 'email';

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError('');
    if (newPassword.length < 8) {
      setPwError('Password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwError('Passwords do not match.');
      return;
    }
    setBusy('password');
    try {
      await onChangePassword(newPassword);
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      setPwError((err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-lg font-semibold text-ink">Account &amp; Security</h2>
        <p className="mt-1 text-sm text-muted">Manage password security, active session sign-out, and account data lifecycle.</p>
      </div>

      {/* Password management */}
      <div className="rounded-[8px] border border-line/40 bg-surface p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-brand" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-ink">Password</h3>
          </div>
          {!isEmailProvider && (
            <span className="rounded-full bg-brand-050 px-2.5 py-0.5 text-[11px] font-semibold text-brand">
              Signed in via {provider}
            </span>
          )}
        </div>

        {!isSupabaseConfigured ? (
          <p className="mt-2 text-xs text-muted">
            Password changes and reset emails require Supabase Auth to be configured for this environment.
          </p>
        ) : (
          <form onSubmit={handlePasswordSubmit} className="mt-4 space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label htmlFor="sec-new-pw" className="block text-xs font-medium text-ink-700">New password</label>
                <input id="sec-new-pw" type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} minLength={8} placeholder="At least 8 characters" className={INPUT_CLS} />
              </div>
              <div className="space-y-1">
                <label htmlFor="sec-confirm-pw" className="block text-xs font-medium text-ink-700">Confirm new password</label>
                <input id="sec-confirm-pw" type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} minLength={8} placeholder="Re-enter password" className={INPUT_CLS} />
              </div>
            </div>
            {pwError && <p className="text-xs text-fail">{pwError}</p>}
            <div className="flex flex-wrap items-center gap-2">
              <Button type="submit" size="sm" disabled={busy !== null}>
                {busy === 'password' ? 'Updating…' : 'Update password'}
              </Button>
              {user.email && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={busy !== null}
                  onClick={async () => {
                    setBusy('reset');
                    try { await onResetPassword(); } finally { setBusy(null); }
                  }}
                >
                  <Mail className="h-3.5 w-3.5" aria-hidden="true" /> {busy === 'reset' ? 'Sending…' : 'Send reset email'}
                </Button>
              )}
            </div>
          </form>
        )}
      </div>

      {/* Active session info */}
      <div className="rounded-[8px] border border-line/40 bg-surface p-4 sm:p-5">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-brand" aria-hidden="true" />
          <h3 className="text-sm font-semibold text-ink">Current Session</h3>
        </div>
        <dl className="mt-3 grid gap-2 text-xs sm:grid-cols-2">
          <div>
            <dt className="text-muted">Account email</dt>
            <dd className="font-medium text-ink">{user.email || 'Not provided'}</dd>
          </div>
          <div>
            <dt className="text-muted">Auth provider</dt>
            <dd className="font-medium capitalize text-ink">{provider}</dd>
          </div>
          <div>
            <dt className="text-muted">Account created</dt>
            <dd className="font-medium text-ink">{user.created_at ? new Date(user.created_at).toLocaleDateString() : 'Unknown'}</dd>
          </div>
          <div>
            <dt className="text-muted">Session expires</dt>
            <dd className="font-medium text-ink">
              {session?.expires_at ? new Date(session.expires_at * 1000).toLocaleString() : 'Browser session'}
            </dd>
          </div>
        </dl>

        <div className="mt-4 flex flex-wrap gap-2 border-t border-line/20 pt-4">
          <Button variant="secondary" size="sm" onClick={onSignOutCurrent}>
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" /> Sign out this device
          </Button>
          <Button variant="secondary" size="sm" onClick={() => setConfirmGlobal(true)}>
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" /> Sign out all sessions
          </Button>
        </div>
      </div>

      {/* Danger zone */}
      <div className="rounded-[8px] border border-fail/40 bg-fail-050/40 p-4 sm:p-5">
        <h3 className="text-sm font-semibold text-fail">Delete Account Data</h3>
        <p className="mt-1 text-xs leading-relaxed text-ink-700">
          Deletes your saved profile, preferences, and support tickets and signs you out across devices. Legally required payment records are preserved for audit compliance. Permanent removal of your login identity from Supabase Auth requires a support request because admin keys are never exposed in the browser.
        </p>
        <Button
          variant="secondary"
          size="sm"
          className="mt-3 border-fail/60 text-fail hover:bg-fail-050"
          onClick={() => setConfirmDelete(true)}
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Delete my data
        </Button>
      </div>

      <ConfirmDialog
        open={confirmGlobal}
        title="Sign out from all sessions?"
        description="This revokes your active session tokens across every browser and device."
        confirmLabel="Sign out everywhere"
        busy={busy === 'global'}
        onCancel={() => setConfirmGlobal(false)}
        onConfirm={async () => {
          setBusy('global');
          try { await onSignOutAll(); } finally { setBusy(null); setConfirmGlobal(false); }
        }}
      />

      <ConfirmDialog
        open={confirmDelete}
        title="Delete your SchemeGuide profile & preferences?"
        description="This permanently erases your saved profile, notification preferences, and support history, then signs you out. Payment receipts are retained separately for compliance."
        confirmLabel="Delete my data"
        requireText="DELETE"
        danger
        busy={busy === 'delete'}
        onCancel={() => setConfirmDelete(false)}
        onConfirm={async () => {
          setBusy('delete');
          try { await onPurgeData(); } finally { setBusy(null); setConfirmDelete(false); }
        }}
      />
    </div>
  );
}

// ─── C. Notification Preferences ───────────────────────────────────────────
export function NotificationsPanel({
  prefs,
  savedPrefs,
  saving,
  onChange,
  onSave,
  onReset,
}: {
  prefs: UserPreferencesRecord;
  savedPrefs: UserPreferencesRecord;
  saving: boolean;
  onChange: (next: UserPreferencesRecord) => void;
  onSave: () => void;
  onReset: () => void;
}) {
  const dirty = JSON.stringify(prefs) !== JSON.stringify(savedPrefs);
  const set = (key: keyof UserPreferencesRecord, val: boolean) => onChange({ ...prefs, [key]: val });

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-lg font-semibold text-ink">Notification Preferences</h2>
        <p className="mt-1 text-sm text-muted">Choose which scheme and application alerts you want to receive, and how.</p>
      </div>

      <div className="divide-y divide-line/20 rounded-[8px] border border-line/40 bg-surface px-4">
        <ToggleRow id="n-app" title="Application status updates" description="Alerts when an assistance request moves between quoted, paid, and filed." checked={prefs.notifyApplicationStatus} onChange={(v) => set('notifyApplicationStatus', v)} />
        <ToggleRow id="n-new" title="New government scheme alerts" description="Highlights when new central or state schemes match your saved categories." checked={prefs.notifyNewSchemes} onChange={(v) => set('notifyNewSchemes', v)} />
        <ToggleRow id="n-elig" title="Eligibility result notifications" description="Summary updates after rule-engine evaluations complete." checked={prefs.notifyEligibilityResults} onChange={(v) => set('notifyEligibilityResults', v)} />
        <ToggleRow id="n-doc" title="Document verification updates" description="Reminders for missing certificates or document readiness changes." checked={prefs.notifyDocVerification} onChange={(v) => set('notifyDocVerification', v)} />
        <ToggleRow id="n-pay" title="Payment confirmation notifications" description="Receipts and status confirmations for SchemeGuide service fee payments." checked={prefs.notifyPaymentConfirmation} onChange={(v) => set('notifyPaymentConfirmation', v)} />
        <ToggleRow id="n-ann" title="Important announcements" description="Platform updates, maintenance windows, and official policy advisories." checked={prefs.notifyAnnouncements} onChange={(v) => set('notifyAnnouncements', v)} />
      </div>

      <div>
        <h3 className="text-sm font-semibold text-ink">Delivery channels</h3>
        <div className="mt-2 divide-y divide-line/20 rounded-[8px] border border-line/40 bg-surface px-4">
          <ToggleRow id="c-email" title="Email notifications" description="Send selected updates to your registered account email." checked={prefs.channelEmail} onChange={(v) => set('channelEmail', v)} />
          <ToggleRow id="c-inapp" title="In-app notifications" description="Show alert indicators inside the SchemeGuide dashboard." checked={prefs.channelInApp} onChange={(v) => set('channelInApp', v)} />
        </div>
      </div>

      <div className="flex justify-end gap-2 border-t border-line/30 pt-4">
        <Button variant="secondary" disabled={!dirty || saving} onClick={onReset}>Cancel</Button>
        <Button disabled={!dirty || saving} onClick={onSave}>{saving ? 'Saving…' : 'Save preferences'}</Button>
      </div>
    </div>
  );
}

// ─── D. Application & Accessibility Preferences ────────────────────────────
export function PreferencesPanel({
  prefs,
  savedPrefs,
  saving,
  onChange,
  onSave,
  onReset,
}: {
  prefs: UserPreferencesRecord;
  savedPrefs: UserPreferencesRecord;
  saving: boolean;
  onChange: (next: UserPreferencesRecord) => void;
  onSave: () => void;
  onReset: () => void;
}) {
  const dirty = JSON.stringify(prefs) !== JSON.stringify(savedPrefs);
  const toggleCat = (cat: string) => {
    const exists = prefs.preferredCategories.includes(cat);
    const next = exists
      ? prefs.preferredCategories.filter((c) => c !== cat)
      : [...prefs.preferredCategories, cat];
    onChange({ ...prefs, preferredCategories: next });
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-lg font-semibold text-ink">Application Preferences</h2>
        <p className="mt-1 text-sm text-muted">Customize language, default state filter, interest sectors, and accessibility options.</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1">
          <label htmlFor="pref-lang" className="block text-xs font-semibold text-ink-700">Preferred language</label>
          <select
            id="pref-lang"
            value={prefs.preferredLanguage}
            onChange={(e) => onChange({ ...prefs, preferredLanguage: e.target.value as PreferredLanguage })}
            className={INPUT_CLS}
          >
            {LANG_OPTIONS.map((opt) => (
              <option key={opt.code} value={opt.code}>
                {opt.native} ({opt.label}){hasFullTranslationPack(opt.code) ? '' : ' — region tag'}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <label htmlFor="pref-state" className="block text-xs font-semibold text-ink-700">Preferred state / UT</label>
          <select
            id="pref-state"
            value={prefs.preferredState}
            onChange={(e) => onChange({ ...prefs, preferredState: e.target.value })}
            className={INPUT_CLS}
          >
            {INDIAN_STATES.map((st) => (
              <option key={st} value={st}>{st}</option>
            ))}
          </select>
        </div>
      </div>

      <div>
        <h3 className="text-xs font-semibold text-ink-700">Preferred scheme categories</h3>
        <p className="mt-0.5 text-xs text-muted">Used to prioritize recommendations across discovery views.</p>
        <div className="mt-2.5 flex flex-wrap gap-2">
          {SCHEME_CATEGORIES.map((cat) => {
            const active = prefs.preferredCategories.includes(cat);
            return (
              <button
                key={cat}
                type="button"
                onClick={() => toggleCat(cat)}
                aria-pressed={active}
                className={cx(
                  'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition',
                  active
                    ? 'border-brand bg-brand-050 text-brand'
                    : 'border-line/40 bg-canvas text-ink-700 hover:bg-surface-sunken',
                )}
              >
                {active && <Check className="h-3 w-3" aria-hidden="true" />}
                {cat}
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <h3 className="text-xs font-semibold text-ink-700">Font size</h3>
        <div className="mt-2 grid grid-cols-3 gap-2 sm:max-w-sm">
          {([
            { id: 'sm', label: 'Compact (14px)' },
            { id: 'md', label: 'Default (15px)' },
            { id: 'lg', label: 'Large (17px)' },
          ] as { id: FontScale; label: string }[]).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => onChange({ ...prefs, fontScale: opt.id })}
              className={cx(
                'rounded-[6px] border px-3 py-2 text-xs font-semibold transition',
                prefs.fontScale === opt.id
                  ? 'border-brand bg-brand-050 text-brand'
                  : 'border-line/40 bg-canvas text-ink-700 hover:bg-surface-sunken',
              )}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <div className="divide-y divide-line/20 rounded-[8px] border border-line/40 bg-surface px-4">
        <ToggleRow id="p-compact" title="Compact dashboard layout" description="Reduces outer page spacing so more cards fit above the fold." checked={prefs.dashboardCompact} onChange={(v) => onChange({ ...prefs, dashboardCompact: v })} />
        <ToggleRow id="p-contrast" title="Enhanced contrast" description="Darkens muted labels and strengthens borders for readability." checked={prefs.highContrast} onChange={(v) => onChange({ ...prefs, highContrast: v })} />
        <ToggleRow id="p-motion" title="Reduce interface motion" description="Minimizes animations and transitions across SchemeGuide screens." checked={prefs.reduceMotion} onChange={(v) => onChange({ ...prefs, reduceMotion: v })} />
      </div>

      <div className="flex justify-end gap-2 border-t border-line/30 pt-4">
        <Button variant="secondary" disabled={!dirty || saving} onClick={onReset}>Cancel</Button>
        <Button disabled={!dirty || saving} onClick={onSave}>{saving ? 'Saving…' : 'Save preferences'}</Button>
      </div>
    </div>
  );
}
