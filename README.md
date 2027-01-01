# SchemeGuide — AI Financial Policy Discovery, Eligibility & Application Assistant

SchemeGuide is a CivicTech web platform helping Indian citizens across all **36 States and Union Territories** discover Central and State government welfare schemes, inspect deterministic eligibility checks, verify required documents, and navigate official government portals.

> **Disclaimer:** SchemeGuide is an independent discovery and assistance platform — **not a government authority**. All eligibility checks are indicative; official rules, deadlines, and final approvals are determined solely by the respective government department via official portals such as [myscheme.gov.in](https://www.myscheme.gov.in/).

---

## Live Deployments

- **Frontend (Vercel):** https://schemeguide-in.vercel.app
- **Frontend (Cloudflare Pages):** https://schemeguide.pages.dev
- **Authoritative Backend (Supabase Edge Function):** `https://lljfbdodedqjpnyqdxic.supabase.co/functions/v1/schemeguide-api`
- **Local ML / Rules Backend:** FastAPI (`main.py`, `retrieval.py`, `rules/engine.py`)

---

## Architecture Overview

- **Frontend:** React 19 + TypeScript + Vite 8 + Tailwind CSS v4 with route-level code splitting and static all-India LGD location shards (`public/lgd/`).
- **Production Backend & Database:** Supabase PostgreSQL (`public.schemes`, `public.required_documents`, `public.scheme_documents`, `public.government_portals`, `public.scheme_updates`, `public.states`/`districts`/`subdistricts`/`villages`, `user_locations`, RLS-protected user tables) + Deno Edge Function (`supabase/functions/schemeguide-api/`) running PostgreSQL full-text search (`search_schemes_fts` RPC) and deterministic eligibility evaluation.
- **Local Retrieval & Rules Engine:** Python FastAPI + BM25 (`bm25.joblib`, 1.71 MB) / TF-IDF (`tfidf.joblib`, 5.09 MB) / Hybrid RRF + deterministic `rules/engine.py`. Legacy synthetic classifier (`clf.joblib`) is **disabled** in production.
- **Payments:** Razorpay Standard Checkout (service fee for application assistance only — not a government fee, subscription, or P2P transfer) implemented in `supabase/functions/schemeguide-api/payments.ts` and `server/`.
- **API Setu / myScheme Connector (Disabled Pending Approval):** Server-side Python module `integrations/apisetu_myscheme.py` + CLI wrapper `scripts/apisetu_myscheme_connector.py` prepared against the official public OpenAPI 3.0 spec.

---

## Integration & Readiness Status Matrix

| Capability | Status | Details |
| --- | --- | --- |
| React 19 frontend on Vercel & Cloudflare Pages | **Implemented** | Security headers (`nosniff`, `DENY`, `strict-origin-when-cross-origin`) verified live on both hosts |
| All-India LGD location hierarchy (`public/lgd/`) | **Implemented** | 36 States/UTs, 790 districts, 7,112 sub-districts, 677,843 villages across 787 static JSON shards; numeric LGD codes hidden in UI |
| Deterministic eligibility engine (honest `POTENTIALLY_ELIGIBLE`) | **Implemented** | Parity across `rules/engine.py`, `schemeguide-api` v7, and `src/lib/locationApi.ts`; never claims `ELIGIBLE` when criteria are empty, unsupported, or descriptive |
| Real-time scheme change log (`public.scheme_updates`) | **Implemented** | Trigger `trg_schemes_log_change` logs `added`/`updated` rows into Supabase Realtime publication |
| API Setu / myScheme connector, auth adapter, rate limiter, retries, incremental sync, versioning & tests | **Implemented** | Server-side only (`integrations/apisetu_myscheme.py`); ships disabled (`MYSCHEME_API_ENABLED=false`) |
| Full Supabase text & `required_documents` backfill | **Operational after credentials** | `scripts/seed_supabase_schemes.py` requires your real `SUPABASE_SERVICE_ROLE_KEY`; live DB currently has 4,699 scheme rows, 4 with descriptive `eligibility_conditions`/`application_steps_text`, 0 `required_documents`, 22 curated `scheme_documents` |
| Razorpay Standard Checkout live transactions & webhooks | **Operational after credentials** | Code & tests verified; live checkout requires `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` in Edge Function secrets |
| Google OAuth sign-in on deployed origins | **Operational after credentials** | Deployed origins must be added to Google Cloud Console OAuth settings |
| API Setu live myScheme metadata sync | **Pending external approval** | Requires **Offline Consumer** registration & publisher approval at `https://consume.apisetu.gov.in/consumer/myscheme`; see [`docs/api-setu-application-dossier.md`](docs/api-setu-application-dossier.md) |
| Scheduled automated ingestion cron (GitHub Actions / Edge Cron) | **Planned** | Will be enabled only after API Setu credentials, rate limits, and caching terms are confirmed |
| Expanded official scheme-detail endpoints (v3/v4) | **Planned** | Subject to API Setu publisher availability and approval |
| Real citizen click/relevance evaluation for IR ranking | **Planned** | Current 20-query BM25 benchmark uses keyword-derived labels, not real user logs |

---

## API Setu / myScheme Source Integration

- **Consumer Category:** **Offline Consumer** (server-to-server Service API for non-PII scheme metadata; no end-user DigiLocker/MeriPehchaan session required).
- **Verified Target Endpoint (OpenAPI 3.0):**
  - Spec: `https://cf-media.api-setu.in/specfiles/1706681664_myscheme-QuestionnaireEligibility-v1.yaml`
  - Request: `GET https://apisetu.gov.in/dic/myscheme/srv/v1/rules/eligibility/form/schemes/list`
  - Optional Query: `filters` (URI-encoded JSON, e.g. `{"slug":{"$in":["igndps"]}}`)
  - Auth Headers: `X-APISETU-CLIENTID`, `X-APISETU-APIKEY`
- **Connector Architecture (`integrations/apisetu_myscheme.py`):**
  - **Config validation:** HTTPS enforced, default `enabled=False`, rejects invalid timeouts/retries/page sizes/rates.
  - **Auth adapter:** Supports primary + rotation key (`MYSCHEME_API_KEY_NEXT`); redacts `X-APISETU-*` headers in logs.
  - **Rate limiting & retries:** Monotonic spacing limiter (`MYSCHEME_RATE_LIMIT_RPS`), exponential backoff on `429`/`5xx`/timeouts honoring `Retry-After`; never retries `400`/`401`/`403`.
  - **Validation & pagination:** Chunks slug lists by `MYSCHEME_PAGE_SIZE`; validates both list-of-objects and dict response shapes; deduplicates repeated slugs.
  - **Scheme versioning & provenance:** Deterministic SHA-256 `content_hash` per normalized record, integer `version` increments on real change, `previous_hash`, `source`, `api_version`, `endpoint`, `fetched_at`, and `is_test_fixture` flag.
  - **Retrieval-index hook:** Calls optional `on_index_update(changed_records)` only when records are actually added or updated.
  - **Graceful fallback:** On disabled state, auth error, `403` pending subscription, or upstream failure, preserves previous state and returns `used_fallback: true`.
- **Source Registry & Verification Workflow:**
  - Verified live scheme rows live in `public.schemes` with `official_source`, `application_url`, and `last_verified`; curated portals in `public.government_portals` (e.g., `mahadbt-2`, last verified `2027-01-01`).
  - Changes written to `public.schemes` automatically append audit entries to `public.scheme_updates`.
  - Application dossier & pending publisher questions: [`docs/api-setu-application-dossier.md`](docs/api-setu-application-dossier.md).
  - Test fixture (`tests/fixtures/apisetu_myscheme_sample.json`) is **explicitly labeled test data** and never imported into production paths.

```powershell
# Check config / subscription readiness (safe when disabled)
.venv\Scripts\python scripts\apisetu_myscheme_connector.py --status

# Inspect offline labeled test fixture (no network call)
.venv\Scripts\python scripts\apisetu_myscheme_connector.py --fixture
```

---

## Data Coverage

- **Schemes Catalog:** `smartduketech/indian-government-schemes-2025` (**CC-BY-4.0**, 4,693 rows) merged into `rules/schemes.json` (**4,695 unique schemes**, **4,695 guides**); **4,699** rows indexed in live Supabase `public.schemes`.
- **Geospatial Directory:** LGD snapshot (`2026-12-08`) + Maharashtra Common Village Master — **36** States/UTs, **790** districts, **7,112** sub-districts, **677,843** villages (`public/lgd/manifest.json`).
- **ML / IR Benchmarks:** See [`docs/ML_AND_DATASETS.md`](docs/ML_AND_DATASETS.md). BM25 (`1.71 MB`, `5.39 ms` avg latency) is default in local FastAPI; PostgreSQL `ts_rank_cd` FTS serves production Supabase search.

---

## Local Setup & Testing

```powershell
# Python backend & tests
.venv\Scripts\python -m pytest -q

# Frontend type-check, build, and WCAG contrast audit
npx tsc --noEmit
pnpm build
node scripts/check-contrast.js

# Express payment service tests
cd server
pnpm test
```

---

## Security & Environment Variables

- Never commit `.env`, API keys, service-role keys, or private credentials. Copy placeholders from [`.env.example`](.env.example).
- API Setu credentials (`MYSCHEME_API_ENABLED`, `MYSCHEME_CLIENT_ID`, `MYSCHEME_API_KEY`, `MYSCHEME_API_KEY_NEXT`) are **server-side only** — never prefix them with `VITE_`.
- Rotate any previously exposed payment secrets before live production checkout, and enable **Leaked Password Protection** in Supabase Auth settings.
- Full security assessment snapshots: [`brain/security/`](brain/security/).

---

## Contribution Guidelines

- Use [Conventional Commits](https://www.conventionalcommits.org/) (`feat(scope): ...`, `fix(scope): ...`, `test(scope): ...`, `docs(scope): ...`).
- Keep commits genuinely scoped and independently reviewable; never force-push, backdate commits, or commit secrets/build caches.
- Run `git diff --check`, relevant `pytest` / `vitest` suites, and `npx tsc --noEmit` before pushing to `main`.
