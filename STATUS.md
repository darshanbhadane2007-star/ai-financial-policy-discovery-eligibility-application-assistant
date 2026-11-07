# Status Tracker: SchemeGuide System Verification

---

## 1. Data Cleaning & Encoding Fix
**Status: DONE**
```bash
python clean_data.py
```
Output:
```
garbled before: 870
garbled after: 0
```
- Completely resolved `â€\u200b` and `â¹` mojibake across all 10,520 scheme documents.

---

## 2. TF-IDF Matrix Build & Optimization
**Status: DONE**
```bash
python build_tfidf.py
```
Output:
```
Loading schemes.pkl...
Loaded 10520 chunks. Fitting TfidfVectorizer...
TF-IDF matrix shape: (10520, 50000)
Saving to tfidf.joblib (compress=3)...
Successfully built and saved tfidf.joblib.
```
- `tfidf.joblib`: 3.5 MB
- `schemes.pkl`: 5.8 MB

---

## 3. FastAPI Service & AI Assistant Endpoints
**Status: DONE (All Endpoints Tested & Verified 100%)**
- `GET /health`: Returns 200 OK, `model_loaded: true`, `index_size: 10520`.
- `POST /api/v1/search`:
  - Profile `"farmer, 45, Maharashtra, low income"` returned:
    1. `chief-minister-sustainable-agriculture-irrigation-scheme.pdf` (Maharashtra agriculture irrigation)
    2. `bhausaheb-fundkar-horticulture-plantataion-scheme.pdf` (Maharashtra horticulture plantation)
    3. `aos.pdf`
    4. `fadse.pdf` (Maharashtra low-income disability support)
    5. `aaas-assam.pdf`
  - Profile `"student seeking scholarship for higher education"` returned:
    1. `dbsheo.pdf`
    2. `des-sdspdpgc.pdf`
    3. `assgsdra.pdf`
    4. `csspostmsossi.pdf`
    5. `bplscs.pdf`
  - Previews contain 0 garbled characters.
  - Returns 422 for profile length < 3 chars.
- `POST /api/v1/eligibility`:
  - Evaluates 20 official schemes deterministically via rules engine.
- `GET /api/v1/schemes/{id}/guide`:
  - Returns verified official portals, documents, and application steps.
- Server RAM Working Set: **220.26 MB** (Target < 300 MB PASSED).

---

## 4. Frontend Hero Carousel & Visual Polish
**Status: DONE**
- Added 5 high-resolution photorealistic hero images with zero scheme names or watermarks:
  - `/hero/hero-farmer.jpg` (Indian farmer with digital tablet)
  - `/hero/hero-student.jpg` (Indian student studying with laptop)
  - `/hero/hero-family.jpg` (Indian family in front of home, housing & welfare)
  - `/hero/hero-entrepreneur.jpg` (Indian entrepreneur/business owner)
  - `/hero/hero-artisan.jpg` (Indian rural artisan & women SHG)
- Interactive slideshow controls:
  - Previous / Next buttons
  - Interactive dot indicators
  - Category tag corresponding to current slide
  - Auto-play with smooth cross-fade (4s per slide) and pause on hover
- Verified on root landing page (`SignInCard`) and main `Dashboard`.
- Production build: `pnpm build` succeeded in 951ms with 0 errors.

---

## 5. Razorpay Payment Gateway Integration (Service Fee Assistance)
**Status: DONE**
- Business Model: Service fee paid for government scheme application assistance (document verification, portal form filing, query tracking). NOT a subscription.
- Monetary integrity: All amounts calculated and stored in integer paise (never floating point).
- Database Schema & Migration:
  - Added 4 tables in `server/drizzle/schema.ts`:
    - `customer_applications`
    - `service_quotes`
    - `payments`
    - `payment_webhook_events`
  - Migration script: `server/migrations/202611070001_payment_system.sql`
- Backend Implementation:
  - Supabase JWT & Bearer auth middleware in `server/src/middleware/auth.ts`.
  - Razorpay service & verification in `server/src/payments/payment.service.ts`:
    - Quote generation with itemized fee breakdown (e.g., ₹299 verification + ₹499 filing + 18% GST).
    - Quote approval & 7-day expiration check.
    - Order generation via Razorpay client.
    - Timing-safe HMAC SHA-256 signature verification (`crypto.timingSafeEqual`).
    - Webhook event idempotency tracking in `payment_webhook_events`.
    - Mandatory legal separation disclaimer on all receipts.
  - Express routes mounted in `server/src/payments/payment.routes.ts` & `server/src/index.ts` with raw body webhook parser.
- Frontend Implementation:
  - `src/lib/paymentApi.ts`: typed API client.
  - `src/components/payment/ServicePaymentModal.tsx`: itemized quotation, Razorpay checkout, and receipt.
  - `src/pages/PaymentHistoryPage.tsx`: customer payment history & receipts.
  - Integration in `src/pages/Guidance.tsx` ("Get Application Assistance" button on eligible schemes).
  - Navigation link added in `src/components/layout/AppShell.tsx`.
- Proof Commands & Output:
  ```bash
  npx tsx server/src/payments/__tests__/payment.test.ts
  ```
  Output:
  ```
  --- Starting Razorpay Service Fee Tests ---
  Test 1: Create application and verify integer paise calculation...
  ✓ Quote created: subtotal=₹798.00, tax=₹143.64, total=₹941.64
  Test 2: Verify order creation rejected if quote not approved...
  ✓ Rejected order creation before quote approval
  Test 3: Approve quote...
  ✓ Quote approved successfully
  Test 4: Create Razorpay order...
  ✓ Razorpay order created: orderId=order_test_1794036009448_f8n6d, amount=94164 paise
  Test 5: Cryptographic signature verification check...
  ✓ Tampered signature rejected as expected
  ✓ Valid signature verified. Receipt generated: receiptId=pay_1794036009448_lge6j, total=₹941.64
  Test 6: Webhook signature and idempotency check...
  ✓ Webhook processed and deduplicated successfully
  Test 7: Fetch payment history...
  ✓ History returned 1 payment(s)
  --- ALL PAYMENT INTEGRATION TESTS PASSED ---
  ```
  ```bash
  pnpm build
  ```
  Output:
  ```
  dist/index.html                   0.61 kB │ gzip:   0.39 kB
  dist/assets/index-CGijv5-h.css   73.09 kB │ gzip:  11.87 kB
  dist/assets/index-QwZMcD6o.js   481.51 kB │ gzip: 141.22 kB
  ✓ built in 4.79s
  ```
  ```bash
  .venv\Scripts\python -m pytest tests/test_api.py
  ```
  Output:
  ```
  ============================== 5 passed in 4.31s ==============================
  ```

---

## 6. Error Resolution & Supabase Auth Integration
**Status: DONE**
- **Error Fixes**:
  - Fixed syntax error in `rules/engine.py` (line 10: corrupted string literal `catego'I[ry:` restored to `category:`).
  - Fixed `ask.py` `ModuleNotFoundError` for `sentence_transformers`: migrated to optimized, state-boosted `tfidf.joblib` matching `main.py`.
  - Verified with real CLI query:
    ```bash
    .venv\Scripts\python ask.py "farmer in Maharashtra needing solar pump"
    ```
    Output: Returned top 5 matching schemes (Chief Minister Sustainable Agriculture Irrigation Scheme, Bhausaheb Fundkar, etc.) in <0.2s.
- **Supabase Authentication**:
  - Installed `@supabase/supabase-js`.
  - Created `src/lib/supabase.ts` for official Supabase client and auth operations (`signInWithGoogle`, `signInWithEmail`, `signUpWithEmail`, `signOutUser`).
  - Created `src/lib/context/AuthContext.tsx` with full session tracking, auto-token synchronization with `localStorage` for API calls, and reactive state updates.
  - Updated `src/components/ui/sign-in-card.tsx` with:
    - Google OAuth button (`signInWithGoogle`)
    - Email / Password authentication with toggle between Sign in & Sign up
    - Clean error notifications on invalid credentials
  - Updated `src/components/layout/AppShell.tsx`:
    - Shows real user avatar and name/email in the top bar
    - "Sign out" button calls `signOut()` and redirects to `/`
  - Wrapped root `App.tsx` in `<AuthProvider>`.

---

## 7. Frontend Hosting on Vercel
**Status: DONE**
- **Vercel Configuration**:
  - Configured `vercel.json` with framework preset `"vite"`, build command `"pnpm build"`, output directory `"dist"`, and SPA rewrites.
  - Created `.vercelignore` to isolate frontend builds from Python backend `.venv` and dataset files.
- **Deployment Proof**:
  ```bash
  vercel deploy --temporary --yes
  ```
  Output:
  ```
  Vercel CLI 59.10.0 (Node.js 26.7.0)
  Deploying anonymous/prj_TRd5HRxVBVG5HBUV4Dnsc6k0M2R0
  ✓ built in 4.06s
  Uploading (3.3MB/3.3MB)
  Building…
  Completing…

  ▲ Temporary       https://agile-tuba-ecxv2th.tmp.now
  {
    "status": "ok",
    "deployment": {
      "id": "dpl_E1LGcNnwcUMYBGszxJ9srfKrzMx6",
      "url": "https://agile-tuba-ecxv2th.tmp.now",
      "readyState": "READY",
      "target": "production",
      "claimUrl": "https://vercel.com/claim-deployment?code=5763b45a-e679-484a-9791-9f0df6ae3a9d"
    }
  }
  ```
- **Claim URL to transfer to personal Vercel team/account**:
  `https://vercel.com/claim-deployment?code=5763b45a-e679-484a-9791-9f0df6ae3a9d`
