"""Ingest Hugging Face dataset (smartduketech/indian-government-schemes-2025, CC-BY-4.0)
into SchemeGuide's production artifacts:
  - rules/schemes.json             (preserves curated entries, merges all 4,693 HF schemes)
  - rules/schemes_extracted.json   (guides, docs, steps, official & apply links, benefits)
  - schemes.pkl + tfidf.joblib     (compact float32 TF-IDF retrieval index)
  - clf.joblib + metrics.json      (offline LogisticRegression baseline on rule-derived labels)

Run:
  .venv\\Scripts\\python scripts\\train_from_hf.py
"""
from __future__ import annotations

import json
import os
import pickle
import random
import re
import time
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, f1_score, precision_score, recall_score
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder

ROOT = Path(__file__).resolve().parent.parent
CSV_PATH = ROOT / "data" / "hf_schemes" / "Schemes.csv"
SCHEMES_JSON = ROOT / "rules" / "schemes.json"
EXTRACTED_JSON = ROOT / "rules" / "schemes_extracted.json"
SCHEMES_PKL = ROOT / "schemes.pkl"
TFIDF_JOBLIB = ROOT / "tfidf.joblib"
CLF_JOBLIB = ROOT / "clf.joblib"
METRICS_JSON = ROOT / "metrics.json"

DATASET_SOURCE = "smartduketech/indian-government-schemes-2025"
DATASET_LICENSE = "CC-BY-4.0"


def clean_str(val: Any, max_len: int = 0) -> str:
    if val is None or (isinstance(val, float) and np.isnan(val)):
        return ""
    s = str(val).replace("<br>", "\n").replace("<br/>", "\n").replace("&nbsp;", " ")
    s = re.sub(r"[ \t]+", " ", s)
    s = re.sub(r"\n{3,}", "\n\n", s).strip()
    if max_len and len(s) > max_len:
        s = s[:max_len].rstrip()
    return s


def parse_json_list(val: Any) -> list[str]:
    if val is None or (isinstance(val, float) and np.isnan(val)):
        return []
    if isinstance(val, list):
        return [str(x).strip() for x in val if str(x).strip()]
    s = str(val).strip()
    if not s or s == "[]":
        return []
    try:
        parsed = json.loads(s)
        if isinstance(parsed, list):
            return [str(x).strip() for x in parsed if str(x).strip()]
    except Exception:
        pass
    return []


def safe_url(val: Any) -> str | None:
    s = clean_str(val)
    if s.startswith(("https://", "http://")):
        return s
    return None


def main() -> None:
    t0 = time.perf_counter()
    if not CSV_PATH.exists():
        raise SystemExit(f"Dataset not found: {CSV_PATH}")

    df = pd.read_csv(CSV_PATH)
    print(f"Loaded {len(df)} rows from {CSV_PATH}")

    # Load existing 20 hand-curated rules if present (preserve verbatim)
    curated_by_id: dict[str, dict[str, Any]] = {}
    if SCHEMES_JSON.exists():
        for s in json.loads(SCHEMES_JSON.read_text(encoding="utf-8")):
            # Preserve the original 20 hand-curated entries (non-HF slugs or original set)
            if s.get("id") in {
                "aaby", "aaas-assam", "aabcs", "aag", "aan", "abhb", "absy",
                "abvky", "acandabc", "bhausaheb-fundkar", "faspalscf", "cm-sky",
                "cnkgs", "dsr", "dr", "cklpr", "a2ks", "aamgsiscs", "aas", "aay-goa",
            }:
                curated_by_id[s["id"]] = s

    schemes_out: list[dict[str, Any]] = list(curated_by_id.values())
    used_ids: set[str] = set(curated_by_id.keys())
    extracted_out: list[dict[str, Any]] = []
    docs: list[dict[str, str]] = []

    hf_merged = 0
    for row in df.to_dict(orient="records"):
        slug = clean_str(row.get("slug")).lower()
        slug = re.sub(r"[^a-z0-9\-]+", "-", slug).strip("-")
        if not slug:
            continue

        name = clean_str(row.get("name"), 260) or slug.replace("-", " ").title()
        desc = clean_str(row.get("description"), 1200)
        benefits = clean_str(row.get("benefits"), 1200)
        elig_text = clean_str(row.get("eligibility_text"), 1800)
        app_steps = clean_str(row.get("application_process"), 2500) or "not stated in source"
        docs_req = clean_str(row.get("documents_required"), 2000) or "not stated in source"
        dept = clean_str(row.get("department") or row.get("ministry"), 200)
        category = clean_str(row.get("category"), 200)
        apply_url = safe_url(row.get("apply_url"))
        official_url = safe_url(row.get("official_url")) or apply_url
        scraped_at = clean_str(row.get("scraped_at"), 40)

        # Structured criteria
        raw_min = row.get("eligibility_age_min")
        raw_max = row.get("eligibility_age_max")
        raw_inc = row.get("eligibility_income_max")
        min_age = int(raw_min) if pd.notna(raw_min) and 0 <= float(raw_min) <= 120 else None
        max_age = int(raw_max) if pd.notna(raw_max) and 0 <= float(raw_max) <= 120 else None
        max_income = int(round(float(raw_inc))) if pd.notna(raw_inc) and float(raw_inc) > 0 else None

        raw_gender = clean_str(row.get("eligibility_gender")).lower()
        gender = raw_gender if raw_gender in ("female", "male") else None

        castes = [c.upper() if c.upper() != "GENERAL" else "General" for c in parse_json_list(row.get("eligibility_caste"))]
        if set(c.upper() for c in castes) >= {"SC", "ST", "OBC", "GENERAL"}:
            castes = []

        states = parse_json_list(row.get("eligibility_state"))
        if any(s.lower() in ("all", "all india", "central") for s in states):
            states = []

        source_label = f"{slug}.pdf" if slug in used_ids else f"myscheme:{slug}"

        # Always keep the best guide text
        if slug not in {g["id"] for g in extracted_out}:
            extracted_out.append({
                "id": slug,
                "name": name,
                "source_file": f"myscheme:{slug}",
                "official_link": apply_url or official_url,
                "myscheme_url": official_url,
                "department": dept,
                "category": category,
                "benefits_text": benefits[:1200],
                "eligibility_text": elig_text[:1800],
                "documents_text": docs_req[:2000],
                "application_text": app_steps[:2500],
                "required_documents": docs_req[:2000],
                "application_steps": app_steps[:2500],
                "scraped_at": scraped_at,
            })

        if slug not in used_ids:
            used_ids.add(slug)
            schemes_out.append({
                "id": slug,
                "name": name,
                "source_file": f"myscheme:{slug}",
                "official_link": apply_url or official_url,
                "department": dept,
                "category": category,
                "criteria": {
                    "min_age": min_age,
                    "max_age": max_age,
                    "max_annual_income": max_income,
                    "states": states or None,
                    "gender": gender,
                    "category": castes or None,
                    "occupation": None,
                    "other": clean_str(row.get("beneficiary_type"), 180) or None,
                },
            })
            hf_merged += 1

        # Build compact TF-IDF search document (1 clean rich doc per scheme -> ultra fast + tiny RAM)
        state_str = ", ".join(states) if states else "All India Central"
        search_text = re.sub(
            r"\s+",
            " ",
            f"{name}. State: {state_str}. Category: {category}. Department: {dept}. "
            f"{desc} Benefits: {benefits} Eligibility: {elig_text} Documents: {docs_req}",
        ).strip()
        docs.append({"text": search_text[:2800], "source": source_label})

    # Ensure curated IDs that aren't in HF CSV also have guides preserved if already in file
    existing_guide_ids = {g["id"] for g in extracted_out}
    if EXTRACTED_JSON.exists():
        for g in json.loads(EXTRACTED_JSON.read_text(encoding="utf-8")):
            if g.get("id") in curated_by_id and g["id"] not in existing_guide_ids:
                extracted_out.append(g)
                existing_guide_ids.add(g["id"])

    # 1. Save JSON databases
    SCHEMES_JSON.write_text(json.dumps(schemes_out, ensure_ascii=False), encoding="utf-8")
    EXTRACTED_JSON.write_text(json.dumps(extracted_out, ensure_ascii=False), encoding="utf-8")
    print(f"Saved {len(schemes_out)} schemes ({len(curated_by_id)} curated + {hf_merged} from HF) -> rules/schemes.json")
    print(f"Saved {len(extracted_out)} guides -> rules/schemes_extracted.json")

    # 2. Build compact TF-IDF index (Render 512 MB safe)
    print(f"Fitting TF-IDF vectorizer on {len(docs)} scheme documents...")
    vec = TfidfVectorizer(
        ngram_range=(1, 2),
        sublinear_tf=True,
        stop_words="english",
        max_features=60000,
        min_df=2,
        dtype=np.float32,
    )
    mat = vec.fit_transform([d["text"] for d in docs])
    vec.stop_words_ = None

    with open(SCHEMES_PKL, "wb") as f:
        pickle.dump(docs, f)
    joblib.dump((vec, mat), TFIDF_JOBLIB, compress=3)
    print(
        f"TF-IDF matrix: {mat.shape}, schemes.pkl: {SCHEMES_PKL.stat().st_size / 1e6:.2f} MB, "
        f"tfidf.joblib: {TFIDF_JOBLIB.stat().st_size / 1e6:.2f} MB"
    )

    # 3. Evaluate Retrieval latency & sanity recall on 10 benchmark queries
    queries = [
        ("farmer subsidy tractor Gujarat", "agr"),
        ("girl child education scholarship", "scholarship"),
        ("SC ST entrepreneur business loan", "loan"),
        ("old age senior citizen pension", "pension"),
        ("widow financial assistance", "widow"),
        ("maternity pregnant women benefit", "mat"),
        ("disability divyang pension", "disab"),
        ("fishermen relief Puducherry", "fish"),
        ("housing loan subsidy", "hous"),
        ("health insurance cashless hospital", "health"),
    ]
    hit_at_5 = 0
    latencies = []
    for q_text, kw in queries:
        ts = time.perf_counter()
        qv = vec.transform([q_text])
        scores = (mat @ qv.T).toarray().ravel()
        top_idx = scores.argsort()[::-1][:5]
        latencies.append((time.perf_counter() - ts) * 1000)
        if any(kw in docs[i]["text"].lower() or kw in docs[i]["source"].lower() for i in top_idx):
            hit_at_5 += 1
    retrieval_hit5 = hit_at_5 / len(queries)
    avg_lat_ms = float(np.mean(latencies))
    print(f"Retrieval benchmark -> Hit@5: {retrieval_hit5:.2%}, avg latency: {avg_lat_ms:.2f} ms")

    # 4. Train offline LogisticRegression classifier on 6,000 profiles vs deterministic restricted-scheme rules
    #    Target: eligible for >= 1 restricted (income/age/gender/category-gated) scheme matching user's state
    print("Generating 6,000 rule-evaluated profiles for clf.joblib...")
    rng = random.Random(42)
    all_states = sorted({st for s in schemes_out for st in (s["criteria"].get("states") or [])})
    genders = ["Male", "Female"]
    categories = ["General", "OBC", "SC", "ST", "EWS"]
    occupations = ["farmer", "student", "entrepreneur", "worker", "fisher", "artisan", "unemployed"]

    # Index restricted schemes (at least one demographic/income/age gate)
    restricted_schemes = [
        s for s in schemes_out
        if any(
            s["criteria"].get(k) is not None
            for k in ("min_age", "max_age", "max_annual_income", "gender", "category")
        )
    ]

    # Pre-extract tuples for fast vectorized-like evaluation
    tuples = [
        (
            c.get("min_age"),
            c.get("max_age"),
            c.get("max_annual_income"),
            set(x.lower() for x in c["states"]) if c.get("states") else None,
            c.get("gender").lower() if c.get("gender") else None,
            set(x.upper() for x in c["category"]) if c.get("category") else None,
        )
        for c in (s["criteria"] for s in restricted_schemes)
    ]

    rows = []
    eligible_counts = []
    for _ in range(6000):
        age = rng.randint(5, 80)
        income = rng.choice([25000, 50000, 80000, 120000, 180000, 250000, 400000, 600000, 1000000, 1800000, 3000000])
        st = rng.choice(all_states) if all_states else "Maharashtra"
        st_l = st.lower()
        gen = rng.choice(genders)
        gen_l = gen.lower()
        cat = rng.choice(categories)
        cat_u = cat.upper()
        occ = rng.choice(occupations)

        cnt = 0
        for min_a, max_a, max_inc, req_st, req_gen, req_cat in tuples:
            if req_st is not None and st_l not in req_st:
                continue
            if min_a is not None and age < min_a:
                continue
            if max_a is not None and age > max_a:
                continue
            if max_inc is not None and income > max_inc:
                continue
            if req_gen is not None and gen_l != req_gen:
                continue
            if req_cat is not None and cat_u not in req_cat:
                continue
            cnt += 1
        eligible_counts.append(cnt)
        rows.append({
            "age": age,
            "annual_income": income,
            "state": st,
            "gender": gen,
            "category": cat,
            "occupation": occ,
            "eligible_count": cnt,
        })

    median_cnt = int(np.median(eligible_counts))
    pdf = pd.DataFrame(rows)
    pdf["target"] = (pdf["eligible_count"] > median_cnt).astype(int)

    X = pdf[["age", "annual_income", "state", "gender", "category", "occupation"]]
    y = pdf["target"]
    X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, random_state=42, stratify=y)

    pre = ColumnTransformer([
        ("cat", OneHotEncoder(handle_unknown="ignore"), ["state", "gender", "category", "occupation"]),
        ("num", "passthrough", ["age", "annual_income"]),
    ])
    model = Pipeline([
        ("pre", pre),
        ("clf", LogisticRegression(max_iter=1000, class_weight="balanced", random_state=42)),
    ])
    model.fit(X_train, y_train)
    y_pred = model.predict(X_test)

    metrics = {
        "dataset": DATASET_SOURCE,
        "dataset_license": DATASET_LICENSE,
        "total_schemes": len(schemes_out),
        "total_guides": len(extracted_out),
        "restricted_schemes_evaluated": len(restricted_schemes),
        "tfidf_shape": list(mat.shape),
        "tfidf_size_mb": round(TFIDF_JOBLIB.stat().st_size / 1e6, 2),
        "schemes_pkl_size_mb": round(SCHEMES_PKL.stat().st_size / 1e6, 2),
        "retrieval_hit_at_5": round(retrieval_hit5, 4),
        "retrieval_avg_latency_ms": round(avg_lat_ms, 2),
        "classifier_target": f"eligible_restricted_count > {median_cnt} (median, rule-derived synthetic profiles)",
        "accuracy": round(float(accuracy_score(y_test, y_pred)), 4),
        "precision": round(float(precision_score(y_test, y_pred, zero_division=0)), 4),
        "recall": round(float(recall_score(y_test, y_pred, zero_division=0)), 4),
        "f1": round(float(f1_score(y_test, y_pred, zero_division=0)), 4),
        "train_samples": len(X_train),
        "test_samples": len(X_test),
        "elapsed_sec": round(time.perf_counter() - t0, 2),
    }

    joblib.dump(model, CLF_JOBLIB)
    METRICS_JSON.write_text(json.dumps(metrics, indent=2), encoding="utf-8")
    print("METRICS:", json.dumps(metrics, indent=2))


if __name__ == "__main__":
    main()
