# API Setu / myScheme Access Application Dossier — SchemeGuide

> **Status:** Draft ready for user review and submission. **No approval, credentials, organization registration, PAN, GST, or government partnership is claimed or granted.**
> **Prepared:** 2027-01-01
> **Official Portals:**
> - Partners Portal: https://partners.apisetu.gov.in/
> - API Setu Documentation: https://docs.apisetu.gov.in/
> - API Directory: https://directory.apisetu.gov.in/
> - myScheme Consumer Registration: https://consume.apisetu.gov.in/consumer/myscheme
> - myScheme Platform: https://www.myscheme.gov.in/

---

## 1. Consumer Category Assessment

| Category | Mechanism | Fits SchemeGuide? | Rationale |
| --- | --- | --- | --- |
| **Offline Consumer** | Direct server-to-server Service/Document API consumption using `X-APISETU-CLIENTID` and `X-APISETU-APIKEY` headers (no end-user MeriPehchaan/DigiLocker consent session). | **Yes — recommended category** | The myScheme Eligibility Questionnaire API returns non-PII, public scheme catalog metadata (scheme slugs and available questionnaire language codes). It does not fetch citizen-specific private documents. |
| **Authorized Partner** | Uses MeriPehchaan (National Single Sign-On / NSSO) and DigiLocker user-consent flows for citizen-specific records. | **Not for this API** (would only apply if SchemeGuide later requests user-consented DigiLocker document verification). | Do not apply as an Authorized Partner merely to fetch public scheme metadata. |

> **Important Eligibility Clarification Needed:** API Setu's published Consumer Onboarding SOP lists organizational prerequisites (domain-registered email, Proof of Identity, Authority Letter, Organization PAN, GST Registration Certificate, and Certificate of Incorporation/Registration). Because SchemeGuide is currently an independent civic-tech project, **please confirm with the API Setu team / myScheme publisher (`support-myscheme@digitalindia.gov.in`)** whether an individual developer, academic project, or non-registered civic-tech team is eligible for Offline Consumer access to the myScheme Service API, or whether a registered entity is mandatory.

---

## 2. Verified Target API Specification (Public OpenAPI 3.0)

Source: `https://cf-media.api-setu.in/specfiles/1706681664_myscheme-QuestionnaireEligibility-v1.yaml` (spec updated 31 Jan 2024; inspected via REA — evidence IDs `ev_ba8d381eac4f686898e17ccccfcb21efbf5213c58aa22b676b5e4b5d60a53452`, `ev_9235aa5d2336a156f3677c30f5b1083d051384f90cd708c71e6ff76ef36cb52b`).

| Field | Verified Value |
| --- | --- |
| **Title** | Check Availability For Eligibility Questionnaire |
| **Version** | `1.0` |
| **Operation ID** | `questionnaire-eligibility-v1` |
| **Publisher Contact** | myScheme Team — `support-myscheme@digitalindia.gov.in` (`https://www.myscheme.gov.in`) |
| **Terms of Service** | `https://www.myscheme.gov.in/terms-conditions` |
| **Privacy Policy** | `https://www.myscheme.gov.in/privacy-policy` |
| **Production Server** | `https://apisetu.gov.in/dic/myscheme` |
| **Endpoint** | `GET /srv/v1/rules/eligibility/form/schemes/list` |
| **Query Parameters** | `filters` (optional, URI-encoded JSON string, e.g. `{"slug":{"$in":["igndps"]}}`) |
| **Auth Headers** | `X-APISETU-CLIENTID`, `X-APISETU-APIKEY` (API key header auth) |
| **200 Response Schema** | `PublishedSchemeDetailsDto` (`status: "success"`, `data`: example `[{"cegssc":["en","hi"]},{"igndps":["en","hi"]}]`). *Note: OpenAPI declares `type: object` while example is an array; SchemeGuide's validator accepts both.* |
| **Error Responses** | `400` (`BadRequestSchema`), `403` (`ForbiddenSchema` — pending/unsubscribed), `500` (`InternalServerErrorSchema`). Gateway may also emit `401` and `429`. |
| **Published Rate Limits** | Not specified in the OpenAPI YAML; confirm exact quota/throttling tier in the API Setu Partners dashboard upon subscription approval. |
| **Other myScheme APIs** | Full scheme-detail list/search endpoints are gated behind authenticated portal review (`directory.apisetu.gov.in/api/list` returns HTTP `401` unauthenticated; not bypassed). Confirm available myScheme API versions (v1/v3/v4) with the publisher. |

---

## 3. Project & Application Package

### Product Overview
- **Product Name:** SchemeGuide — AI Financial Policy Discovery, Government Scheme Eligibility Assessment & Application Assistance Platform
- **Domain:** CivicTech / Public Service Information Discovery (India)
- **Public Repository:** https://github.com/darshanbhadane2007-star/ai-financial-policy-discovery-eligibility-application-assistant
- **Deployed Web Application:**
  - Primary (Vercel): https://schemeguide-in.vercel.app
  - Secondary (Cloudflare Pages): https://schemeguide.pages.dev
  - Backend API (Supabase Edge Function): `https://lljfbdodedqjpnyqdxic.supabase.co/functions/v1/schemeguide-api`
- **Disclaimer:** SchemeGuide is an independent discovery and assistance platform. It is **not** a government authority and never guarantees scheme approval or benefit disbursement.

### Identity Information (To Be Completed by Applicant — Do Not Fabricate)
- **Applicant Full Name / Legal Entity Name:** `[TO BE PROVIDED BY APPLICANT]`
- **Applicant Type:** `[Individual Developer / Registered Startup / Company / Society / Academic Institution — SELECT ACCURATELY]`
- **Official / Domain-Registered Email:** `[TO BE PROVIDED BY APPLICANT]`
- **Contact Phone:** `[TO BE PROVIDED BY APPLICANT]`
- **Organization PAN / GST / Incorporation Certificate:** `[NOT PROVIDED — attach ONLY if applicant is a registered entity; otherwise request clarification from API Setu]`
- **Signed Authority Letter:** `[NOT PROVIDED — required only when applying on behalf of an organization]`

### Ready-to-Submit Use Case Description (≥ 250 characters)

> SchemeGuide is an open, citizen-facing government scheme discovery and eligibility assistance web application designed to help Indian residents across all 36 States and Union Territories discover relevant Central and State welfare schemes, understand deterministic eligibility rules, review required document checklists, and navigate official government application portals. SchemeGuide seeks Offline Consumer read-only access to the myScheme Service APIs via API Setu solely to synchronize official scheme availability and language metadata on a low-frequency scheduled batch basis (without proxying real-time end-user requests to API Setu). No citizen personal data, Aadhaar numbers, DigiLocker documents, or authentication tokens will be transmitted to API Setu. All synchronized metadata is cached with provenance tracking, version hashing, and explicit attribution linking users directly back to official `myscheme.gov.in` portals for verification and final submission.

---

## 4. Technical Integration, Security & Data Governance

### Intended Workflow & Usage Expectations
1. **Scheduled Backend Batch Sync (Server-Side Only):** Run once daily (or weekly upon publisher guidance) from a backend worker/script (`integrations/apisetu_myscheme.py`), never from browsers or frontend JavaScript.
2. **Batch Filtering & Pagination:** Query known slugs in bounded chunks (default `page_size=25`, rate-limited to `1.0 req/sec` max via token bucket).
3. **Incremental Change Detection & Versioning:** Compute SHA-256 `content_hash` per normalized record, skip unchanged records, bump version numbers only on actual content changes, and emit index-refresh callbacks only when changed records exist.
4. **Estimated Traffic:** Low-volume metadata synchronization (~1–200 requests per scheduled sync window depending on chunk size and publisher quota); **zero per-user live pass-through requests**.

### Data Minimization & Retention Policy
- **Collected from API Setu:** Only public, non-PII scheme identifiers (`slug`), supported questionnaire language codes, and API response provenance metadata (`source`, `api_version`, `endpoint`, `fetched_at`, `content_hash`).
- **Never Sent to API Setu:** Citizen profiles, names, emails, mobile numbers, income, caste/category, Aadhaar, PAN, or uploaded documents.
- **Retention:** Retain latest normalized scheme metadata + version hash history for auditability. Raw API responses are optional local/server-side staging artifacts excluded from Git (`data/` is gitignored).

### Security Architecture
- **Credentials:** Stored strictly server-side (`MYSCHEME_API_ENABLED`, `MYSCHEME_CLIENT_ID`, `MYSCHEME_API_KEY`, optional `MYSCHEME_API_KEY_NEXT` for rotation). Never prefixed with `VITE_`, never committed to Git, never shipped in client bundles.
- **Transport:** HTTPS enforced (connector rejects `http://` base URLs when enabled).
- **Logging Hygiene:** All `X-APISETU-*` headers, API keys, and tokens are redacted before logging or returning structured errors.
- **Default State:** Connector ships **disabled** (`MYSCHEME_API_ENABLED=false`) until valid credentials and publisher approval are received.
- **Strict Non-Bypass:** No CAPTCHA solving, authentication bypass, credential extraction, or unauthorized scraping of authenticated API Setu endpoints.

---

## 5. Permitted Fallback Sources (While Access Is Pending)

Until API Setu credentials and publisher approval are verified:
1. Existing curated Hugging Face snapshot: `smartduketech/indian-government-schemes-2025` (**CC-BY-4.0**, 4,693 rows preserved in `rules/schemes.json`).
2. Official Local Government Directory (LGD) & Maharashtra Common Village Master snapshots (`lgdirectory.gov.in`, `mahavillages.mahabhumi.gov.in`).
3. Manually reviewed official government portal publications & notifications (e.g., `mahadbt2.maharashtra.gov.in`, `myscheme.gov.in`).
4. Administrator-approved imports into Supabase PostgreSQL via `scripts/seed_supabase_schemes.py`.

---

## 6. Questions to Ask API Setu / myScheme Publisher Before Submitting

1. Is **Offline Consumer** registration available to an individual developer / non-commercial open civic-tech project without a GST/Incorporation certificate, or is a registered legal entity mandatory?
2. Which specific **myScheme Service API** endpoints and versions (beyond `GET /srv/v1/rules/eligibility/form/schemes/list`) are available for authorized read-only scheme catalog metadata sync?
3. What are the exact **rate limits / daily quotas** and **attribution / caching terms** for storing public scheme metadata in SchemeGuide's PostgreSQL database?
4. Is there a **sandbox/staging environment** for testing prior to production subscription approval?

---

## 7. User-Authorized Registration Checklist

- [ ] Applicant confirms individual vs. registered entity status and provides accurate contact details.
- [ ] Applicant logs into `https://partners.apisetu.gov.in/` directly (completing any OTP/CAPTCHA/consent step personally).
- [ ] Applicant submits the Offline Consumer onboarding request and subscribes at `https://consume.apisetu.gov.in/consumer/myscheme`.
- [ ] Publisher approves request; applicant generates `X-APISETU-CLIENTID` and `X-APISETU-APIKEY` (stored in a password manager / deployment secret store — **never committed to Git**).
- [ ] Set `MYSCHEME_API_ENABLED=true` and server-side credentials in deployment secrets, then verify with `python scripts/apisetu_myscheme_connector.py --status`.
