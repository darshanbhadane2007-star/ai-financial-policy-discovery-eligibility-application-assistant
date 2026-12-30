import type { User } from '@supabase/supabase-js';
import { supabase, isSupabaseConfigured } from './supabase';
import { getPaymentHistory } from './paymentApi';
import type { AppLang } from './i18n';

export type PreferredLanguage = AppLang;
export type FontScale = 'sm' | 'md' | 'lg';
export type TicketType = 'support' | 'issue';
export type TicketStatus = 'open' | 'in_review' | 'resolved';

export interface UserProfileRecord {
  userId: string;
  fullName: string;
  email: string;
  phone: string;
  avatarUrl: string;
  dateOfBirth: string;
  gender: string;
  occupation: string;
  addressLine: string;
  district: string;
  state: string;
  pincode: string;
  updatedAt?: string;
}

export interface UserPreferencesRecord {
  userId: string;
  notifyApplicationStatus: boolean;
  notifyNewSchemes: boolean;
  notifyEligibilityResults: boolean;
  notifyDocVerification: boolean;
  notifyPaymentConfirmation: boolean;
  notifyAnnouncements: boolean;
  channelEmail: boolean;
  channelInApp: boolean;
  preferredLanguage: PreferredLanguage;
  preferredState: string;
  preferredCategories: string[];
  preferredUpiVpa: string;
  dashboardCompact: boolean;
  reduceMotion: boolean;
  highContrast: boolean;
  fontScale: FontScale;
  updatedAt?: string;
}

export interface SupportTicketRecord {
  id: string;
  userId: string;
  ticketType: TicketType;
  category: string;
  subject: string;
  message: string;
  status: TicketStatus;
  createdAt: string;
}

export const INDIAN_STATES = [
  'All India',
  'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh', 'Goa',
  'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jharkhand', 'Karnataka', 'Kerala',
  'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland',
  'Odisha', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura',
  'Uttar Pradesh', 'Uttarakhand', 'West Bengal', 'Delhi', 'Jammu & Kashmir',
  'Ladakh', 'Puducherry', 'Chandigarh',
] as const;

export const SCHEME_CATEGORIES = [
  'Education & Learning',
  'Agriculture, Rural & Environment',
  'Social Welfare & Empowerment',
  'Business & Entrepreneurship',
  'Skills & Employment',
  'Health & Wellness',
  'Housing & Shelter',
  'Women & Child',
] as const;

export const defaultProfile = (user: User): UserProfileRecord => ({
  userId: user.id,
  fullName: (user.user_metadata?.full_name as string) || user.email?.split('@')[0] || '',
  email: user.email || '',
  phone: (user.phone as string) || '',
  avatarUrl: (user.user_metadata?.avatar_url as string) || '',
  dateOfBirth: '',
  gender: '',
  occupation: '',
  addressLine: '',
  district: '',
  state: '',
  pincode: '',
});

export const defaultPreferences = (userId: string): UserPreferencesRecord => ({
  userId,
  notifyApplicationStatus: true,
  notifyNewSchemes: true,
  notifyEligibilityResults: true,
  notifyDocVerification: true,
  notifyPaymentConfirmation: true,
  notifyAnnouncements: false,
  channelEmail: true,
  channelInApp: true,
  preferredLanguage: 'en',
  preferredState: 'All India',
  preferredCategories: [],
  preferredUpiVpa: '',
  dashboardCompact: false,
  reduceMotion: false,
  highContrast: false,
  fontScale: 'md',
});

// Scoped browser storage helpers (used only when Supabase is not configured)
const lsKey = (kind: string, userId: string) => `schemeguide_${kind}_${userId}`;

function readLocal<T>(kind: string, userId: string): T | null {
  try {
    const raw = localStorage.getItem(lsKey(kind, userId));
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeLocal<T>(kind: string, userId: string, value: T): void {
  localStorage.setItem(lsKey(kind, userId), JSON.stringify(value));
}

export function isRealSupabaseUser(user: User | null): boolean {
  if (!user || !isSupabaseConfigured) return false;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(user.id);
}

// Validation helpers (shared across UI before save)
export function validateUpiVpa(vpa: string): string | null {
  const trimmed = vpa.trim();
  if (!trimmed) return null;
  if (!/^[a-zA-Z0-9._-]{2,256}@[a-zA-Z]{2,64}$/.test(trimmed)) {
    return 'Enter a valid UPI ID (e.g., name@okaxis, 9876543210@ybl).';
  }
  return null;
}

export function validateProfile(p: UserProfileRecord): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!p.fullName.trim() || p.fullName.trim().length < 2) {
    errors.fullName = 'Full name must be at least 2 characters.';
  }
  if (p.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email.trim())) {
    errors.email = 'Enter a valid email address.';
  }
  if (p.phone.trim() && !/^\+?[0-9][0-9\s-]{7,15}$/.test(p.phone.trim())) {
    errors.phone = 'Enter a valid mobile number (e.g., +91 9876543210).';
  }
  if (p.pincode.trim() && !/^[1-9][0-9]{5}$/.test(p.pincode.trim())) {
    errors.pincode = 'Enter a valid 6-digit Indian PIN code.';
  }
  if (p.dateOfBirth) {
    const dob = new Date(p.dateOfBirth);
    if (Number.isNaN(dob.getTime()) || dob > new Date()) {
      errors.dateOfBirth = 'Date of birth cannot be in the future.';
    }
  }
  if (p.avatarUrl && !p.avatarUrl.startsWith('data:image/') && !/^https?:\/\//i.test(p.avatarUrl)) {
    errors.avatarUrl = 'Avatar must be an uploaded image or valid HTTPS URL.';
  }
  return errors;
}

export function applyVisualPreferences(prefs: Pick<UserPreferencesRecord, 'fontScale' | 'highContrast' | 'dashboardCompact' | 'reduceMotion'>): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.dataset.fontScale = prefs.fontScale;
  root.dataset.contrast = prefs.highContrast ? 'high' : 'normal';
  root.dataset.density = prefs.dashboardCompact ? 'compact' : 'comfortable';
  root.dataset.reduceMotion = prefs.reduceMotion ? 'true' : 'false';
}

// ─── Profile CRUD ──────────────────────────────────────────────────────────
export async function fetchUserProfile(user: User): Promise<UserProfileRecord> {
  if (isRealSupabaseUser(user)) {
    const { data, error } = await supabase
      .from('user_profiles')
      .select('*')
      .eq('user_id', user.id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (data) {
      return {
        userId: data.user_id,
        fullName: data.full_name || '',
        email: data.email || user.email || '',
        phone: data.phone || '',
        avatarUrl: data.avatar_url || '',
        dateOfBirth: data.date_of_birth || '',
        gender: data.gender || '',
        occupation: data.occupation || '',
        addressLine: data.address_line || '',
        district: data.district || '',
        state: data.state || '',
        pincode: data.pincode || '',
        updatedAt: data.updated_at,
      };
    }
    return defaultProfile(user);
  }
  return readLocal<UserProfileRecord>('profile', user.id) ?? defaultProfile(user);
}

export async function saveUserProfile(user: User, profile: UserProfileRecord): Promise<UserProfileRecord> {
  const now = new Date().toISOString();
  const payload: UserProfileRecord = { ...profile, userId: user.id, updatedAt: now };

  if (isRealSupabaseUser(user)) {
    const { error } = await supabase.from('user_profiles').upsert(
      {
        user_id: user.id,
        full_name: payload.fullName.trim(),
        email: payload.email.trim(),
        phone: payload.phone.trim(),
        avatar_url: payload.avatarUrl,
        date_of_birth: payload.dateOfBirth || null,
        gender: payload.gender,
        occupation: payload.occupation.trim(),
        address_line: payload.addressLine.trim(),
        district: payload.district.trim(),
        state: payload.state,
        pincode: payload.pincode.trim(),
      },
      { onConflict: 'user_id' },
    );
    if (error) throw new Error(error.message);
    return payload;
  }

  writeLocal('profile', user.id, payload);
  return payload;
}

// ─── Preferences CRUD ──────────────────────────────────────────────────────
export async function fetchUserPreferences(user: User): Promise<UserPreferencesRecord> {
  if (isRealSupabaseUser(user)) {
    const { data, error } = await supabase
      .from('user_preferences')
      .select('*')
      .eq('user_id', user.id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (data) {
      return {
        userId: data.user_id,
        notifyApplicationStatus: Boolean(data.notify_application_status),
        notifyNewSchemes: Boolean(data.notify_new_schemes),
        notifyEligibilityResults: Boolean(data.notify_eligibility_results),
        notifyDocVerification: Boolean(data.notify_doc_verification),
        notifyPaymentConfirmation: Boolean(data.notify_payment_confirmation),
        notifyAnnouncements: Boolean(data.notify_announcements),
        channelEmail: Boolean(data.channel_email),
        channelInApp: Boolean(data.channel_in_app),
        preferredLanguage: (data.preferred_language as PreferredLanguage) || 'en',
        preferredState: data.preferred_state || 'All India',
        preferredCategories: Array.isArray(data.preferred_categories) ? data.preferred_categories : [],
        preferredUpiVpa: data.preferred_upi_vpa || '',
        dashboardCompact: Boolean(data.dashboard_compact),
        reduceMotion: Boolean(data.reduce_motion),
        highContrast: Boolean(data.high_contrast),
        fontScale: (data.font_scale as FontScale) || 'md',
        updatedAt: data.updated_at,
      };
    }
    return defaultPreferences(user.id);
  }
  return readLocal<UserPreferencesRecord>('prefs', user.id) ?? defaultPreferences(user.id);
}

export async function saveUserPreferences(user: User, prefs: UserPreferencesRecord): Promise<UserPreferencesRecord> {
  const now = new Date().toISOString();
  const payload: UserPreferencesRecord = { ...prefs, userId: user.id, updatedAt: now };

  if (isRealSupabaseUser(user)) {
    const { error } = await supabase.from('user_preferences').upsert(
      {
        user_id: user.id,
        notify_application_status: payload.notifyApplicationStatus,
        notify_new_schemes: payload.notifyNewSchemes,
        notify_eligibility_results: payload.notifyEligibilityResults,
        notify_doc_verification: payload.notifyDocVerification,
        notify_payment_confirmation: payload.notifyPaymentConfirmation,
        notify_announcements: payload.notifyAnnouncements,
        channel_email: payload.channelEmail,
        channel_in_app: payload.channelInApp,
        preferred_language: payload.preferredLanguage,
        preferred_state: payload.preferredState,
        preferred_categories: payload.preferredCategories,
        preferred_upi_vpa: payload.preferredUpiVpa.trim(),
        dashboard_compact: payload.dashboardCompact,
        reduce_motion: payload.reduceMotion,
        high_contrast: payload.highContrast,
        font_scale: payload.fontScale,
      },
      { onConflict: 'user_id' },
    );
    if (error) throw new Error(error.message);
    applyVisualPreferences(payload);
    return payload;
  }

  writeLocal('prefs', user.id, payload);
  applyVisualPreferences(payload);
  return payload;
}

// ─── Support Tickets ───────────────────────────────────────────────────────
export async function fetchSupportTickets(user: User): Promise<SupportTicketRecord[]> {
  if (isRealSupabaseUser(user)) {
    const { data, error } = await supabase
      .from('support_tickets')
      .select('id, user_id, ticket_type, category, subject, message, status, created_at')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    return (data ?? []).map((row) => ({
      id: row.id,
      userId: row.user_id,
      ticketType: row.ticket_type as TicketType,
      category: row.category,
      subject: row.subject,
      message: row.message,
      status: row.status as TicketStatus,
      createdAt: row.created_at,
    }));
  }
  return readLocal<SupportTicketRecord[]>('tickets', user.id) ?? [];
}

export async function createSupportTicket(
  user: User,
  input: { ticketType: TicketType; category: string; subject: string; message: string },
): Promise<SupportTicketRecord> {
  const subject = input.subject.trim();
  const message = input.message.trim();
  if (subject.length < 3 || subject.length > 160) {
    throw new Error('Subject must be between 3 and 160 characters.');
  }
  if (message.length < 10 || message.length > 4000) {
    throw new Error('Message must be between 10 and 4000 characters.');
  }

  if (isRealSupabaseUser(user)) {
    const { data, error } = await supabase
      .from('support_tickets')
      .insert({
        user_id: user.id,
        ticket_type: input.ticketType,
        category: input.category,
        subject,
        message,
      })
      .select('id, user_id, ticket_type, category, subject, message, status, created_at')
      .single();
    if (error) throw new Error(error.message);
    return {
      id: data.id,
      userId: data.user_id,
      ticketType: data.ticket_type as TicketType,
      category: data.category,
      subject: data.subject,
      message: data.message,
      status: data.status as TicketStatus,
      createdAt: data.created_at,
    };
  }

  const record: SupportTicketRecord = {
    id: `local_${Date.now()}`,
    userId: user.id,
    ticketType: input.ticketType,
    category: input.category,
    subject,
    message,
    status: 'open',
    createdAt: new Date().toISOString(),
  };
  const existing = readLocal<SupportTicketRecord[]>('tickets', user.id) ?? [];
  writeLocal('tickets', user.id, [record, ...existing]);
  return record;
}

// ─── Security & Account Lifecycle ──────────────────────────────────────────
export async function updateUserPassword(newPassword: string): Promise<void> {
  if (!isSupabaseConfigured) {
    throw new Error('Password changes require Supabase Auth to be configured for this environment.');
  }
  if (newPassword.length < 8) {
    throw new Error('Password must be at least 8 characters long.');
  }
  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) throw new Error(error.message);
}

export async function sendPasswordResetEmail(email: string): Promise<void> {
  if (!isSupabaseConfigured) {
    throw new Error('Password reset emails require Supabase Auth to be configured for this environment.');
  }
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${window.location.origin}/settings`,
  });
  if (error) throw new Error(error.message);
}

export async function signOutEverywhere(): Promise<void> {
  localStorage.removeItem('schemeguide_session');
  localStorage.removeItem('schemeguide_token');
  if (isSupabaseConfigured) {
    const { error } = await supabase.auth.signOut({ scope: 'global' });
    if (error) throw new Error(error.message);
  }
  window.dispatchEvent(new Event('schemeguide_auth_change'));
}

export async function purgeOwnAccountData(user: User): Promise<void> {
  if (isRealSupabaseUser(user)) {
    const { error } = await supabase.rpc('purge_my_account_data');
    if (error) throw new Error(error.message);
  }
  localStorage.removeItem(lsKey('profile', user.id));
  localStorage.removeItem(lsKey('prefs', user.id));
  localStorage.removeItem(lsKey('tickets', user.id));
  await signOutEverywhere();
}

export async function exportUserDataJson(user: User): Promise<void> {
  const [profile, preferences, tickets, paymentHistory] = await Promise.all([
    fetchUserProfile(user),
    fetchUserPreferences(user),
    fetchSupportTickets(user),
    getPaymentHistory().catch(() => ({ payments: [], applications: [], quotes: [] })),
  ]);

  const exportPayload = {
    exportedAt: new Date().toISOString(),
    source: 'SchemeGuide Account Data Export',
    storageMode: isRealSupabaseUser(user) ? 'supabase' : 'local_browser',
    account: {
      id: user.id,
      email: user.email,
      provider: user.app_metadata?.provider || 'email',
      createdAt: user.created_at,
    },
    profile,
    preferences,
    supportTickets: tickets,
    payments: paymentHistory.payments,
    applications: paymentHistory.applications,
    quotes: paymentHistory.quotes,
  };

  const blob = new Blob([JSON.stringify(exportPayload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `schemeguide-account-data-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}
