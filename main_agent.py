import os
import json
import pickle
from contextlib import asynccontextmanager
from typing import Any, List, Optional, Dict
import joblib
import numpy as np
from fastapi import FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from rules.engine import UserProfile, SchemeEligibilityResult, evaluate_scheme_eligibility

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
TFIDF_PATH = os.path.join(BASE_DIR, "tfidf.joblib")
TEXTS_PATH = os.path.join(BASE_DIR, "schemes.pkl")
SCHEMES_JSON_PATH = os.path.join(BASE_DIR, "rules", "schemes.json")
EXTRACTED_JSON_PATH = os.path.join(BASE_DIR, "rules", "schemes_extracted.json")

# In-memory storage for lifespan loading
resources: dict[str, Any] = {
    "tfidf": None,  # tuple: (vec, matrix)
    "docs": None,
    "schemes": None,
    "guides": {},
}

@asynccontextmanager
async def lifespan(app: FastAPI):
    if not (os.path.exists(TFIDF_PATH) and os.path.exists(TEXTS_PATH)):
        print("Warning: Essential TF-IDF or text files missing. Search endpoint will return 503.")
    else:
        try:
            print("Loading TF-IDF model and scheme documents...")
            resources["tfidf"] = joblib.load(TFIDF_PATH)
            with open(TEXTS_PATH, "rb") as f:
                resources["docs"] = pickle.load(f)
            if os.path.exists(SCHEMES_JSON_PATH):
                with open(SCHEMES_JSON_PATH, "r", encoding="utf-8") as f:
                    resources["schemes"] = json.load(f)
            if os.path.exists(EXTRACTED_JSON_PATH):
                with open(EXTRACTED_JSON_PATH, "r", encoding="utf-8") as f:
                    extracted_list = json.load(f)
                    resources["guides"] = {item["id"]: item for item in extracted_list}
            vec, matrix = resources["tfidf"]
            print(f"Server ready. Loaded {matrix.shape[0]} documents into TF-IDF index.")
        except Exception as e:
            print(f"Error loading resources: {e}")
    yield
    resources.clear()

app = FastAPI(
    title="SchemeGuide AI Discovery API",
    version="2.0.0",
    lifespan=lifespan,
)

# CORS configuration: only from ALLOWED_ORIGINS env var, strip trailing slashes, no wildcard "*"
allowed_origins_env = os.getenv("ALLOWED_ORIGINS", "http://localhost:5173")
raw_origins = [orig.strip().rstrip("/") for orig in allowed_origins_env.split(",") if orig.strip()]
allowed_origins = [orig for orig in raw_origins if orig != "*"]
if not allowed_origins:
    allowed_origins = ["http://localhost:5173"]

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
)

class HealthResponse(BaseModel):
    status: str
    model_loaded: bool
    index_size: int

class SearchRequest(BaseModel):
    profile: str = Field(..., min_length=3, max_length=1000, description="User query profile")

class SchemeMatch(BaseModel):
    rank: int
    score: float
    source: str
    preview: str

class SearchResponse(BaseModel):
    query: str
    matches: List[SchemeMatch]

class SchemeGuideResponse(BaseModel):
    scheme_id: str
    scheme_name: str
    source_file: str
    official_link: str
    required_documents: str
    application_steps: str

class EligibilityResponse(BaseModel):
    profile: UserProfile
    ml_any_eligible_probability: Optional[float] = None
    results: List[SchemeEligibilityResult]

@app.get("/health", response_model=HealthResponse)
def get_health():
    model_loaded = resources["tfidf"] is not None and resources["docs"] is not None
    index_size = resources["tfidf"][1].shape[0] if model_loaded else 0
    return {
        "status": "ok" if model_loaded else "degraded",
        "model_loaded": model_loaded,
        "index_size": index_size,
    }

@app.post("/api/v1/search", response_model=SearchResponse)
def search_schemes(request: SearchRequest):
    if resources["tfidf"] is None or resources["docs"] is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Search index is not loaded. Please try again later.",
        )

    vec, matrix = resources["tfidf"]
    docs = resources["docs"]

    # Transform query to TF-IDF vector
    query_vec = vec.transform([request.profile])
    # Compute cosine similarity via sparse dot product (both matrix and query_vec are L2-normalized)
    scores = (matrix @ query_vec.T).toarray().ravel()

    # Sort descending
    top_indices = np.argsort(scores)[::-1]

    matches: List[SchemeMatch] = []
    seen_sources = set()
    rank = 1

    for idx in top_indices:
        score = float(scores[idx])
        if score <= 0.0:
            continue
        doc = docs[idx]
        src = doc.get("source", "unknown")
        if src in seen_sources:
            continue
        seen_sources.add(src)
        text = doc.get("text", "")
        preview = text[:400]
        matches.append(
            SchemeMatch(
                rank=rank,
                score=round(score, 4),
                source=src,
                preview=preview,
            )
        )
        rank += 1
        if len(matches) == 5:
            break

    return SearchResponse(
        query=request.profile,
        matches=matches,
    )

@app.post("/api/v1/eligibility", response_model=EligibilityResponse)
def check_eligibility(profile: UserProfile):
    if not resources.get("schemes"):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Scheme rules database not available.",
        )

    results = []
    for s in resources["schemes"]:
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
    guides = resources.get("guides", {})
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

    schemes = resources.get("schemes", [])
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
