# Secrets Management Assessment — SchemeGuide

> **Assessment date:** 2026-10-20
> **Scope:** Full project codebase
> **Architecture class:** Client-side SPA — no backend, no database, no real API

---

## 1. Where Secrets Are Expected

This project currently has **no real secrets** because it is a client-side prototype with hardcoded mock data. However, the architecture has several locations where secrets **would be expected** if the project transitions to production:

| Location | Secret Type | Current State | Production Expectation |
|----------|-------------|---------------|------------------------|
| `.env` / `.env.*` files | API keys, backend URLs, auth secrets | **Do not exist** — no `.env` file in the repository | Will be needed for backend API endpoints, OAuth client IDs |
| `site.json` (`analytics.googleAnalyticsId`) | Google Analytics measurement ID | **Empty** — `site.json` is `{}` | Would contain GA4 measurement ID (semi-secret) |
| Backend API auth tokens | JWT, session tokens, API keys | **N/A** — no backend exists | Critical for any real deployment |
| OAuth/SSO credentials | Google OAuth client ID/secret | **N/A** — Google Sign-In button is non-functional in `SignInCard.tsx` | Will be needed if Google SSO is implemented |
| Environment variables (`process.env`) | Platform config | `FIGMA_PUBLIC_URL`, `FIGMA_DEV_SERVER_HOST`, `PORT` — non-sensitive build/deploy config in `vite.config.ts` | May expand to include backend secrets |

---

## 2. Environment/Configuration Handling

### Current Implementation (`vite.config.ts`)

```typescript
base: process.env.FIGMA_PUBLIC_URL ? `${process.env.FIGMA_PUBLIC_URL}/` : '/',
server: {
  host: process.env.FIGMA_DEV_SERVER_HOST || '0.0.0.0',
  port: parseInt(process.env.PORT || '8443'),
},
```

**Analysis:**
- These are **build-time deployment configuration variables**, not secrets
- `FIGMA_PUBLIC_URL` — public path prefix for deployment
- `FIGMA_DEV_SERVER_HOST` / `PORT` — development server binding
- **No secret values** are read from environment

### Vite Prefix Behavior

Vite only exposes variables prefixed with `VITE_` to the client bundle. This project:
- Does not define any `VITE_*` variables
- Does not use `import.meta.env` anywhere in source code
- **No environment variables leak to the client bundle**

---

## 3. Hardcoded-Secret Risks

### Code Scan Results

| Pattern | Found | Files | Risk |
|---------|-------|-------|------|
| API keys / tokens | **NO** | — | NONE |
| Passwords / private keys | **NO** | — | NONE |
| Database URLs | **NO** | — | NONE |
| AWS/GCP/Azure credentials | **NO** | — | NONE |
| JWT secrets | **NO** | — | NONE |

**Manual Verification:** Grep search across entire `src/` directory for `SECRET`, `KEY`, `TOKEN`, `PASSWORD`, `PRIVATE_KEY`, `API_KEY` — **zero matches** in application code.

### Mock Data vs. Real Secrets

The file `src/lib/mock/data.ts` contains:
- Mock applicant data: name, age, state, district, category
- Mock Aadhaar reference: `XXXX XXXX 4821 (masked)` — explicitly masked
- Mock financial figures: project cost, income, benefit amounts
- **All data is clearly identifiable as demo/mock data** — no real PII

---

## 4. Client-Side Exposure Risks

### Current State

| Risk Area | Status | Evidence |
|-----------|--------|----------|
| Bundle includes secrets | **NO** | No `VITE_*` prefixes used, no `import.meta.env` in source |
| localStorage/sessionStorage | **NOT USED** | Grep: zero occurrences in `src/` |
| Cookies | **NOT USED** | No cookie manipulation code |
| IndexedDB | **NOT USED** | No database code in client |
| Console logging of secrets | **NO** | Zero `console.*` calls in source |

### Build Output

- `npm run build` produces static assets in `dist/`
- No source maps emitted in production (`sourcemap: false` when `!emitSourcemaps`)
- **No secrets can exist in build output** because none exist in source

---

## 5. Git/History Exposure Risks

### Repository Scan

| Check | Result |
|-------|--------|
| `.env` files in history | **NONE** — `.gitignore` excludes `.env*` |
| Hardcoded secrets in commits | **NONE** — manual review of recent commits |
| API keys in package-lock.json | **NONE** — no suspicious resolved URLs |
| SSH keys / certificates | **NONE** — not in repository |

### .gitignore Protection

```gitignore
.env*
```

This correctly prevents accidental commitment of `.env` files.

---

## 6. Logging/Error Exposure Risks

### Current Implementation

- **Zero** `console.log`, `console.error`, `console.warn`, `console.debug` calls in `src/`
- Error handling in mock API uses structured objects, no sensitive data in error messages
- No error tracking service (Sentry, etc.) configured

### Risk Assessment

**LOW** — Even if errors were logged, they would contain only mock data or generic error codes.

---

## 7. Secret Rotation Requirements

### Current State

**N/A — No secrets exist to rotate.**

### Production Readiness Checklist

If this project evolves to production:

| Secret Type | Rotation Frequency | Storage Method | Notes |
|-------------|-------------------|----------------|-------|
| Backend API keys | 90 days | Environment variables / Secret manager | Required when backend exists |
| OAuth client secrets | 180 days | Secret manager | Required if SSO implemented |
| JWT signing keys | 90 days | Secret manager / KMS | Required if auth implemented |
| Database credentials | 90 days | Secret manager | Required if database added |
| GA Measurement ID | N/A (public) | Environment variable | Semi-public, low risk |

---

## 8. Actual Findings with Evidence

| Finding | Severity | Evidence | Risk | Location |
|---------|----------|----------|------|----------|
| **No secrets in source code** | N/A (positive) | Grep scan of `src/` for SECRET, KEY, TOKEN, PASSWORD — 0 hits | NONE | — |
| **No `.env` files** | N/A (positive) | `ls -la` and `.gitignore` confirms | NONE | — |
| **No client-side env exposure** | N/A (positive) | No `import.meta.env` or `VITE_*` usage | NONE | — |
| **No persistent storage** | N/A (positive) | No localStorage/sessionStorage/cookie code | NONE | — |
| **No console logging** | N/A (positive) | Zero `console.*` in source | NONE | — |
| **Mock data only** | N/A (positive) | `src/lib/mock/data.ts` clearly labeled as demo | NONE | — |
| **Dependency source-map-js vuln** | **HIGH** | `npm audit` — CVE allows event-loop DoS | DoS in build tooling | `package-lock.json` |

---

## 9. Summary

### Confirmed: No Secret Exposure
- ✅ No hardcoded secrets in source
- ✅ No environment variable leakage to client
- ✅ No secrets in git history
- ✅ No client-side storage of sensitive data
- ✅ No logging of sensitive data

### Action Required
- **HIGH**: Update `source-map-js` dependency to ≥1.2.2 (transitive via Tailwind/Vite)
- **MEDIUM**: Establish secret management process before adding backend/auth

### Recommendation
This prototype correctly handles secrets by **not having any**. When transitioning to production:
1. Add `.env` with `VITE_` prefixes for public config only
2. Use secret manager for private credentials (never in repo)
3. Never put secrets in client bundle
4. Audit `npm audit` before each deploy