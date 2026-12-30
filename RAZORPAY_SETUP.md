# Razorpay Setup Guide — SchemeGuide

SchemeGuide uses **Razorpay Standard Checkout** as its sole payment provider for collecting SchemeGuide's own optional application-assistance service fees directly into your approved Razorpay merchant account.

- SchemeGuide is the **only merchant** (no peer-to-peer transfers, no vendor payouts, no wallet/custody, no manual UPI/UTR verification).
- Scheme discovery, eligibility checks, and document checklists remain **free**.

## 1. Create & Verify Your Razorpay Account
1. Sign up at https://dashboard.razorpay.com/.
2. Complete **KYC and merchant onboarding** (business details, PAN, bank account settlement details, website/product description stating you collect service fees for independent government-scheme application assistance — clearly stating SchemeGuide is not a government entity).
3. Keep your account in **Test Mode** until all automated and manual end-to-end checks pass.

## 2. Generate API Keys (Test First)
1. In the Razorpay Dashboard, switch the top toggle to **Test Mode**.
2. Go to **Account & Settings → API Keys → Generate Test Key**.
3. Save both values securely (never commit them to Git):
   - `RAZORPAY_KEY_ID` (starts with `rzp_test_`)
   - `RAZORPAY_KEY_SECRET` (backend only — **never** expose in frontend code)
4. Only after KYC approval and end-to-end test sign-off, switch to **Live Mode**, generate Live Keys (`rzp_live_*`), and set `RAZORPAY_MODE=live`.

> The backend enforces key/mode consistency: `RAZORPAY_MODE=test` refuses `rzp_live_*` keys, and `RAZORPAY_MODE=live` refuses `rzp_test_*` keys.

## 3. Configure Payment Capture
1. Go to **Account & Settings → Payment Capture Settings**.
2. Enable **Auto Capture** for successful payments (recommended) so verified payments transition promptly from `authorized` to `captured`.
3. SchemeGuide's backend **never** treats an `authorized` payment as `CAPTURED` — purchased services unlock only after confirmed `captured` status.

## 4. Configure Webhooks
1. Go to **Account & Settings → Webhooks → Add New Webhook**.
2. **Webhook URL**: `https://<YOUR-DEPLOYED-EXPRESS-HOST>/payments/razorpay/webhook`
   - Point Razorpay directly at the deployed Express backend URL (not through frontend SPA rewrites) so the exact raw request body reaches `express.raw()` intact for HMAC verification.
3. **Secret**: Generate a strong random string (`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`) and save it as `RAZORPAY_WEBHOOK_SECRET`.
4. **Subscribe to events**:
   - `payment.captured`
   - `payment.failed`
   - `payment.authorized`
   - `order.paid`
   - `refund.created`
   - `refund.processed`
   - `refund.failed`

## 5. Backend Environment Variables (Names Only)
```dotenv
DATABASE_URL=
PORT=8080
NODE_ENV=production
ALLOWED_ORIGINS=https://schemeguide-in.vercel.app,https://schemeguide.pages.dev
FRONTEND_URL=https://schemeguide-in.vercel.app
APP_BASE_URL=https://schemeguide-in.vercel.app
PAYMENT_API_BASE_URL=https://<YOUR-EXPRESS-HOST>

SUPABASE_URL=https://lljfbdodedqjpnyqdxic.supabase.co
SUPABASE_ANON_KEY=
SUPABASE_JWT_SECRET=
ADMIN_USER_IDS=<comma-separated-admin-supabase-user-uuids>

RAZORPAY_KEY_ID=
RAZORPAY_KEY_SECRET=
RAZORPAY_WEBHOOK_SECRET=
RAZORPAY_MODE=test
RECONCILE_SECRET=
```

## 6. Frontend Environment Variables (Names Only)
```dotenv
VITE_PAYMENT_API_URL=https://<YOUR-EXPRESS-HOST>
VITE_API_URL=/core
VITE_AI_URL=/ai
```

## 7. Refunds Setup
- Refunds are restricted to verified administrators (`requireAdmin`: JWT `app_metadata.role === 'admin'`, `service_role`, or UUID listed in `ADMIN_USER_IDS`).
- Open `/admin/payments` to review transactions and submit full or partial refunds via Razorpay's official Refunds API.
- Every refund request is validated against remaining refundable balance in paise, guarded by an idempotency key, and logged in `public.payment_audit_logs`.

## 8. Secret Rotation Notice (Legacy YouPI Migration)
If any legacy YouPI credentials (`YOUPI_MERCHANT_KEY`, `YOUPI_WEBHOOK_SECRET`) or local `youpi-pg/.env` secrets were previously committed or shared in chat, revoke and rotate them immediately. Git history was intentionally preserved (no force-push / `filter-repo`).
