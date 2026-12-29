# Security Checklist — SchemeGuide

> **Assessment date:** 2026-12-29  
> **Legend:** ✅ Implemented · ⚠️ Partial · ❌ Missing · 🔍 Needs verification

---

| Area | Control | Status | Severity | Evidence / Location |
|---|---|---|---|---|
| **Authentication** | Server-side JWT / Supabase verification | ✅ | — | `server/src/middleware/auth.ts` (`HS256` timing-safe + `/auth/v1/user`) |
| **Authentication** | Fail closed on OAuth error (no silent demo login) | ❌ | HIGH | `src/lib/supabase.ts` calls `setDemoGoogleSession()` on real OAuth error |
| **Authorization / RBAC** | Ownership check on quote/payment/history routes | ✅ | — | `server/src/payments/payment.service.ts` filters by `userId` |
| **Authorization / RBAC** | Auth guard on `/cases`, `/evaluations`, `/reviews`, `/jobs` | ❌ | HIGH | `server/src/index.ts` has no `requireAuth` on those routes |
| **Session / Token** | Avoid `localStorage` bearer token storage | ⚠️ | MEDIUM | `src/lib/supabase.ts`, `AuthContext.tsx` store tokens in `localStorage` |
| **Input Validation** | Pydantic bounds on FastAPI endpoints | ✅ | — | `main.py` (`SearchRequest`, `UserProfile`, `Query` limits) |
| **Input Validation** | Schema validation on Express bodies (e.g. Zod) | ❌ | MEDIUM | `server/src/index.ts` & `payment.routes.ts` use manual checks only |
| **Injection** | Parameterized SQL queries | ✅ | — | `server/src/payments/payment.service.ts` uses `$1..$n` placeholders |
| **Injection** | Safe model deserialization (no untrusted `pickle`) | 🔍 | MEDIUM | `main.py` loads bundled `tfidf.joblib` / `schemes.pkl`; add SHA-256 check |
| **XSS / CSRF** | No `dangerouslySetInnerHTML` / `innerHTML` / `eval` | ✅ | — | Repo-wide scan returned 0 matches |
| **XSS / CSRF** | Content Security Policy (CSP) header | ❌ | MEDIUM | Not set on Vercel, FastAPI, or Express |
| **API Security** | Security headers (`nosniff`, `DENY`, `Referrer-Policy`, `no-store`) | ✅ | — | `main.py` & `server/src/index.ts` |
| **API Security** | Production webhook signature + raw body + idempotency | ✅ | — | `server/src/index.ts`, `payment.service.ts`, `youpi.ts` |
| **API Security** | Webhook `amount` & `currency` reconciliation | ❌ | MEDIUM | `processWebhook` does not compare payload amount against `quote.totalPaise` |
| **Rate Limiting** | Rate limiting on search, eligibility, auth, payments | ❌ | MEDIUM | Not implemented in `main.py` or `server/src/index.ts` |
| **File Uploads** | Server-side upload validation / magic-byte checks | N/A (not yet built) | LOW | Upload flow is currently client-side mock only (`Assessment.tsx`) |
| **Database Security** | TLS certificate verification (`rejectUnauthorized: true`) | ❌ | HIGH | `server/src/db.ts` sets `rejectUnauthorized: false` in prod |
| **Database Security** | No silent in-memory fallback for production payments | ❌ | HIGH | `server/src/payments/payment.service.ts` swallows DB errors |
| **Database Security** | Row-Level Security (RLS) policies defined | ❌ | MEDIUM | Not present in repo migrations/SQL |
| **Secrets** | `.env` git-ignored; zero secrets in current tracked files | ✅ | — | `.gitignore`, `git ls-files` |
| **Secrets** | No hardcoded fallback secret defaults in Razorpay/DB | ❌ | HIGH | `server/src/payments/razorpay.ts`, `server/src/db.ts` |
| **Secrets** | Rotate old YouPI key from Git history (`50faba2`) | 🔍 | HIGH | Present in historical commit; must rotate before prod |
| **Secrets** | Complete `.env.example` | ❌ | LOW | Missing DB, Supabase JWT, Razorpay, YouPI, `NODE_ENV`, flags |
| **Encryption** | HTTPS enforced at Vercel/Render edge | 🔍 | MEDIUM | Verify live TLS after deployment |
| **CORS** | Explicit origin allowlist (no prod wildcard) | ✅ | — | `main.py` & `server/src/index.ts` (`ALLOWED_ORIGINS` / `FRONTEND_URL`) |
| **Dependency Security** | Automated `npm audit` / `pip-audit` check | 🔍 | MEDIUM | Not configured in CI |
| **Logging / Monitoring** | Generic `500` errors + request IDs + no raw err leak | ⚠️ | LOW | `payment.routes.ts` returns raw `err.message` |
| **Admin Security** | Admin endpoints separated & protected | N/A | — | No admin routes exist in current codebase |
| **Deployment / Infra** | Real Render backend URLs in `vercel.json` | ❌ | HIGH | Placeholders `YOUR-AI.onrender.com` / `YOUR-API.onrender.com` |
| **Deployment / Infra** | Express service deployment manifest (`render.yaml`) | ❌ | MEDIUM | Only `schemeguide-api` (FastAPI) is in `render.yaml` |
| **Deployment / Infra** | Gate `/demo/payment-form` off in production | ❌ | MEDIUM | `src/App.tsx` exposes simulated card/UPI form in app shell |
| **Data Privacy** | Legal disclaimer separating govt benefits & service fees | ✅ | — | `payment.service.ts`, `paymentApi.ts`, `AiDiscoveryAssistant.tsx` |
| **Backup / Recovery** | Automated PostgreSQL backups & restore drill | 🔍 | MEDIUM | Must be configured on managed DB provider |

---

## Priority Remediation Order

1. **Before any production traffic:** Rotate old YouPI secrets, remove hardcoded fallbacks in `razorpay.ts` & `db.ts`, set `rejectUnauthorized: true` on PostgreSQL SSL, fail closed on DB write errors in `payment.service.ts`, reconcile webhook `amount`/`currency`, remove silent `setDemoGoogleSession()` fallback in `src/lib/supabase.ts`, and gate `/demo/payment-form` out of production.
2. **Before deployment:** Replace placeholder URLs in `vercel.json`, add Express service config to `render.yaml`, add CSP header, complete `.env.example`, and configure real env vars in Vercel/Cloudflare/Render dashboards.
3. **Hardening follow-ups:** Add rate limiting, Zod validation on Express, `requireAuth` + ownership scoping on `/cases`/`/reviews`/`/jobs`, SHA-256 verification on `tfidf.joblib`/`schemes.pkl`, and `npm audit` / `pip-audit` in CI.
