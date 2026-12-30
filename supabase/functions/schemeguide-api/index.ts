import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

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
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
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
  eligibility_conditions: string[] | null;
  criteria: Record<string, unknown> | null;
}

interface UserProfile {
  age?: number;
  annual_income?: number;
  state?: string;
  gender?: string;
  category?: string;
  occupation?: string;
}

function evaluateEligibility(s: SchemeRow, p: UserProfile) {
  const crit = s.criteria ?? {};
  const reasons: string[] = [];
  const missing: string[] = [];
  let disqualified = false;

  const minAge = typeof crit.min_age === "number" ? crit.min_age : undefined;
  const maxAge = typeof crit.max_age === "number" ? crit.max_age : undefined;
  if (minAge !== undefined || maxAge !== undefined) {
    if (typeof p.age !== "number") missing.push("age");
    else if (minAge !== undefined && p.age < minAge) {
      disqualified = true;
      reasons.push(`Age ${p.age} is below minimum requirement of ${minAge}`);
    } else if (maxAge !== undefined && p.age > maxAge) {
      disqualified = true;
      reasons.push(`Age ${p.age} exceeds maximum limit of ${maxAge}`);
    } else reasons.push(`Age ${p.age} meets criteria`);
  }

  const maxInc = typeof crit.max_annual_income === "number" ? crit.max_annual_income : undefined;
  if (maxInc !== undefined) {
    if (typeof p.annual_income !== "number") missing.push("annual_income");
    else if (p.annual_income > maxInc) {
      disqualified = true;
      reasons.push(`Income ${p.annual_income} exceeds maximum limit of ${maxInc}`);
    } else reasons.push(`Income ${p.annual_income} is within ceiling of ${maxInc}`);
  }

  const reqStates = asList(crit.states);
  if (reqStates.length > 0) {
    if (!p.state?.trim()) missing.push("state");
    else if (!reqStates.map((x) => x.toLowerCase()).includes(p.state.trim().toLowerCase())) {
      disqualified = true;
      reasons.push(`State '${p.state}' is not among eligible states: ${reqStates.join(", ")}`);
    } else reasons.push(`State '${p.state}' matches eligibility`);
  }

  const reqGender = typeof crit.gender === "string" ? crit.gender.trim() : "";
  if (reqGender) {
    if (!p.gender?.trim()) missing.push("gender");
    else if (p.gender.trim().toLowerCase() !== reqGender.toLowerCase()) {
      disqualified = true;
      reasons.push(`Scheme is designated for ${reqGender}`);
    } else reasons.push(`Gender matches ${reqGender}`);
  }

  const reqCats = asList(crit.category);
  if (reqCats.length > 0) {
    if (!p.category?.trim()) missing.push("category");
    else if (!reqCats.map((x) => x.toUpperCase()).includes(p.category.trim().toUpperCase())) {
      disqualified = true;
      reasons.push(`Category '${p.category}' not eligible (requires: ${reqCats.join(", ")})`);
    } else reasons.push(`Category '${p.category}' meets criteria`);
  }

  const reqOcc = typeof crit.occupation === "string" ? crit.occupation.trim() : "";
  if (reqOcc) {
    if (!p.occupation?.trim()) missing.push("occupation");
    else {
      const po = p.occupation.trim().toLowerCase();
      const tokens = reqOcc.toLowerCase().replaceAll("/", ",").split(",").map((t) => t.trim()).filter(Boolean);
      if (!tokens.some((t) => po.includes(t) || t.includes(po))) {
        disqualified = true;
        reasons.push(`Occupation '${p.occupation}' does not match required: ${reqOcc}`);
      } else reasons.push(`Occupation '${p.occupation}' matches requirement`);
    }
  }

  const status = disqualified ? "not_eligible" : missing.length > 0 ? "unknown" : "eligible";
  if (reasons.length === 0) {
    reasons.push(missing.length > 0 ? `Additional details required: ${missing.join(", ")}` : "All specified criteria satisfied");
  }

  return {
    scheme_id: s.scheme_id,
    scheme_name: s.name,
    status,
    reasons,
    missing_info: missing,
    source: s.official_source || "supabase",
  };
}

Deno.serve(async (req: Request) => {
  const incomingId = (req.headers.get("x-request-id") ?? "").trim();
  const reqId = incomingId && incomingId.length <= 64 ? incomingId : crypto.randomUUID();

  if (req.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        "Access-Control-Allow-Headers": "Authorization, Content-Type, X-Request-Id, apikey",
      },
    });
  }

  const url = new URL(req.url);
  const path = url.pathname.replace(/^\/functions\/v1\/schemeguide-api/, "").replace(/^\/schemeguide-api/, "") || "/";
  const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

  try {
    if (req.method === "GET" && (path === "/health" || path === "/ready" || path === "/")) {
      const { count, error } = await supabase.from("schemes").select("scheme_id", { count: "exact", head: true });
      if (error) return json({ status: "degraded", error: "Database unreachable" }, 503, reqId);
      return json({ status: path === "/ready" ? "ready" : "ok", backend: "supabase", index_size: count ?? 0 }, 200, reqId);
    }

    if (req.method === "GET" && path === "/api/v1/schemes/stats") {
      const { count, error } = await supabase.from("schemes").select("scheme_id", { count: "exact", head: true });
      if (error) return json({ error: "Failed to load stats" }, 500, reqId);
      return json({ total_schemes: count ?? 0, index_size: count ?? 0, backend: "supabase" }, 200, reqId);
    }

    if (req.method === "GET" && path === "/api/v1/schemes") {
      const q = (url.searchParams.get("q") ?? "").trim().toLowerCase().slice(0, 200);
      const stateFilter = (url.searchParams.get("state") ?? "").trim().toLowerCase().slice(0, 100);
      const limit = Math.max(1, Math.min(100, Number(url.searchParams.get("limit") ?? 24) || 24));
      const offset = Math.max(0, Number(url.searchParams.get("offset") ?? 0) || 0);

      let query = supabase
        .from("schemes")
        .select("scheme_id, name, ministry, category, application_url, official_source, criteria", { count: "exact" })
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

    const guideMatch = path.match(/^\/api\/v1\/schemes\/([^/]+)\/guide$/);
    if (req.method === "GET" && guideMatch) {
      const schemeId = decodeURIComponent(guideMatch[1]);
      const { data, error } = await supabase.from("schemes").select("*").eq("scheme_id", schemeId).maybeSingle();
      if (error) return json({ error: "Failed to fetch guide" }, 500, reqId);
      if (!data) return json({ error: `Scheme '${schemeId}' not found` }, 404, reqId);
      const conds = Array.isArray(data.eligibility_conditions) ? data.eligibility_conditions.join("; ") : "";
      return json({
        scheme_id: data.scheme_id,
        scheme_name: data.name,
        source_file: data.official_source || "supabase",
        official_link: data.application_url || "not stated in source",
        required_documents: data.purpose || "Check official portal for document checklist",
        application_steps: conds || data.overview || "Apply on the official portal",
      }, 200, reqId);
    }

    if (req.method === "POST" && path === "/api/v1/search") {
      const body = await req.json().catch(() => null) as { profile?: string } | null;
      const profile = (body?.profile ?? "").trim();
      if (profile.length < 3 || profile.length > 1000) {
        return json({ error: "profile must be between 3 and 1000 characters" }, 422, reqId);
      }
      const { data, error } = await supabase
        .from("schemes")
        .select("scheme_id, name, ministry, purpose, category, official_source, criteria")
        .limit(500);
      if (error) return json({ error: "Search unavailable" }, 503, reqId);

      const ql = profile.toLowerCase();
      const terms = Array.from(new Set(ql.match(/[a-z0-9]+/g) ?? [])).filter((t) => t.length > 2);
      const mentionedStates = STATES.filter((st) => ql.includes(st.toLowerCase())).map((st) => st.toLowerCase());

      const scored = (data ?? []).map((s) => {
        const hay = `${s.name} ${s.purpose} ${s.category} ${s.ministry} ${JSON.stringify(s.criteria ?? {})}`.toLowerCase();
        let score = 0;
        for (const t of terms) if (hay.includes(t)) score += 1;
        if (mentionedStates.some((st) => hay.includes(st))) score *= 2;
        return { s, score };
      }).filter((x) => x.score > 0).sort((a, b) => b.score - a.score).slice(0, 5);

      return json({
        query: profile,
        matches: scored.map((x, idx) => ({
          rank: idx + 1,
          score: x.score,
          source: x.s.official_source || x.s.scheme_id,
          scheme_id: x.s.scheme_id,
          preview: `${x.s.name} — ${x.s.purpose || x.s.category}`.slice(0, 400),
        })),
      }, 200, reqId);
    }

    if (req.method === "POST" && path === "/api/v1/eligibility") {
      const profile = (await req.json().catch(() => null)) as UserProfile | null;
      if (!profile || typeof profile !== "object") {
        return json({ error: "Invalid profile payload" }, 422, reqId);
      }
      const { data, error } = await supabase
        .from("schemes")
        .select("scheme_id, name, ministry, purpose, category, application_url, official_source, eligibility_conditions, criteria")
        .limit(500);
      if (error) return json({ error: "Scheme rules unavailable" }, 503, reqId);
      const order: Record<string, number> = { eligible: 0, unknown: 1, not_eligible: 2 };
      const results = (data ?? []).map((s) => evaluateEligibility(s as SchemeRow, profile))
        .sort((a, b) => (order[a.status] ?? 3) - (order[b.status] ?? 3));
      return json({ profile, ml_any_eligible_probability: null, results }, 200, reqId);
    }

    return json({ error: "Not found", path }, 404, reqId);
  } catch {
    return json({ error: "Internal server error" }, 500, reqId);
  }
});
