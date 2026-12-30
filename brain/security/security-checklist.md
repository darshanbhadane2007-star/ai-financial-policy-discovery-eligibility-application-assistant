# Security Checklist — SchemeGuide

> **Assessment date:** 2026-12-29  
> **Legend:** ✅ Implemented · ⚠️ Partial · ❌ Missing · 🔍 Needs verification

---

| Area | Control | Status | Severity | Evidence / Location |
|---|---|---|---|---|
| **Authentication** | Server-side JWT / Supabase verification | ✅ | — | `server/src/middleware/auth.ts` (`HS256` timing-safe, prod `exp`, optional `iss`/`aud`, `/auth/v1/user`) |
| **Authentication** | Fail closed on OAuth error (no silent demo login) | ✅ | — | `src/lib/supabase.ts` (`5a3deb4`) |
| **Authorization / RBAC** | Ownership check on quote/payment/history routes | ✅ | — | `server/src/payments/payment.service.ts` filters by `userId` |
| **Authorization / RBAC** | Auth guard on `/cases`, `/evaluations`, `/reviews`, `/jobs` | ⚠️ | MEDIUM | `requireAuthInProd` enforced in `NODE_ENV=production`; dev/test stays open for compatibility |
| **Session / Token** | Avoid `localStorage` bearer token storage | ⚠️ | MEDIUM | `src/lib/supabase.ts`, `AuthContext.tsx` store tokens in `localStorage` (legacy demo & expired JWTs cleared on boot) |
| **Input Validation** | Pydantic bounds on FastAPI endpoints | ✅ | — | `main.py` (`SearchRequest`, `UserProfile`, `Query` limits) |
| **Input Validation** | Bounds & type validation on Express payment routes | ✅ | — | `server/src/payments/payment.routes.ts` (manual validation; Zod optional later) |
| **Injection** | Parameterized SQL queries | ✅ | — | `server/src/payments/payment.service.ts` uses `$1..$n` placeholders |
| **Injection** | Safe model deserialization (no untrusted `pickle`) | 🔍 | MEDIUM | `main.py` loads bundled `tfidf.joblib` / `schemes.pkl` via `BASE_DIR`; add SHA-256 check |
| **XSS / CSRF** | No `dangerouslySetInnerHTML` / `innerHTML` / `eval` | ✅ | — | Repo-wide scan returned 0 matches |
| **XSS / CSRF** | Content Security Policy (CSP) header | ✅ | — | `vercel.json`, `main.py` (`/api/*`), `server/src/index.ts` |
| **API Security** | Security headers (`nosniff`, `DENY`, `Referrer-Policy`, `no-store`, `X-Request-Id`) | ✅ | — | `main.py` & `server/src/index.ts` |
| **API Security** | Production webhook signature + raw body + DB idempotency | ✅ | — | `server/src/index.ts`, `payment.service.ts`, `youpi.ts` |
| **API Security** | Webhook `amount` & `currency` reconciliation + out-of-order guard | ✅ | — | `processWebhook` checks amount/currency before idempotency & never downgrades `CAPTURED` |
| **Rate Limiting** | Rate limiting on payments, webhooks, jobs | ✅ | — | Sliding-window limiter in `server/src/index.ts` |
| **File Uploads** | Server-side upload validation / magic-byte checks | N/A (not yet built) | LOW | Upload flow is currently client-side mock only (`Assessment.tsx`) |
| **Database Security** | TLS certificate verification (`rejectUnauthorized: true`) | ✅ | — | `server/src/db.ts` |
| **Database Security** | No silent in-memory fallback for production payments | ✅ | — | `isProdStrictDb()` rethrows DB failures in `NODE_ENV=production` |
| **Database Security** | Row-Level Security (RLS) & CHECK constraints defined | ✅ | — | `server/migrations/202612290001_integrity_and_rls.sql` (untested on live Postgres) |
| **Secrets** | `.env` git-ignored; zero secrets in current tracked files | ✅ | — | `.gitignore`, `git ls-files` |
| **Secrets** | No hardcoded fallback secret defaults in Razorpay/YouPI/DB | ✅ | — | `server/src/payments/razorpay.ts`, `youpi.ts`, `server/src/db.ts` |
| **Secrets** | Rotate old YouPI key from Git history (`50faba2`) | 🔍 | HIGH | Present in historical commit; must rotate before prod |
| **Secrets** | Complete `.env.example` & `server/.env.example` | ✅ | — | Both list all env var names with no secrets |
| **Encryption** | HTTPS enforced at Vercel/Render edge | 🔍 | MEDIUM | Verify live TLS after Render deployment |
| **CORS** | Explicit origin allowlist (no prod wildcard) | ✅ | — | `main.py` & `server/src/index.ts` (`ALLOWED_ORIGINS` / `FRONTEND_URL`) |
| **Dependency Security** | Automated `npm audit` / `pip-audit` check | 🔍 | MEDIUM | Not configured in CI |
| **Logging / Monitoring** | Generic error messages + request IDs | ✅ | — | `payment.routes.ts` returns sanitized error strings; details logged server-side |
| **Admin Security** | Reconciliation endpoint protected | ✅ | — | `POST /api/v1/payments/reconcile` uses timing-safe `RECONCILE_SECRET` |
| **Deployment / Infra** | Real Render backend URLs in `vercel.json` | ❌ | HIGH | Placeholders `YOUR-AI.onrender.com` / `YOUR-API.onrender.com` |
| **Deployment / Infra** | Express service deployment manifest (`render.yaml`) | ✅ | — | `schemeguide-api` and `schemeguide-payments` declared in `render.yaml` |
| **Deployment / Infra** | Gate `/demo/payment-form` off in production | ✅ | — | `src/App.tsx` gates `/demo/*` to `import.meta.env.DEV` (`7b7ed4e`) |
| **Data Privacy** | Legal disclaimer separating govt benefits & service fees | ✅ | — | `payment.service.ts`, `paymentApi.ts`, `AiDiscoveryAssistant.tsx` |
| **Backup / Recovery** | Automated PostgreSQL backups & restore drill | 🔍 | MEDIUM | Must be configured on managed DB provider |

---

## Priority Remediation Order

1. **Before any production traffic:** Rotate old YouPI secrets from historical commit `50faba2`, deploy both Render services, replace placeholder URLs in `vercel.json`, and configure Google OAuth Authorized JavaScript origins in Google Cloud Console.
2. **Database verification:** Apply migrations `202401010001_init.sql`, `202611070001_payment_system.sql`, and `202612290001_integrity_and_rls.sql` on a staging PostgreSQL/Supabase database, test RLS policies, and run `VALIDATE CONSTRAINT` + `EXPLAIN ANALYZE`.
3. **Hardening follow-ups:** Move `server/src/api.ts` from demo cache to PostgreSQL with per-user ownership, add SHA-256 verification on `tfidf.joblib`/`schemes.pkl`, and add `npm audit` / `pip-audit` in CI.
