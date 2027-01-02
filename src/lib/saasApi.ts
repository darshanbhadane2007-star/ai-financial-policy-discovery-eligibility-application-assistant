import type { User } from '@supabase/supabase-js';
import { supabase, isSupabaseConfigured } from './supabase';
import { isRealSupabaseUser } from './settingsApi';

export interface CatalogBreakdown {
  total_schemes: number;
  national_count: number;
  state_count: number;
  with_official_link: number;
  sectors: { label: string; count: number }[];
}

export interface CatalogScheme {
  scheme_id: string;
  name: string;
  ministry: string;
  purpose: string;
  category: string;
  benefit_type: string;
  benefit_summary: string;
  application_url: string;
  official_source: string;
  last_verified: string;
  overview: string;
  who_can_apply: string[];
  eligibility_conditions: string[];
  required_documents_text: string;
  application_steps_text: string;
  criteria: Record<string, unknown>;
}

export interface SavedScheme {
  scheme_id: string;
  scheme_name: string;
  notes: string;
  created_at: string;
}

export interface AssessmentSnapshot {
  id: string;
  profile: Record<string, unknown>;
  total_evaluated: number;
  eligible_count: number;
  review_count: number;
  not_eligible_count: number;
  top_matches: Array<{
    scheme_id: string;
    scheme_name: string;
    status: 'eligible' | 'unknown' | 'not_eligible';
    scheme_level?: 'national' | 'state';
    states?: string[];
    reasons: string[];
    missing_info: string[];
    source: string;
  }>;
  created_at: string;
}

export type ApplicationStatus =
  | 'Draft'
  | 'Ready to Apply'
  | 'Submitted'
  | 'Under Review'
  | 'Approved'
  | 'Rejected';

export const APPLICATION_STATUSES: ApplicationStatus[] = [
  'Draft',
  'Ready to Apply',
  'Submitted',
  'Under Review',
  'Approved',
  'Rejected',
];

export interface UserApplication {
  id: string;
  scheme_id: string;
  scheme_name: string;
  reference_no: string;
  status: ApplicationStatus;
  important_date: string | null;
  notes: string;
  status_history: Array<{ status: ApplicationStatus; at: string; note?: string }>;
  created_at: string;
  updated_at: string;
}

export interface VaultDocument {
  id: string;
  category: string;
  file_name: string;
  storage_path: string;
  mime_type: string;
  size_bytes: number;
  consent_reuse: boolean;
  created_at: string;
  updated_at: string;
}

export type NotificationKind =
  | 'assessment'
  | 'saved_scheme'
  | 'application'
  | 'missing_info'
  | 'deadline'
  | 'rule_change'
  | 'system';

export interface UserNotification {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string;
  scheme_id: string | null;
  read: boolean;
  created_at: string;
}

export interface SchemeUpdate {
  id: string;
  scheme_id: string;
  scheme_name: string;
  change_type: 'added' | 'updated';
  summary: string;
  created_at: string;
}

export const SECTOR_QUERIES: Record<string, string> = {
  'Education & Learning': 'scholarship OR student OR education OR fellowship OR hostel',
  'Agriculture & Rural': 'farmer OR agriculture OR kisan OR crop OR irrigation OR dairy',
  'Business & Entrepreneurship': 'business OR msme OR startup OR entrepreneur OR artisan OR mudra',
  'Skills & Employment': 'skill OR training OR employment OR apprentice OR livelihood OR worker',
  'Women & Child': 'women OR mahila OR girl OR child OR maternity OR widow',
  'Healthcare': 'health OR medical OR hospital OR arogya OR treatment OR ayush',
  'Banking & Financial Services': 'loan OR credit OR bank OR insurance OR pension OR interest',
  'Housing & Social Welfare': 'housing OR awas OR shelter OR disability OR divyang OR senior OR bpl',
};

export const INDIAN_STATES = [
  'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh', 'Goa',
  'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jharkhand', 'Karnataka', 'Kerala',
  'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland',
  'Odisha', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura',
  'Uttar Pradesh', 'Uttarakhand', 'West Bengal', 'Delhi', 'Jammu & Kashmir',
  'Ladakh', 'Puducherry', 'Chandigarh', 'Lakshadweep', 'Andaman & Nicobar',
];

export const VAULT_CATEGORIES = [
  'Identity', 'Income Certificate', 'Caste / Category', 'Domicile',
  'Education', 'Land / Farmer Record', 'Bank Passbook', 'Disability Certificate', 'Other',
];

export const ALLOWED_VAULT_TYPES = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp'];
export const MAX_VAULT_BYTES = 10 * 1024 * 1024;
export const COMPARE_STORAGE_KEY = 'schemeguide_compare';

const lsGet = <T,>(key: string, fallback: T): T => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
};
const lsSet = (key: string, val: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch {
    // ignore storage errors
  }
};

export function validateOfficialUrl(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  try {
    const u = new URL(trimmed);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : null;
  } catch {
    return null;
  }
}

export function getSchemeStates(criteria?: Record<string, unknown> | null): string[] {
  const raw = criteria?.states;
  if (!raw) return [];
  if (typeof raw === 'string') return raw.trim() ? [raw.trim()] : [];
  if (Array.isArray(raw)) return raw.map((x) => String(x ?? '').trim()).filter(Boolean);
  return [];
}

// Short TTL client caches for public read-only catalog data (cuts redundant RPCs on navigation)
const CATALOG_TTL_MS = 2 * 60 * 1000;
let breakdownCache: { value: CatalogBreakdown; expiresAt: number } | null = null;
const schemeQueryCache = new Map<string, { value: { items: CatalogScheme[]; total: number }; expiresAt: number }>();

// ─── Catalog (public Supabase tables + RPC) ────────────────────────────────
export async function fetchCatalogBreakdown(): Promise<CatalogBreakdown | null> {
  if (!isSupabaseConfigured) return null;
  if (breakdownCache && Date.now() < breakdownCache.expiresAt) return breakdownCache.value;
  const { data, error } = await supabase.rpc('dashboard_catalog_breakdown');
  if (error || !data) return null;
  const value = data as CatalogBreakdown;
  breakdownCache = { value, expiresAt: Date.now() + CATALOG_TTL_MS };
  return value;
}

export interface SchemeQueryOpts {
  q?: string;
  sector?: string;
  level?: 'all' | 'national' | 'state';
  state?: string;
  sort?: 'relevance' | 'name' | 'verified';
  limit?: number;
  offset?: number;
}

export async function queryCatalogSchemes(
  opts: SchemeQueryOpts
): Promise<{ items: CatalogScheme[]; total: number }> {
  if (!isSupabaseConfigured) return { items: [], total: 0 };
  const limit = Math.max(1, Math.min(60, opts.limit ?? 18));
  const offset = Math.max(0, opts.offset ?? 0);
  const cacheKey = JSON.stringify({ q: opts.q?.trim() || '', s: opts.sector || '', l: opts.level || 'all', st: opts.state?.trim() || '', so: opts.sort || 'relevance', limit, offset });
  const cached = schemeQueryCache.get(cacheKey);
  if (cached && Date.now() < cached.expiresAt) return cached.value;

  // Select lean summary columns for list/search cards (full prose is fetched on demand in guide/detail)
  let q = supabase
    .from('schemes')
    .select(
      'scheme_id, name, ministry, purpose, category, benefit_type, benefit_summary, application_url, official_source, last_verified, criteria',
      { count: 'exact' }
    );

  const search = opts.q?.trim();
  if (search) {
    const safe = search.replace(/[,()%*_\\."]/g, ' ').trim();
    if (safe) {
      q = q.or(`name.ilike.%${safe}%,ministry.ilike.%${safe}%,purpose.ilike.%${safe}%,benefit_summary.ilike.%${safe}%`);
    }
  }

  const sectorQuery = opts.sector && SECTOR_QUERIES[opts.sector];
  if (sectorQuery) {
    const terms = sectorQuery.split(' OR ').map((t) => t.trim()).filter(Boolean);
    q = q.or(terms.map((t) => `name.ilike.%${t}%,purpose.ilike.%${t}%`).join(','));
  }

  if (opts.level === 'national') {
    q = q.eq('category', 'National Scheme');
  } else if (opts.level === 'state') {
    q = q.eq('category', 'State Scheme');
  }

  if (opts.state?.trim()) {
    q = q.contains('criteria', { states: [opts.state.trim()] });
  }

  if (opts.sort === 'name') {
    q = q.order('name', { ascending: true });
  } else if (opts.sort === 'verified') {
    q = q.order('last_verified', { ascending: false, nullsFirst: false });
  } else {
    q = q.order('application_url', { ascending: false, nullsFirst: false }).order('name', { ascending: true });
  }

  const { data, count, error } = await q.range(offset, offset + limit - 1);
  if (error) throw error;
  const result = { items: (data ?? []) as CatalogScheme[], total: count ?? (data?.length ?? 0) };
  if (schemeQueryCache.size > 60) schemeQueryCache.clear();
  schemeQueryCache.set(cacheKey, { value: result, expiresAt: Date.now() + CATALOG_TTL_MS });
  return result;
}

export async function fetchSchemeById(schemeId: string): Promise<CatalogScheme | null> {
  if (!isSupabaseConfigured) return null;
  const { data, error } = await supabase
    .from('schemes')
    .select(
      'scheme_id, name, ministry, purpose, category, benefit_type, benefit_summary, application_url, official_source, last_verified, overview, who_can_apply, eligibility_conditions, required_documents_text, application_steps_text, criteria'
    )
    .eq('scheme_id', schemeId)
    .maybeSingle();
  if (error) throw error;
  return (data as CatalogScheme | null) ?? null;
}

export async function fetchSchemesByIds(ids: string[]): Promise<CatalogScheme[]> {
  if (!isSupabaseConfigured || ids.length === 0) return [];
  const { data, error } = await supabase
    .from('schemes')
    .select(
      'scheme_id, name, ministry, purpose, category, benefit_type, benefit_summary, application_url, official_source, last_verified, overview, who_can_apply, eligibility_conditions, required_documents_text, application_steps_text, criteria'
    )
    .in('scheme_id', ids);
  if (error) throw error;
  return (data ?? []) as CatalogScheme[];
}

// ─── Compare selection (client UI state shared across Discovery / Saved / Compare) ───
export function loadCompareIds(): string[] {
  return lsGet<string[]>(COMPARE_STORAGE_KEY, []).slice(0, 3);
}
export function toggleCompareId(id: string): string[] {
  const cur = loadCompareIds();
  const next = cur.includes(id)
    ? cur.filter((x) => x !== id)
    : cur.length >= 3
      ? [...cur.slice(1), id]
      : [...cur, id];
  lsSet(COMPARE_STORAGE_KEY, next);
  window.dispatchEvent(new Event('schemeguide_compare_change'));
  return next;
}
export function clearCompareIds() {
  lsSet(COMPARE_STORAGE_KEY, []);
  window.dispatchEvent(new Event('schemeguide_compare_change'));
}

// ─── Saved Schemes ──────────────────────────────────────────────────────────
const scopedKey = (base: string, user: User | null) => `${base}:${user?.id || 'anon'}`;
const SAVED_KEY = 'schemeguide_saved_v2';
export async function fetchSavedSchemes(user: User | null): Promise<SavedScheme[]> {
  if (isRealSupabaseUser(user)) {
    const { data, error } = await supabase
      .from('saved_schemes')
      .select('scheme_id, scheme_name, notes, created_at')
      .eq('user_id', user!.id)
      .order('created_at', { ascending: false });
    if (error) throw error;
    return (data ?? []) as SavedScheme[];
  }
  return lsGet<SavedScheme[]>(scopedKey(SAVED_KEY, user), []);
}

export async function toggleSavedScheme(
  user: User | null,
  scheme: { scheme_id: string; scheme_name: string },
  currentlySaved: boolean
): Promise<boolean> {
  if (isRealSupabaseUser(user)) {
    if (currentlySaved) {
      const { error } = await supabase
        .from('saved_schemes')
        .delete()
        .eq('user_id', user!.id)
        .eq('scheme_id', scheme.scheme_id);
      if (error) throw error;
      return false;
    }
    const { error } = await supabase.from('saved_schemes').upsert({
      user_id: user!.id,
      scheme_id: scheme.scheme_id,
      scheme_name: scheme.scheme_name,
    });
    if (error) throw error;
    return true;
  }
  const key = scopedKey(SAVED_KEY, user);
  const cur = lsGet<SavedScheme[]>(key, []);
  const next = currentlySaved
    ? cur.filter((s) => s.scheme_id !== scheme.scheme_id)
    : [{ ...scheme, notes: '', created_at: new Date().toISOString() }, ...cur];
  lsSet(key, next);
  return !currentlySaved;
}

export async function updateSavedNote(user: User | null, schemeId: string, notes: string): Promise<void> {
  if (isRealSupabaseUser(user)) {
    const { error } = await supabase
      .from('saved_schemes')
      .update({ notes })
      .eq('user_id', user!.id)
      .eq('scheme_id', schemeId);
    if (error) throw error;
    return;
  }
  const key = scopedKey(SAVED_KEY, user);
  const cur = lsGet<SavedScheme[]>(key, []);
  lsSet(key, cur.map((s) => (s.scheme_id === schemeId ? { ...s, notes } : s)));
}

// ─── Assessments History ────────────────────────────────────────────────────
const ASSESS_KEY = 'schemeguide_assessments_v2';
export async function fetchAssessments(user: User | null): Promise<AssessmentSnapshot[]> {
  if (isRealSupabaseUser(user)) {
    const { data, error } = await supabase
      .from('user_assessments')
      .select('id, profile, total_evaluated, eligible_count, review_count, not_eligible_count, top_matches, created_at')
      .eq('user_id', user!.id)
      .order('created_at', { ascending: false })
      .limit(20);
    if (error) throw error;
    return (data ?? []) as AssessmentSnapshot[];
  }
  return lsGet<AssessmentSnapshot[]>(ASSESS_KEY, []);
}

export async function saveAssessment(
  user: User | null,
  snap: Omit<AssessmentSnapshot, 'id' | 'created_at'>
): Promise<AssessmentSnapshot> {
  if (isRealSupabaseUser(user)) {
    const { data, error } = await supabase
      .from('user_assessments')
      .insert({ user_id: user!.id, ...snap })
      .select('id, profile, total_evaluated, eligible_count, review_count, not_eligible_count, top_matches, created_at')
      .single();
    if (error) throw error;
    return data as AssessmentSnapshot;
  }
  const created: AssessmentSnapshot = { id: crypto.randomUUID(), ...snap, created_at: new Date().toISOString() };
  lsSet(ASSESS_KEY, [created, ...lsGet<AssessmentSnapshot[]>(ASSESS_KEY, [])].slice(0, 20));
  return created;
}

// ─── Applications Tracker ───────────────────────────────────────────────────
const APPS_KEY = 'schemeguide_applications_v2';
export async function fetchApplications(user: User | null): Promise<UserApplication[]> {
  if (isRealSupabaseUser(user)) {
    const { data, error } = await supabase
      .from('user_applications')
      .select('*')
      .eq('user_id', user!.id)
      .order('updated_at', { ascending: false });
    if (error) throw error;
    return (data ?? []) as UserApplication[];
  }
  return lsGet<UserApplication[]>(APPS_KEY, []);
}

export async function createApplication(
  user: User | null,
  input: { scheme_id: string; scheme_name: string; reference_no?: string; status?: ApplicationStatus; important_date?: string | null; notes?: string }
): Promise<UserApplication> {
  const status: ApplicationStatus = input.status ?? 'Draft';
  const history = [{ status, at: new Date().toISOString(), note: 'Created tracker entry' }];
  if (isRealSupabaseUser(user)) {
    const { data, error } = await supabase
      .from('user_applications')
      .insert({
        user_id: user!.id,
        scheme_id: input.scheme_id,
        scheme_name: input.scheme_name,
        reference_no: input.reference_no ?? '',
        status,
        important_date: input.important_date || null,
        notes: input.notes ?? '',
        status_history: history,
      })
      .select('*')
      .single();
    if (error) throw error;
    return data as UserApplication;
  }
  const now = new Date().toISOString();
  const row: UserApplication = {
    id: crypto.randomUUID(),
    scheme_id: input.scheme_id,
    scheme_name: input.scheme_name,
    reference_no: input.reference_no ?? '',
    status,
    important_date: input.important_date || null,
    notes: input.notes ?? '',
    status_history: history,
    created_at: now,
    updated_at: now,
  };
  lsSet(APPS_KEY, [row, ...lsGet<UserApplication[]>(APPS_KEY, [])]);
  return row;
}

export async function updateApplication(
  user: User | null,
  existing: UserApplication,
  patch: Partial<Pick<UserApplication, 'reference_no' | 'status' | 'important_date' | 'notes'>>
): Promise<UserApplication> {
  const statusHistory =
    patch.status && patch.status !== existing.status
      ? [...(existing.status_history ?? []), { status: patch.status, at: new Date().toISOString() }]
      : existing.status_history;
  if (isRealSupabaseUser(user)) {
    const { data, error } = await supabase
      .from('user_applications')
      .update({ ...patch, status_history: statusHistory })
      .eq('user_id', user!.id)
      .eq('id', existing.id)
      .select('*')
      .single();
    if (error) throw error;
    return data as UserApplication;
  }
  const updated: UserApplication = {
    ...existing,
    ...patch,
    status_history: statusHistory,
    updated_at: new Date().toISOString(),
  };
  lsSet(APPS_KEY, lsGet<UserApplication[]>(APPS_KEY, []).map((a) => (a.id === existing.id ? updated : a)));
  return updated;
}

export async function deleteApplication(user: User | null, id: string): Promise<void> {
  if (isRealSupabaseUser(user)) {
    const { error } = await supabase.from('user_applications').delete().eq('user_id', user!.id).eq('id', id);
    if (error) throw error;
    return;
  }
  lsSet(APPS_KEY, lsGet<UserApplication[]>(APPS_KEY, []).filter((a) => a.id !== id));
}

// ─── Private Document Vault (Supabase Storage + signed URLs only) ──────────
export async function fetchVaultDocuments(user: User | null): Promise<VaultDocument[]> {
  if (!isRealSupabaseUser(user)) return [];
  const { data, error } = await supabase
    .from('user_vault_documents')
    .select('*')
    .eq('user_id', user!.id)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as VaultDocument[];
}

export async function uploadVaultDocument(
  user: User,
  file: File,
  category: string,
  consentReuse: boolean
): Promise<VaultDocument> {
  if (!ALLOWED_VAULT_TYPES.includes(file.type)) {
    throw new Error('Only PDF, PNG, JPEG, or WebP files are allowed.');
  }
  if (file.size <= 0 || file.size > MAX_VAULT_BYTES) {
    throw new Error('File must be between 1 byte and 10 MB.');
  }
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 100);
  const path = `${user.id}/${Date.now()}-${safeName}`;
  const { error: upErr } = await supabase.storage.from('document-vault').upload(path, file, {
    contentType: file.type,
    upsert: false,
  });
  if (upErr) throw upErr;

  const { data, error } = await supabase
    .from('user_vault_documents')
    .insert({
      user_id: user.id,
      category,
      file_name: file.name,
      storage_path: path,
      mime_type: file.type,
      size_bytes: file.size,
      consent_reuse: consentReuse,
    })
    .select('*')
    .single();
  if (error) {
    await supabase.storage.from('document-vault').remove([path]);
    throw error;
  }
  return data as VaultDocument;
}

export async function getVaultSignedUrl(storagePath: string): Promise<string> {
  const { data, error } = await supabase.storage.from('document-vault').createSignedUrl(storagePath, 120);
  if (error || !data?.signedUrl) throw error ?? new Error('Could not generate private preview URL.');
  return data.signedUrl;
}

export async function toggleVaultConsent(user: User, docId: string, consentReuse: boolean): Promise<void> {
  const { error } = await supabase
    .from('user_vault_documents')
    .update({ consent_reuse: consentReuse })
    .eq('user_id', user.id)
    .eq('id', docId);
  if (error) throw error;
}

export async function deleteVaultDocument(user: User, doc: VaultDocument): Promise<void> {
  if (!doc.storage_path.startsWith(`${user.id}/`) || /(^|\/)\.\.(\/|$)/.test(doc.storage_path)) {
    throw new Error('Invalid document storage path.');
  }
  const { error: rmErr } = await supabase.storage.from('document-vault').remove([doc.storage_path]);
  if (rmErr) throw rmErr;
  const { error } = await supabase
    .from('user_vault_documents')
    .delete()
    .eq('user_id', user.id)
    .eq('id', doc.id);
  if (error) throw error;
}

// ─── Notifications ──────────────────────────────────────────────────────────
const NOTIF_KEY = 'schemeguide_notifications_v2';
export async function fetchNotifications(user: User | null): Promise<UserNotification[]> {
  if (isRealSupabaseUser(user)) {
    const { data, error } = await supabase
      .from('user_notifications')
      .select('*')
      .eq('user_id', user!.id)
      .order('created_at', { ascending: false })
      .limit(50);
    if (error) throw error;
    return (data ?? []) as UserNotification[];
  }
  return lsGet<UserNotification[]>(scopedKey(NOTIF_KEY, user), []);
}

export async function createNotification(
  user: User | null,
  input: { kind: NotificationKind; title: string; body: string; scheme_id?: string | null }
): Promise<void> {
  if (isRealSupabaseUser(user)) {
    const { error } = await supabase.from('user_notifications').insert({
      user_id: user!.id,
      kind: input.kind,
      title: input.title,
      body: input.body,
      scheme_id: input.scheme_id ?? null,
    });
    if (error) throw error;
  } else {
    const key = scopedKey(NOTIF_KEY, user);
    const cur = lsGet<UserNotification[]>(key, []);
    lsSet(key, [
      { id: crypto.randomUUID(), ...input, scheme_id: input.scheme_id ?? null, read: false, created_at: new Date().toISOString() },
      ...cur,
    ].slice(0, 50));
  }
  window.dispatchEvent(new Event('schemeguide_notifications_change'));
}

export async function markNotificationRead(user: User | null, id: string, read = true): Promise<void> {
  if (isRealSupabaseUser(user)) {
    const { error } = await supabase.from('user_notifications').update({ read }).eq('user_id', user!.id).eq('id', id);
    if (error) throw error;
  } else {
    const key = scopedKey(NOTIF_KEY, user);
    lsSet(key, lsGet<UserNotification[]>(key, []).map((n) => (n.id === id ? { ...n, read } : n)));
  }
  window.dispatchEvent(new Event('schemeguide_notifications_change'));
}

export async function markAllNotificationsRead(user: User | null): Promise<void> {
  if (isRealSupabaseUser(user)) {
    const { error } = await supabase.from('user_notifications').update({ read: true }).eq('user_id', user!.id).eq('read', false);
    if (error) throw error;
  } else {
    const key = scopedKey(NOTIF_KEY, user);
    lsSet(key, lsGet<UserNotification[]>(key, []).map((n) => ({ ...n, read: true })));
  }
  window.dispatchEvent(new Event('schemeguide_notifications_change'));
}

export async function deleteNotification(user: User | null, id: string): Promise<void> {
  if (isRealSupabaseUser(user)) {
    const { error } = await supabase.from('user_notifications').delete().eq('user_id', user!.id).eq('id', id);
    if (error) throw error;
  } else {
    const key = scopedKey(NOTIF_KEY, user);
    lsSet(key, lsGet<UserNotification[]>(key, []).filter((n) => n.id !== id));
  }
  window.dispatchEvent(new Event('schemeguide_notifications_change'));
}

export async function fetchSchemeUpdates(limit = 20): Promise<SchemeUpdate[]> {
  if (!isSupabaseConfigured) return [];
  const { data, error } = await supabase
    .from('scheme_updates')
    .select('id, scheme_id, scheme_name, change_type, summary, created_at')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) return [];
  return (data ?? []) as SchemeUpdate[];
}
