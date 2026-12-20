import os, pickle, re, json
from contextlib import asynccontextmanager

from collections import Counter
from math import log,sqrt
from fastapi import FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from typing import Optional, List, Dict, Any

from rules.engine import UserProfile, SchemeEligibilityResult, evaluate_scheme_eligibility

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
SCHEMES_JSON_PATH = os.path.join(BASE_DIR, "rules", "schemes.json")
EXTRACTED_JSON_PATH = os.path.join(BASE_DIR, "rules", "schemes_extracted.json")

STATES = ["Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chhattisgarh", "Goa",
          "Gujarat", "Haryana", "Himachal Pradesh", "Jharkhand", "Karnataka", "Kerala",
          "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya", "Mizoram", "Nagaland",
          "Odisha", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana", "Tripura",
          "Uttar Pradesh", "Uttarakhand", "West Bengal", "Delhi", "Jammu", "Ladakh"]
EXPAND = {
    "farmer": "agriculture crop kisan cultivation land", "farming": "agriculture crop kisan land",
    "student": "scholarship education students", "woman": "women girl mahila",
    "women": "women girl mahila", "widow": "widow pension",
    "senior": "old age pension senior citizen", "disabled": "disability divyang pension",
    "business": "loan entrepreneur startup msme", "house": "housing home awas",
}
state = {"vec": None, "mat": None, "docs": None, "low": None, "schemes": [], "guides": {}}
resources = state  # backwards-compatible alias for tests and modules


def normalized(counter):
    weights = state['vec']
    values = {w:n*weights[w] for w,n in counter.items() if w in weights}
    length = sqrt(sum(n*n for n in values.values())) or 1
    return {w:n/length for w,n in values.items()}


@asynccontextmanager
async def lifespan(app):
    with open(SCHEMES_JSON_PATH,encoding='utf8') as f: state['schemes']=json.load(f)
    with open(EXTRACTED_JSON_PATH,encoding='utf8') as f: guides=json.load(f)
    names={x['id']:x['name'] for x in state['schemes']}
    for g in guides:
        g['name']=names.get(g['id'],g['name'].split('Are')[0].replace('\t',' '))
        for k in ['official_link','application_steps','required_documents']:
            g[k]=' '.join(str(g.get(k) or 'Not specified').split())
    state['guides']={x['id']:x for x in guides}
    state['docs']=[{'source':x['source_file'],'text':x['name']+' scheme '+str(x['criteria'])+' '+state['guides'].get(x['id'],{}).get('required_documents','')} for x in state['schemes']]
    state['mat']=[Counter(re.findall('[a-z]+',d['text'].lower())) for d in state['docs']]
    state['vec']={w:1+log((len(state['mat'])+1)/(1+sum(w in row for row in state['mat']))) for row in state['mat'] for w in row}
    state['mat'] = [normalized(row) for row in state['mat']]
    yield

app = FastAPI(title="Scheme Search & Discovery API", lifespan=lifespan)
origins = [o.strip().rstrip("/") for o in
           os.getenv("ALLOWED_ORIGINS", "http://localhost:5173").split(",") if o.strip()]
app.add_middleware(CORSMiddleware, allow_origins=origins if origins else ["http://localhost:5173"],
                   allow_methods=["GET", "POST"], allow_headers=["*"])


class SearchRequest(BaseModel):
    profile: str = Field(min_length=3, max_length=1000)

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


@app.get("/api/health")
@app.get("/health")
def health():
    docs = state["docs"]
    if not docs or not state["vec"] or not state["schemes"] or not state["guides"]:
        raise HTTPException(503, "Scheme data unavailable")
    return {"status": "ok", "model_loaded": docs is not None,
            "index_size": len(docs) if docs else 0}


@app.get("/api/v1/schemes")
def catalog():
    health()
    return {"schemes": [{"schemeId": item["id"], "name": item["name"],
                         "category": ", ".join(item["criteria"].get("states") or [])}
                        for item in state["schemes"]]}


@app.post("/api/v1/search")
def search(req: SearchRequest):
    if state["docs"] is None or state["vec"] is None:
        raise HTTPException(503, "Search data not loaded")
    ql = req.profile.lower()
    words = set(re.findall(r"[a-z]+", ql))
    extra = " ".join(v for k, v in EXPAND.items() if k in words)
    q=normalized(Counter(re.findall('[a-z]+',ql+' '+extra)))
    scores=[sum(q.get(k,0)*v for k,v in row.items()) for row in state['mat']]
    matches, seen = [], set()
    for i in sorted(range(len(scores)),key=lambda i:-scores[i]):
        if scores[i] <= 0 or len(matches) == 5:
            break
        d = state["docs"][i]
        if d["source"] in seen:
            continue
        seen.add(d["source"])
        criteria = state["schemes"][i]["criteria"]
        fields = {"occupation":"Occupation", "max_annual_income":"Annual income limit (INR)", "min_age":"Minimum age", "max_age":"Maximum age", "other":"Other conditions"}
        summary = " · ".join(label + ": " + str(criteria[key]) for key,label in fields.items() if criteria.get(key) is not None)
        matches.append({"rank": len(matches) + 1, "score": round(float(scores[i]), 4),
                        "scheme_id": state["schemes"][i]["id"], "name": state["schemes"][i]["name"],
                        "source": d["source"], "preview": ("Scheme criteria · " + (summary or "See the guide for details"))[:400]})
    return {"query": req.profile, "matches": matches}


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
            scheme_name=guide.get("name", "Unknown Scheme"),
            source_file=guide.get("source_file", "unknown"),
            official_link=guide.get("official_link", "not stated in source"),
            required_documents=guide.get("required_documents", "not stated in source"),
            application_steps=guide.get("application_steps", "not stated in source"),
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

