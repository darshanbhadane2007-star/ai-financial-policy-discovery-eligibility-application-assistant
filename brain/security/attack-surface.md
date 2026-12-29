# Attack Surface Analysis — SchemeGuide

> **Assessment date:** 2026-12-29  
> **Scope:** Frontend (`src/`), FastAPI (`main.py`), Express (`server/src/`), Database (`server/drizzle/schema.ts`), Deployment (`vercel.json`, `render.yaml`, `vite.config.ts`)

---

## 1. Public Endpoints

### FastAPI AI & Scheme Discovery Service (`main.py`, proxied at `/ai/*`)

| Endpoint | Method | Auth | Input Validation | Notes |
|---|---|---|---|---|
| `/health` | `GET` | None | None | Returns `{ status, model_loaded, index_size }` |
| `/api/v1/search` | `POST` | None | Pydantic: `profile` (3–1000 chars) | TF-IDF cosine similarity + state boost; returns `scheme_id` |
| `/api/v1/eligibility` | `POST` | None | Pydantic: `UserProfile` (age 0–120, income >= 0, bounded strings) | Evaluates all **600** rules in `rules/schemes.json` |
| `/api/v1/schemes` | `GET` | None | Query bounds: `q <= 200`, `state <= 100`, `limit 1–100`, `offset >= 0` | Paginated catalog across 600 myScheme records |
| `/api/v1/schemes/stats` | `GET` | None | None | Aggregate counts and state list |
| `/api/v1/schemes/{scheme_id}/guide` | `GET` | None | Path lookup in dict | Returns documents, steps, official link (404 if missing) |

### Express Core & Payment Service (`server/src/index.ts`, proxied at `/core/*`)

| Endpoint | Method | Auth | Input Validation | Notes |
|---|---|---|---|---|
| `/health` | `GET` | None | None | Pings PostgreSQL (`SELECT NOW()`); returns `503` if degraded |
| `/api/v1/cases` | `GET` | **None** | None | Serves in-memory `demoCase` |
| `/api/v1/cases/:caseId` | `GET` | **None** | Map lookup | Serves in-memory `demoCase` |
| `/api/v1/evaluations/:schemeId` | `GET` | **None** | Array find | Serves mock evaluation |
| `/api/v1/reviews` | `GET` | **None** | None | Serves mock review queue |
| `/api/v1/jobs` | `POST` | **None** | Minimal (`caseId` optional) | Mutates shared `jobsCache` |
| `/api/v1/jobs/:jobId/tick` | `POST` | **None** | Trusts client-supplied `job` object | Mutates shared `jobsCache` |
| `/api/v1/currency/:amount` | `GET` | **None** | `isNaN` check | Formats INR string |
| `/api/v1/payments/webhook` | `POST` | HMAC (`x-razorpay-signature` / `x-youpi-signature`) | Raw body + JSON parse | Timing-safe signature check + SHA-256 idempotency fallback |

---

## 2. Authenticated Endpoints (`requireAuth`)

| Endpoint | Method | Auth | Ownership Scope |
|---|---|---|---|
| `/api/v1/applications` | `POST` | Bearer JWT / Supabase Auth | `req.user.id` |
| `/api/v1/applications/:id/quote` | `GET` | Bearer JWT / Supabase Auth | Filtered by `userId` |
| `/api/v1/quotes/:id/approve` | `POST` | Bearer JWT / Supabase Auth | Verified `quote.userId === req.user.id` |
| `/api/v1/payments/create-order` | `POST` | Bearer JWT / Supabase Auth | Verified `quote.userId === req.user.id` |
| `/api/v1/payments/verify` | `POST` | Bearer JWT / Supabase Auth | Verified `payment.userId === req.user.id` |
| `/api/v1/payments/history` | `GET` | Bearer JWT / Supabase Auth | Filtered by `userId` |

---

## 3. Client-Side Routes (`src/App.tsx`)

- Public entry: `/` (`SignInCard`).
- App shell routes: `/dashboard`, `/assessment/new`, `/assessment/:id/upload`, `/assessment/:id/processing`, `/assessment/:id/extraction`, `/assessment/:id/schemes`, `/assessment/:id/schemes/:sid`, `/assessment/:id/guidance`, `/reviews`, `/payment/history`, `/settings`.
- Demo showcase routes: `/demo/liquid-navbar`, `/demo/peak-chart`, `/demo/payment-form` (UI showcase only; `modern-payment-form.tsx` simulates capture client-side with `setTimeout` and is not connected to real payment orders).

---

## 4. User Inputs, File Uploads & Storage

- **Text / numeric inputs:** Search profile query, eligibility profile form, guide search, UPI ID / card inputs (in demo component), case ID/scheme ID params.
- **File uploads:** UI exists in `src/pages/Assessment.tsx`, currently simulated/client-side — **no server-side file upload endpoint exists** in `main.py` or `server/src/index.ts`.
- **Browser storage:** `localStorage` holds `schemeguide_token` and `schemeguide_session` (`src/lib/supabase.ts`, `AuthContext.tsx`).

---

## 5. Database & External Integrations

- **PostgreSQL (`server/src/db.ts`, `server/drizzle/schema.ts`):** Pool max 10, SSL `rejectUnauthorized: false` in prod (finding T-2). No Row-Level Security (RLS) policies defined in this repo.
- **Supabase Auth:** OAuth (Google) + email/password client SDK; backend verifies tokens via `SUPABASE_JWT_SECRET` or `/auth/v1/user`.
- **Razorpay:** Node SDK (`razorpayClient`) and webhook HMAC verification.
- **YouPI:** Self-hosted HTTP gateway (`YOUPI_API_URL`, defaults to `http://localhost:6100`), checkout URL, manual UTR endpoint, webhook HMAC verification.
- **External links:** `official_link` extracted from myScheme PDFs opens in new tab (`target="_blank" rel="noreferrer"`).

---

## 6. Deployment & Network Exposure

- **Vercel (`vercel.json`):** Currently contains placeholder destinations (`https://YOUR-AI.onrender.com/:path*`, `https://YOUR-API.onrender.com/:path*`). Rewrites proxy `/ai/*` and `/core/*`.
- **Render (`render.yaml`):** Deploys only FastAPI (`schemeguide-api`, free plan, single worker, `healthCheckPath: /health`). No Render service block is currently defined for the Express payment backend (`server/`).
- **Cloudflare:** No `wrangler.toml` / `wrangler.jsonc` / Pages config currently exists in the repository.

---

## 7. Key Exposure Findings

### AS-1 — Placeholder Proxy Targets in `vercel.json`
- **Classification:** Missing control / Deployment misconfiguration
- **Severity →** HIGH
- **Evidence →** `vercel.json` lines 7–8 point `/ai/*` and `/core/*` to `YOUR-AI.onrender.com` and `YOUR-API.onrender.com`.
- **Risk →** Deployed Vercel frontend cannot reach real backends; all API calls fail.
- **Affected location →** `vercel.json`
- **Why it matters →** Blocks production operation on Vercel/Cloudflare.
- **Recommended fix →** Replace placeholders with the real deployed FastAPI and Express URLs before publishing.

### AS-2 — `POST /api/v1/jobs/:jobId/tick` Trusts Arbitrary Client Job State
- **Classification:** Security weakness
- **Severity →** MEDIUM
- **Evidence →** `server/src/index.ts` accepts `req.body.job` verbatim and stores it in `jobsCache` (`server/src/api.ts`).
- **Risk →** Any caller can inject arbitrary state/keys or exhaust memory in `jobsCache`.
- **Affected location →** `server/src/index.ts`, `server/src/api.ts`
- **Why it matters →** Server-side state machines must look up persisted state by ID, never trust client-supplied state objects.
- **Recommended fix →** Look up the job by `req.params.jobId` on the server (requiring `requireAuth` and ownership check).

### AS-3 — Missing HTTP Timeout on Outbound `fetch` to YouPI Gateway
- **Classification:** Security weakness
- **Severity →** LOW
- **Evidence →** `server/src/payments/youpi.ts` calls `fetch(`${YOUPI_API_URL}/...`)` without an `AbortController` timeout.
- **Risk →** A hung gateway can hold Express request connections open indefinitely.
- **Affected location →** `server/src/payments/youpi.ts`
- **Why it matters →** Protects Express availability during upstream outages.
- **Recommended fix →** Add an `AbortController` timeout (e.g. 8–10 seconds) on outbound gateway requests.

### AS-4 — Demo Payment Form Route Exposed Inside App Shell
- **Classification:** Potential risk requiring verification
- **Severity →** MEDIUM
- **Evidence →** `src/App.tsx` exposes `/demo/payment-form` rendering `src/components/ui/modern-payment-form.tsx`, which collects card/UPI fields and shows `"Payment Successful"` after a `setTimeout` (`pay_${Date.now()}`).
- **Risk →** If left reachable in production, users could enter real card details into a non-functional UI showcase.
- **Affected location →** `src/App.tsx`, `src/pages/PaymentFormDemo.tsx`, `src/components/ui/modern-payment-form.tsx`
- **Why it matters →** Never present simulated payment success or collect card PAN/CVV outside a PCI-compliant gateway SDK.
- **Recommended fix →** Gate `/demo/*` routes to `import.meta.env.DEV` or remove `/demo/payment-form` before production deployment.
