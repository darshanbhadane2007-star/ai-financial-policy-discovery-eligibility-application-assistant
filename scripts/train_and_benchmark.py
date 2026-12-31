#!/usr/bin/env python3
"""Build compact BM25 index, audit data quality, and honestly benchmark
TF-IDF vs BM25 vs Hybrid (RRF) on data/training/evaluation_queries.json.

Preserves SmartDuke 4,693-scheme foundation and rules/schemes.json untouched.
Does NOT fabricate real-world eligibility accuracy from synthetic labels.
"""
from __future__ import annotations

import json
import math
import pickle
import re
import sys
import time
from collections import Counter
from pathlib import Path

import joblib
import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from retrieval import BM25Index, expand_query, resolve_geo_states, rrf_fuse  # noqa: E402

CSV_PATH = ROOT / "data" / "hf_schemes" / "Schemes.csv"
SCHEMES_JSON = ROOT / "rules" / "schemes.json"
EXTRACTED_JSON = ROOT / "rules" / "schemes_extracted.json"
SCHEMES_PKL = ROOT / "schemes.pkl"
TFIDF_JOBLIB = ROOT / "tfidf.joblib"
BM25_JOBLIB = ROOT / "bm25.joblib"
EVAL_QUERIES = ROOT / "data" / "training" / "evaluation_queries.json"
REPORTS_DIR = ROOT / "data" / "reports"
METRICS_JSON = ROOT / "metrics.json"


def _is_relevant(doc: dict, keywords: list[str], state: str | None) -> bool:
    hay = f"{doc.get('source', '')} {doc.get('text', '')}".lower()
    if state and state.lower() not in hay:
        return False
    return any(kw.lower() in hay for kw in keywords)


def _eval_mode(
    name: str,
    docs: list[dict],
    queries: list[dict],
    score_fn,
    k: int = 5,
) -> dict:
    hits, precs, mrrs, ndcgs, lats = [], [], [], [], []
    for q in queries:
        kws = q["relevant_keywords"]
        st = q.get("state")
        t0 = time.perf_counter()
        scores = score_fn(q["query"])
        lats.append((time.perf_counter() - t0) * 1000.0)

        top_idx = np.argsort(-scores)
        seen: set[str] = set()
        rels: list[int] = []
        for idx in top_idx:
            if scores[idx] <= 0 or len(rels) == k:
                break
            src = docs[idx].get("source", "")
            if src in seen:
                continue
            seen.add(src)
            rels.append(1 if _is_relevant(docs[idx], kws, st) else 0)

        while len(rels) < k:
            rels.append(0)

        hits.append(1.0 if any(rels) else 0.0)
        precs.append(sum(rels) / k)
        rr = 0.0
        for rank, r in enumerate(rels, start=1):
            if r:
                rr = 1.0 / rank
                break
        mrrs.append(rr)
        dcg = sum(r / math.log2(rank + 1) for rank, r in enumerate(rels, start=1))
        idcg = sum(1.0 / math.log2(rank + 1) for rank in range(1, k + 1))
        ndcgs.append(dcg / idcg if idcg else 0.0)

    return {
        "mode": name,
        "queries": len(queries),
        "hit_at_5": round(float(np.mean(hits)), 4),
        "precision_at_5": round(float(np.mean(precs)), 4),
        "mrr_at_5": round(float(np.mean(mrrs)), 4),
        "ndcg_at_5": round(float(np.mean(ndcgs)), 4),
        "avg_latency_ms": round(float(np.mean(lats)), 2),
    }


def _audit_data_quality() -> dict:
    schemes = json.loads(SCHEMES_JSON.read_text(encoding="utf-8"))
    guides = json.loads(EXTRACTED_JSON.read_text(encoding="utf-8"))
    csv_rows = 0
    if CSV_PATH.exists():
        csv_rows = len(pd.read_csv(CSV_PATH))

    def _has_criteria_field(k: str) -> int:
        return sum(1 for s in schemes if (s.get("criteria") or {}).get(k) not in (None, [], ""))

    quality_scores = []
    for s in schemes:
        crit = s.get("criteria") or {}
        score = 0
        if s.get("name"):
            score += 20
        if s.get("official_link"):
            score += 25
        if s.get("department") or s.get("source_file"):
            score += 15
        if s.get("category"):
            score += 15
        if any(crit.get(k) for k in ("min_age", "max_age", "max_annual_income", "states", "gender", "category", "occupation")):
            score += 25
        quality_scores.append(score)

    return {
        "primary_dataset": "smartduketech/indian-government-schemes-2025",
        "license": "CC-BY-4.0",
        "raw_hf_csv_rows": csv_rows,
        "merged_schemes": len(schemes),
        "unique_scheme_ids": len({s["id"] for s in schemes}),
        "total_guides": len(guides),
        "with_official_link": sum(1 for s in schemes if s.get("official_link")),
        "with_department": sum(1 for s in schemes if s.get("department")),
        "with_category": sum(1 for s in schemes if s.get("category")),
        "criteria_coverage": {
            "min_age": _has_criteria_field("min_age"),
            "max_age": _has_criteria_field("max_age"),
            "max_annual_income": _has_criteria_field("max_annual_income"),
            "states": _has_criteria_field("states"),
            "gender": _has_criteria_field("gender"),
            "category": _has_criteria_field("category"),
            "occupation": _has_criteria_field("occupation"),
        },
        "avg_quality_score_0_100": round(float(np.mean(quality_scores)), 2) if quality_scores else 0.0,
        "top_categories": Counter(s.get("category") or "Unspecified" for s in schemes).most_common(10),
    }


def main() -> None:
    REPORTS_DIR.mkdir(parents=True, exist_ok=True)
    quality = _audit_data_quality()
    (REPORTS_DIR / "data_quality_report.json").write_text(json.dumps(quality, indent=2), encoding="utf-8")

    vec, mat = joblib.load(TFIDF_JOBLIB)
    with open(SCHEMES_PKL, "rb") as f:
        docs = pickle.load(f)
    low_texts = [d["text"].lower() for d in docs]
    queries = json.loads(EVAL_QUERIES.read_text(encoding="utf-8"))

    # Build and persist compact BM25 index
    t_fit = time.perf_counter()
    bm25 = BM25Index(k1=1.5, b=0.75).fit([d["text"] for d in docs])
    fit_sec = time.perf_counter() - t_fit
    joblib.dump(bm25, BM25_JOBLIB, compress=3)
    bm25_mb = BM25_JOBLIB.stat().st_size / 1e6

    # State patterns for boost parity
    states = sorted({q["state"] for q in queries if q.get("state")})
    state_pats = [(s.lower(), re.compile(rf"\b{re.escape(s.lower())}\b")) for s in states]

    def _boost(scores: np.ndarray, q: str) -> np.ndarray:
        ql = q.lower()
        out = scores
        for s_l, pat in state_pats:
            if s_l in ql:
                mask = np.fromiter((bool(pat.search(t)) for t in low_texts), dtype=bool, count=len(low_texts))
                out = out * np.where(mask, 1.5, 1.0)
        return out

    def tfidf_fn(q: str) -> np.ndarray:
        qv = vec.transform([expand_query(q)])
        return _boost((mat @ qv.T).toarray().ravel(), q)

    def bm25_fn(q: str) -> np.ndarray:
        return _boost(bm25.scores(expand_query(q)), q)

    def hybrid_fn(q: str) -> np.ndarray:
        eq = expand_query(q)
        t_s = (mat @ vec.transform([eq]).T).toarray().ravel()
        b_s = bm25.scores(eq)
        return _boost(rrf_fuse(t_s, b_s, k=60, top_pool=100), q)

    results = [
        _eval_mode("tfidf", docs, queries, tfidf_fn),
        _eval_mode("bm25", docs, queries, bm25_fn),
        _eval_mode("hybrid_rrf", docs, queries, hybrid_fn),
    ]

    best = max(results, key=lambda r: (r["ndcg_at_5"], r["mrr_at_5"], r["precision_at_5"]))

    # Geo-entity retrieval audit using official LGD 790 districts + 7,112 sub-districts
    geo_cases = [
        ("Baksa farmer scheme", "Assam"),
        ("Sribhumi education aid", "Assam"),
        ("Karimganj scholarship", "Assam"),
        ("Jalgaon scholarship", "Maharashtra"),
        ("Amalner widow pension", "Maharashtra"),
        ("Ahmednagar crop insurance", "Maharashtra"),
        ("Prayagraj housing loan", "Uttar Pradesh"),
        ("Belgaum msme subsidy", "Karnataka"),
        ("Mysore student grant", "Karnataka"),
        ("Muktainagar kisan scheme", "Maharashtra"),
    ]
    geo_checks = [
        {
            "query": q,
            "expected_state": exp,
            "resolved_states": resolve_geo_states(q),
            "passed": exp in resolve_geo_states(q),
        }
        for q, exp in geo_cases
    ]
    geo_pass_rate = round(sum(1 for g in geo_checks if g["passed"]) / len(geo_checks), 4)

    report = {
        "benchmark_file": str(EVAL_QUERIES.relative_to(ROOT)).replace("\\", "/"),
        "note": "Keyword-judged IR benchmark on 20 curated citizen queries (not real user click logs).",
        "bm25_build_sec": round(fit_sec, 2),
        "bm25_size_mb": round(bm25_mb, 2),
        "tfidf_size_mb": round(TFIDF_JOBLIB.stat().st_size / 1e6, 2),
        "schemes_pkl_size_mb": round(SCHEMES_PKL.stat().st_size / 1e6, 2),
        "retrieval_comparison": results,
        "geo_entity_resolution": {
            "source": "rules/lgd_locations.json (36 states, 790 districts, 7,112 sub-districts)",
            "pass_rate": geo_pass_rate,
            "passed": sum(1 for g in geo_checks if g["passed"]),
            "total": len(geo_checks),
            "cases": geo_checks,
        },
        "selected_production_mode": best["mode"],
        "eligibility_policy": {
            "authoritative_engine": "rules/engine.py (deterministic)",
            "ml_classifier_used_in_production": False,
            "reason": "Existing clf.joblib was trained on synthetic rule-derived labels (eligible_count > median) and must not override government eligibility rules.",
        },
    }
    (REPORTS_DIR / "evaluation_report.json").write_text(json.dumps(report, indent=2), encoding="utf-8")

    # Update metrics.json honestly preserving dataset provenance & flagging synthetic classifier
    prev = json.loads(METRICS_JSON.read_text(encoding="utf-8")) if METRICS_JSON.exists() else {}
    metrics = {
        **prev,
        "dataset": "smartduketech/indian-government-schemes-2025",
        "dataset_license": "CC-BY-4.0",
        "total_schemes": quality["merged_schemes"],
        "total_guides": quality["total_guides"],
        "lgd_coverage": {"states": 36, "districts": 790, "subdistricts": 7112, "villages": 677843},
        "geo_entity_resolution_pass_rate": geo_pass_rate,
        "bm25_size_mb": round(bm25_mb, 2),
        "retrieval_mode": best["mode"],
        "retrieval_hit_at_5": best["hit_at_5"],
        "retrieval_precision_at_5": best["precision_at_5"],
        "retrieval_mrr_at_5": best["mrr_at_5"],
        "retrieval_ndcg_at_5": best["ndcg_at_5"],
        "retrieval_avg_latency_ms": best["avg_latency_ms"],
        "retrieval_comparison": results,
        "classifier_is_synthetic_only": True,
        "classifier_used_in_production": False,
    }
    METRICS_JSON.write_text(json.dumps(metrics, indent=2), encoding="utf-8")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
