# SchemeGuide

**Discover government welfare schemes. Understand eligibility. Prepare documents. Apply through official portals.**

SchemeGuide is an independent CivicTech platform for discovering Indian Central and State government schemes. It combines a searchable scheme catalogue, conservative rules-based eligibility assessment, official-source references, location-aware discovery, document preparation tools, and application-assistance workflows.

<p align="center">
  <a href="https://schemeguide-in.vercel.app">Live application</a>
  ·
  <a href="https://github.com/darshanbhadane2007-star/ai-financial-policy-discovery-eligibility-application-assistant">Source repository</a>
  ·
  <a href="https://www.myscheme.gov.in/">Official myScheme portal</a>
</p>

> **Important:** SchemeGuide is not a government website, department, or authorised government representative. Eligibility results are indicative decision support, not an official determination. Scheme rules, required documents, deadlines, application availability, and approvals must be confirmed with the relevant department and its official portal. Any SchemeGuide service fee is for optional application assistance; it is not a government fee and does not buy or guarantee a government benefit.

---

## At a glance

| Area | Implementation |
| --- | --- |
| Primary web application | React 19, TypeScript, Vite 8, Tailwind CSS v4 |
| Primary application data | Supabase PostgreSQL, Auth, Storage, Row Level Security |
| Production API | Supabase Edge Function (Deno) |
| Production catalogue search | PostgreSQL full-text search through the `search_schemes_fts` RPC |
| Local / separately deployable search API | Python 3.12, FastAPI, BM25, TF-IDF and hybrid retrieval |
| Additional service API | Node.js, Express, TypeScript, PostgreSQL and Drizzle |
| Payments | Razorpay Standard Checkout, server-side verification, webhooks and refunds |
| Geographic reference data | Government of India Local Government Directory (LGD) snapshot |
| Hosting configuration | Vercel, Cloudflare Pages and Render service definitions |

**Repository:** [darshanbhadane2007-star/ai-financial-policy-discovery-eligibility-application-assistant](https://github.com/darshanbhadane2007-star/ai-financial-policy-discovery-eligibility-application-assistant)

**Deployment links recorded for the project:**

- Vercel: [schemeguide-in.vercel.app](https://schemeguide-in.vercel.app/)
- Cloudflare Pages: [schemeguide.pages.dev](https://schemeguide.pages.dev/)
- Production Edge Function: `https://lljfbdodedqjpnyqdxic.supabase.co/functions/v1/schemeguide-api`

Deployment availability and configuration can change independently of this repository. Treat the hosting dashboards and health endpoints as the operational source of truth.

---

## Product capabilities

### Scheme discovery and decision support

- Search and browse a catalogue of Central and State government schemes.
- Filter by sector, national or State scope, and location.
- Review scheme descriptions, benefits, eligibility information, source references, and application links.
- Compare schemes and save relevant schemes to a user's workspace.
- Evaluate structured eligibility criteria using deterministic rules rather than a synthetic classifier.
- Surface missing information and unverified descriptive conditions instead of presenting uncertain results as confirmed eligibility.

### Location-aware discovery

The location workflow follows the administrative hierarchy:

**India → State / Union Territory → District → Sub-district → Village**

- Select a State or Union Territory using the India map and searchable location controls.
- Load districts and sub-districts from compact static LGD assets.
- Load village data on demand from district-level JSON shards, with Supabase data as a fallback.
- Preserve administrative terminology such as Taluka, Taluk, Mandal, Tehsil, Circle and Block where available.
- Store a user's selected location in their account when a real Supabase session is configured.

### Application preparation and account workspace

- Multi-step onboarding and citizen profile management.
- Scheme-specific document information and source references.
- Per-scheme document checklists and readiness tracking.
- Private document vault with supported file types, size limits, consent controls and signed access.
- Saved schemes, comparisons, notifications, application records and account settings.
- Government portal and department directory, including the MahaDBT portal experience.

### Application-assistance payments

- Server-computed service quotations.
- Razorpay Standard Checkout order creation.
- Server-side payment signature verification.
- Webhook signature verification and duplicate-event handling.
- Payment history, status, administrative overview and refund workflows.

Payments are for optional SchemeGuide assistance only. They are separate from government application charges, scheme benefits and department decisions.

---

## Architecture

The repository contains multiple application and service layers. They serve different roles and should not be treated as one interchangeable backend.

~~~mermaid
flowchart TB
    C[Citizen / Browser] --> V[React + TypeScript + Vite]
    V --> A[Supabase Auth]
    V --> DB[(Supabase PostgreSQL)]
    V --> ST[(Supabase Storage)]
    V --> EDGE[Supabase Edge Function]

    EDGE --> DB
    EDGE --> FTS[search_schemes_fts RPC]
    EDGE --> PAY[Razorpay integration]
    PAY --> RZ[Razorpay APIs]

    V -. optional /ai local route .-> PY[FastAPI service]
    PY --> BM[BM25 / TF-IDF indexes]
    PY --> RULES[Python eligibility rules]
    PY --> LGD[LGD location snapshot]

    V -. optional /core local route .-> EX[Express service]
    EX --> PG[(PostgreSQL)]
    EX --> RZ
~~~

### 1. Primary web application

The root-level `src/` directory is the main React application used by the root Vite build.

Key responsibilities:

- Route-level page loading and application shell.
- Authentication and onboarding state.
- Discovery, eligibility, comparison and scheme detail screens.
- Location selection and user profile workflows.
- Saved schemes, document vault, notifications and settings.
- Payment and application-assistance interfaces.

The root Vite configuration uses port **8443** by default. The `pnpm dev:all` script overrides the frontend development port to **5173** and starts the local Python and Express services as well.

The separate `frontend/` directory is an additional Figma Make workspace with its own package manifest. It is not the root build entry point.

### 2. Supabase production data plane

The Vercel configuration rewrites both `/ai/*` and `/core/*` to the deployed `schemeguide-api` Edge Function. In the primary deployed configuration, this Edge Function is the API target for those paths.

It provides:

- Health and readiness responses.
- Scheme catalogue listing and aggregate statistics.
- Scheme guide retrieval.
- PostgreSQL full-text search through `search_schemes_fts`.
- Deterministic eligibility evaluation over the catalogue.
- Payment and application-assistance routes through the Edge Function payment module.

The browser also uses Supabase client APIs for catalogue, profile, location, saved-scheme, checklist, vault and workspace operations. PostgreSQL Row Level Security policies are an important part of the data boundary; frontend visibility is not a substitute for database authorization.

### 3. Python FastAPI service

The root-level `main.py`, `retrieval.py` and `rules/engine.py` implement a separately deployable Python service.

It includes:

- Search and scheme-guide endpoints.
- BM25, TF-IDF and hybrid retrieval support.
- Geographic query expansion and State-aware ranking.
- Deterministic eligibility evaluation.
- LGD State, district, sub-district and village endpoints.
- Authenticated user-location update handling.
- Scheme recommendation support.

The Render manifest defines a FastAPI service named `schemeguide-api`. This service is distinct from the Supabase Edge Function used by the Vercel `/ai` and `/core` rewrites. The Vite development proxy routes `/ai` to the local FastAPI process.

### 4. Node.js Express service

The `server/` directory contains a separately deployable Express and TypeScript service with PostgreSQL access, authentication middleware, case and job routes, and a Razorpay payment module.

The Render manifest also defines a Node service named `schemeguide-payments`. The local Vite proxy routes `/core` to this service when running the complete local stack. In the Vercel configuration, `/core` instead targets the Supabase Edge Function. Keep this environment-specific routing distinction in mind when debugging API behaviour.

---

## Data coverage and provenance

### Scheme catalogue

- `rules/schemes.json` contains **4,695** normalized scheme records.
- `rules/schemes_extracted.json` contains **4,695** extracted guide records.
- The documented upstream dataset is `smartduketech/indian-government-schemes-2025`, identified as **CC BY 4.0** in the project's data and ML documentation.
- The repository also contains curated scheme rules, extracted scheme text, official links and source references.

These are repository snapshot counts, not a guarantee that every scheme is currently open, every field is complete, or every URL is still active. A source link and its last verification date should be checked before a citizen applies.

### Geographic catalogue

The committed `public/lgd/manifest.json` identifies the following LGD snapshot:

| Entity | Snapshot count |
| --- | ---: |
| States and Union Territories | 36 |
| Districts | 790 |
| Sub-districts | 7,112 |
| Villages | 677,843 |
| Districts with village shards | 787 |
| Snapshot date | 8 December 2026 |

Sources are recorded in the manifest and generator scripts: the [Local Government Directory](https://lgdirectory.gov.in/) and, for Maharashtra village data, the [Maharashtra Common Village Master](https://mahavillages.mahabhumi.gov.in/).

The static asset generator is `scripts/build_lgd_static_assets.py`. It produces compact district and sub-district files and lazily loaded village shards under `public/lgd/villages/`.

### Search and machine-learning evaluation

The project has measured BM25, TF-IDF and hybrid reciprocal-rank-fusion retrieval. The committed `metrics.json` records a **20-query curated benchmark**. Its labels are keyword-derived; they are not citizen click-through labels or a production user study.

The legacy `clf.joblib` classifier was trained on rule-derived synthetic labels. It is explicitly marked as **not used for production eligibility decisions**. Do not interpret its reported metrics as real-world eligibility accuracy.

Production Edge Function search uses PostgreSQL full-text search. The Python service has its own local retrieval pipeline. Their ranking metrics and runtime characteristics are not directly interchangeable.

For methodology, source details and reproducibility notes, see [ML and datasets](docs/ML_AND_DATASETS.md).

---

## Eligibility: safety and interpretation

Eligibility is not a machine-learning prediction in this project. The primary decision logic is deterministic and implemented in:

- `rules/engine.py` for the Python service.
- `supabase/functions/schemeguide-api/index.ts` for the Edge Function.

The evaluator checks structured criteria supported by the profile and scheme record. It must avoid a positive determination when the conditions are absent, unsupported, incomplete or only descriptive.

A result that indicates uncertainty means the available data is insufficient to establish eligibility. It does not mean that a department has rejected the applicant. Users must review the official scheme guidelines and confirm the latest conditions with the responsible department.

---

## API overview

The production Edge Function is exposed at:

~~~text
https://lljfbdodedqjpnyqdxic.supabase.co/functions/v1/schemeguide-api
~~~

The same paths are exposed through the configured Vercel `/ai` and `/core` rewrites.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/health` | Health and catalogue availability |
| GET | `/ready` | Readiness response |
| GET | `/api/v1/schemes/stats` | Catalogue statistics |
| GET | `/api/v1/schemes` | Paginated scheme listing |
| GET | `/api/v1/schemes/{scheme_id}/guide` | Scheme guide and document information |
| POST | `/api/v1/search` | PostgreSQL full-text scheme search |
| POST | `/api/v1/eligibility` | Deterministic catalogue eligibility assessment |
| GET | `/payments/services` | Public service catalogue |
| POST | `/api/v1/applications` | Create an application-assistance record |
| GET | `/api/v1/applications/{id}/quote` | Retrieve a service quotation |
| POST | `/api/v1/quotes/{id}/approve` | Approve a quotation |
| POST | `/payments/razorpay/create-order` | Create a Razorpay order |
| POST | `/payments/razorpay/verify` | Verify a payment signature |
| POST | `/payments/razorpay/webhook` | Process Razorpay webhook events |
| GET | `/payments/history` | Retrieve payment history |
| POST | `/payments/{paymentId}/refund` | Admin refund workflow |

The Python service additionally exposes location and recommendation endpoints under `/api/v1/locations/*` and `/api/v1/schemes/recommendations`. Its health endpoint is available at `/health`.

For implementation details, refer to the route handlers rather than assuming that every local service exposes the same API surface.

---

## Local development

### Prerequisites

- Node.js **22**
- pnpm **10.34.3** (the repository tool configuration specifies this version)
- Python **3.12**
- Git and Git LFS
- Supabase project credentials for real account-backed application workflows
- PostgreSQL and Razorpay test credentials when exercising the corresponding service integrations

### 1. Clone and install

~~~bash
git clone https://github.com/darshanbhadane2007-star/ai-financial-policy-discovery-eligibility-application-assistant.git
cd ai-financial-policy-discovery-eligibility-application-assistant

corepack enable
pnpm install

git lfs install
git lfs pull
~~~

Git LFS is important: model and serialized retrieval artifacts are stored using Git LFS rules. A checkout containing only LFS pointer text will not be sufficient to load those artifacts.

### 2. Create the Python environment

**Windows PowerShell**

~~~powershell
py -3.12 -m venv .venv
.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements.txt
pip install -r requirements-dev.txt
~~~

**macOS / Linux**

~~~bash
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
pip install -r requirements.txt
pip install -r requirements-dev.txt
~~~

### 3. Configure environment variables

Start from `.env.example` and configure only the credentials required for the services being run.

For the Vite frontend, Vite reads public `VITE_*` variables from its environment files, such as `.env.local`. For the Express service, place its server-only environment in the service's runtime environment (or its local `server/.env` file when using dotenv). Python's `main.py` reads backend variables from the process environment; export them in the shell or your process manager.

Important variable groups:

| Variables | Used by |
| --- | --- |
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | Browser Supabase client |
| `VITE_GOOGLE_CLIENT_ID` | Google sign-in UI |
| `VITE_AI_URL`, `VITE_API_URL`, `VITE_PAYMENT_API_URL` | Frontend API base paths |
| `SUPABASE_URL`, `SUPABASE_ANON_KEY` | Server-side Supabase access |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only administrative operations where required |
| `DATABASE_URL` | Express/PostgreSQL service |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | Server-side Razorpay integration |
| `MYSCHEME_API_ENABLED`, `MYSCHEME_CLIENT_ID`, `MYSCHEME_API_KEY` | Optional API Setu connector |

Never place a service-role key, Razorpay secret, webhook secret or API Setu key in a `VITE_*` variable. Never commit a populated environment file.

### 4. Start the local stack

To start the root Vite frontend, FastAPI service and Express service together:

~~~bash
pnpm dev:all
~~~

The script starts:

| Service | Local address |
| --- | --- |
| Vite frontend | `http://localhost:5173` |
| FastAPI | `http://localhost:8000` |
| Express | `http://localhost:8080` |

The Vite development proxy sends `/ai` to FastAPI and `/core` to Express. Running `pnpm dev` alone starts only Vite; it does not start either backend.

The FastAPI process loads the committed model and scheme artifacts during application startup. Check that Git LFS files were downloaded and that the required Python packages are installed if the service fails during startup.

---

## Testing and quality checks

Run the checks relevant to the files you change.

~~~bash
# Python API, eligibility, location and connector tests
python -m pytest -q

# Root frontend production build
pnpm build

# Contrast audit
pnpm test:contrast

# Express payment and service tests
cd server
pnpm install
pnpm test
~~~

The root package also defines `pnpm test:e2e` and `pnpm test:all`. End-to-end checks require the browser tooling and application services to be available as expected by the Playwright configuration.

For a contribution, run `git diff --check`, the relevant test suites and a production build before committing.

---

## Deployment

### Vercel

The root `vercel.json` configures the Vite build, security headers and API rewrites. It routes `/ai/*` and `/core/*` to the Supabase Edge Function and serves the application shell for client-side routes.

### Cloudflare Pages

The repository includes Cloudflare-related build configuration. Confirm the build command, output directory, environment variables and deployment status in the Cloudflare Pages project before relying on a deployment URL.

### Render

The root `render.yaml` defines two services:

1. `schemeguide-api`: Python FastAPI.
2. `schemeguide-payments`: Node.js service rooted at `server/`.

These are separate from the Supabase Edge Function route used by the Vercel rewrites. Configure service-specific secrets in the hosting provider's environment settings rather than committing credentials.

---

## API Setu / myScheme connector status

The repository includes a server-side connector at:

- Implementation: `integrations/apisetu_myscheme.py`
- CLI: `scripts/apisetu_myscheme_connector.py`
- Test fixture: `tests/fixtures/apisetu_myscheme_sample.json`
- Application dossier: [docs/api-setu-application-dossier.md](docs/api-setu-application-dossier.md)

It targets the published myScheme Eligibility Questionnaire availability endpoint:

~~~text
GET https://apisetu.gov.in/dic/myscheme/srv/v1/rules/eligibility/form/schemes/list
~~~

The current connector validates and synchronizes **scheme questionnaire availability metadata** (scheme identifiers and supported questionnaire languages). It is not an implementation of every myScheme scheme-detail API and does not by itself populate the production Supabase scheme catalogue.

The connector is **disabled by default** with `MYSCHEME_API_ENABLED=false`. Live use requires valid credentials and publisher approval. The dossier explicitly records that approval and applicant eligibility have not been granted or assumed.

Safe local diagnostics:

~~~powershell
.venv\Scripts\python scripts\apisetu_myscheme_connector.py --status
.venv\Scripts\python scripts\apisetu_myscheme_connector.py --fixture
~~~

The fixture command is test data only; it is not live government data.

---

## Security and data handling

- Keep all service credentials in server-side environment variables or the hosting provider's secret store.
- Use the Supabase anon/publishable key only for browser operations protected by correctly configured RLS.
- Never expose the Supabase service-role key to the browser.
- Keep private user records and uploaded documents behind owner-scoped policies.
- Validate payment signatures on the server and verify webhook signatures before processing events.
- Do not treat client-side route visibility as authorization.
- Do not commit `.env`, `.env.local`, private keys, tokens, user uploads or local data exports.
- Review `brain/security/` and the Supabase migrations before changing access policies, storage rules or account-deletion behaviour.

Security headers are configured in the Vercel and Express service configuration. Their presence in source does not replace production verification of the deployed response headers, Supabase policies, storage permissions or third-party provider settings.

---

## Repository layout

~~~text
.
├── src/                         # Primary React application
├── public/lgd/                  # Compact LGD data and village shards
├── rules/
│   ├── engine.py                # Deterministic Python eligibility rules
│   ├── schemes.json             # Normalized scheme rules
│   └── schemes_extracted.json   # Extracted scheme-guide content
├── integrations/
│   └── apisetu_myscheme.py      # Server-side API Setu connector
├── scripts/                     # Data ingestion, LGD and maintenance tools
├── main.py                      # FastAPI application
├── retrieval.py                 # BM25 / hybrid retrieval utilities
├── supabase/
│   ├── functions/               # Production Edge Function and payments
│   └── migrations/              # PostgreSQL schema and policy migrations
├── server/                      # Express / TypeScript service
├── tests/                       # Python tests and fixtures
├── e2e/                         # Playwright end-to-end tests
├── frontend/                    # Separate Figma Make workspace
├── docs/                        # Dataset, integration and technical dossiers
├── brain/security/              # Security review documents
├── render.yaml                  # Render service definitions
├── vercel.json                  # Vercel build, headers and rewrites
└── README.md
~~~

---

## Project documentation

| Document | Contents |
| --- | --- |
| [ML and datasets](docs/ML_AND_DATASETS.md) | Dataset provenance, retrieval benchmarks and eligibility policy |
| [API Setu application dossier](docs/api-setu-application-dossier.md) | API specification findings, onboarding questions and connector governance |
| [Testing guide](TESTING.md) | Existing project test notes |
| [Design guide](DESIGN.md) | UI and visual-system guidance |
| [Security review](brain/security/) | Threat model, attack surface, secrets and security checklist |
| [Razorpay setup](RAZORPAY_SETUP.md) | Payment environment and integration setup |
| [Razorpay testing](RAZORPAY_TESTING.md) | Payment testing notes |
| [Razorpay deployment](RAZORPAY_DEPLOYMENT.md) | Payment deployment guidance |

---

## Contributing

Contributions should improve correctness, security, accessibility, maintainability or user outcomes.

1. Inspect the relevant implementation, callers, migrations, tests and deployment configuration before changing behaviour.
2. Keep each change focused and independently reviewable.
3. Add or update tests for non-trivial logic, security boundaries, parsing, data transformations and payment flows.
4. Preserve the distinction between official source facts, extracted content, synthetic evaluation data and unverified assumptions.
5. Use descriptive [Conventional Commit](https://www.conventionalcommits.org/) messages, for example:
   - `feat(discovery): add sector-aware catalogue filters`
   - `fix(eligibility): keep unsupported criteria unverified`
   - `test(locations): cover district-to-village fallback`
   - `docs(api): clarify production Edge Function routing`
6. Never commit secrets, credentials, user information, generated caches or unrelated formatting churn.
7. Do not force-push, backdate commits or create commits without a real, reviewable change.

### Licensing

The repository contains a dataset whose upstream licence is documented as CC BY 4.0. That dataset licence should not be interpreted as the licence for every source file in this repository. No root-level project `LICENSE` file was present in the audited repository snapshot. Confirm and add the intended project code licence before granting blanket reuse permissions.

---

**Maintainer:** [darshanbhadane2007-star](https://github.com/darshanbhadane2007-star)  
**Project:** SchemeGuide — AI Financial Policy Discovery, Eligibility & Application Assistant
