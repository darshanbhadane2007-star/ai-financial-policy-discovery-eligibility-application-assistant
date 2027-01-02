import type { User } from '@supabase/supabase-js';
import { supabase, isSupabaseConfigured } from './supabase';
import { isRealSupabaseUser } from './settingsApi';

export interface LgdState {
  lgd_code: number;
  name: string;
  entity_type: 'State' | 'Union Territory';
  svg_id: string;
  subdistrict_term?: string | null;
  source_date?: string | null;
}

export interface LgdDistrict {
  lgd_code: number;
  state_lgd_code: number;
  name: string;
  former_name: string | null;
  local_name: string | null;
}

export interface LgdSubdistrict {
  lgd_code: number;
  district_lgd_code: number;
  state_lgd_code: number;
  name: string;
  former_name: string | null;
  local_name: string | null;
  term?: string | null;
}

export interface LgdVillage {
  lgd_code: number;
  subdistrict_lgd_code: number;
  district_lgd_code: number;
  state_lgd_code: number;
  name: string;
  local_name: string | null;
  category: string | null;
  status: string | null;
}

export interface UserLocationRecord {
  user_id: string;
  country: string;
  state_lgd_code: number | null;
  district_lgd_code: number | null;
  state_name: string | null;
  district_name: string | null;
  subdistrict_lgd_code?: number | null;
  subdistrict_name?: string | null;
  village_lgd_code?: number | null;
  village_name?: string | null;
  residence_type?: 'rural' | 'urban' | null;
  urban_local_body?: string | null;
  onboarding_completed: boolean;
  updated_at?: string;
}

export interface CitizenProfileRecord {
  user_id: string;
  date_of_birth: string | null;
  age: number | null;
  gender: string | null;
  domicile_state_lgd: number | null;
  annual_income: number | null;
  income_category: string | null;
  bpl_status: boolean | null;
  social_category: string | null;
  caste_cert_available: boolean | null;
  minority_status: boolean | null;
  education_level: string | null;
  current_course: string | null;
  course_type: string | null;
  academic_year: string;
  institution: string | null;
  admission_status: string | null;
  hostel_status: string | null;
  occupation: string | null;
  disability_status: boolean | null;
  disability_percentage: number | null;
  farmer_status: boolean | null;
  landholding_acres: number | null;
  widow_status: boolean | null;
  rural_or_urban: 'rural' | 'urban' | null;
  consent_given: boolean;
  profile_completed: boolean;
  updated_at?: string;
}

export interface GovernmentPortal {
  portal_id: string;
  name: string;
  state_lgd_code: number | null;
  official_url: string;
  legacy_url: string | null;
  academic_year: string;
  description: string;
  status: string;
  last_verified: string;
}

export interface GovernmentDepartment {
  dept_id: string;
  portal_id: string;
  name: string;
  short_name: string;
  official_url: string | null;
}

export interface PortalSchemeLink {
  scheme_id: string;
  portal_id: string;
  dept_id: string | null;
  academic_year: string;
  application_status: string;
  schemes?: {
    scheme_id: string;
    name: string;
    ministry: string;
    purpose: string;
    category: string;
    benefit_summary: string;
    application_url: string;
    criteria: Record<string, unknown>;
  } | null;
}

export interface DocumentSource {
  source_id: string;
  title: string;
  official_url: string;
  source_type: string;
  academic_year: string | null;
  verified_at: string;
  status: string;
}

export interface SchemeDocumentItem {
  id: string;
  scheme_id: string;
  doc_name: string;
  is_mandatory: boolean;
  condition_note: string | null;
  why_required: string;
  who_provides: string;
  issuing_authority: string;
  how_to_obtain: string;
  accepted_format: string;
  max_size_label: string;
  validity_note: string | null;
  academic_year: string;
  source_id: string | null;
  sort_order: number;
  document_sources?: DocumentSource | null;
}

export type ChecklistStatus = 'not_started' | 'need_to_obtain' | 'ready' | 'uploaded';

export interface UserChecklistEntry {
  id: string;
  user_id: string;
  scheme_id: string;
  doc_id: string;
  status: ChecklistStatus;
  note: string;
  updated_at?: string;
}

const TTL_MS = 10 * 60 * 1000;
let statesCache: { rows: LgdState[]; expiresAt: number } | null = null;
const districtsCache = new Map<number, { rows: LgdDistrict[]; expiresAt: number }>();
const subdistrictsCache = new Map<number, { rows: LgdSubdistrict[]; expiresAt: number }>();
const villageTotalCache = new Map<number, { total: number; expiresAt: number }>();
let allDistrictsStaticPromise: Promise<LgdDistrict[]> | null = null;
let allSubdistrictsStaticPromise: Promise<LgdSubdistrict[]> | null = null;
const districtVillagesStaticCache = new Map<number, Promise<LgdVillage[]>>();

type DistrictTuple = [number, number, string, string];
type SubdistrictTuple = [number, number, number, string, string];
type VillageTuple = [number, number, string, string];

async function loadStaticDistricts(): Promise<LgdDistrict[]> {
  if (!allDistrictsStaticPromise) {
    allDistrictsStaticPromise = fetch('/lgd/districts.json')
      .then((r) => (r.ok ? (r.json() as Promise<DistrictTuple[]>) : []))
      .then((tuples) =>
        tuples.map(([lgd_code, state_lgd_code, name, former_name]) => ({
          lgd_code,
          state_lgd_code,
          name,
          former_name: former_name || null,
          local_name: null,
        }))
      )
      .catch(() => []);
  }
  return allDistrictsStaticPromise;
}

async function loadStaticSubdistricts(): Promise<LgdSubdistrict[]> {
  if (!allSubdistrictsStaticPromise) {
    allSubdistrictsStaticPromise = fetch('/lgd/subdistricts.json')
      .then((r) => (r.ok ? (r.json() as Promise<SubdistrictTuple[]>) : []))
      .then((tuples) =>
        tuples.map(([lgd_code, district_lgd_code, state_lgd_code, name, former_name]) => ({
          lgd_code,
          district_lgd_code,
          state_lgd_code,
          name,
          former_name: former_name || null,
          local_name: null,
        }))
      )
      .catch(() => []);
  }
  return allSubdistrictsStaticPromise;
}

async function loadStaticDistrictVillages(
  districtLgdCode: number,
  stateLgdCode = 0
): Promise<LgdVillage[]> {
  let promise = districtVillagesStaticCache.get(districtLgdCode);
  if (!promise) {
    promise = fetch(`/lgd/villages/${districtLgdCode}.json`)
      .then((r) => (r.ok ? (r.json() as Promise<VillageTuple[]>) : []))
      .then((tuples) =>
        tuples.map(([lgd_code, subdistrict_lgd_code, name, local_name]) => ({
          lgd_code,
          subdistrict_lgd_code,
          district_lgd_code: districtLgdCode,
          state_lgd_code: stateLgdCode,
          name,
          local_name: local_name || null,
          category: null,
          status: null,
        }))
      )
      .catch(() => []);
    districtVillagesStaticCache.set(districtLgdCode, promise);
  }
  return promise;
}

const lsKey = (kind: string, userId: string) => `sg_${kind}_${userId}`;
const readLs = <T,>(kind: string, userId: string): T | null => {
  try {
    const raw = localStorage.getItem(lsKey(kind, userId));
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
};
const writeLs = (kind: string, userId: string, val: unknown) => {
  try {
    localStorage.setItem(lsKey(kind, userId), JSON.stringify(val));
  } catch {
    // ignore storage errors
  }
};

// Compact 36-entry States/UTs fallback avoids bundling the full 1.2 MB LGD district/taluka JSON.
export const FALLBACK_STATES: LgdState[] = [
  { lgd_code: 28, name: 'Andhra Pradesh', entity_type: 'State', svg_id: 'ap', subdistrict_term: 'Mandal' },
  { lgd_code: 12, name: 'Arunachal Pradesh', entity_type: 'State', svg_id: 'ar', subdistrict_term: 'Circle' },
  { lgd_code: 18, name: 'Assam', entity_type: 'State', svg_id: 'as', subdistrict_term: 'Circle' },
  { lgd_code: 10, name: 'Bihar', entity_type: 'State', svg_id: 'br', subdistrict_term: 'C.D. Block' },
  { lgd_code: 22, name: 'Chhattisgarh', entity_type: 'State', svg_id: 'ct', subdistrict_term: 'Tehsil' },
  { lgd_code: 30, name: 'Goa', entity_type: 'State', svg_id: 'ga', subdistrict_term: 'Taluka' },
  { lgd_code: 24, name: 'Gujarat', entity_type: 'State', svg_id: 'gj', subdistrict_term: 'Taluka' },
  { lgd_code: 6, name: 'Haryana', entity_type: 'State', svg_id: 'hr', subdistrict_term: 'Tehsil' },
  { lgd_code: 2, name: 'Himachal Pradesh', entity_type: 'State', svg_id: 'hp', subdistrict_term: 'Tehsil' },
  { lgd_code: 20, name: 'Jharkhand', entity_type: 'State', svg_id: 'jh', subdistrict_term: 'C.D. Block' },
  { lgd_code: 29, name: 'Karnataka', entity_type: 'State', svg_id: 'ka', subdistrict_term: 'Taluk' },
  { lgd_code: 32, name: 'Kerala', entity_type: 'State', svg_id: 'kl', subdistrict_term: 'Taluk' },
  { lgd_code: 23, name: 'Madhya Pradesh', entity_type: 'State', svg_id: 'mp', subdistrict_term: 'Tehsil' },
  { lgd_code: 27, name: 'Maharashtra', entity_type: 'State', svg_id: 'mh', subdistrict_term: 'Taluka' },
  { lgd_code: 14, name: 'Manipur', entity_type: 'State', svg_id: 'mn', subdistrict_term: 'Sub-Division' },
  { lgd_code: 17, name: 'Meghalaya', entity_type: 'State', svg_id: 'ml', subdistrict_term: 'C.D. Block' },
  { lgd_code: 15, name: 'Mizoram', entity_type: 'State', svg_id: 'mz', subdistrict_term: 'R.D. Block' },
  { lgd_code: 13, name: 'Nagaland', entity_type: 'State', svg_id: 'nl', subdistrict_term: 'Circle' },
  { lgd_code: 21, name: 'Odisha', entity_type: 'State', svg_id: 'or', subdistrict_term: 'Tehsil' },
  { lgd_code: 3, name: 'Punjab', entity_type: 'State', svg_id: 'pb', subdistrict_term: 'Tehsil' },
  { lgd_code: 8, name: 'Rajasthan', entity_type: 'State', svg_id: 'rj', subdistrict_term: 'Tehsil' },
  { lgd_code: 11, name: 'Sikkim', entity_type: 'State', svg_id: 'sk', subdistrict_term: 'Sub-Division' },
  { lgd_code: 33, name: 'Tamil Nadu', entity_type: 'State', svg_id: 'tn', subdistrict_term: 'Taluk' },
  { lgd_code: 36, name: 'Telangana', entity_type: 'State', svg_id: 'tg', subdistrict_term: 'Mandal' },
  { lgd_code: 16, name: 'Tripura', entity_type: 'State', svg_id: 'tr', subdistrict_term: 'R.D. Block' },
  { lgd_code: 9, name: 'Uttar Pradesh', entity_type: 'State', svg_id: 'up', subdistrict_term: 'Tehsil' },
  { lgd_code: 5, name: 'Uttarakhand', entity_type: 'State', svg_id: 'ut', subdistrict_term: 'Tehsil' },
  { lgd_code: 19, name: 'West Bengal', entity_type: 'State', svg_id: 'wb', subdistrict_term: 'C.D. Block' },
  { lgd_code: 35, name: 'Andaman And Nicobar Islands', entity_type: 'Union Territory', svg_id: 'an', subdistrict_term: 'Tehsil' },
  { lgd_code: 4, name: 'Chandigarh', entity_type: 'Union Territory', svg_id: 'ch', subdistrict_term: 'Tehsil' },
  { lgd_code: 38, name: 'Dadra And Nagar Haveli And Daman And Diu', entity_type: 'Union Territory', svg_id: 'dn', subdistrict_term: 'Taluka' },
  { lgd_code: 7, name: 'Delhi', entity_type: 'Union Territory', svg_id: 'dl', subdistrict_term: 'Tehsil' },
  { lgd_code: 1, name: 'Jammu And Kashmir', entity_type: 'Union Territory', svg_id: 'jk', subdistrict_term: 'Tehsil' },
  { lgd_code: 37, name: 'Ladakh', entity_type: 'Union Territory', svg_id: 'la', subdistrict_term: 'Tehsil' },
  { lgd_code: 31, name: 'Lakshadweep', entity_type: 'Union Territory', svg_id: 'ld', subdistrict_term: 'Sub-Division' },
  { lgd_code: 34, name: 'Puducherry', entity_type: 'Union Territory', svg_id: 'py', subdistrict_term: 'Taluk' },
];
export const FALLBACK_DISTRICTS: LgdDistrict[] = [];
export const FALLBACK_SUBDISTRICTS: LgdSubdistrict[] = [];

export async function fetchLgdStates(): Promise<LgdState[]> {
  if (statesCache && Date.now() < statesCache.expiresAt) return statesCache.rows;
  if (isSupabaseConfigured) {
    const { data, error } = await supabase
      .from('states')
      .select('lgd_code, name, entity_type, svg_id, subdistrict_term, source_date')
      .order('name', { ascending: true });
    if (!error && Array.isArray(data) && data.length > 0) {
      const rows = data as LgdState[];
      statesCache = { rows, expiresAt: Date.now() + TTL_MS };
      return rows;
    }
  }
  const sorted = [...FALLBACK_STATES].sort((a, b) => a.name.localeCompare(b.name));
  statesCache = { rows: sorted, expiresAt: Date.now() + TTL_MS };
  return sorted;
}

export async function fetchLgdDistricts(stateLgdCode: number): Promise<LgdDistrict[]> {
  const cached = districtsCache.get(stateLgdCode);
  if (cached && Date.now() < cached.expiresAt) return cached.rows;

  if (isSupabaseConfigured) {
    const { data, error } = await supabase
      .from('districts')
      .select('lgd_code, state_lgd_code, name, former_name, local_name')
      .eq('state_lgd_code', stateLgdCode)
      .order('name', { ascending: true });
    if (!error && Array.isArray(data) && data.length > 0) {
      const rows = data as LgdDistrict[];
      districtsCache.set(stateLgdCode, { rows, expiresAt: Date.now() + TTL_MS });
      return rows;
    }
  }
  const allStatic = await loadStaticDistricts();
  const staticRows = allStatic
    .filter((d) => d.state_lgd_code === stateLgdCode)
    .sort((a, b) => a.name.localeCompare(b.name));
  if (staticRows.length > 0) {
    districtsCache.set(stateLgdCode, { rows: staticRows, expiresAt: Date.now() + TTL_MS });
    return staticRows;
  }
  const fallback = FALLBACK_DISTRICTS.filter((d) => d.state_lgd_code === stateLgdCode).sort((a, b) =>
    a.name.localeCompare(b.name)
  );
  districtsCache.set(stateLgdCode, { rows: fallback, expiresAt: Date.now() + TTL_MS });
  return fallback;
}

export async function fetchLgdSubdistricts(districtLgdCode: number): Promise<LgdSubdistrict[]> {
  const cached = subdistrictsCache.get(districtLgdCode);
  if (cached && Date.now() < cached.expiresAt) return cached.rows;

  // Complete All-India static snapshot (7,112 official sub-districts) loads once and caches cleanly.
  const allStatic = await loadStaticSubdistricts();
  const staticRows = allStatic
    .filter((s) => s.district_lgd_code === districtLgdCode)
    .sort((a, b) => a.name.localeCompare(b.name));
  if (staticRows.length > 0) {
    subdistrictsCache.set(districtLgdCode, { rows: staticRows, expiresAt: Date.now() + TTL_MS });
    return staticRows;
  }

  if (isSupabaseConfigured) {
    const { data, error } = await supabase
      .from('subdistricts')
      .select('lgd_code, district_lgd_code, state_lgd_code, name, former_name, local_name')
      .eq('district_lgd_code', districtLgdCode)
      .order('name', { ascending: true });
    if (!error && Array.isArray(data) && data.length > 0) {
      const rows = data as LgdSubdistrict[];
      subdistrictsCache.set(districtLgdCode, { rows, expiresAt: Date.now() + TTL_MS });
      return rows;
    }
  }
  const fallback = FALLBACK_SUBDISTRICTS.filter(
    (s) => s.district_lgd_code === districtLgdCode
  ).sort((a, b) => a.name.localeCompare(b.name));
  subdistrictsCache.set(districtLgdCode, { rows: fallback, expiresAt: Date.now() + TTL_MS });
  return fallback;
}

export async function fetchLgdVillages(params: {
  subdistrictLgdCode: number;
  districtLgdCode?: number;
  stateLgdCode?: number;
  q?: string;
  limit?: number;
  offset?: number;
}): Promise<{
  items: LgdVillage[];
  total: number;
  dataStatus: 'verified_official_lgd' | 'pending_lgd_import';
}> {
  const { subdistrictLgdCode, districtLgdCode, stateLgdCode = 0, limit = 50, offset = 0 } = params;
  const rawQ = (params.q ?? '').trim();
  const lowerQ = rawQ.toLowerCase();

  // Primary: on-demand official per-district CDN shard covering all 677,843 Indian villages.
  if (districtLgdCode) {
    const districtVillages = await loadStaticDistrictVillages(districtLgdCode, stateLgdCode);
    const inSub = districtVillages.filter((v) => v.subdistrict_lgd_code === subdistrictLgdCode);
    if (inSub.length > 0) {
      const filtered = rawQ
        ? inSub.filter(
            (v) =>
              v.name.toLowerCase().includes(lowerQ) ||
              (v.local_name && v.local_name.toLowerCase().includes(lowerQ))
          )
        : inSub;
      return {
        items: filtered.slice(offset, offset + limit),
        total: filtered.length,
        dataStatus: 'verified_official_lgd',
      };
    }
  }

  // Fallback: live Supabase PostgREST table.
  // Strip PostgREST filter metacharacters before building `.or()` expressions.
  const safeQ = rawQ.replace(/[%_,().*\\]/g, ' ').trim();

  if (!isSupabaseConfigured) {
    return { items: [], total: 0, dataStatus: 'pending_lgd_import' };
  }

  let baseTotal = villageTotalCache.get(subdistrictLgdCode)?.total;
  const cachedTotal = villageTotalCache.get(subdistrictLgdCode);
  if (!cachedTotal || Date.now() >= cachedTotal.expiresAt) {
    const { count } = await supabase
      .from('villages')
      .select('lgd_code', { count: 'exact', head: true })
      .eq('subdistrict_lgd_code', subdistrictLgdCode);
    baseTotal = count ?? 0;
    villageTotalCache.set(subdistrictLgdCode, { total: baseTotal, expiresAt: Date.now() + TTL_MS });
  }

  if (!baseTotal) {
    return { items: [], total: 0, dataStatus: 'pending_lgd_import' };
  }

  let query = supabase
    .from('villages')
    .select('lgd_code, subdistrict_lgd_code, district_lgd_code, state_lgd_code, name, local_name, category, status', {
      count: 'exact',
    })
    .eq('subdistrict_lgd_code', subdistrictLgdCode);

  if (safeQ) {
    query = query.or(`name.ilike.%${safeQ}%,local_name.ilike.%${safeQ}%`);
  }

  const { data, count, error } = await query
    .order('name', { ascending: true })
    .range(offset, offset + limit - 1);

  if (error || !Array.isArray(data)) {
    return { items: [], total: 0, dataStatus: 'verified_official_lgd' };
  }

  return {
    items: data as LgdVillage[],
    total: count ?? data.length,
    dataStatus: 'verified_official_lgd',
  };
}

// ─── User Location & Onboarding ─────────────────────────────────────────────
export async function fetchUserLocation(user: User | null): Promise<UserLocationRecord | null> {
  if (!user) return null;
  if (isRealSupabaseUser(user)) {
    const { data, error } = await supabase
      .from('user_locations')
      .select('*')
      .eq('user_id', user.id)
      .maybeSingle();
    if (!error && data) return data as UserLocationRecord;
    return null;
  }
  return readLs<UserLocationRecord>('location', user.id);
}

export async function saveUserLocation(
  user: User,
  payload: Omit<UserLocationRecord, 'user_id' | 'updated_at'>
): Promise<UserLocationRecord> {
  const record: UserLocationRecord = {
    ...payload,
    user_id: user.id,
    updated_at: new Date().toISOString(),
  };
  if (isRealSupabaseUser(user)) {
    const { error } = await supabase.from('user_locations').upsert(record, { onConflict: 'user_id' });
    if (error) throw new Error(error.message);
  }
  writeLs('location', user.id, record);
  window.dispatchEvent(
    new CustomEvent('schemeguide_location_change', {
      detail: { completed: record.onboarding_completed },
    })
  );
  return record;
}

// ─── Citizen Eligibility Profile ────────────────────────────────────────────
export function emptyCitizenProfile(userId: string): CitizenProfileRecord {
  return {
    user_id: userId,
    date_of_birth: null,
    age: null,
    gender: null,
    domicile_state_lgd: null,
    annual_income: null,
    income_category: null,
    bpl_status: null,
    social_category: null,
    caste_cert_available: null,
    minority_status: null,
    education_level: null,
    current_course: null,
    course_type: null,
    academic_year: '2026-27',
    institution: null,
    admission_status: null,
    hostel_status: null,
    occupation: null,
    disability_status: null,
    disability_percentage: null,
    farmer_status: null,
    landholding_acres: null,
    widow_status: null,
    rural_or_urban: null,
    consent_given: false,
    profile_completed: false,
  };
}

export async function fetchCitizenProfile(user: User | null): Promise<CitizenProfileRecord | null> {
  if (!user) return null;
  if (isRealSupabaseUser(user)) {
    const { data, error } = await supabase
      .from('citizen_profiles')
      .select('*')
      .eq('user_id', user.id)
      .maybeSingle();
    if (!error && data) return data as CitizenProfileRecord;
    return null;
  }
  return readLs<CitizenProfileRecord>('citizen_profile', user.id);
}

export async function saveCitizenProfile(
  user: User,
  profile: Omit<CitizenProfileRecord, 'user_id' | 'updated_at'>
): Promise<CitizenProfileRecord> {
  const record: CitizenProfileRecord = {
    ...profile,
    user_id: user.id,
    updated_at: new Date().toISOString(),
  };
  if (isRealSupabaseUser(user)) {
    const { error } = await supabase.from('citizen_profiles').upsert(record, { onConflict: 'user_id' });
    if (error) throw new Error(error.message);
  }
  writeLs('citizen_profile', user.id, record);
  window.dispatchEvent(new Event('schemeguide_profile_change'));
  return record;
}

// ─── Government Portals (MahaDBT 2.0 etc.) ──────────────────────────────────
export async function fetchPortalDetails(portalId: string): Promise<{
  portal: GovernmentPortal | null;
  departments: GovernmentDepartment[];
  schemes: PortalSchemeLink[];
}> {
  if (!isSupabaseConfigured) {
    return { portal: null, departments: [], schemes: [] };
  }
  const [{ data: portal }, { data: departments }, { data: schemes }] = await Promise.all([
    supabase.from('government_portals').select('*').eq('portal_id', portalId).maybeSingle(),
    supabase.from('government_departments').select('*').eq('portal_id', portalId).order('name'),
    supabase
      .from('scheme_portals')
      .select(
        'scheme_id, portal_id, dept_id, academic_year, application_status, schemes(scheme_id, name, ministry, purpose, category, benefit_summary, application_url, criteria)'
      )
      .eq('portal_id', portalId),
  ]);
  return {
    portal: (portal as GovernmentPortal) ?? null,
    departments: (departments as GovernmentDepartment[]) ?? [],
    schemes: (schemes as unknown as PortalSchemeLink[]) ?? [],
  };
}

// ─── Scheme Documents & Persistent Checklists ───────────────────────────────
export async function fetchSchemeDocuments(schemeId: string): Promise<SchemeDocumentItem[]> {
  if (!isSupabaseConfigured) return [];
  const { data, error } = await supabase
    .from('scheme_documents')
    .select(
      '*, document_sources(source_id, title, official_url, source_type, academic_year, verified_at, status)'
    )
    .eq('scheme_id', schemeId)
    .order('sort_order', { ascending: true });
  if (!error && Array.isArray(data) && data.length > 0) {
    return data as unknown as SchemeDocumentItem[];
  }

  // Fallback to real official required_documents rows when curated metadata isn't authored yet.
  const { data: rawDocs, error: rawErr } = await supabase
    .from('required_documents')
    .select('id, scheme_id, name, mandatory, source_rule')
    .eq('scheme_id', schemeId)
    .order('id', { ascending: true });
  if (rawErr || !Array.isArray(rawDocs) || rawDocs.length === 0) return [];

  return rawDocs.map((r: Record<string, unknown>, idx: number) => ({
    id: String(r.id),
    scheme_id: String(r.scheme_id),
    doc_name: String(r.name),
    is_mandatory: Boolean(r.mandatory),
    condition_note: null,
    why_required: r.source_rule
      ? String(r.source_rule)
      : 'Listed in official scheme source — confirm exact requirement on the government portal.',
    who_provides: 'Verify on official portal',
    issuing_authority: 'Official issuing authority',
    how_to_obtain: 'Check official scheme guidelines / portal manual.',
    accepted_format: 'Verify on portal',
    max_size_label: 'Verify on portal',
    validity_note: null,
    academic_year: 'Verify on portal',
    source_id: null,
    sort_order: idx + 1,
    document_sources: null,
  }));
}

export async function fetchSchemePortalLink(schemeId: string): Promise<{
  portal: GovernmentPortal | null;
  department: GovernmentDepartment | null;
  applicationStatus: string;
} | null> {
  if (!isSupabaseConfigured) return null;
  const { data } = await supabase
    .from('scheme_portals')
    .select('portal_id, dept_id, application_status, government_portals(*), government_departments(*)')
    .eq('scheme_id', schemeId)
    .maybeSingle();
  if (!data) return null;
  return {
    portal: (data as any).government_portals ?? null,
    department: (data as any).government_departments ?? null,
    applicationStatus: (data as any).application_status || 'verify_on_portal',
  };
}

export async function fetchUserChecklist(
  user: User | null,
  schemeId: string
): Promise<Record<string, UserChecklistEntry>> {
  const map: Record<string, UserChecklistEntry> = {};
  if (!user) return map;
  if (isRealSupabaseUser(user)) {
    const { data, error } = await supabase
      .from('user_document_checklists')
      .select('*')
      .eq('user_id', user.id)
      .eq('scheme_id', schemeId);
    if (!error && Array.isArray(data)) {
      for (const row of data as UserChecklistEntry[]) {
        map[row.doc_id] = row;
      }
      return map;
    }
  }
  return readLs<Record<string, UserChecklistEntry>>(`checklist_${schemeId}`, user.id) ?? {};
}

export async function saveChecklistStatus(
  user: User,
  schemeId: string,
  docId: string,
  status: ChecklistStatus,
  note = ''
): Promise<UserChecklistEntry> {
  const id = `chk_${user.id}_${docId}`.slice(0, 120);
  const entry: UserChecklistEntry = {
    id,
    user_id: user.id,
    scheme_id: schemeId,
    doc_id: docId,
    status,
    note,
    updated_at: new Date().toISOString(),
  };
  if (isRealSupabaseUser(user)) {
    const { error } = await supabase
      .from('user_document_checklists')
      .upsert(entry, { onConflict: 'user_id,scheme_id,doc_id' });
    if (error) throw new Error(error.message);
  }
  const existing = readLs<Record<string, UserChecklistEntry>>(`checklist_${schemeId}`, user.id) ?? {};
  existing[docId] = entry;
  writeLs(`checklist_${schemeId}`, user.id, existing);
  return entry;
}

// ─── Deterministic client-side single-scheme criteria evaluator ─────────────
export interface SingleCriterionResult {
  key: string;
  label: string;
  status: 'pass' | 'fail' | 'missing';
  detail: string;
}

export type EligibilityBadgeStatus =
  | 'ELIGIBLE'
  | 'POTENTIALLY ELIGIBLE'
  | 'MORE INFORMATION REQUIRED'
  | 'NOT ELIGIBLE';

const SUPPORTED_CRITERIA_KEYS = new Set([
  'min_age',
  'max_age',
  'max_annual_income',
  'states',
  'gender',
  'category',
  'occupation',
  'bpl_required',
  'farmer_required',
  'max_landholding_acres',
  'disability_required',
  'min_disability_percentage',
  'widow_required',
  'minority_required',
  'rural_or_urban',
]);

export function evaluateSchemeAgainstProfile(
  criteria: Record<string, unknown> | null | undefined,
  profile: CitizenProfileRecord | null,
  locationStateName?: string | null,
  eligibilityConditions?: string[] | null
): {
  label: EligibilityBadgeStatus;
  checks: SingleCriterionResult[];
  unverifiedConditions: string[];
} {
  const crit = criteria ?? {};
  const checks: SingleCriterionResult[] = [];
  const unverifiedConditions: string[] = [];
  let failed = false;
  let missingCount = 0;

  // State check
  const reqStates = Array.isArray(crit.states)
    ? crit.states.map((s) => String(s).trim()).filter(Boolean)
    : typeof crit.states === 'string' && crit.states.trim()
    ? [crit.states.trim()]
    : [];
  if (reqStates.length > 0) {
    if (!locationStateName) {
      missingCount++;
      checks.push({ key: 'state', label: 'State / Residence', status: 'missing', detail: `Requires ${reqStates.join(', ')}. Select your state to verify.` });
    } else if (reqStates.some((s) => s.toLowerCase() === locationStateName.toLowerCase())) {
      checks.push({ key: 'state', label: 'State / Residence', status: 'pass', detail: `${locationStateName} matches required state eligibility.` });
    } else {
      failed = true;
      checks.push({ key: 'state', label: 'State / Residence', status: 'fail', detail: `Scheme is for ${reqStates.join(', ')}; your selected state is ${locationStateName}.` });
    }
  } else {
    checks.push({ key: 'scope', label: 'Geographic Scope', status: 'pass', detail: 'Central / All-India scheme applicable across all states.' });
  }

  // Age check
  const minAge = typeof crit.min_age === 'number' ? crit.min_age : undefined;
  const maxAge = typeof crit.max_age === 'number' ? crit.max_age : undefined;
  if (minAge !== undefined || maxAge !== undefined) {
    const reqText = minAge !== undefined && maxAge !== undefined ? `${minAge}–${maxAge} yrs` : minAge !== undefined ? `${minAge}+ yrs` : `up to ${maxAge} yrs`;
    if (profile?.age == null) {
      missingCount++;
      checks.push({ key: 'age', label: 'Age Requirement', status: 'missing', detail: `Requires ${reqText}. Add your age to confirm.` });
    } else if ((minAge !== undefined && profile.age < minAge) || (maxAge !== undefined && profile.age > maxAge)) {
      failed = true;
      checks.push({ key: 'age', label: 'Age Requirement', status: 'fail', detail: `Your age (${profile.age}) is outside ${reqText}.` });
    } else {
      checks.push({ key: 'age', label: 'Age Requirement', status: 'pass', detail: `Age ${profile.age} is within ${reqText}.` });
    }
  }

  // Income check
  const maxInc = typeof crit.max_annual_income === 'number' ? crit.max_annual_income : undefined;
  if (maxInc !== undefined) {
    if (profile?.annual_income == null) {
      missingCount++;
      checks.push({ key: 'income', label: 'Annual Family Income', status: 'missing', detail: `Ceiling is ₹${maxInc.toLocaleString('en-IN')}. Add income to confirm.` });
    } else if (profile.annual_income > maxInc) {
      failed = true;
      checks.push({ key: 'income', label: 'Annual Family Income', status: 'fail', detail: `₹${Number(profile.annual_income).toLocaleString('en-IN')} exceeds ceiling of ₹${maxInc.toLocaleString('en-IN')}.` });
    } else {
      checks.push({ key: 'income', label: 'Annual Family Income', status: 'pass', detail: `₹${Number(profile.annual_income).toLocaleString('en-IN')} is within ₹${maxInc.toLocaleString('en-IN')}.` });
    }
  }

  // Gender check
  if (typeof crit.gender === 'string' && crit.gender.trim()) {
    const req = crit.gender.trim();
    if (!profile?.gender) {
      missingCount++;
      checks.push({ key: 'gender', label: 'Gender', status: 'missing', detail: `Designated for ${req}. Add gender in profile.` });
    } else if (profile.gender.toLowerCase() !== req.toLowerCase()) {
      failed = true;
      checks.push({ key: 'gender', label: 'Gender', status: 'fail', detail: `Designated for ${req}.` });
    } else {
      checks.push({ key: 'gender', label: 'Gender', status: 'pass', detail: `Matches ${req}.` });
    }
  }

  // Category check (accepts array or single string, matching rules/engine.py)
  const reqCats = Array.isArray(crit.category)
    ? crit.category.map((c) => String(c).trim().toUpperCase()).filter(Boolean)
    : typeof crit.category === 'string' && crit.category.trim()
    ? [crit.category.trim().toUpperCase()]
    : [];
  if (reqCats.length > 0) {
    if (!profile?.social_category) {
      missingCount++;
      checks.push({ key: 'category', label: 'Social Category', status: 'missing', detail: `Applies to ${reqCats.join(', ')}. Optional — add to verify.` });
    } else if (!reqCats.includes(profile.social_category.trim().toUpperCase())) {
      failed = true;
      checks.push({ key: 'category', label: 'Social Category', status: 'fail', detail: `Scheme specifies ${reqCats.join(', ')}.` });
    } else {
      checks.push({ key: 'category', label: 'Social Category', status: 'pass', detail: `Category ${profile.social_category} matches.` });
    }
  }

  // Occupation check (matching rules/engine.py token logic)
  if (typeof crit.occupation === 'string' && crit.occupation.trim()) {
    const reqOcc = crit.occupation.trim();
    if (!profile?.occupation?.trim()) {
      missingCount++;
      checks.push({ key: 'occupation', label: 'Occupation', status: 'missing', detail: `Requires ${reqOcc}. Add your occupation to verify.` });
    } else {
      const po = profile.occupation.trim().toLowerCase();
      const tokens = reqOcc.toLowerCase().replace(/\//g, ',').split(',').map((t: string) => t.trim()).filter(Boolean);
      if (!tokens.some((t: string) => po.includes(t) || t.includes(po))) {
        failed = true;
        checks.push({ key: 'occupation', label: 'Occupation', status: 'fail', detail: `Requires occupation: ${reqOcc}.` });
      } else {
        checks.push({ key: 'occupation', label: 'Occupation', status: 'pass', detail: `Occupation "${profile.occupation}" matches.` });
      }
    }
  }

  // Boolean criteria
  if (crit.bpl_required === true) {
    if (profile?.bpl_status == null) {
      missingCount++;
      checks.push({ key: 'bpl', label: 'BPL Status', status: 'missing', detail: 'Requires BPL household status.' });
    } else if (!profile.bpl_status) {
      failed = true;
      checks.push({ key: 'bpl', label: 'BPL Status', status: 'fail', detail: 'Scheme requires BPL status.' });
    } else {
      checks.push({ key: 'bpl', label: 'BPL Status', status: 'pass', detail: 'BPL requirement satisfied.' });
    }
  }

  if (crit.farmer_required === true) {
    if (profile?.farmer_status == null) {
      missingCount++;
      checks.push({ key: 'farmer', label: 'Farmer Status', status: 'missing', detail: 'Confirm whether you are a farmer.' });
    } else if (!profile.farmer_status) {
      failed = true;
      checks.push({ key: 'farmer', label: 'Farmer Status', status: 'fail', detail: 'Scheme is for farmers.' });
    } else {
      checks.push({ key: 'farmer', label: 'Farmer Status', status: 'pass', detail: 'Farmer status satisfied.' });
    }
  }

  if (crit.disability_required === true) {
    if (profile?.disability_status == null) {
      missingCount++;
      checks.push({ key: 'disability', label: 'Disability Status', status: 'missing', detail: 'Confirm disability status if applicable.' });
    } else if (!profile.disability_status) {
      failed = true;
      checks.push({ key: 'disability', label: 'Disability Status', status: 'fail', detail: 'Scheme requires disability eligibility.' });
    } else {
      const minPct = typeof crit.min_disability_percentage === 'number' ? crit.min_disability_percentage : undefined;
      if (minPct !== undefined) {
        if (profile.disability_percentage == null) {
          missingCount++;
          checks.push({ key: 'disability_pct', label: 'Disability Percentage', status: 'missing', detail: `Requires at least ${minPct}% disability.` });
        } else if (profile.disability_percentage < minPct) {
          failed = true;
          checks.push({ key: 'disability_pct', label: 'Disability Percentage', status: 'fail', detail: `${profile.disability_percentage}% is below required ${minPct}%.` });
        } else {
          checks.push({ key: 'disability_pct', label: 'Disability Percentage', status: 'pass', detail: `${profile.disability_percentage}% meets ${minPct}% threshold.` });
        }
      } else {
        checks.push({ key: 'disability', label: 'Disability Status', status: 'pass', detail: 'Disability status satisfied.' });
      }
    }
  }

  const maxLand = typeof crit.max_landholding_acres === 'number' ? crit.max_landholding_acres : undefined;
  if (maxLand !== undefined) {
    if (profile?.landholding_acres == null) {
      missingCount++;
      checks.push({ key: 'landholding', label: 'Landholding Ceiling', status: 'missing', detail: `Ceiling is ${maxLand} acres. Add landholding to verify.` });
    } else if (profile.landholding_acres > maxLand) {
      failed = true;
      checks.push({ key: 'landholding', label: 'Landholding Ceiling', status: 'fail', detail: `${profile.landholding_acres} acres exceeds limit of ${maxLand} acres.` });
    } else {
      checks.push({ key: 'landholding', label: 'Landholding Ceiling', status: 'pass', detail: `${profile.landholding_acres} acres is within ${maxLand} acres.` });
    }
  }

  if (crit.widow_required === true) {
    if (profile?.widow_status == null) {
      missingCount++;
      checks.push({ key: 'widow', label: 'Widow Status', status: 'missing', detail: 'Scheme is designated for widows.' });
    } else if (!profile.widow_status) {
      failed = true;
      checks.push({ key: 'widow', label: 'Widow Status', status: 'fail', detail: 'Scheme is designated for widows.' });
    } else {
      checks.push({ key: 'widow', label: 'Widow Status', status: 'pass', detail: 'Widow status satisfied.' });
    }
  }

  if (crit.minority_required === true) {
    if (profile?.minority_status == null) {
      missingCount++;
      checks.push({ key: 'minority', label: 'Minority Status', status: 'missing', detail: 'Scheme is designated for minority communities.' });
    } else if (!profile.minority_status) {
      failed = true;
      checks.push({ key: 'minority', label: 'Minority Status', status: 'fail', detail: 'Scheme is designated for minority communities.' });
    } else {
      checks.push({ key: 'minority', label: 'Minority Status', status: 'pass', detail: 'Minority status satisfied.' });
    }
  }

  if (typeof crit.rural_or_urban === 'string' && crit.rural_or_urban.trim()) {
    const reqArea = crit.rural_or_urban.trim();
    if (!profile?.rural_or_urban) {
      missingCount++;
      checks.push({ key: 'area', label: 'Residence Area', status: 'missing', detail: `Applies to ${reqArea} residents only.` });
    } else if (profile.rural_or_urban.toLowerCase() !== reqArea.toLowerCase()) {
      failed = true;
      checks.push({ key: 'area', label: 'Residence Area', status: 'fail', detail: `Applies to ${reqArea} residents only.` });
    } else {
      checks.push({ key: 'area', label: 'Residence Area', status: 'pass', detail: `Matches ${reqArea} residence.` });
    }
  }

  for (const [key, val] of Object.entries(crit)) {
    if (
      !SUPPORTED_CRITERIA_KEYS.has(key) &&
      val !== null &&
      val !== undefined &&
      val !== '' &&
      !(Array.isArray(val) && val.length === 0)
    ) {
      unverifiedConditions.push(`Criterion "${key}" requires manual verification on the official portal.`);
    }
  }
  if (Array.isArray(eligibilityConditions)) {
    for (const raw of eligibilityConditions) {
      const text = String(raw ?? '').trim();
      if (text) unverifiedConditions.push(text);
    }
  }
  const hasStructuredCheck = checks.some((c) => c.key !== 'scope');
  if (!hasStructuredCheck && unverifiedConditions.length === 0) {
    unverifiedConditions.push('No structured eligibility rules extracted yet; verify directly on the official portal.');
  }

  const label: EligibilityBadgeStatus = failed
    ? 'NOT ELIGIBLE'
    : missingCount > 0
    ? 'MORE INFORMATION REQUIRED'
    : unverifiedConditions.length > 0 || !hasStructuredCheck
    ? 'POTENTIALLY ELIGIBLE'
    : 'ELIGIBLE';

  return { label, checks, unverifiedConditions: unverifiedConditions.slice(0, 8) };
}
