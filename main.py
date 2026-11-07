import os
import pickle
import re
import json
from contextlib import asynccontextmanager
from typing import Any, List, Optional
import faiss
import ftfy
import joblib
import numpy as np
import pandas as pd
from fastapi import FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from rules.engine import UserProfile, SchemeEligibilityResult, evaluate_scheme_eligibility

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
INDEX_PATH = os.path.join(BASE_DIR, "schemes.index")
TEXTS_PATH = os.path.join(BASE_DIR, "schemes.pkl")
SCHEMES_JSON_PATH = os.path.join(BASE_DIR, "rules", "schemes.json")
EXTRACTED_JSON_PATH = os.path.join(BASE_DIR, "rules", "schemes_extracted.json")
CLF_PATH = os.path.join(BASE_DIR, "clf.joblib")
MODEL_NAME = "BAAI/bge-small-en-v1.5"

# In-memory storage for lifespan loading
resources: dict[str, Any] = {
    "model": None,
    "index": None,
    "docs": None,
    "schemes": None,
    "guides": {},
    "clf": None,
}

def clean_query_text(text: str) -> str:
    if not text:
        return ""
    fixed = ftfy.fix_text(text)
    return re.sub(r"\s+", " ", fixed).strip()

def load_embedding_model():
    from fastembed import TextEmbedding
    import onnxruntime as ort
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = 1
    opts.inter_op_num_threads = 1
    opts.execution_mode = ort.ExecutionMode.ORT_SEQUENTIAL
    opts.enable_cpu_mem_arena = False
    opts.enable_mem_pattern = False
    return TextEmbedding(MODEL_NAME, session_options=opts)

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Check essential files
    if not (os.path.exists(INDEX_PATH) and os.path.exists(TEXTS_PATH) and os.path.exists(SCHEMES_JSON_PATH)):
        print("Warning: Essential ML or rule files missing. Endpoints will return 503.")
    else:
        try:
            print("Loading FastEmbed model, FAISS IndexFlatIP (MMAP), schemes, and classifier...")
            resources["model"] = load_embedding_model()
            resources["index"] = faiss.read_index(INDEX_PATH, faiss.IO_FLAG_MMAP)
            with open(TEXTS_PATH, "rb") as f:
                resources["docs"] = pickle.load(f)
            with open(SCHEMES_JSON_PATH, "r", encoding="utf-8") as f:
                resources["schemes"] = json.load(f)
            if os.path.exists(EXTRACTED_JSON_PATH):
                with open(EXTRACTED_JSON_PATH, "r", encoding="utf-8") as f:
                    extracted_list = json.load(f)
                    resources["guides"] = {item["id"]: item for item in extracted_list}
            if os.path.exists(CLF_PATH):
                resources["clf"] = joblib.load(CLF_PATH)
            print(f"Server ready. Loaded {resources['index'].ntotal} vectors and {len(resources['schemes'])} scheme rules.")
        except Exception as e:
            print(f"Error loading resources: {e}")
    yield
    resources.clear()

app = FastAPI(
    title="SchemeGuide AI Discovery API",
    version="1.0.0",
    lifespan=lifespan,
)

# CORS configuration: reads ALLOWED_ORIGINS (comma-separated, no wildcard)
allowed_origins_env = os.getenv("ALLOWED_ORIGINS", "http://localhost:5173,http://localhost:8443,http://localhost:3000")
allowed_origins = [orig.strip() for orig in allowed_origins_env.split(",") if orig.strip() and orig.strip() != "*"]

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins if allowed_origins else ["http://localhost:5173", "http://localhost:8443", "http://localhost:3000"],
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
    top_k: Optional[int] = Field(default=5, ge=1, le=20)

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
    model_loaded = resources["model"] is not None and resources["index"] is not None
    index_size = resources["index"].ntotal if resources["index"] is not None else 0
    return {
        "status": "ok" if model_loaded else "degraded",
        "model_loaded": model_loaded,
        "index_size": index_size,
    }

@app.post("/api/v1/search", response_model=SearchResponse)
def search_schemes(request: SearchRequest):
    if resources["model"] is None or resources["index"] is None or resources["docs"] is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="ML search index is not available. Please ensure model training is completed.",
        )

    model = resources["model"]
    index: faiss.Index = resources["index"]
    docs: list = resources["docs"]

    clean_q = clean_query_text(request.profile)
    # FastEmbed query_embed for BGE search queries
    emb_generator = model.query_embed(clean_q)
    query_emb = np.array(list(emb_generator), dtype="float32")
    faiss.normalize_L2(query_emb)

    search_k = min(request.top_k * 4, index.ntotal)
    distances, indices = index.search(query_emb, search_k)

    matches: List[SchemeMatch] = []
    seen_sources = set()

    for dist, idx in zip(distances[0], indices[0]):
        if idx < 0 or idx >= len(docs):
            continue
        doc = docs[idx]
        src = doc.get("source", "unknown")
        if src in seen_sources:
            continue
        seen_sources.add(src)
        
        preview = doc.get("text", "")[:350]
        matches.append(
            SchemeMatch(
                rank=len(matches) + 1,
                score=float(round(dist, 4)),
                source=src,
                preview=preview,
            )
        )
        if len(matches) >= request.top_k:
            break

    return SearchResponse(query=request.profile.strip(), matches=matches)

@app.post("/api/v1/eligibility", response_model=EligibilityResponse)
def check_eligibility(profile: UserProfile):
    if resources["schemes"] is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Scheme rules database not available.",
        )

    # ML probability prediction
    ml_prob = None
    if resources["clf"] is not None:
        try:
            row = pd.DataFrame([{
                "age": profile.age or 35,
                "annual_income": profile.annual_income or 300000,
                "state": profile.state or "Other",
                "gender": profile.gender or "Other",
                "category": profile.category or "Other",
                "occupation": profile.occupation or "Other"
            }])
            probs = resources["clf"].predict_proba(row)[0]
            ml_prob = float(round(probs[1], 4))
        except Exception as e:
            print("Classifier prediction warning:", e)

    results = []
    for s in resources["schemes"]:
        res = evaluate_scheme_eligibility(s, profile)
        if ml_prob is not None:
            res.ml_probability = ml_prob
        results.append(res)

    # Sort results: eligible first, then unknown, then not_eligible
    status_order = {"eligible": 0, "unknown": 1, "not_eligible": 2}
    results.sort(key=lambda r: status_order.get(r.status, 3))

    return EligibilityResponse(
        profile=profile,
        ml_any_eligible_probability=ml_prob,
        results=results
    )

@app.get("/api/v1/schemes/{scheme_id}/guide", response_model=SchemeGuideResponse)
def get_scheme_guide(scheme_id: str):
    if not resources["schemes"]:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Scheme guides database not available.",
        )

    matched_scheme = next((s for s in resources["schemes"] if s["id"] == scheme_id), None)
    if not matched_scheme:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Scheme with ID '{scheme_id}' not found.",
        )

    guide_info = resources["guides"].get(scheme_id, {})
    docs_text = guide_info.get("documents_text") or "not stated in source"
    app_text = guide_info.get("application_text") or "not stated in source"
    official_link = matched_scheme.get("official_link") or guide_info.get("official_link") or "not stated in source"

    return SchemeGuideResponse(
        scheme_id=scheme_id,
        scheme_name=matched_scheme["name"],
        source_file=matched_scheme["source_file"],
        official_link=official_link,
        required_documents=docs_text,
        application_steps=app_text
    )

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=False)
