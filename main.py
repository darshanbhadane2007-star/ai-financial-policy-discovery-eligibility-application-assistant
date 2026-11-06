import os
import pickle
import re
from contextlib import asynccontextmanager
from typing import Any, List, Optional
import faiss
import ftfy
import numpy as np
from fastapi import FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

# File paths
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
INDEX_PATH = os.path.join(BASE_DIR, "schemes.index")
TEXTS_PATH = os.path.join(BASE_DIR, "schemes.pkl")
MODEL_NAME = "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2"

# In-memory storage for lifespan loading
ml_resources: dict[str, Any] = {
    "model": None,
    "index": None,
    "docs": None,
}

def clean_query_text(text: str) -> str:
    if not text:
        return ""
    fixed = ftfy.fix_text(text)
    return re.sub(r"\s+", " ", fixed).strip()

def load_embedding_model():
    """Load FastEmbed with sequential single-thread session and disabled memory arena."""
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
    if os.path.exists(INDEX_PATH) and os.path.exists(TEXTS_PATH):
        try:
            print("Loading FastEmbed model and FAISS IndexFlatIP (MMAP)...")
            ml_resources["model"] = load_embedding_model()
            # IO_FLAG_MMAP loads index with memory-mapped file
            ml_resources["index"] = faiss.read_index(INDEX_PATH, faiss.IO_FLAG_MMAP)
            with open(TEXTS_PATH, "rb") as f:
                ml_resources["docs"] = pickle.load(f)
            print(f"ML ready: {ml_resources['index'].ntotal} vectors loaded.")
        except Exception as e:
            print(f"Error loading ML artifacts: {e}")
    else:
        print("Warning: ML index or texts file missing. Endpoints will return 503.")
    yield
    ml_resources.clear()

app = FastAPI(
    title="SchemeGuide AI Discovery API",
    version="1.0.0",
    lifespan=lifespan,
)

# CORS configuration
allowed_origins_env = os.getenv("ALLOWED_ORIGINS", "http://localhost:5173,http://localhost:8443,http://localhost:3000,*")
allowed_origins = [orig.strip() for orig in allowed_origins_env.split(",") if orig.strip()]
if "*" in allowed_origins:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
else:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=allowed_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

class HealthResponse(BaseModel):
    status: str
    model_loaded: bool
    index_size: int

class SearchRequest(BaseModel):
    profile: str = Field(..., min_length=3, max_length=1000, description="User profile description")
    top_k: Optional[int] = Field(default=5, ge=1, le=20)

class SchemeMatch(BaseModel):
    rank: int
    score: float
    source: str
    preview: str

class SearchResponse(BaseModel):
    query: str
    matches: List[SchemeMatch]

@app.get("/health", response_model=HealthResponse)
def get_health():
    model_loaded = ml_resources["model"] is not None and ml_resources["index"] is not None
    index_size = ml_resources["index"].ntotal if ml_resources["index"] is not None else 0
    return {
        "status": "ok" if model_loaded else "degraded",
        "model_loaded": model_loaded,
        "index_size": index_size,
    }

@app.post("/api/v1/search", response_model=SearchResponse)
def search_schemes(request: SearchRequest):
    if ml_resources["model"] is None or ml_resources["index"] is None or ml_resources["docs"] is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="ML search index is not available. Please ensure model training is completed.",
        )

    model = ml_resources["model"]
    index: faiss.Index = ml_resources["index"]
    docs: list = ml_resources["docs"]

    clean_q = clean_query_text(request.profile)
    emb_generator = model.embed([clean_q])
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

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=False)
