# Razorpay Deployment Guide — SchemeGuide

## Current Production Architecture
| Layer | Host | Status |
|---|---|---|
| Frontend (primary) | Vercel (`https://schemeguide-in.vercel.app`) | Deployed (CSP updated for Razorpay) |
| Frontend (mirror) | Cloudflare Pages (`https://schemeguide.pages.dev`) | Deployed (CSP updated for Razorpay) |
| Database / Auth / Scheme API | Supabase (`lljfbdodedqjpnyqdxic`) | Live + migration `202612310001` applied |
| **Payment Backend (`server/`)** | **Express + Razorpay SDK** | **Not yet hosted — required before live payments** |

> Static hosting (Vercel / Cloudflare Pages) **cannot** run the Express payment server or hold `RAZORPAY_KEY_SECRET`. You must deploy `server/` to an always-on Node.js HTTPS host before real payments work.

## 1. Deploy Express Payment Backend (`server/`)
Recommended: Render **Starter (always-on)** or Railway/Fly.io — **avoid free tier for live money** because free services sleep after 15 min idle, which can cause webhook timeouts.

`render.yaml` is already updated for Razorpay:
- `rootDir`: `server`
- `buildCommand`: `npm install --production=false && npm run build` (or `pnpm install --frozen-lockfile && pnpm build`)
- `startCommand`: `npx tsx src/index.ts`
- `healthCheckPath`: `/health`

Set every `sync: false` variable in your host dashboard from [RAZORPAY_SETUP.md](RAZORPAY_SETUP.md).

## 2. Database Migration
The non-destructive Razorpay migration is already applied on live Supabase (`lljfbdodedqjpnyqdxic`):
- File: `supabase/migrations/202612310001_razorpay_payments_and_refunds.sql`
- Mirror for standalone Postgres: `server/migrations/202612310001_razorpay_migration.sql`
- Preserves all existing tables (`customer_applications`, `service_quotes`, `payments`, `payment_webhook_events`) and adds `payment_refunds` and `payment_audit_logs`.

## 3. Frontend Routing & CSP
Both `vercel.json` and `public/_headers` allow:
- `script-src`: `https://checkout.razorpay.com`
- `connect-src`: `https://api.razorpay.com https://lumberjack.razorpay.com`
- `frame-src`: `https://api.razorpay.com https://checkout.razorpay.com`

Keep existing `/ai/*` and `/core/*` rewrites intact so scheme search and eligibility keep working.
Set `VITE_PAYMENT_API_URL=https://<YOUR-DEPLOYED-EXPRESS-HOST>` in both Vercel and Cloudflare Pages environment variables, then redeploy both frontends.

If you prefer same-origin `/payments/*` on Vercel, add this rule **above** the SPA fallback (but still point Razorpay webhooks directly to the Express HTTPS URL):
```json
{ "source": "/payments/:path*", "destination": "https://<YOUR-EXPRESS-HOST>/payments/:path*" }
```

## 4. Production Verification Checklist (Test Mode First)
1. `GET https://<EXPRESS-HOST>/health` returns HTTP `200` with `{ "status": "ok" }`.
2. `GET https://<EXPRESS-HOST>/payments/services` returns the server-side catalogue in integer paise.
3. Unauthenticated `POST https://<EXPRESS-HOST>/payments/razorpay/create-order` returns HTTP `401`.
4. Webhook `POST https://<EXPRESS-HOST>/payments/razorpay/webhook` with invalid `X-Razorpay-Signature` returns HTTP `400`.
5. Complete one Test Mode payment from the live frontend, verify `CAPTURED` status in Supabase `public.payments`, confirm receipt download, and verify a Test Mode refund from `/admin/payments`.
6. Only then switch Razorpay Dashboard + env vars to Live Mode (`RAZORPAY_MODE=live`) and run a ₹1 live verification check.

## 5. Troubleshooting
- **`Payment backend is unavailable`**: `VITE_PAYMENT_API_URL` is unset or still pointing at `/core` (Supabase Edge Function, which has no `/payments/*` routes).
- **`Invalid Razorpay webhook signature`**: A proxy or middleware modified the JSON body before `express.raw()`. Point webhooks directly at the Express HTTPS host.
- **`Refusing to run with a live Razorpay key while RAZORPAY_MODE=test`**: Key prefix (`rzp_test_` / `rzp_live_`) does not match `RAZORPAY_MODE`.
- **`Payment is authorized and awaiting capture`**: Enable Auto Capture in Razorpay Dashboard or wait for the `payment.captured` webhook.
- **`403 Forbidden` on `/admin/payments`**: Add the user's Supabase Auth UUID to `ADMIN_USER_IDS` or set `app_metadata.role = "admin"` via Supabase Admin API.
