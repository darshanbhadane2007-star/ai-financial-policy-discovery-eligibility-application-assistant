# SchemeGuide — ML Pipeline, Datasets & API Setu Reference

## Architecture

```mermaid
flowchart LR
  HF["Hugging Face\nsmartduketech/indian-government-schemes-2025\n(CC-BY-4.0, 4,693 rows)"] --> DB["rules/schemes.json\n4,695 unique schemes"]
  AS["API Setu myScheme v1\n(partner key required)"] -.-> DB
  DB --> BM25["bm25.joblib\n(1.71 MB, 0.55s build)"]
  DB --> TFIDF["tfidf.joblib\n(5.09 MB, 60k features)"]
  BM25 --> API["FastAPI main.py\n/api/v1/search (mode=bm25|tfidf|hybrid)"]
  TFIDF --> API
  DB --> RULES["rules/engine.py\nAuthoritative deterministic rules"]
  RULES --> ELIG["FastAPI main.py\n/api/v1/eligibility"]
```

## REA Inspection — `apisetu.gov.in` & myScheme Collection

- Evidence IDs: `ev_ba8d381eac4f686898e17ccccfcb21efbf5213c58aa22b676b5e4b5d60a53452`, `ev_9235aa5d2336a156f3677c30f5b1083d051384f90cd708c71e6ff76ef36cb52b`
- Official OpenAPI 3.0 spec: `https://cf-media.api-setu.in/specfiles/1706681664_myscheme-QuestionnaireEligibility-v1.yaml`
- Endpoint: `GET https://apisetu.gov.in/dic/myscheme/srv/v1/rules/eligibility/form/schemes/list`
- Required auth headers: `X-APISETU-CLIENTID`, `X-APISETU-APIKEY` (register at `https://consume.apisetu.gov.in/consumer/myscheme`)
- Connector: `scripts/apisetu_myscheme_connector.py` (gracefully exits with setup guidance when credentials are unset)
- Document-type issuer codes observed on portal: `CTCER`, `INCER`, `RVCER`, `RATCR`, `SSCER`, `HSCER`, `DRVLC`
- Note: `directory.apisetu.gov.in/api/list` returned `HTTP 401` to unauthenticated direct script calls (not bypassed).

## Data Quality Audit (`data/reports/data_quality_report.json`)

- Primary dataset: `smartduketech/indian-government-schemes-2025` (**CC-BY-4.0**, 4,693 rows preserved)
- Merged database: **4,695 unique schemes**, **4,695 guides**, **0 duplicates**
- Coverage: `official_link` 4,687 · `department` 4,384 · `category` 4,671 · `states` 4,011 · `min_age` 1,054 · `max_age` 785 · `max_annual_income` 781 · `category` (social group) 714 · `gender` 465 · `occupation` 14
- Average completeness score: **97.65 / 100**

## Retrieval Benchmark (`data/reports/evaluation_report.json`, 20 curated queries)

| Mode | Hit@5 | Precision@5 | MRR@5 | nDCG@5 | Avg Latency | Artifact Size |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `tfidf` (previous baseline) | 1.00 | 0.95 | 0.975 | 0.9522 | 13.31 ms | 5.09 MB |
| **`bm25` (new default)** | **1.00** | **1.00** | **1.00** | **1.00** | **5.07 ms** | **1.71 MB** |
| `hybrid_rrf` (`bm25` + `tfidf`) | 1.00 | 0.99 | 1.00 | 0.9893 | 7.16 ms | 6.80 MB |

> Benchmark caveat: keyword-judged IR evaluation on 20 curated queries, not real citizen click logs.

## Eligibility Policy (Strict Safeguard)

- Authoritative engine: `rules/engine.py` (deterministic rules with `ELIGIBLE`, `NOT_ELIGIBLE`, `NEEDS_MORE_INFORMATION`, `verified_conditions`, `failed_conditions`, and `missing_info`).
- Extended fields supported when declared in scheme criteria: `bpl_required`, `disability_required`, `min_disability_percentage`, `farmer_required`, `max_landholding_acres`, `widow_required`, `minority_required`, `rural_or_urban`.
- `clf.joblib` (legacy `LogisticRegression` trained on `eligible_restricted_count > median` synthetic labels, `79.42%` F1 `0.7957`) is **NOT used in production** and must never be cited as real-world eligibility accuracy.

## Reproduce

```powershell
.venv\Scripts\python scripts\train_and_benchmark.py
.venv\Scripts\python scripts\apisetu_myscheme_connector.py --slugs igndps cegssc
.venv\Scripts\pytest -v
```
