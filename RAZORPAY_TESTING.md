# Razorpay Testing Guide — SchemeGuide

All automated tests run strictly in **TEST / SANDBOX mode** — never use live keys or real money in automated test runs.

## Run Automated Tests
```bash
# Backend payment, webhook, refund, and security tests
cd server && pnpm test

# Backend TypeScript check
cd server && pnpm build

# Frontend TypeScript check & production build
npx tsc --noEmit && pnpm build

# Contrast check
node scripts/check-contrast.js
```

## Covered Automated Scenarios (`server/src/payments/__tests__/payment.test.ts`)
1. Server-side quote calculation in integer paise (ignores client-provided amounts).
2. Rejection of order creation before quote approval.
3. Razorpay order creation with fresh unique Order ID per attempt.
4. Successful HMAC-SHA256 signature verification (`dbOrderId|razorpayPaymentId`).
5. Tampered / invalid signature rejection (marks `FAILED`, returns HTTP `400`).
6. Wrong / mismatched `razorpay_order_id` rejection.
7. Cross-user ownership isolation (user B cannot verify or view user A's order/history).
8. Unauthenticated requests rejected with HTTP `401`.
9. Non-admin refund / admin-overview requests rejected with HTTP `403`.
10. Webhook raw-body `X-Razorpay-Signature` verification (missing/invalid rejected with HTTP `400`).
11. Webhook `payment.captured` & `order.paid` handling + idempotent deduplication.
12. Webhook amount mismatch & non-INR currency rejection (does not poison idempotency cache for retries).
13. Out-of-order `payment.failed` does not downgrade `CAPTURED` or `REFUNDED`.
14. Delayed `payment.captured` / `order.paid` does not overwrite `REFUNDED` / `PARTIALLY_REFUNDED`.
15. `payment.authorized` keeps payment in `AUTHORIZED` (not `CAPTURED`) and does not mark quote `PAID`.
16. Admin partial refund & full refund lifecycle with balance validation and duplicate prevention.
17. `refund.processed` and `refund.failed` webhook synchronization.
18. Key/mode safety guard (`RAZORPAY_MODE=test` refuses `rzp_live_*`).
19. Strict production fail-closed behavior when DB is unavailable.
20. Stale pending payment reconciliation protected by timing-safe `RECONCILE_SECRET`.

## Manual Razorpay Test Mode Checklist (Browser)
Use Razorpay official test instruments: https://razorpay.com/docs/payments/payments/test-card-details/
- UPI success test VPA: `success@razorpay`
- UPI failure test VPA: `failure@razorpay`
- Test closing checkout modal mid-flow (`ondismiss` → `FAILED` + Retry button).
- Test page reload during pending payment (`Check Status` button fetches server truth).
- Verify no fake success state appears when the Express backend is stopped.
- Verify no card numbers, CVVs, or banking passwords are stored or logged anywhere in SchemeGuide.
