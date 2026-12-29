# Threat Model — SchemeGuide

> **Assessment date:** 2026-12-29  
> **Scope:** Full current repository (`src/`, `main.py`, `rules/`, `server/src/`, `server/drizzle/`, `vercel.json`, `render.yaml`)  
> **Architecture class:** Multi-service web platform — React 19 / Vite 8 SPA + FastAPI / TF-IDF / deterministic rules engine (600 myScheme records) + Express / TypeScript / PostgreSQL payment & core backend (Razorpay + YouPI + Supabase Auth)

---

## 1. Assets

| Asset ID | Asset | Location / Evidence | Sensitivity |
|---|---|---|---|
| A-1 | User identity & bearer tokens | `src/lib/supabase.ts` (`localStorage`: `schemeguide_token`, `schemeguide_session`), `server/src/middleware/auth.ts` | **Critical** |
| A-2 | Payment records, quotes, UTRs & receipts | `server/src/payments/payment.service.ts`, `payments` / `service_quotes` / `customer_applications` tables | **Critical** |
| A-3 | Gateway & webhook signing secrets | `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `YOUPI_MERCHANT_KEY`, `YOUPI_WEBHOOK_SECRET`, `SUPABASE_JWT_SECRET` | **Critical** |
| A-4 | Database credentials & connections | `server/src/db.ts` (`DATABASE_URL`) | **Critical** |
| A-5 | Applicant profile & financial facts | `src/lib/api.ts`, `main.py` (`UserProfile`), `server/drizzle/schema.ts` (`applicants`, `facts`, `documents`) | **High** |
| A-6 | Scheme rules & myScheme guide corpus | `rules/schemes.json` (600), `rules/schemes_extracted.json` (600), `schemes.pkl`, `tfidf.joblib` | **Medium** (integrity matters; data itself is public) |
| A-7 | Webhook idempotency state | `webhookEventsStore` (`Set<string>`) in `server/src/payments/payment.service.ts` | **High** |
| A-8 | Source code & deployment config | `vercel.json`, `render.yaml`, `vite.config.ts` | **Medium** |

---

## 2. Trust Boundaries

1. **Browser → Same-Origin Proxy (`/ai/*`, `/core/*`)**: Vite dev proxy (`vite.config.ts`) and Vercel rewrites (`vercel.json`) forward browser traffic to FastAPI and Express. All browser input is untrusted.
2. **Client → Supabase Auth**: OAuth / email-password session issuance and token refresh.
3. **Express → Supabase Auth / HS256 JWT verifier**: `server/src/middleware/auth.ts` validates bearer tokens before payment mutations.
4. **Express → PostgreSQL**: `server/src/db.ts` pool connects to PostgreSQL (falls back to in-memory `Map`/`Set` in `payment.service.ts` when DB errors occur).
5. **Payment Gateways (Razorpay / YouPI) → Express Webhook**: `POST /api/v1/payments/webhook` receives raw JSON body + HMAC signature header.
6. **Express → YouPI API**: Outbound server-to-server HTTP requests in `server/src/payments/youpi.ts`.
7. **FastAPI → Local Serialized Artifacts**: `main.py` loads `tfidf.joblib`, `schemes.pkl`, `rules/schemes.json`, and `rules/schemes_extracted.json` from local disk at startup.

---

## 3. Actors

| Actor | Description | Trust Level |
|---|---|---|
| Indian Citizen / Applicant | Discovers schemes, checks eligibility, views guides, pays optional service fee | Untrusted input |
| Unauthenticated Internet Client | Hits public endpoints (`/health`, `/ai/*`, `/core/*`) | Untrusted |
| Authenticated Customer | Holds a Supabase JWT / session token | Partially trusted (own resources only) |
| Payment Gateway (Razorpay / YouPI) | Sends signed webhook notifications | Trusted only after HMAC signature verification |
| Hosting Platforms (Vercel / Render) | Serve frontend, reverse-proxy APIs, host backends | Trusted infrastructure |
| Local/Supply-Chain Attacker | Compromises npm/PyPI package or local serialized model artifact | Untrusted |

---

## 4. Entry Points

- **Frontend SPA:** `/`, `/dashboard`, `/assessment/*`, `/reviews`, `/payment/history`, `/settings`, `/demo/*` (`src/App.tsx`).
- **FastAPI AI Backend (`/ai/*`):** `GET /health`, `POST /api/v1/search`, `POST /api/v1/eligibility`, `GET /api/v1/schemes`, `GET /api/v1/schemes/stats`, `GET /api/v1/schemes/{scheme_id}/guide` (`main.py`).
- **Express Core & Payment Backend (`/core/*`):** `GET /health`, `GET /api/v1/cases`, `GET /api/v1/cases/:caseId`, `GET /api/v1/evaluations/:schemeId`, `GET /api/v1/reviews`, `POST /api/v1/jobs`, `POST /api/v1/jobs/:jobId/tick`, `GET /api/v1/currency/:amount`, `POST /api/v1/applications`, `GET /api/v1/applications/:id/quote`, `POST /api/v1/quotes/:id/approve`, `POST /api/v1/payments/create-order`, `POST /api/v1/payments/verify`, `GET /api/v1/payments/history`, `POST /api/v1/payments/webhook` (`server/src/index.ts`, `payment.routes.ts`).

---

## 5. Threats & Findings

### T-1 — Silent Auth Downgrade to Demo Session on Real Supabase OAuth Errors
- **Classification:** Confirmed vulnerability
- **Severity →** HIGH
- **Evidence →** `src/lib/supabase.ts` (`signInWithGoogle`, lines 61–73) catches OAuth errors and exceptions and calls `setDemoGoogleSession()` even when `isSupabaseConfigured` is `true`, writing `demo-google-token` into `localStorage`.
- **Risk →** Users believe they signed in with Google when OAuth actually failed; backend in production rejects `demo-google-token` with `401`, while offline fallback in `src/lib/paymentApi.ts` masks failures with mock data.
- **Affected location →** `src/lib/supabase.ts`, `src/lib/paymentApi.ts`
- **Why it matters →** Breaks authentication integrity and confuses real vs. simulated sessions.
- **Recommended fix →** Return `{ error }` on real Supabase failures instead of calling `setDemoGoogleSession()`. Restrict demo sessions strictly to explicit dev mode.

### T-2 — Disabled TLS Certificate Verification for Production PostgreSQL
- **Classification:** Confirmed vulnerability
- **Severity →** HIGH
- **Evidence →** `server/src/db.ts` (lines 12–15): `ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : undefined`.
- **Risk →** Allows man-in-the-middle interception of database credentials, applicant data, and payment records between Express and PostgreSQL.
- **Affected location →** `server/src/db.ts`
- **Why it matters →** Violates transport security for financial/PII storage.
- **Recommended fix →** Use `rejectUnauthorized: true` with the provider's CA bundle (`sslmode=verify-full`) in production.

### T-3 — Ephemeral In-Memory Payment & Webhook State Fallback
- **Classification:** Security weakness
- **Severity →** HIGH
- **Evidence →** `server/src/payments/payment.service.ts` uses `applicationsStore`, `quotesStore`, `paymentsStore` (`Map`), and `webhookEventsStore` (`Set`) and swallows DB write errors with `console.warn`.
- **Risk →** On Render free-tier restarts or multi-instance scaling, payment records and webhook idempotency keys vanish, enabling lost receipts or duplicate webhook processing.
- **Affected location →** `server/src/payments/payment.service.ts`
- **Why it matters →** Financial audit trails must be durable and ACID-backed.
- **Recommended fix →** In production, fail closed (`503`) if PostgreSQL writes fail; persist webhook event IDs in a unique-indexed DB table.

### T-4 — Unauthenticated Express Core Endpoints
- **Classification:** Missing control
- **Severity →** HIGH
- **Evidence →** `server/src/index.ts` mounts `/api/v1/cases`, `/api/v1/cases/:caseId`, `/api/v1/evaluations/:schemeId`, `/api/v1/reviews`, `/api/v1/jobs`, `/api/v1/jobs/:jobId/tick` without `requireAuth`; `server/src/api.ts` returns shared in-memory demo data (`demoCase`, `reviewCases`).
- **Risk →** Once backed by real user data, any unauthenticated caller could enumerate or mutate another user's cases and jobs.
- **Affected location →** `server/src/index.ts`, `server/src/api.ts`
- **Why it matters →** Multi-user isolation requires authenticated ownership checks on every non-public resource.
- **Recommended fix →** Attach `requireAuth` and filter all queries by `req.user.id` when moving off mock data.

### T-5 — Token Storage in Browser `localStorage` (XSS Exposure)
- **Classification:** Security weakness
- **Severity →** MEDIUM
- **Evidence →** `src/lib/supabase.ts` and `src/lib/context/AuthContext.tsx` persist `access_token` (`schemeguide_token`) and full session (`schemeguide_session`) in `localStorage`.
- **Risk →** Any XSS vulnerability or malicious browser extension can read bearer tokens and impersonate the user.
- **Affected location →** `src/lib/supabase.ts`, `src/lib/context/AuthContext.tsx`, `src/lib/paymentApi.ts`
- **Why it matters →** Bearer tokens in `localStorage` lack `HttpOnly` protection.
- **Recommended fix →** Add a strict Content Security Policy; consider BFF `HttpOnly; Secure; SameSite=Lax` cookies for production sessions, and avoid copying tokens into a second `localStorage` key.

### T-6 — Missing Rate Limiting & Request Throttling
- **Classification:** Missing control
- **Severity →** MEDIUM
- **Evidence →** Neither `main.py` nor `server/src/index.ts` configures rate limiting on `/api/v1/search`, `/api/v1/eligibility`, `/api/v1/payments/*`, or `/api/v1/applications`.
- **Risk →** Automated flooding can exhaust Render free-tier 512 MB RAM/CPU (especially TF-IDF matrix scoring and 600-scheme eligibility evaluation) or abuse quote/order creation.
- **Affected location →** `main.py`, `server/src/index.ts`
- **Why it matters →** Availability and payment-gateway quota protection.
- **Recommended fix →** Add per-IP and per-user rate limiting at the edge (Cloudflare/Vercel) and in Express/FastAPI middleware.

### T-7 — Insecure Deserialization Surface (`pickle` / `joblib`)
- **Classification:** Potential risk requiring verification
- **Severity →** MEDIUM
- **Evidence →** `main.py` (lines 38–40), `ask.py`, `build_tfidf.py`, `clean_data.py`, `main_agent.py` call `joblib.load()` / `pickle.load()`.
- **Risk →** Arbitrary code execution if `tfidf.joblib` or `schemes.pkl` is ever replaced with an untrusted file.
- **Affected location →** `main.py`, `ask.py`, `build_tfidf.py`, `clean_data.py`, `main_agent.py`
- **Why it matters →** Pickle deserialization is unsafe on untrusted bytes.
- **Recommended fix →** Verify artifact integrity (SHA-256 checksum at load time) or replace `schemes.pkl` with JSON.

### T-8 — Missing Amount Reconciliation on Webhook Capture
- **Classification:** Security weakness
- **Severity →** MEDIUM
- **Evidence →** `server/src/payments/payment.service.ts` (`processWebhook`) transitions payment status to `CAPTURED` on `payment.captured` / `order.paid` without asserting that the webhook's `amount` equals `payment.amountPaise` and `currency === 'INR'`.
- **Risk →** A partial/mismatched payment event could mark a full service fee paid.
- **Affected location →** `server/src/payments/payment.service.ts`
- **Why it matters →** Core financial integrity invariant.
- **Recommended fix →** Verify `webhookAmount === payment.amountPaise && webhookCurrency === payment.currency` before transitioning to `CAPTURED`.

### T-9 — Heuristic Eligibility Extraction Accuracy Risk
- **Classification:** Potential risk requiring verification
- **Severity →** MEDIUM
- **Evidence →** `scripts/build_all_schemes.py` extracted 580 additional scheme rules using conservative regexes from myScheme PDFs (`rules/schemes.json`: 484 state, 74 income, 72 age, 55 category, 44 gender).
- **Risk →** Citizens could see incomplete or slightly inaccurate `eligible` / `not_eligible` outcomes for schemes whose complex PDF rules were not parsed into structured criteria.
- **Affected location →** `scripts/build_all_schemes.py`, `rules/schemes.json`
- **Why it matters →** Financial policy misinformation carries real citizen harm if unverified.
- **Recommended fix →** Clearly display verification dates/status and audit high-traffic scheme rules manually against official portals.

---

## 6. Existing Mitigations (Verified in Code)

- Cryptographic HS256 JWT verification (`SUPABASE_JWT_SECRET`) + Supabase Auth `/auth/v1/user` verification with timing-safe comparison (`server/src/middleware/auth.ts`).
- Raw body parsing registered before `express.json()` for `/api/v1/payments/webhook` (`server/src/index.ts`).
- Timing-safe HMAC-SHA256 verification on payment and webhook signatures (`payment.service.ts`, `youpi.ts`), with mock signatures and auto-UTR capture gated off in production.
- Deterministic `sha256:` fallback webhook event ID for idempotency (`payment.service.ts`).
- Integer-paise monetary arithmetic (`subtotalPaise`, `taxPaise`, `totalPaise`) with server-side calculation (`payment.service.ts`).
- Security response headers (`Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`) on both FastAPI and Express.
- Strict CORS origin allowlists (`ALLOWED_ORIGINS` / `FRONTEND_URL`).
- Pydantic input validation (`min_length=3, max_length=1000` on search; age/income/string bounds on `UserProfile`).
- Zero `dangerouslySetInnerHTML`, `innerHTML`, `eval()`, or `exec()` found in application source.
- Zero `.env`, `.pem`, or `.key` files tracked in Git history.
