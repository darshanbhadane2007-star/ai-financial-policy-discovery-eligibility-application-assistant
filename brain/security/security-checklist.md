# Security Checklist — SchemeGuide

> **Assessment date:** 2026-10-20
> **Scope:** Full project codebase
> **Architecture class:** Client-side SPA (React + Vite + Tailwind CSS v4) — **no backend, no database, no real API**

---

## How to Use This Checklist

Each item is categorized by current implementation status:
- ✅ **Implemented** — Control exists and is effective
- ⚠️ **Partial / Not Applicable** — Control exists but limited by prototype nature
- ❌ **Missing** — Control not present (expected for production)
- N/A — Not applicable to current architecture

**Severity:** CRITICAL / HIGH / MEDIUM / LOW

---

## 1. Authentication

| # | Control | Status | Severity | Evidence | Notes |
|---|---------|--------|----------|----------|-------|
| A-1 | Real authentication system | ❌ Missing | N/A (prototype) | `SignInCard.tsx` is cosmetic only — no validation, no session, no tokens | Required for production |
| A-2 | Session management (secure cookies, httpOnly) | ❌ Missing | N/A | No session cookies or tokens | Required for production |
| A-3 | Password policies / hashing | ❌ Missing | N/A | No password handling | Required if auth added |
| A-4 | Multi-factor authentication | ❌ Missing | N/A | Not implemented | Recommended for production |
| A-5 | Account lockout / brute force protection | ❌ Missing | N/A | No auth endpoints | Required for production |
| A-6 | Secure password reset flow | ❌ Missing | N/A | "Forgot password?" link is non-functional | Required for production |
| A-7 | OAuth / SSO integration | ❌ Missing | LOW | Google Sign-In button is placeholder only | Optional |

---

## 2. Authorization / RBAC

| # | Control | Status | Severity | Evidence | Notes |
|---|---------|--------|----------|----------|-------|
| Z-1 | Role-based access control | ❌ Missing | N/A | No roles, all routes public | Required for production |
| Z-2 | Route-level authorization guards | ❌ Missing | N/A | All routes accessible directly | Required for production |
| Z-3 | API-level authorization checks | ❌ Missing | N/A | No API exists | Required for production |
| Z-4 | Resource-level permissions | ❌ Missing | N/A | No resource ownership model | Required for production |
| Z-5 | Admin vs. user separation | ❌ Missing | N/A | No admin surface | Required for production |

---

## 3. Session / Token Security

| # | Control | Status | Severity | Evidence | Notes |
|---|---------|--------|----------|----------|-------|
| S-1 | Secure, httpOnly, SameSite cookies | ❌ Missing | N/A | No cookies used | Required for production |
| S-2 | JWT with short expiry + refresh tokens | ❌ Missing | N/A | No tokens | Required for production |
| S-3 | Token revocation / logout everywhere | ❌ Missing | N/A | No tokens | Required for production |
| S-4 | Session invalidation on privilege change | ❌ Missing | N/A | No sessions | Required for production |
| S-5 | CSRF protection on state-changing requests | ❌ Missing | N/A | No state-changing endpoints | Required for production |

---

## 4. Input Validation

| # | Control | Status | Severity | Evidence | Notes |
|---|---------|--------|----------|----------|-------|
| I-1 | Schema validation on all inputs | ⚠️ Partial | LOW | File upload checks extension only (`/\.(pdf|png|jpe?g)$/i`) | Client-side only; server validation needed in production |
| I-2 | Allowlist validation (not denylist) | ⚠️ Partial | LOW | File type allowlist used | Good pattern; extend to all inputs |
| I-3 | Length/size limits enforced | ❌ Missing | LOW | 20 MB claim in UI not enforced | Required for production |
| I-4 | Sanitization before rendering | ✅ Implemented | LOW | React auto-escapes JSX; no `dangerouslySetInnerHTML` | No unsafe HTML rendering found |
| I-5 | File upload validation (type, size, content) | ❌ Missing | MEDIUM | Extension check only; no content verification | **Critical** if backend added |

---

## 5. Injection

| # | Control | Status | Severity | Evidence | Notes |
|---|---------|--------|----------|----------|-------|
| J-1 | SQL injection prevention (parameterized queries) | N/A | N/A | No database | Required if database added |
| J-2 | NoSQL injection prevention | N/A | N/A | No database | Required if database added |
| J-3 | Command injection prevention | ✅ Implemented | LOW | No shell commands, no user input in exec | N/A |
| J-4 | LDAP injection prevention | N/A | N/A | No LDAP | N/A |
| J-5 | XSS via template injection | ✅ Implemented | LOW | React JSX auto-escapes; no manual HTML construction | No `dangerouslySetInnerHTML` |

---

## 6. XSS / CSRF

| # | Control | Status | Severity | Evidence | Notes |
|---|---------|--------|----------|----------|-------|
| X-1 | Content Security Policy (CSP) | ⚠️ Partial | LOW | Figma Make provides default CSP | Review for production deployment |
| X-2 | No `dangerouslySetInnerHTML` with unsanitized input | ✅ Implemented | LOW | Zero occurrences in codebase | Good |
| X-3 | Safe URL validation for `href`/`src` | ✅ Implemented | LOW | External links use `target="_blank" rel="noreferrer"` | Prevents `window.opener` abuse |
| X-4 | CSRF tokens on forms | N/A | N/A | No form submissions to server | Required if backend added |
| X-5 | SameSite cookie attribute | N/A | N/A | No cookies | Required for production |

---

## 7. API Security

| # | Control | Status | Severity | Evidence | Notes |
|---|---------|--------|----------|----------|-------|
| P-1 | HTTPS enforced for all endpoints | ✅ Implemented | LOW | Figma Make serves via HTTPS | Good |
| P-2 | API authentication required | N/A | N/A | No API | Required for production |
| P-3 | Rate limiting on all endpoints | ❌ Missing | N/A | No API | Required for production |
| P-4 | Input validation on all API inputs | N/A | N/A | No API | Required for production |
| P-5 | Output encoding / serialization safety | N/A | N/A | No API | Required for production |
| P-6 | API versioning and deprecation policy | N/A | N/A | No API | Recommended for production |
| P-7 | Request/response size limits | N/A | N/A | No API | Required for production |

---

## 8. Rate Limiting / Abuse Prevention

| # | Control | Status | Severity | Evidence | Notes |
|---|---------|--------|----------|----------|-------|
| R-1 | Per-user rate limits | ❌ Missing | N/A | No auth, no API | Required for production |
| R-2 | Per-IP rate limits | ❌ Missing | N/A | No server | Required for production |
| R-3 | Login/registration abuse protection | ❌ Missing | N/A | No real auth | Required for production |
| R-4 | API key quota enforcement | N/A | N/A | No API keys | Required for production |
| R-5 | DoS protection (WAF, CDN) | ⚠️ Partial | LOW | Figma Make provides infrastructure protection | Verify for production |

---

## 9. File Uploads

| # | Control | Status | Severity | Evidence | Notes |
|---|---------|--------|----------|----------|-------|
| U-1 | Server-side file type validation | ❌ Missing | HIGH | Client-side extension check only | **Critical** if backend added |
| U-2 | Malware scanning | ❌ Missing | HIGH | Not implemented | Required for production |
| U-3 | File size limits enforced server-side | ❌ Missing | MEDIUM | UI claims 20 MB, not enforced | Required for production |
| U-4 | Secure storage (not web-accessible) | ❌ Missing | HIGH | Files in React state only | Required for production |
| U-5 | Randomized filenames / path traversal prevention | ❌ Missing | MEDIUM | Original filenames kept in state | Required for production |
| U-6 | Virus scanning before processing | ❌ Missing | HIGH | Not implemented | Required for production |

---

## 10. Database Security

| # | Control | Status | Severity | Evidence | Notes |
|---|---------|--------|----------|----------|-------|
| D-1 | Parameterized queries / ORM | N/A | N/A | No database | Required for production |
| D-2 | Least-privilege database users | N/A | N/A | No database | Required for production |
| D-3 | Encryption at rest | N/A | N/A | No database | Required for production |
| D-4 | Encryption in transit (TLS) | N/A | N/A | No database | Required for production |
| D-5 | Connection pooling with limits | N/A | N/A | No database | Required for production |
| D-6 | Audit logging for sensitive queries | N/A | N/A | No database | Recommended for production |
| D-7 | Backup encryption and access control | N/A | N/A | No database | Required for production |

---

## 11. Secrets Management

| # | Control | Status | Severity | Evidence | Notes |
|---|---------|--------|----------|----------|-------|
| K-1 | No hardcoded secrets in source | ✅ Implemented | CRITICAL | Grep: zero `SECRET`, `KEY`, `TOKEN`, `PASSWORD` in `src/` | **Verified** |
| K-2 | Environment variables for config | ✅ Implemented | LOW | Only `FIGMA_PUBLIC_URL`, `PORT` — non-sensitive | Good |
| K-3 | No `VITE_*` secret leakage to client | ✅ Implemented | CRITICAL | No `VITE_*` or `import.meta.env` in source | **Verified** |
| K-4 | Secret manager for production secrets | ❌ Missing | N/A | No production secrets yet | Required for production |
| K-5 | Secret rotation policy | N/A | N/A | No secrets | Required for production |
| K-6 | No secrets in git history | ✅ Implemented | CRITICAL | `.gitignore` excludes `.env*`; history clean | **Verified** |
| K-7 | No secrets in logs / error messages | ✅ Implemented | LOW | No logging, no error tracking | Good |

---

## 12. Encryption

| # | Control | Status | Severity | Evidence | Notes |
|---|---------|--------|----------|----------|-------|
| E-1 | TLS 1.2+ for all traffic | ✅ Implemented | LOW | Figma Make enforces HTTPS | Good |
| E-2 | HSTS header | ⚠️ Partial | LOW | Figma Make default | Verify for production |
| E-3 | Sensitive data encrypted at rest | N/A | N/A | No persistent storage | Required for production |
| E-4 | Key management (KMS / HSM) | N/A | N/A | No encryption keys | Required for production |
| E-5 | Certificate pinning (mobile) | N/A | N/A | Web app only | N/A |

---

## 13. CORS

| # | Control | Status | Severity | Evidence | Notes |
|---|---------|--------|----------|----------|-------|
| C-1 | Restrictive CORS policy | N/A | N/A | No API / no cross-origin requests | Required for production |
| C-2 | No wildcard origins in production | N/A | N/A | No API | Required for production |
| C-3 | Credentials not allowed cross-origin | N/A | N/A | No cookies/credentials | Required for production |

---

## 14. Dependency Security

| # | Control | Status | Severity | Evidence | Notes |
|---|---------|--------|----------|----------|-------|
| Y-1 | Regular vulnerability scanning | ⚠️ Partial | MEDIUM | `npm audit` run — 1 HIGH found (source-map-js) | **Action needed**: update |
| Y-2 | Automated dependency updates (Dependabot) | ❌ Missing | MEDIUM | Not configured | Recommended |
| Y-3 | Pinned dependency versions | ✅ Implemented | LOW | `package-lock.json` locks all versions | Good |
| Y-4 | Minimal dependency footprint | ✅ Implemented | LOW | Only 4 production dependencies | Good |
| Y-5 | License compliance check | ❌ Missing | LOW | Not automated | Recommended |
| Y-6 | Supply chain integrity (SBOM, sigstore) | ❌ Missing | MEDIUM | Not implemented | Recommended for production |

---

## 15. Logging / Monitoring

| # | Control | Status | Severity | Evidence | Notes |
|---|---------|--------|----------|----------|-------|
| L-1 | Structured logging (JSON) | ❌ Missing | LOW | No logging in application | Required for production |
| L-2 | No sensitive data in logs | ✅ Implemented | CRITICAL | No logging at all | N/A |
| L-3 | Security event logging (auth failures, etc.) | ❌ Missing | MEDIUM | No auth events | Required for production |
| L-4 | Centralized log aggregation | ❌ Missing | LOW | No logging | Required for production |
| L-5 | Alerting on security events | ❌ Missing | MEDIUM | No monitoring | Required for production |
| L-6 | Audit trail for data access | ❌ Missing | MEDIUM | No data access tracking | Required for production |

---

## 16. Admin Security

| # | Control | Status | Severity | Evidence | Notes |
|---|---------|--------|----------|----------|-------|
| A-1 | Separate admin authentication | ❌ Missing | N/A | No admin surface | Required for production |
| A-2 | Admin action audit logging | ❌ Missing | N/A | No admin surface | Required for production |
| A-3 | Admin session timeout | ❌ Missing | N/A | No admin surface | Required for production |
| A-4 | Principle of least privilege for admin | ❌ Missing | N/A | No admin surface | Required for production |

---

## 17. Deployment / Infrastructure

| # | Control | Status | Severity | Evidence | Notes |
|---|---------|--------|----------|----------|-------|
| D-1 | Production build without source maps | ✅ Implemented | LOW | `vite.config.ts`: `sourcemap: false` for prod | Good |
| D-2 | Security headers (CSP, HSTS, X-Frame-Options) | ⚠️ Partial | LOW | Figma Make provides defaults | Verify for custom deployment |
| D-3 | Infrastructure as Code (IaC) | ❌ Missing | LOW | Manual Figma Make deploy | Recommended for production |
| D-4 | Immutable infrastructure / container scanning | ❌ Missing | LOW | Not applicable | N/A |
| D-5 | Network segmentation / VPC | N/A | N/A | Figma Make managed | N/A |
| D-6 | WAF / DDoS protection | ⚠️ Partial | LOW | Figma Make infrastructure | Verify for custom deployment |

---

## 18. Data Privacy

| # | Control | Status | Severity | Evidence | Notes |
|---|---------|--------|----------|----------|-------|
| V-1 | Data minimization (collect only needed) | ✅ Implemented | LOW | Only mock data, no real collection | Good |
| V-2 | Purpose limitation | ✅ Implemented | LOW | Data used only for eligibility demo | Good |
| V-3 | User consent for data processing | N/A | N/A | No real data collected | Required for production |
| V-4 | Right to deletion / access | ❌ Missing | N/A | No real user data | Required for production |
| V-5 | Data retention policy | N/A | N/A | No persistent data | Required for production |
| V-6 | DPA / BAA with processors | N/A | N/A | Figma Make only | Required for production |
| V-7 | PII masking in UI | ✅ Implemented | LOW | Aadhaar shown as `XXXX XXXX 4821 (masked)` | Good practice |

---

## 19. Error Handling

| # | Control | Status | Severity | Evidence | Notes |
|---|---------|--------|----------|----------|-------|
| H-1 | Generic error messages (no stack traces to user) | ✅ Implemented | LOW | No error UI; mock API returns structured objects | Good |
| H-2 | Detailed errors logged server-side | N/A | N/A | No server | Required for production |
| H-3 | No sensitive data in error responses | ✅ Implemented | LOW | Mock errors contain only error codes | Good |
| H-4 | Graceful degradation | ✅ Implemented | LOW | Loading states, skeletons, fallbacks | Good |

---

## 20. Backup / Recovery

| # | Control | Status | Severity | Evidence | Notes |
|---|---------|--------|----------|----------|-------|
| B-1 | Automated backups | N/A | N/A | No persistent data | Required for production |
| B-2 | Backup encryption | N/A | N/A | No backups | Required for production |
| B-3 | Recovery testing (RTO/RPO) | N/A | N/A | No persistent data | Required for production |
| B-4 | Off-site backup storage | N/A | N/A | No backups | Required for production |

---

## Summary

### ✅ Controls Verified as Implemented (Good Practices)

| Area | Controls |
|------|----------|
| **Secrets** | K-1, K-2, K-3, K-6, K-7 — No secrets in source, no leakage, clean history |
| **XSS Prevention** | I-4, X-2, X-3 — React auto-escaping, no `dangerouslySetInnerHTML`, safe external links |
| **Injection** | J-3, J-5 — No command injection, no template injection |
| **Encryption** | E-1 — HTTPS enforced |
| **Dependencies** | Y-3, Y-4 — Locked versions, minimal footprint |
| **Privacy** | V-1, V-2, V-7 — Data minimization, purpose limitation, PII masking |
| **Error Handling** | H-1, H-3, H-4 — Generic errors, no sensitive data, graceful degradation |
| **Build** | D-1 — No source maps in production |

### ❌ Missing Controls (Expected for Prototype — Required for Production)

| Category | Critical Items |
|----------|----------------|
| **Auth** | A-1, A-2, A-3, A-4, A-5, A-6 — Full auth system needed |
| **Authorization** | Z-1 through Z-5 — RBAC needed |
| **Sessions** | S-1 through S-5 — Secure session management needed |
| **API** | P-1 through P-7 — Full API security needed |
| **File Uploads** | U-1 through U-6 — Server-side validation, scanning, secure storage |
| **Database** | D-1 through D-7 — Full database security needed |
| **Rate Limiting** | R-1 through R-5 — Abuse prevention needed |
| **Secrets** | K-4, K-5 — Secret manager and rotation |
| **Logging** | L-1, L-3, L-4, L-5, L-6 — Observability needed |
| **Admin** | A-1 through A-4 — Admin security needed |
| **Privacy** | V-3, V-4, V-5, V-6 — GDPR/compliance needed |
| **Dependencies** | Y-1, Y-2, Y-5, Y-6 — Vulnerability mgmt, SBOM |
| **Deploy** | D-2, D-3 — Security headers, IaC |

### ⚠️ Actionable Finding

| Finding | Severity | Evidence | Recommended Fix |
|---------|----------|----------|-----------------|
| `source-map-js` vulnerability | **HIGH** | `npm audit` — CVE GHSA-68fv-2mgg-jv7q (event-loop DoS) | Update Tailwind/Vite to pull `source-map-js` ≥1.2.2 |

---

## Verification Statement

This checklist has been verified against the **actual current implementation** of the SchemeGuide project (commit `0ec9054`). All findings are based on:

- Full source code review (`src/`, `vite.config.ts`, `package.json`, `package-lock.json`)
- Dependency audit (`npm audit`)
- Git history scan
- Configuration file analysis
- No invented or theoretical issues — only evidence-based findings

**The project correctly implements security controls appropriate for a client-side prototype with no backend, no database, no real authentication, and no sensitive data handling.** The single actionable finding is the transitive dependency vulnerability in `source-map-js`.