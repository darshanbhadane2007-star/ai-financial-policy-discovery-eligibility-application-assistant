"""Lightweight Okapi BM25 + TF-IDF Hybrid Retrieval (Render 512 MB safe).

Uses only Python stdlib + NumPy + SciPy + scikit-learn (already installed).
"""
from __future__ import annotations

import json
import logging
import math
import re
from collections import Counter
from pathlib import Path
from typing import Any

import numpy as np

LGD_JSON_PATH = Path(__file__).resolve().parent / "rules" / "lgd_locations.json"
_GEO_CACHE: dict[str, set[str]] | None = None
_GEO_SKIP = frozenset({
    "north", "south", "east", "west", "central", "city", "rural", "urban",
    "town", "new", "old", "upper", "lower", "block", "circle", "taluka",
    "tehsil", "mandal", "taluk", "model", "ward", "area", "district",
    "india", "state", "scheme", "farmer", "student", "women", "health",
    "pension", "loan", "housing", "grant", "income", "education", "school",
    "college", "water", "road", "home", "bank", "work", "jobs", "child",
})


def _load_geo_lookup() -> dict[str, set[str]]:
    """Map unambiguous official LGD district/former/sub-district names to parent State names."""
    global _GEO_CACHE
    if _GEO_CACHE is not None:
        return _GEO_CACHE
    lookup: dict[str, set[str]] = {}
    try:
        if LGD_JSON_PATH.exists():
            data = json.loads(LGD_JSON_PATH.read_text(encoding="utf-8"))
            state_by_code = {int(s["lgd_code"]): str(s["name"]) for s in data.get("states", [])}
            for d in data.get("districts", []):
                st_name = state_by_code.get(int(d["state_lgd_code"]))
                if not st_name:
                    continue
                for raw in (d.get("name"), d.get("former_name")):
                    key = (raw or "").strip().lower()
                    if len(key) >= 4 and key not in _GEO_SKIP:
                        lookup.setdefault(key, set()).add(st_name)
            # Only index unambiguous sub-districts that map to a single state
            sub_map: dict[str, set[str]] = {}
            for sub in data.get("subdistricts", []):
                st_name = state_by_code.get(int(sub["state_lgd_code"]))
                if not st_name:
                    continue
                for raw in (sub.get("name"), sub.get("former_name")):
                    base = re.sub(r"\s*\([^)]*\)\s*", " ", raw or "").strip().lower()
                    full = (raw or "").strip().lower()
                    for key in {full, base}:
                        if len(key) >= 5 and key not in _GEO_SKIP and key not in lookup:
                            sub_map.setdefault(key, set()).add(st_name)
            for k, states_set in sub_map.items():
                if len(states_set) == 1:
                    lookup[k] = states_set
    except Exception as exc:
        logging.getLogger("schemeguide.retrieval").warning("Failed to load LGD geo lookup: %s", exc)
        return {}
    _GEO_CACHE = lookup
    return _GEO_CACHE


def resolve_geo_states(query: str) -> list[str]:
    """Return official parent State names implied by district/former/sub-district mentions."""
    ql = (query or "").lower()
    if not ql:
        return []
    lookup = _load_geo_lookup()
    if not lookup:
        return []
    found: set[str] = set()
    # Check unambiguous 1-token and 2-token spans against LGD directory
    tokens = TOKEN_RE.findall(ql)
    candidates = list(tokens)
    candidates.extend(f"{tokens[i]} {tokens[i+1]}" for i in range(len(tokens) - 1))
    candidates.extend(f"{tokens[i]} {tokens[i+1]} {tokens[i+2]}" for i in range(len(tokens) - 2))
    for cand in candidates:
        matched = lookup.get(cand)
        if matched and len(matched) == 1:
            found.update(matched)
    return sorted(found)

TOKEN_RE = re.compile(r"[a-z0-9]+")
STOPWORDS = frozenset({
    "the", "and", "for", "with", "from", "that", "this", "are", "was", "were",
    "have", "has", "had", "not", "but", "you", "your", "all", "any", "can",
    "will", "into", "under", "who", "its", "also", "per", "such", "other",
})

EXPAND: dict[str, str] = {
    "farmer": "agriculture crop kisan cultivation land",
    "farming": "agriculture crop kisan land",
    "kisan": "farmer agriculture crop cultivation",
    "student": "scholarship education students hostel stipend",
    "scholarship": "student education stipend fellowship tuition",
    "woman": "women girl mahila female",
    "women": "women girl mahila female",
    "mahila": "women girl female",
    "widow": "widow pension women destitute",
    "senior": "old age pension senior citizen elderly",
    "elderly": "old age pension senior citizen",
    "disabled": "disability divyang handicap pension",
    "divyang": "disability handicap pension aid",
    "business": "loan entrepreneur startup msme enterprise",
    "msme": "business entrepreneur startup loan enterprise",
    "house": "housing home awas shelter",
    "awas": "housing home shelter",
    "bpl": "below poverty line low income poor",
    "labour": "worker labour shram unorganized",
    "health": "medical hospital insurance arogya cashless",
}


def tokenize(text: str) -> list[str]:
    return [t for t in TOKEN_RE.findall((text or "").lower()) if len(t) > 1 and t not in STOPWORDS]


def expand_query(query: str) -> str:
    words = set(TOKEN_RE.findall((query or "").lower()))
    extra_parts = [v for k, v in EXPAND.items() if k in words]
    geo_states = resolve_geo_states(query)
    if geo_states:
        extra_parts.extend(s.lower() for s in geo_states)
    extra = " ".join(extra_parts)
    return f"{query} {extra}".strip()


class BM25Index:
    """Compact Okapi BM25 inverted index stored as parallel NumPy arrays."""

    def __init__(self, k1: float = 1.5, b: float = 0.75) -> None:
        self.k1 = k1
        self.b = b
        self.n_docs = 0
        self.avgdl = 0.0
        self.doc_len = np.zeros(0, dtype=np.float32)
        self.idf: dict[str, float] = {}
        self.postings: dict[str, tuple[np.ndarray, np.ndarray]] = {}

    def fit(self, texts: list[str]) -> "BM25Index":
        self.n_docs = len(texts)
        lengths = np.zeros(self.n_docs, dtype=np.float32)
        raw_postings: dict[str, list[tuple[int, int]]] = {}

        for doc_id, text in enumerate(texts):
            toks = tokenize(text)
            lengths[doc_id] = len(toks)
            counts = Counter(toks)
            for term, tf in counts.items():
                raw_postings.setdefault(term, []).append((doc_id, tf))

        self.doc_len = lengths
        self.avgdl = float(lengths.mean()) if self.n_docs else 0.0
        self.idf = {}
        self.postings = {}

        for term, pairs in raw_postings.items():
            df = len(pairs)
            self.idf[term] = math.log(1.0 + (self.n_docs - df + 0.5) / (df + 0.5))
            d_ids = np.fromiter((p[0] for p in pairs), dtype=np.int32, count=df)
            tfs = np.fromiter((p[1] for p in pairs), dtype=np.float32, count=df)
            self.postings[term] = (d_ids, tfs)
        return self

    def scores(self, query: str) -> np.ndarray:
        scores = np.zeros(self.n_docs, dtype=np.float32)
        if self.n_docs == 0 or self.avgdl == 0.0:
            return scores
        for term in set(tokenize(query)):
            posting = self.postings.get(term)
            if posting is None:
                continue
            d_ids, tfs = posting
            idf = self.idf[term]
            denom = tfs + self.k1 * (1.0 - self.b + self.b * (self.doc_len[d_ids] / self.avgdl))
            scores[d_ids] += idf * (tfs * (self.k1 + 1.0)) / denom
        return scores


def rrf_fuse(
    tfidf_scores: np.ndarray,
    bm25_scores: np.ndarray,
    k: int = 60,
    top_pool: int = 100,
    w_tfidf: float = 1.0,
    w_bm25: float = 1.0,
) -> np.ndarray:
    """Reciprocal Rank Fusion over top candidates from TF-IDF and BM25."""
    n = len(tfidf_scores)
    fused = np.zeros(n, dtype=np.float32)
    pool = min(top_pool, n)

    if pool == 0:
        return fused

    t_top = np.argpartition(-tfidf_scores, pool - 1)[:pool]
    t_top = t_top[np.argsort(-tfidf_scores[t_top])]
    for rank, idx in enumerate(t_top):
        if tfidf_scores[idx] > 0:
            fused[idx] += w_tfidf / (k + rank + 1)

    b_top = np.argpartition(-bm25_scores, pool - 1)[:pool]
    b_top = b_top[np.argsort(-bm25_scores[b_top])]
    for rank, idx in enumerate(b_top):
        if bm25_scores[idx] > 0:
            fused[idx] += w_bm25 / (k + rank + 1)

    return fused


def apply_state_boost(
    scores: np.ndarray,
    query_lower: str,
    low_texts: list[str],
    state_patterns: list[tuple[str, re.Pattern[str]]],
    boost: float = 1.5,
) -> np.ndarray:
    out = scores
    for _s_low, pat in state_patterns:
        if pat.search(query_lower):
            mask = np.fromiter((bool(pat.search(t)) for t in low_texts), dtype=bool, count=len(low_texts))
            out = out * np.where(mask, boost, 1.0)
    return out


def format_metadata(vec_shape: tuple[int, int] | None, bm25: BM25Index | None) -> dict[str, Any]:
    return {
        "tfidf_docs": vec_shape[0] if vec_shape else 0,
        "bm25_docs": bm25.n_docs if bm25 else 0,
        "bm25_vocab": len(bm25.postings) if bm25 else 0,
    }
