import os, pickle, re, json, uuid
import urllib.request, urllib.parse, urllib.error
from contextlib import asynccontextmanager

import joblib
import numpy as np
from fastapi import FastAPI, Header, HTTPException, Query, status
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from typing import Optional, List, Dict, Any

from rules.engine import UserProfile, SchemeEligibilityResult, evaluate_scheme_eligibility
from retrieval import apply_state_boost, expand_query, rrf_fuse

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
TFIDF_PATH = os.path.join(BASE_DIR, "tfidf.joblib")
BM25_PATH = os.path.join(BASE_DIR, "bm25.joblib")
SCHEMES_PKL_PATH = os.path.join(BASE_DIR, "schemes.pkl")
SCHEMES_JSON_PATH = os.path.join(BASE_DIR, "rules", "schemes.json")
EXTRACTED_JSON_PATH = os.path.join(BASE_DIR, "rules", "schemes_extracted.json")
LGD_JSON_PATH = os.path.join(BASE_DIR, "rules", "lgd_locations.json")

STATES = ["Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chhattisgarh", "Goa",
          "Gujarat", "Haryana", "Himachal Pradesh", "Jharkhand", "Karnataka", "Kerala",
          "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya", "Mizoram", "Nagaland",
          "Odisha", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana", "Tripura",
          "Uttar Pradesh", "Uttarakhand", "West Bengal", "Delhi", "Jammu", "Ladakh",
          "Puducherry", "Chandigarh", "Lakshadweep", "Andaman", "Dadra", "Daman"]
STATE_PATTERNS = [(s.lower(), re.compile(rf"\b{re.escape(s.lower())}\b")) for s in STATES]
EXPAND = {
    "farmer": "agriculture crop kisan cultivation land", "farming": "agriculture crop kisan land",
    "student": "scholarship education students", "woman": "women girl mahila",
    "women": "women girl mahila", "widow": "widow pension",
    "senior": "old age pension senior citizen", "disabled": "disability divyang pension",
    "business": "loan entrepreneur startup msme", "house": "housing home awas",
}
state = {"vec": None, "mat": None, "bm25": None, "docs": None, "low": None, "schemes": [], "guides": {}, "source_to_id": {}, "lgd": {"states": [], "districts": [], "metadata": {}}}
resources = state  # backwards-compatible alias for tests and modules


@asynccontextmanager
async def lifespan(app):
    try:
        print("Loading retrieval indexes and scheme documents...")
        state["vec"], state["mat"] = joblib.load(TFIDF_PATH)
        if os.path.exists(BM25_PATH):
            state["bm25"] = joblib.load(BM25_PATH)
        with open(SCHEMES_PKL_PATH, "rb") as f:
            state["docs"] = pickle.load(f)
        state["low"] = [d["text"].lower() for d in state["docs"]]

        if os.path.exists(SCHEMES_JSON_PATH):
            with open(SCHEMES_JSON_PATH, "r", encoding="utf-8") as f:
                state["schemes"] = json.load(f)
        if os.path.exists(EXTRACTED_JSON_PATH):
            with open(EXTRACTED_JSON_PATH, "r", encoding="utf-8") as f:
                extracted_list = json.load(f)
                state["guides"] = {item["id"]: item for item in extracted_list}
                state["source_to_id"] = {
                    (item.get("source_file") or "").lower(): item["id"]
                    for item in extracted_list
                    if item.get("source_file") and item.get("id")
                }

        if os.path.exists(LGD_JSON_PATH):
            with open(LGD_JSON_PATH, "r", encoding="utf-8") as f:
                state["lgd"] = json.load(f)

        mode = "bm25" if state["bm25"] is not None else "tfidf"
        print(f"Server ready ({mode}). Loaded {len(state['docs'])} documents and {len(state['schemes'])} scheme rules.")
    except Exception as e:
        print("Failed to load search data:", e)
    yield


app = FastAPI(title="Scheme Search & Discovery API", lifespan=lifespan)

@app.middleware("http")
async def security_and_no_store(request, call_next):
    incoming_id = request.headers.get("x-request-id", "").strip()
    req_id = incoming_id if incoming_id and len(incoming_id) <= 64 else str(uuid.uuid4())
    r = await call_next(request)
    r.headers["X-Request-Id"] = req_id
    r.headers["Cache-Control"] = "no-store"
    r.headers["X-Content-Type-Options"] = "nosniff"
    r.headers["X-Frame-Options"] = "DENY"
    r.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    if request.url.path.startswith("/api/"):
        r.headers["Content-Security-Policy"] = "default-src 'none'; frame-ancestors 'none'"
    return r

is_prod = os.getenv("ENV", os.getenv("APP_ENV", "dev")).lower() == "production"
origins = [o.strip().rstrip("/") for o in
           os.getenv("ALLOWED_ORIGINS", "" if is_prod else "http://localhost:5173").split(",") if o.strip()]
app.add_middleware(CORSMiddleware, allow_origins=origins if origins else ([] if is_prod else ["*"]),
                   allow_methods=["GET", "POST", "PUT"], allow_headers=["*"])


class SearchRequest(BaseModel):
    profile: str = Field(min_length=3, max_length=1000)
    mode: Optional[str] = Field(default=None, pattern=r"^(bm25|tfidf|hybrid)$")

class EligibilityResponse(BaseModel):
    profile: UserProfile
    ml_any_eligible_probability: Optional[float] = None
    results: List[SchemeEligibilityResult]

class SchemeGuideResponse(BaseModel):
    scheme_id: str
    scheme_name: str
    source_file: str
    official_link: str
    required_documents: str
    application_steps: str


@app.get("/health")
def health():
    docs = state["docs"]
    return {
        "status": "ok",
        "model_loaded": docs is not None,
        "bm25_loaded": state["bm25"] is not None,
        "retrieval_mode": "bm25" if state["bm25"] is not None else "tfidf",
        "index_size": len(docs) if docs else 0,
    }


@app.get("/ready")
def ready():
    if state["docs"] is None or state["vec"] is None or not state["schemes"]:
        raise HTTPException(status_code=503, detail="Search index or scheme rules not ready")
    return {
        "status": "ready",
        "retrieval_mode": "bm25" if state["bm25"] is not None else "tfidf",
        "index_size": len(state["docs"]),
        "schemes_loaded": len(state["schemes"]),
    }


@app.post("/api/v1/search")
def search(req: SearchRequest):
    if state["docs"] is None or state["vec"] is None:
        raise HTTPException(503, "Search data not loaded")
    ql = req.profile.lower()
    expanded = expand_query(req.profile)

    requested = req.mode or ("bm25" if state["bm25"] is not None else "tfidf")
    if requested == "hybrid" and state["bm25"] is not None:
        t_s = (state["mat"] @ state["vec"].transform([expanded]).T).toarray().ravel()
        b_s = state["bm25"].scores(expanded)
        scores = rrf_fuse(t_s, b_s, k=60, top_pool=100)
        active_mode = "hybrid_rrf"
    elif requested == "bm25" and state["bm25"] is not None:
        scores = state["bm25"].scores(expanded)
        active_mode = "bm25"
    else:
        q = state["vec"].transform([expanded])
        scores = (state["mat"] @ q.T).toarray().ravel()
        active_mode = "tfidf"

    scores = apply_state_boost(scores, expanded.lower(), state["low"], STATE_PATTERNS, boost=1.5)
    max_s = float(scores.max()) if len(scores) else 0.0
    if max_s > 1.0:
        scores = scores / max_s
    matches, seen = [], set()
    for i in scores.argsort()[::-1]:
        if scores[i] <= 0 or len(matches) == 5:
            break
        d = state["docs"][i]
        if d["source"] in seen:
            continue
        seen.add(d["source"])
        src_key = (d["source"] or "").lower()
        scheme_id = state["source_to_id"].get(src_key)
        if not scheme_id and src_key.endswith(".pdf"):
            scheme_id = state["source_to_id"].get(src_key.replace(" copy.pdf", ".pdf"))
        matches.append({"rank": len(matches) + 1, "score": round(float(scores[i]), 4),
                        "source": d["source"], "scheme_id": scheme_id, "preview": d["text"][:400]})
    return {"query": req.profile, "retrieval_mode": active_mode, "matches": matches}


@app.get("/api/v1/schemes/stats")
def schemes_stats():
    guides = state.get("guides", {})
    schemes = state.get("schemes", [])
    docs = state.get("docs") or []
    all_states = sorted({
        st
        for s in schemes
        for st in (s.get("criteria", {}).get("states") or [])
    })
    return {
        "total_schemes": len(schemes),
        "total_guides": len(guides),
        "index_size": len(docs),
        "with_documents": sum(
            1 for g in guides.values()
            if (g.get("required_documents") or g.get("documents_text") or "not stated in source") != "not stated in source"
        ),
        "with_application_steps": sum(
            1 for g in guides.values()
            if (g.get("application_steps") or g.get("application_text") or "not stated in source") != "not stated in source"
        ),
        "with_official_link": sum(1 for g in guides.values() if g.get("official_link")),
        "states": all_states,
    }


@app.get("/api/v1/schemes")
def list_schemes(
    q: Optional[str] = Query(default=None, max_length=200),
    st: Optional[str] = Query(default=None, alias="state", max_length=100),
    limit: int = Query(default=24, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
):
    items = state.get("schemes", [])
    if q:
        ql = q.strip().lower()
        items = [s for s in items if ql in s.get("name", "").lower() or ql in s.get("id", "").lower()]
    if st:
        sl = st.strip().lower()
        items = [
            s for s in items
            if not s.get("criteria", {}).get("states")
            or any(x.strip().lower() == sl for x in s["criteria"]["states"])
        ]
    total = len(items)
    page = items[offset:offset + limit]
    return {
        "total": total,
        "limit": limit,
        "offset": offset,
        "items": [
            {
                "id": s["id"],
                "name": s["name"],
                "source_file": s.get("source_file"),
                "official_link": s.get("official_link"),
                "states": s.get("criteria", {}).get("states"),
            }
            for s in page
        ],
    }


@app.post("/api/v1/eligibility", response_model=EligibilityResponse)
def check_eligibility(profile: UserProfile):
    if not state["schemes"]:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Scheme rules database not available.",
        )

    results = []
    for s in state["schemes"]:
        res = evaluate_scheme_eligibility(s, profile)
        results.append(res)

    status_order = {"eligible": 0, "unknown": 1, "not_eligible": 2}
    results.sort(key=lambda r: status_order.get(r.status, 3))

    return EligibilityResponse(
        profile=profile,
        ml_any_eligible_probability=None,
        results=results,
    )


@app.get("/api/v1/schemes/{scheme_id}/guide", response_model=SchemeGuideResponse)
def get_scheme_guide(scheme_id: str):
    guides = state.get("guides", {})
    if scheme_id in guides:
        guide = guides[scheme_id]
        return SchemeGuideResponse(
            scheme_id=guide["id"],
            scheme_name=guide.get("name") or "Unknown Scheme",
            source_file=guide.get("source_file") or "unknown",
            official_link=guide.get("official_link") or "not stated in source",
            required_documents=guide.get("required_documents") or guide.get("documents_text") or "not stated in source",
            application_steps=guide.get("application_steps") or guide.get("application_text") or "not stated in source",
        )

    schemes = state.get("schemes", [])
    matched = next((s for s in schemes if s["id"] == scheme_id), None)
    if matched:
        return SchemeGuideResponse(
            scheme_id=matched["id"],
            scheme_name=matched.get("name", "Unknown Scheme"),
            source_file=matched.get("source_file", "unknown"),
            official_link=matched.get("official_link") or "not stated in source",
            required_documents="not stated in source",
            application_steps="not stated in source",
        )

    raise HTTPException(
        status_code=status.HTTP_404_NOT_FOUND,
        detail=f"Scheme with ID '{scheme_id}' not found.",
    )


def _load_lgd() -> Dict[str, Any]:
    lgd = state.get("lgd") or {}
    if not lgd.get("states") and os.path.exists(LGD_JSON_PATH):
        with open(LGD_JSON_PATH, "r", encoding="utf-8") as f:
            lgd = json.load(f)
            state["lgd"] = lgd
    return lgd


@app.get("/api/v1/locations/states")
def list_lgd_states():
    lgd = _load_lgd()
    return {
        "metadata": lgd.get("metadata", {}),
        "total": len(lgd.get("states", [])),
        "states": lgd.get("states", []),
    }


@app.get("/api/v1/locations/states/{state_code}/districts")
def list_lgd_districts_by_state(state_code: int, q: Optional[str] = Query(default=None, max_length=120)):
    lgd = _load_lgd()
    matched_state = next((s for s in lgd.get("states", []) if s["lgd_code"] == state_code), None)
    if not matched_state:
        raise HTTPException(status_code=404, detail=f"State LGD code {state_code} not found")
    dists = [d for d in lgd.get("districts", []) if d["state_lgd_code"] == state_code]
    if q:
        ql = q.strip().lower()
        dists = [
            d for d in dists
            if ql in d["name"].lower() or (d.get("former_name") and ql in d["former_name"].lower())
        ]
    return {
        "state": matched_state,
        "total": len(dists),
        "districts": dists,
        "district_data_status": "verified_official_lgd" if dists else "state_only_pending_lgd_import",
    }


@app.get("/api/v1/locations/districts/{district_code}")
def get_lgd_district(district_code: int):
    lgd = _load_lgd()
    dist = next((d for d in lgd.get("districts", []) if d["lgd_code"] == district_code), None)
    if not dist:
        raise HTTPException(status_code=404, detail=f"District LGD code {district_code} not found")
    parent_state = next((s for s in lgd.get("states", []) if s["lgd_code"] == dist["state_lgd_code"]), None)
    return {"district": dist, "state": parent_state}


def _get_subdistricts_for_district(district_code: int, q: Optional[str] = None) -> Dict[str, Any]:
    lgd = _load_lgd()
    dist = next((d for d in lgd.get("districts", []) if d["lgd_code"] == district_code), None)
    if not dist:
        raise HTTPException(status_code=404, detail=f"District LGD code {district_code} not found")
    parent_state = next((s for s in lgd.get("states", []) if s["lgd_code"] == dist["state_lgd_code"]), None)
    term = (parent_state or {}).get("subdistrict_term") or "Taluka / Tehsil"
    subs = [s for s in lgd.get("subdistricts", []) if s["district_lgd_code"] == district_code]
    if q:
        raw = q.strip()
        ql = raw.lower()
        subs = [
            s for s in subs
            if ql in s["name"].lower()
            or (s.get("former_name") and ql in s["former_name"].lower())
            or (s.get("local_name") and raw in s["local_name"])
        ]
    return {
        "state": parent_state,
        "district": dist,
        "term": term,
        "total": len(subs),
        "talukas": subs,
        "subdistrict_data_status": "verified_official_lgd" if subs else "district_only_pending_lgd_import",
    }


@app.get("/api/v1/locations/districts/{district_code}/talukas")
def list_lgd_talukas_by_district(district_code: int, q: Optional[str] = Query(default=None, max_length=120)):
    return _get_subdistricts_for_district(district_code, q)


@app.get("/api/v1/locations/districts/{district_code}/subdistricts")
def list_lgd_subdistricts_by_district(district_code: int, q: Optional[str] = Query(default=None, max_length=120)):
    return _get_subdistricts_for_district(district_code, q)


def _fetch_supabase_villages(
    taluka_code: int, q: Optional[str], category: Optional[str], limit: int, offset: int
) -> Optional[Dict[str, Any]]:
    sb_url = (os.getenv("SUPABASE_URL") or "").rstrip("/")
    sb_key = os.getenv("SUPABASE_ANON_KEY") or os.getenv("SUPABASE_SERVICE_ROLE_KEY") or ""
    if not sb_url or not sb_key:
        return None
    params: Dict[str, str] = {
        "select": "lgd_code,subdistrict_lgd_code,district_lgd_code,state_lgd_code,name,local_name,category,status",
        "subdistrict_lgd_code": f"eq.{taluka_code}",
        "order": "name.asc",
        "limit": str(limit),
        "offset": str(offset),
    }
    if category:
        params["category"] = f"eq.{category.strip()}"
    if q:
        safe_q = re.sub(r"[%_,().*\\]", " ", q).strip()
        if safe_q:
            params["or"] = f"(name.ilike.*{safe_q}*,local_name.ilike.*{safe_q}*)"
    url = f"{sb_url}/rest/v1/villages?{urllib.parse.urlencode(params)}"
    req = urllib.request.Request(
        url,
        headers={
            "apikey": sb_key,
            "Authorization": f"Bearer {sb_key}",
            "Prefer": "count=exact",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=8) as resp:
            rows = json.loads(resp.read().decode("utf-8"))
            content_range = resp.headers.get("Content-Range", "")
            total = len(rows)
            if "/" in content_range:
                tail = content_range.rsplit("/", 1)[-1]
                if tail.isdigit():
                    total = int(tail)
            return {
                "items": rows,
                "total": total,
                "village_data_status": "verified_official_lgd" if (total > 0 or q or category) else "pending_lgd_import",
            }
    except (urllib.error.URLError, TimeoutError, ValueError):
        return None


def _get_villages_for_taluka(
    taluka_code: int,
    q: Optional[str],
    category: Optional[str],
    limit: int,
    offset: int,
) -> Dict[str, Any]:
    lgd = _load_lgd()
    sub = next((s for s in lgd.get("subdistricts", []) if s["lgd_code"] == taluka_code), None)
    if not sub:
        raise HTTPException(status_code=404, detail=f"Taluka / sub-district LGD code {taluka_code} not found")
    live = _fetch_supabase_villages(taluka_code, q, category, limit, offset)
    if live is not None:
        return {
            "taluka": sub,
            "limit": limit,
            "offset": offset,
            "total": live["total"],
            "villages": live["items"],
            "village_data_status": live["village_data_status"],
        }
    return {
        "taluka": sub,
        "limit": limit,
        "offset": offset,
        "total": 0,
        "villages": [],
        "village_data_status": "stored_in_supabase_only",
    }


@app.get("/api/v1/locations/talukas/{taluka_code}/villages")
def list_lgd_villages_by_taluka(
    taluka_code: int,
    q: Optional[str] = Query(default=None, max_length=120),
    category: Optional[str] = Query(default=None, max_length=40),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
):
    return _get_villages_for_taluka(taluka_code, q, category, limit, offset)


@app.get("/api/v1/locations/subdistricts/{taluka_code}/villages")
def list_lgd_villages_by_subdistrict(
    taluka_code: int,
    q: Optional[str] = Query(default=None, max_length=120),
    category: Optional[str] = Query(default=None, max_length=40),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
):
    return _get_villages_for_taluka(taluka_code, q, category, limit, offset)


class UserLocationUpdate(BaseModel):
    state_lgd_code: int = Field(ge=1)
    district_lgd_code: Optional[int] = Field(default=None, ge=1)
    subdistrict_lgd_code: Optional[int] = Field(default=None, ge=1)
    village_lgd_code: Optional[int] = Field(default=None, ge=1)
    village_name: Optional[str] = Field(default=None, max_length=150)
    residence_type: str = Field(default="rural", pattern=r"^(rural|urban)$")
    urban_local_body: Optional[str] = Field(default=None, max_length=150)
    onboarding_completed: bool = False


def _verify_supabase_jwt(authorization: Optional[str]) -> str:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="Authentication required")
    token = authorization.split(" ", 1)[1].strip()
    sb_url = (os.getenv("SUPABASE_URL") or "").rstrip("/")
    sb_anon = os.getenv("SUPABASE_ANON_KEY") or ""
    if not token or not sb_url or not sb_anon:
        raise HTTPException(status_code=401, detail="Supabase Auth verification not configured")
    req = urllib.request.Request(
        f"{sb_url}/auth/v1/user",
        headers={"apikey": sb_anon, "Authorization": f"Bearer {token}"},
    )
    try:
        with urllib.request.urlopen(req, timeout=8) as resp:
            user = json.loads(resp.read().decode("utf-8"))
            uid = user.get("id")
            if not uid:
                raise HTTPException(status_code=401, detail="Invalid authentication token")
            return str(uid)
    except urllib.error.HTTPError:
        raise HTTPException(status_code=401, detail="Invalid or expired authentication token")
    except (urllib.error.URLError, TimeoutError, ValueError):
        raise HTTPException(status_code=503, detail="Authentication service unavailable")


@app.put("/api/v1/me/location")
def update_my_location(
    payload: UserLocationUpdate,
    authorization: Optional[str] = Header(default=None),
):
    user_id = _verify_supabase_jwt(authorization)
    lgd = _load_lgd()
    st = next((s for s in lgd.get("states", []) if s["lgd_code"] == payload.state_lgd_code), None)
    if not st:
        raise HTTPException(status_code=400, detail="Invalid state code")

    dist = None
    if payload.district_lgd_code is not None:
        dist = next((d for d in lgd.get("districts", []) if d["lgd_code"] == payload.district_lgd_code), None)
        if not dist or dist["state_lgd_code"] != st["lgd_code"]:
            raise HTTPException(status_code=400, detail="District does not belong to selected state")

    sub = None
    if payload.subdistrict_lgd_code is not None:
        if dist is None:
            raise HTTPException(status_code=400, detail="District is required before selecting taluka")
        sub = next((s for s in lgd.get("subdistricts", []) if s["lgd_code"] == payload.subdistrict_lgd_code), None)
        if not sub or sub["district_lgd_code"] != dist["lgd_code"]:
            raise HTTPException(status_code=400, detail="Taluka does not belong to selected district")

    sb_url = (os.getenv("SUPABASE_URL") or "").rstrip("/")
    sb_service = os.getenv("SUPABASE_SERVICE_ROLE_KEY") or ""
    if not sb_url or not sb_service:
        raise HTTPException(status_code=503, detail="Location persistence is handled via Supabase directly")

    is_urban = payload.residence_type == "urban"
    record = {
        "user_id": user_id,
        "country": "India",
        "state_lgd_code": st["lgd_code"],
        "state_name": st["name"],
        "district_lgd_code": dist["lgd_code"] if dist else None,
        "district_name": dist["name"] if dist else None,
        "subdistrict_lgd_code": sub["lgd_code"] if sub else None,
        "subdistrict_name": sub["name"] if sub else None,
        "village_lgd_code": None if is_urban or sub is None else payload.village_lgd_code,
        "village_name": None if is_urban or sub is None else (payload.village_name or None),
        "residence_type": payload.residence_type,
        "urban_local_body": (payload.urban_local_body or "").strip() or None if is_urban else None,
        "onboarding_completed": payload.onboarding_completed,
    }
    req = urllib.request.Request(
        f"{sb_url}/rest/v1/user_locations?on_conflict=user_id",
        data=json.dumps(record).encode("utf-8"),
        method="POST",
        headers={
            "apikey": sb_service,
            "Authorization": f"Bearer {sb_service}",
            "Content-Type": "application/json",
            "Prefer": "resolution=merge-duplicates,return=representation",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=8) as resp:
            return {"location": json.loads(resp.read().decode("utf-8"))[0]}
    except (urllib.error.URLError, TimeoutError, ValueError) as exc:
        raise HTTPException(status_code=502, detail="Could not persist user location") from exc


class RecommendationRequest(BaseModel):
    profile: UserProfile = Field(default_factory=UserProfile)
    query: Optional[str] = Field(default=None, max_length=500)
    limit: int = Field(default=30, ge=1, le=100)


@app.post("/api/v1/schemes/recommendations")
def recommend_schemes(req: RecommendationRequest):
    if not state["schemes"]:
        raise HTTPException(status_code=503, detail="Scheme rules database not available.")
    target_state = (req.profile.state or "").strip().lower()
    evaluated = []
    for s in state["schemes"]:
        states = [str(x).strip().lower() for x in (s.get("criteria", {}).get("states") or [])]
        if target_state and states and target_state not in states:
            continue
        res = evaluate_scheme_eligibility(s, req.profile)
        evaluated.append({
            "scheme_id": res.scheme_id,
            "scheme_name": res.scheme_name,
            "scope": "national" if not states else "state",
            "status": res.status,
            "reasons": res.reasons,
            "missing_info": res.missing_info,
            "official_link": s.get("official_link"),
            "source_file": s.get("source_file"),
        })
    order = {"eligible": 0, "unknown": 1, "not_eligible": 2}
    evaluated.sort(key=lambda r: (order.get(r["status"], 3), 0 if r["scope"] == "state" else 1))
    return {
        "total_applicable": len(evaluated),
        "state": req.profile.state,
        "district": req.profile.district,
        "taluka": req.profile.taluka,
        "village": req.profile.village,
        "results": evaluated[: req.limit],
    }
