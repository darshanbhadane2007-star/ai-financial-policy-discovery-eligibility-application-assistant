import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { handlePaymentRoute } from "./payments.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SUPABASE_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";

const STATES = [
  "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chhattisgarh", "Goa",
  "Gujarat", "Haryana", "Himachal Pradesh", "Jharkhand", "Karnataka", "Kerala",
  "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya", "Mizoram", "Nagaland",
  "Odisha", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana", "Tripura",
  "Uttar Pradesh", "Uttarakhand", "West Bengal", "Delhi", "Jammu", "Ladakh",
  "Puducherry", "Chandigarh", "Lakshadweep", "Andaman", "Dadra", "Daman",
];

// Synonym expansion mirrors retrieval.py (Indian welfare terminology)
const EXPAND: Record<string, string[]> = {
  farmer: ["agriculture", "crop", "kisan", "cultivation"],
  farming: ["agriculture", "crop", "kisan"],
  kisan: ["farmer", "agriculture", "crop"],
  student: ["scholarship", "education", "hostel", "stipend"],
  scholarship: ["student", "education", "fellowship", "tuition"],
  woman: ["women", "girl", "mahila", "female"],
  women: ["mahila", "girl", "female"],
  mahila: ["women", "girl", "female"],
  widow: ["pension", "destitute", "women"],
  senior: ["pension", "elderly", "old"],
  disabled: ["disability", "divyang", "handicap"],
  divyang: ["disability", "handicap", "pension"],
  business: ["loan", "entrepreneur", "startup", "msme", "enterprise"],
  msme: ["business", "entrepreneur", "loan", "enterprise"],
  house: ["housing", "home", "awas", "shelter"],
  awas: ["housing", "home", "shelter"],
  bpl: ["poverty", "income"],
  labour: ["worker", "shram", "unorganized"],
  health: ["medical", "hospital", "insurance", "arogya"],
};

function expandFtsQuery(raw: string): string {
  const words = Array.from(new Set((raw.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((w) => w.length > 1)));
  if (words.length === 0) return raw;
  const groups = words.slice(0, 12).map((w) => {
    const syns = EXPAND[w] ?? [];
    return syns.length ? `(${[w, ...syns].join(" OR ")})` : w;
  });
  return groups.join(" OR ");
}

function json(data: unknown, status = 200, reqId = crypto.randomUUID()): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
      "X-Request-Id": reqId,
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, PUT, OPTIONS",
      "Access-Control-Allow-Headers": "Authorization, Content-Type, X-Request-Id, apikey",
    },
  });
}

function asList(val: unknown): string[] {
  if (!val) return [];
  if (typeof val === "string") return [val];
  if (Array.isArray(val)) return val.map((x) => String(x ?? "").trim()).filter(Boolean);
  return [];
}

interface SchemeRow {
  scheme_id: string;
  name: string;
  ministry: string;
  purpose: string;
  category: string;
  application_url: string;
  official_source: string;
  benefit_summary?: string | null;
  eligibility_conditions?: string[] | null;
  required_documents_text?: string | null;
  application_steps_text?: string | null;
  criteria: Record<string, unknown> | null;
}

interface UserProfile {
  age?: number;
  annual_income?: number;
  state?: string;
  district?: string;
  gender?: string;
  category?: string;
  occupation?: string;
  education_level?: string;
  rural_or_urban?: string;
  bpl_status?: boolean;
  disability_status?: boolean;
  disability_percentage?: number;
  farmer_status?: boolean;
  landholding_acres?: number;
  widow_status?: boolean;
  minority_status?: boolean;
  employment_status?: string;
}

const SUPPORTED_CRITERIA_KEYS = new Set([
  "min_age",
  "max_age",
  "max_annual_income",
  "states",
  "gender",
  "category",
  "occupation",
  "bpl_required",
  "disability_required",
  "min_disability_percentage",
  "farmer_required",
  "max_landholding_acres",
  "widow_required",
  "minority_required",
  "rural_or_urban",
]);

// Deterministic eligibility engine — exact parity with rules/engine.py
function evaluateEligibility(s: SchemeRow, p: UserProfile) {
  const crit = s.criteria ?? {};
  const reasons: string[] = [];
  const verified: string[] = [];
  const failed: string[] = [];
  const missing: string[] = [];
  let disqualified = false;

  const pass = (msg: string) => {
    reasons.push(msg);
    verified.push(msg);
  };
  const fail = (msg: string) => {
    disqualified = true;
    reasons.push(msg);
    failed.push(msg);
  };

  // 1. Age
  const minAge = typeof crit.min_age === "number" ? crit.min_age : undefined;
  const maxAge = typeof crit.max_age === "number" ? crit.max_age : undefined;
  if (minAge !== undefined || maxAge !== undefined) {
    if (typeof p.age !== "number") missing.push("age");
    else if (minAge !== undefined && p.age < minAge) fail(`Age ${p.age} is below minimum requirement of ${minAge}`);
    else if (maxAge !== undefined && p.age > maxAge) fail(`Age ${p.age} exceeds maximum limit of ${maxAge}`);
    else pass(`Age ${p.age} meets criteria`);
  }

  // 2. Annual income
  const maxInc = typeof crit.max_annual_income === "number" ? crit.max_annual_income : undefined;
  if (maxInc !== undefined) {
    if (typeof p.annual_income !== "number") missing.push("annual_income");
    else if (p.annual_income > maxInc) fail(`Income ${p.annual_income} exceeds maximum limit of ${maxInc}`);
    else pass(`Income ${p.annual_income} is within ceiling of ${maxInc}`);
  }

  // 3. State
  const reqStates = asList(crit.states);
  if (reqStates.length > 0) {
    if (!p.state?.trim()) missing.push("state");
    else if (!reqStates.map((x) => x.toLowerCase()).includes(p.state.trim().toLowerCase())) {
      fail(`State '${p.state}' is not among eligible states: ${reqStates.join(", ")}`);
    } else pass(`State '${p.state}' matches eligibility`);
  }

  // 4. Gender
  const reqGender = typeof crit.gender === "string" ? crit.gender.trim() : "";
  if (reqGender) {
    if (!p.gender?.trim()) missing.push("gender");
    else if (p.gender.trim().toLowerCase() !== reqGender.toLowerCase()) fail(`Scheme is designated for ${reqGender}`);
    else pass(`Gender matches ${reqGender}`);
  }

  // 5. Category
  const reqCats = asList(crit.category);
  if (reqCats.length > 0) {
    if (!p.category?.trim()) missing.push("category");
    else if (!reqCats.map((x) => x.toUpperCase()).includes(p.category.trim().toUpperCase())) {
      fail(`Category '${p.category}' not eligible (requires: ${reqCats.join(", ")})`);
    } else pass(`Category '${p.category}' meets criteria`);
  }

  // 6. Occupation
  const reqOcc = typeof crit.occupation === "string" ? crit.occupation.trim() : "";
  if (reqOcc) {
    if (!p.occupation?.trim()) missing.push("occupation");
    else {
      const po = p.occupation.trim().toLowerCase();
      const tokens = reqOcc.toLowerCase().replaceAll("/", ",").split(",").map((t) => t.trim()).filter(Boolean);
      if (!tokens.some((t) => po.includes(t) || t.includes(po))) {
        fail(`Occupation '${p.occupation}' does not match required: ${reqOcc}`);
      } else pass(`Occupation '${p.occupation}' matches requirement`);
    }
  }

  // 7. Extended 8 structured fields
  if (crit.bpl_required === true) {
    if (typeof p.bpl_status !== "boolean") missing.push("bpl_status");
    else if (!p.bpl_status) fail("Scheme requires BPL (Below Poverty Line) household status");
    else pass("BPL status satisfied");
  }

  if (crit.disability_required === true) {
    if (typeof p.disability_status !== "boolean") missing.push("disability_status");
    else if (!p.disability_status) fail("Scheme requires person-with-disability status");
    else {
      const minPct = typeof crit.min_disability_percentage === "number" ? crit.min_disability_percentage : undefined;
      if (minPct !== undefined) {
        if (typeof p.disability_percentage !== "number") missing.push("disability_percentage");
        else if (p.disability_percentage < minPct) fail(`Disability percentage ${p.disability_percentage}% is below required ${minPct}%`);
        else pass(`Disability percentage ${p.disability_percentage}% meets criteria`);
      } else pass("Disability status satisfied");
    }
  }

  if (crit.farmer_required === true) {
    if (typeof p.farmer_status !== "boolean") missing.push("farmer_status");
    else if (!p.farmer_status) fail("Scheme requires farmer status");
    else pass("Farmer status satisfied");
  }

  const maxLand = typeof crit.max_landholding_acres === "number" ? crit.max_landholding_acres : undefined;
  if (maxLand !== undefined) {
    if (typeof p.landholding_acres !== "number") missing.push("landholding_acres");
    else if (p.landholding_acres > maxLand) fail(`Landholding ${p.landholding_acres} acres exceeds limit of ${maxLand} acres`);
    else pass(`Landholding ${p.landholding_acres} acres within ceiling of ${maxLand} acres`);
  }

  if (crit.widow_required === true) {
    if (typeof p.widow_status !== "boolean") missing.push("widow_status");
    else if (!p.widow_status) fail("Scheme is designated for widows");
    else pass("Widow status satisfied");
  }

  if (crit.minority_required === true) {
    if (typeof p.minority_status !== "boolean") missing.push("minority_status");
    else if (!p.minority_status) fail("Scheme is designated for minority communities");
    else pass("Minority status satisfied");
  }

  const reqArea = typeof crit.rural_or_urban === "string" ? crit.rural_or_urban.trim() : "";
  if (reqArea) {
    if (!p.rural_or_urban?.trim()) missing.push("rural_or_urban");
    else if (p.rural_or_urban.trim().toLowerCase() !== reqArea.toLowerCase()) fail(`Scheme applies to ${reqArea} residents only`);
    else pass(`Residence area matches ${reqArea}`);
  }

  const unverified: string[] = [];
  for (const [k, v] of Object.entries(crit)) {
    if (!SUPPORTED_CRITERIA_KEYS.has(k) && v !== null && v !== undefined && v !== "" && !(Array.isArray(v) && v.length === 0)) {
      unverified.push(`Unsupported structured criterion '${k}' requires portal verification`);
    }
  }
  if (Array.isArray(s.eligibility_conditions)) {
    for (const c of s.eligibility_conditions) {
      const txt = String(c ?? "").trim();
      if (txt) unverified.push(txt);
    }
  } else if (typeof s.eligibility_conditions === "string" && s.eligibility_conditions.trim()) {
    unverified.push(s.eligibility_conditions.trim());
  }
  const hasStructuredCheck = verified.length > 0 || failed.length > 0 || missing.length > 0;
  if (!hasStructuredCheck && unverified.length === 0) {
    unverified.push("No structured eligibility rules extracted yet; verify on the official scheme portal");
  }

  const status = disqualified ? "not_eligible" : missing.length > 0 ? "unknown" : unverified.length > 0 ? "unknown" : "eligible";
  const decisionLabel = disqualified
    ? "NOT_ELIGIBLE"
    : missing.length > 0
    ? "NEEDS_MORE_INFORMATION"
    : unverified.length > 0
    ? "POTENTIALLY_ELIGIBLE"
    : "ELIGIBLE";
  if (reasons.length === 0) {
    reasons.push(
      missing.length > 0
        ? `Additional details required: ${missing.join(", ")}`
        : unverified.length > 0
        ? "Structured rules did not disqualify you; verify remaining official conditions before applying"
        : "All specified criteria satisfied"
    );
  }

  const reqStatesList = asList(crit.states);
  return {
    scheme_id: s.scheme_id,
    scheme_name: s.name,
    status,
    decision_label: decisionLabel,
    scheme_level: reqStatesList.length === 0 ? "national" : "state",
    states: reqStatesList,
    category: s.category || "",
    reasons,
    verified_conditions: verified,
    failed_conditions: failed,
    unverified_conditions: unverified.slice(0, 8),
    missing_info: missing,
    source: s.official_source || "supabase",
  };
}

// Fetch ALL schemes in 1,000-row pages (zero 500-row truncation cap)
// In-memory isolate caches (cut repeated PostgREST full-table scans on warm invocations)
const ELIGIBILITY_CACHE_TTL_MS = 5 * 60 * 1000;
const STATS_CACHE_TTL_MS = 2 * 60 * 1000;
let eligibilitySchemesCache: { rows: SchemeRow[]; expiresAt: number } | null = null;
let eligibilityLoadPromise: Promise<SchemeRow[]> | null = null;
let statsCache: { data: Record<string, unknown>; expiresAt: number } | null = null;

async function fetchStatsCached(supabase: ReturnType<typeof createClient>): Promise<Record<string, unknown> | null> {
  if (statsCache && Date.now() < statsCache.expiresAt) return statsCache.data;
  const { data, error } = await supabase.rpc("schemes_stats");
  if (error || !data) return null;
  const record = data as Record<string, unknown>;
  statsCache = { data: record, expiresAt: Date.now() + STATS_CACHE_TTL_MS };
  return record;
}

// Fetch ALL schemes in parallel 1,000-row pages (zero 500-row truncation cap), cached 5 min per warm isolate
async function fetchAllSchemesForEligibility(supabase: ReturnType<typeof createClient>): Promise<SchemeRow[]> {
  if (eligibilitySchemesCache && Date.now() < eligibilitySchemesCache.expiresAt) {
    return eligibilitySchemesCache.rows;
  }
  if (eligibilityLoadPromise) return eligibilityLoadPromise;

  eligibilityLoadPromise = (async () => {
    const pageSize = 1000;
    const selectCols = "scheme_id, name, category, official_source, criteria, eligibility_conditions";
    const { count, error: countErr } = await supabase
      .from("schemes")
      .select("scheme_id", { count: "exact", head: true });
    if (countErr) throw countErr;
    const total = Math.max(pageSize, Math.min(20000, count ?? 5000));
    const offsets: number[] = [];
    for (let offset = 0; offset < total; offset += pageSize) offsets.push(offset);

    const pages = await Promise.all(
      offsets.map((offset) =>
        supabase
          .from("schemes")
          .select(selectCols)
          .order("scheme_id", { ascending: true })
          .range(offset, offset + pageSize - 1)
      )
    );
    const rows: SchemeRow[] = [];
    for (const page of pages) {
      if (page.error) throw page.error;
      if (page.data) rows.push(...(page.data as SchemeRow[]));
    }
    eligibilitySchemesCache = { rows, expiresAt: Date.now() + ELIGIBILITY_CACHE_TTL_MS };
    return rows;
  })().finally(() => {
    eligibilityLoadPromise = null;
  });
  return eligibilityLoadPromise;
}

Deno.serve(async (req: Request) => {
  const incomingId = (req.headers.get("x-request-id") ?? "").trim();
  const reqId = /^[a-zA-Z0-9._-]{1,64}$/.test(incomingId) ? incomingId : crypto.randomUUID();

  if (req.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, POST, PUT, OPTIONS",
        "Access-Control-Allow-Headers": "Authorization, Content-Type, X-Request-Id, apikey",
      },
    });
  }

  const url = new URL(req.url);
  const path = url.pathname.replace(/^\/functions\/v1\/schemeguide-api/, "").replace(/^\/schemeguide-api/, "") || "/";
  const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

  try {
    const paymentResp = await handlePaymentRoute(req, path, reqId, json);
    if (paymentResp) return paymentResp;

    if (req.method === "GET" && (path === "/health" || path === "/ready" || path === "/")) {
      const stats = await fetchStatsCached(supabase);
      if (!stats) return json({ status: "degraded", error: "Database unreachable" }, 503, reqId);
      const total = Number(stats.total_schemes ?? 0);
      return json({ status: path === "/ready" ? "ready" : "ok", backend: "supabase", retrieval_mode: "postgres_fts_ts_rank_cd", index_size: total }, 200, reqId);
    }

    if (req.method === "GET" && path === "/api/v1/schemes/stats") {
      const data = await fetchStatsCached(supabase);
      if (!data) return json({ error: "Failed to load stats" }, 500, reqId);
      return json({ ...data, index_size: data.total_schemes ?? 0, backend: "supabase" }, 200, reqId);
    }

    if (req.method === "GET" && path === "/api/v1/schemes") {
      const q = (url.searchParams.get("q") ?? "").trim().toLowerCase().slice(0, 200).replace(/[,()%*_\\."]/g, " ").trim();
      const stateFilter = (url.searchParams.get("state") ?? "").trim().toLowerCase().slice(0, 100);
      const rawLimit = Number(url.searchParams.get("limit") ?? 24);
      const rawOffset = Number(url.searchParams.get("offset") ?? 0);
      const limit = Math.max(1, Math.min(100, Number.isFinite(rawLimit) ? Math.trunc(rawLimit) : 24));
      const offset = Math.max(0, Math.min(50000, Number.isFinite(rawOffset) ? Math.trunc(rawOffset) : 0));

      let query = supabase
        .from("schemes")
        .select("scheme_id, name, ministry, category, application_url, official_source, criteria", { count: "exact" })
        .order("scheme_id", { ascending: true })
        .range(offset, offset + limit - 1);
      if (q) query = query.or(`name.ilike.%${q}%,scheme_id.ilike.%${q}%,category.ilike.%${q}%`);
      const { data, count, error } = await query;
      if (error) return json({ error: "Failed to list schemes" }, 500, reqId);

      const items = (data ?? []).filter((s) => {
        if (!stateFilter) return true;
        const states = asList((s.criteria as Record<string, unknown> | null)?.states).map((x) => x.toLowerCase());
        return states.length === 0 || states.includes(stateFilter);
      }).map((s) => ({
        id: s.scheme_id,
        name: s.name,
        category: s.category,
        official_link: s.application_url || null,
        source_file: s.official_source || null,
        states: asList((s.criteria as Record<string, unknown> | null)?.states),
      }));

      return json({ total: count ?? items.length, limit, offset, items }, 200, reqId);
    }

    // Guide endpoint — strictly maps each field from its TRUE semantic column
    const guideMatch = path.match(/^\/api\/v1\/schemes\/([^/]+)\/guide$/);
    if (req.method === "GET" && guideMatch) {
      let schemeId = "";
      try {
        schemeId = decodeURIComponent(guideMatch[1]).trim().slice(0, 160);
      } catch {
        return json({ error: "Invalid scheme id encoding" }, 400, reqId);
      }
      const [{ data, error }, { data: docRows, error: docError }] = await Promise.all([
        supabase.from("schemes").select("*").eq("scheme_id", schemeId).maybeSingle(),
        supabase.from("required_documents").select("id, name, mandatory, source_rule").eq("scheme_id", schemeId),
      ]);
      if (error || docError) return json({ error: "Failed to fetch guide" }, 500, reqId);
      if (!data) return json({ error: `Scheme '${schemeId}' not found` }, 404, reqId);

      const docsFromTable = Array.isArray(docRows) && docRows.length > 0
        ? docRows.map((d) => String(d.name)).join("\n")
        : "";
      const requiredDocs = (data.required_documents_text || "").trim() || docsFromTable || "not stated in source";
      const appSteps = (data.application_steps_text || "").trim() || "not stated in source";

      return json({
        scheme_id: data.scheme_id,
        scheme_name: data.name,
        source_file: data.official_source || "supabase",
        official_link: data.application_url || "not stated in source",
        benefit_summary: data.benefit_summary || "not stated in source",
        eligibility_conditions: Array.isArray(data.eligibility_conditions) ? data.eligibility_conditions : [],
        required_documents: requiredDocs,
        required_documents_list: Array.isArray(docRows) ? docRows : [],
        application_steps: appSteps,
      }, 200, reqId);
    }

    // Full-catalog PostgreSQL FTS search via search_schemes_fts RPC (zero 500-row cap)
    if (req.method === "POST" && path === "/api/v1/search") {
      const body = await req.json().catch(() => null) as { profile?: unknown } | null;
      if (typeof body?.profile !== "string") {
        return json({ error: "profile must be a string between 3 and 1000 characters" }, 422, reqId);
      }
      const profile = body.profile.trim();
      if (profile.length < 3 || profile.length > 1000) {
        return json({ error: "profile must be between 3 and 1000 characters" }, 422, reqId);
      }

      const ql = profile.toLowerCase();
      const detectedState = STATES.find((st) =>
        new RegExp(`\\b${st.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(ql)
      ) ?? null;
      const words = (ql.match(/[a-z0-9]+/g) ?? []).filter((w) => w.length > 1);
      if (words.length === 0) {
        return json({ query: profile, retrieval_mode: "postgres_fts_ts_rank_cd", detected_state: detectedState, matches: [] }, 200, reqId);
      }
      const ftsQuery = expandFtsQuery(profile);

      const { data, error } = await supabase.rpc("search_schemes_fts", {
        query_text: ftsQuery,
        state_filter: detectedState,
        result_limit: 5,
      });
      if (error) return json({ error: "Search unavailable" }, 503, reqId);

      const rows = (data ?? []) as Array<{
        scheme_id: string;
        name: string;
        category: string;
        purpose: string;
        official_source: string;
        application_url: string;
        score: number;
      }>;
      const maxScore = rows.reduce((m, r) => Math.max(m, Number(r.score) || 0), 0);

      return json({
        query: profile,
        retrieval_mode: "postgres_fts_ts_rank_cd",
        detected_state: detectedState,
        matches: rows.map((r, idx) => ({
          rank: idx + 1,
          score: maxScore > 0 ? Math.round((Number(r.score) / maxScore) * 10000) / 10000 : 0,
          source: r.official_source || r.scheme_id,
          scheme_id: r.scheme_id,
          official_link: r.application_url || null,
          preview: `${r.name} — ${r.purpose || r.category}`.slice(0, 400),
        })),
      }, 200, reqId);
    }

    // Full-catalog deterministic eligibility evaluation (paginated, zero 500-row cap)
    if (req.method === "POST" && path === "/api/v1/eligibility") {
      const profile = (await req.json().catch(() => null)) as UserProfile | null;
      if (!profile || typeof profile !== "object" || Array.isArray(profile)) {
        return json({ error: "Invalid profile payload" }, 422, reqId);
      }
      if (profile.age !== undefined && profile.age !== null && (!Number.isInteger(profile.age) || profile.age < 0 || profile.age > 120)) {
        return json({ error: "age must be an integer between 0 and 120" }, 422, reqId);
      }
      if (profile.annual_income !== undefined && profile.annual_income !== null && (typeof profile.annual_income !== "number" || !Number.isFinite(profile.annual_income) || profile.annual_income < 0)) {
        return json({ error: "annual_income must be a non-negative number" }, 422, reqId);
      }
      if (profile.landholding_acres !== undefined && profile.landholding_acres !== null && (typeof profile.landholding_acres !== "number" || !Number.isFinite(profile.landholding_acres) || profile.landholding_acres < 0)) {
        return json({ error: "landholding_acres must be a non-negative number" }, 422, reqId);
      }
      if (profile.disability_percentage !== undefined && profile.disability_percentage !== null && (!Number.isInteger(profile.disability_percentage) || profile.disability_percentage < 0 || profile.disability_percentage > 100)) {
        return json({ error: "disability_percentage must be an integer between 0 and 100" }, 422, reqId);
      }
      for (const field of ["state", "district", "gender", "category", "occupation", "education_level", "rural_or_urban", "employment_status"] as const) {
        const val = profile[field];
        if (val !== undefined && val !== null && (typeof val !== "string" || val.length > 100)) {
          return json({ error: `${field} must be a string up to 100 characters` }, 422, reqId);
        }
      }
      const schemes = await fetchAllSchemesForEligibility(supabase);
      const order: Record<string, number> = { eligible: 0, unknown: 1, not_eligible: 2 };
      const results = schemes
        .map((s) => evaluateEligibility(s, profile))
        .sort((a, b) => (order[a.status] ?? 3) - (order[b.status] ?? 3));
      return json({ profile, evaluated_count: schemes.length, ml_any_eligible_probability: null, results }, 200, reqId);
    }

    return json({ error: "Not found", path }, 404, reqId);
  } catch (err) {
    console.error(`[schemeguide-api] reqId=${reqId} unhandled error:`, err instanceof Error ? err.message : String(err));
    return json({ error: "Internal server error" }, 500, reqId);
  }
});
