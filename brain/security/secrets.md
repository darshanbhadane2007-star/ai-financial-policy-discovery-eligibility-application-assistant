# Secrets Management Assessment — SchemeGuide

> **Assessment date:** 2026-12-29  
> **Scope:** Full repository (no actual secret values are printed or copied in this document)

---

## 1. Where Secrets Are Expected

| Variable Name | Service / File | Type | Required in Prod |
|---|---|---|---|
| `DATABASE_URL` | `server/src/db.ts` | PostgreSQL connection string (credentials) | **Yes** |
| `SUPABASE_URL` | `server/src/middleware/auth.ts` | Supabase project URL | **Yes** (or `SUPABASE_JWT_SECRET`) |
| `SUPABASE_ANON_KEY` | `server/src/middleware/auth.ts` | Supabase public anon key | **Yes** (if using REST verify) |
| `SUPABASE_JWT_SECRET` | `server/src/middleware/auth.ts` | HS256 JWT signing secret | **Recommended** |
| `RAZORPAY_KEY_ID` | `server/src/payments/razorpay.ts` | Razorpay API key ID | **Yes** (if Razorpay enabled) |
| `RAZORPAY_KEY_SECRET` | `server/src/payments/razorpay.ts` | Razorpay secret key | **Yes** |
| `RAZORPAY_WEBHOOK_SECRET` | `server/src/payments/razorpay.ts` | Razorpay webhook HMAC secret | **Yes** |
| `YOUPI_MERCHANT_ID` | `server/src/payments/youpi.ts` | YouPI merchant UUID | **Yes** (if YouPI enabled) |
| `YOUPI_MERCHANT_KEY` | `server/src/payments/youpi.ts` | YouPI merchant API key | **Yes** (if YouPI enabled) |
| `YOUPI_WEBHOOK_SECRET` | `server/src/payments/youpi.ts` | YouPI webhook HMAC secret | **Yes** (if YouPI enabled) |
| `ALLOWED_ORIGINS` / `FRONTEND_URL` | `main.py`, `server/src/index.ts` | CORS allowlist (non-secret config) | **Yes** |
| `VITE_SUPABASE_URL` | `src/lib/supabase.ts` | Frontend public Supabase URL | **Yes** |
| `VITE_SUPABASE_ANON_KEY` | `src/lib/supabase.ts` | Frontend public Supabase anon key | **Yes** |
| `VITE_AI_URL` / `VITE_API_URL` | `src/lib/api.ts`, `src/lib/paymentApi.ts` | Same-origin API prefixes (`/ai`, `/core`) | Non-secret |

---

## 2. Environment & Configuration Handling

- `.gitignore` properly ignores `.env`, `.env.local`, `.env.*.local`, `.env*` while keeping `!.env.example`.
- Local `.env` and `.env.local` exist on disk for development and are **not tracked** by Git (`git ls-files` confirmed only `.env.example`, `server/.env.example`, and `brain/security/secrets.md`).
- **Git history check:** `git log --all --stat -- "*.env" "*.env.local" "*.pem" "*.key"` returned **zero** tracked commits.

---

## 3. Findings

### S-1 — Hardcoded Fallback Dev Secrets in Razorpay Config
- **Classification:** Confirmed vulnerability / Security weakness
- **Severity →** HIGH
- **Evidence →** `server/src/payments/razorpay.ts` (lines 3–5) defines non-empty literal fallback strings for `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` regardless of `NODE_ENV`.
- **Risk →** If production boots without those env vars set, signature verification silently uses predictable public strings from the Git repository, allowing forged payment/webhook signatures.
- **Affected location →** `server/src/payments/razorpay.ts`
- **Why it matters →** Known default HMAC secrets completely defeat payment verification.
- **Recommended fix →** Fail fast on startup in `NODE_ENV === 'production'` if any required Razorpay secret is missing; default to empty string outside dev/test.

### S-2 — Hardcoded Local Database Credentials Fallback
- **Classification:** Security weakness
- **Severity →** MEDIUM
- **Evidence →** `server/src/db.ts` (lines 7–9) falls back to a literal local PostgreSQL URI with default username/password when `DATABASE_URL` is unset.
- **Risk →** Accidental connection to a default-password database in misconfigured environments.
- **Affected location →** `server/src/db.ts`
- **Why it matters →** Production must fail closed instead of falling back to weak local credentials.
- **Recommended fix →** Require `DATABASE_URL` when `NODE_ENV === 'production'`.

### S-3 — Incomplete `.env.example`
- **Classification:** Missing control
- **Severity →** LOW
- **Evidence →** Root `.env.example` lists only 7 variables and omits `DATABASE_URL`, `SUPABASE_JWT_SECRET`, `RAZORPAY_*`, `YOUPI_*`, `FRONTEND_URL`, `NODE_ENV`, `ALLOW_DEMO_AUTH`, and `ALLOW_PAYMENT_SANDBOX_MOCKS`.
- **Risk →** Operators may miss required security variables during Vercel/Render/Cloudflare setup.
- **Affected location →** `.env.example`
- **Why it matters →** Complete templates prevent insecure misconfiguration at deploy time.
- **Recommended fix →** Document every required env var name (empty values only) across root and `server/.env.example`.

### S-4 — Previous Hardcoded YouPI Secret Remains in Git History
- **Classification:** Potential risk requiring verification
- **Severity →** HIGH
- **Evidence →** Prior commit `50faba2` introduced a hardcoded default value for `YOUPI_MERCHANT_KEY` and `YOUPI_WEBHOOK_SECRET` in `server/src/payments/youpi.ts` (now removed from the production fallback path in the working tree, but still visible in historical commits).
- **Risk →** Anyone with read access to the GitHub repository can retrieve the old default YouPI key/secret from Git history.
- **Affected location →** Git history of `server/src/payments/youpi.ts` (commit `50faba2`)
- **Why it matters →** If that value was ever reused in a live YouPI deployment, webhooks and merchant calls can be forged.
- **Recommended fix →** Rotate `YOUPI_MERCHANT_KEY` and `YOUPI_WEBHOOK_SECRET` immediately before any live deployment and never reuse repository defaults.

---

## 4. Client-Side Exposure Risks

- Only `VITE_*` variables are exposed to the Vite client bundle (`VITE_AI_URL`, `VITE_API_URL`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`). No server-only secrets (`RAZORPAY_KEY_SECRET`, `SUPABASE_JWT_SECRET`, `DATABASE_URL`, `YOUPI_*`) are referenced under `src/`.
- `src/lib/supabase.ts` contains a hardcoded demo Supabase URL and placeholder demo anon key (not a real service secret).

---

## 5. Logging & Error Exposure Risks

- `server/src/payments/payment.routes.ts` returns raw `(err as Error).message` to clients on `400`/`404`/`500` responses.
- `server/src/index.ts` logs `err` to `console.error` in the global error handler and startup DB catch block (`err?.message || err`), which could include connection strings if malformed.
- **Recommendation:** Return generic messages on `500` errors with a correlation/request ID, and sanitize logged DB error objects.

---

## 6. Secret Rotation Requirements

Rotate immediately before production launch:
1. `YOUPI_MERCHANT_KEY` and `YOUPI_WEBHOOK_SECRET` (previously defaulted in Git history).
2. `RAZORPAY_KEY_SECRET` and `RAZORPAY_WEBHOOK_SECRET` (use fresh live keys only in Render/host env vars, never locally committed).
3. `DATABASE_URL` password (use managed PostgreSQL credentials).
4. `SUPABASE_JWT_SECRET` (only if previously exposed; changing invalidates active sessions).
