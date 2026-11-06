# Attack Surface Analysis — SchemeGuide

> **Assessment date:** 2026-10-20
> **Scope:** Full project codebase
> **Architecture class:** Client-side SPA (React + Vite + Tailwind CSS v4) deployed via Figma Make — **no backend server, no database, no real API**

---

## 1. Architecture Summary

```
┌─────────────────────────────────────────────────────────────────┐
│                        USER'S BROWSER                            │
│                                                                  │
│  ┌─────────────────────────────────────────────────────────┐   │
│  │  index.html                                              │   │
│  │    └─ main.tsx → App.tsx                                 │   │
│  │         ├─ RouterProvider (custom, History API)         │   │
│  │         ├─ ToastProvider                                 │   │
│  │         ├─ CaseProvider (React Context, mock data)      │   │
│  │         └─ Routes                                        │   │
│  │              ├─ /           → SignInCard (cosmetic)      │   │
│  │              ├─ /dashboard  → Dashboard                  │   │
│  │              ├─ /assessment/*  → Assessment flow         │   │
│  │              ├─ /reviews    → Reviews                    │   │
│  │              ├─ /schemes    → SchemeResults / Detail     │   │
│  │              └─ /guidance   → Guidance                   │   │
│  └─────────────────────────────────────────────────────────┘   │
│                                                                  │
│  Static Assets: /images/*.jpeg, /images/*.png                  │
│  External Links: Government scheme portals (target="_blank")   │
└─────────────────────────────────────────────────────────────────┘
```

---

## 2. Public Endpoints

| Endpoint | Method | Handler | Authentication | Input Validation |
|----------|--------|---------|----------------|------------------|
| `/` | GET | `index.html` + `main.tsx` | None (cosmetic sign-in) | N/A |
| `/dashboard` | GET | `Dashboard.tsx` | None (client-side only) | N/A |
| `/assessment/new` | GET | `NewAssessment.tsx` | None | N/A |
| `/assessment/:id/upload` | GET | `Upload.tsx` | None | File type check (PDF/PNG/JPG) |
| `/assessment/:id/processing` | GET | `Processing.tsx` | None | N/A |
| `/assessment/:id/extraction` | GET | `ExtractionReview.tsx` | None | User edits facts |
| `/assessment/:id/schemes` | GET | `SchemeResults.tsx` | None | N/A |
| `/assessment/:id/schemes/:sid` | GET | `SchemeDetail.tsx` | None | N/A |
| `/assessment/:id/guidance` | GET | `Guidance.tsx` | None | N/A |
| `/reviews` | GET | `Reviews.tsx` | None | N/A |
| `/history` | GET | (Not implemented) | None | N/A |
| `/settings` | GET | (Not implemented) | None | N/A |
| `/images/*` | GET | Static files | None | N/A |

**Key Finding:** All routes are **client-side only** — no server endpoints exist.

---

## 3. Internal Endpoints (None)

| Category | Status | Evidence |
|----------|--------|----------|
| API routes | **NONE** | No `server/` directory, no `api/` routes |
| Server functions | **NONE** | No `"use server"` directives |
| Webhooks | **NONE** | No webhook handlers |
| Background jobs | **NONE** | No job queue / worker |

---

## 4. Authentication/Authorization Surfaces

| Surface | Implementation | Risk |
|---------|---------------|------|
| Sign-in Form | `SignInCard.tsx` — **cosmetic only**, no validation, no token, no session | **LOW** — doesn't protect anything |
| Protected Routes | **NONE** — all routes accessible without auth | **LOW** (by design, prototype) |
| Session Management | **NONE** — no cookies, tokens, or storage | N/A |
| Role-Based Access | **NONE** | N/A |
| Google OAuth Button | `SignInCard.tsx` — non-functional button only | **LOW** (placeholder) |

**Critical Observation:** The application **has no real authentication or authorization**. The sign-in form simulates a login flow but:
- Does not send credentials anywhere
- Does not create a session
- Simply navigates to `/dashboard` after 1.4s timeout
- Anyone can access all routes directly via URL

---

## 5. User Inputs

| Input Point | Component | Input Type | Validation | Sanitization |
|-------------|-----------|------------|------------|--------------|
| Email field | `SignInCard.tsx` | `type="email"` | Browser native only | None (never submitted) |
| Password field | `SignInCard.tsx` | `type="password"` | None | None |
| File upload | `Upload.tsx` | `accept=".pdf,.png,.jpg,.jpeg"` | Extension check only (client) | Filename displayed, no processing |
| Fact editing | `ExtractionReview.tsx` | Text input | None | React state update only |
| Search input | `SchemeSearch` (AppShell) | Text | Filter against mock data | None needed (local filter) |

**Key Finding:** All user inputs are **client-side only** — no data leaves the browser.

---

## 6. File Uploads

### Current Implementation (`Upload.tsx`)

```typescript
const ok = /\.(pdf|png|jpe?g)$/i.test(f.name);
// Files added to local React state only
// Never sent to any server
```

| Aspect | Status |
|--------|--------|
| Server-side upload | **NOT IMPLEMENTED** |
| File type validation | Extension only (client-side) |
| File size limit | 20 MB (UI claim only, not enforced) |
| Malware scanning | **NONE** |
| Storage | React state (memory only) |
| Persistence | **NONE** — lost on refresh |

**Risk:** LOW — Files never leave browser. If backend added later, this is a **HIGH RISK** area requiring server-side validation, malware scanning, and secure storage.

---

## 7. Database Access

| Aspect | Status |
|--------|--------|
| Database | **NONE** — No database configured |
| ORM / Query layer | **NONE** |
| SQL injection surface | **NONE** |
| Connection strings | **NONE** |
| Migrations | **NONE** |

All data is hardcoded in `src/lib/mock/data.ts` (TypeScript objects).

---

## 8. Storage

| Storage Type | Usage | Risk |
|--------------|-------|------|
| localStorage | **NOT USED** | NONE |
| sessionStorage | **NOT USED** | NONE |
| IndexedDB | **NOT USED** | NONE |
| Cookies | **NOT USED** | NONE |
| React Context | Case state (mock data) | LOW — in-memory only |

---

## 9. Webhooks

| Aspect | Status |
|--------|--------|
| Incoming webhooks | **NONE** |
| Outgoing webhooks | **NONE** |
| Event subscriptions | **NONE** |

---

## 10. Third-Party Integrations

| Integration | Purpose | Implementation | Risk |
|-------------|---------|----------------|------|
| **Figma Make** | Hosting / deployment | Platform serves built assets | LOW (trusted platform) |
| **Government Scheme Portals** | External links | `<a href={scheme.applicationUrl} target="_blank" rel="noreferrer">` | LOW — user navigates away |
| **Google Analytics** | Analytics (optional) | `site.json` `googleAnalyticsId` — **currently empty** | NONE (not configured) |
| **Google OAuth** | SSO (placeholder) | Non-functional button in `SignInCard` | LOW — not implemented |
| **Tailwind CSS / Vite** | Build tooling | Dev dependencies only | LOW (build-time) |
| **Framer Motion** | Animations | Runtime dependency | LOW |
| **Lucide React** | Icons | Runtime dependency | LOW |

---

## 11. Admin Surfaces

| Surface | Status |
|---------|--------|
| Admin dashboard | **NOT IMPLEMENTED** |
| Admin API | **NONE** |
| User management | **NONE** |
| Configuration UI | **NONE** (only mock data) |

---

## 12. Network/Deployment Exposure

| Surface | Configuration | Risk |
|---------|---------------|------|
| HTTPS | Enforced by Figma Make | LOW |
| CSP | Figma Make default | LOW |
| HSTS | Figma Make default | LOW |
| Subresource Integrity | Not configured | LOW (no external CDN scripts) |
| Source maps | Disabled in production build | LOW |
| CORS | N/A (no API) | N/A |

### Vite Dev Server (Development Only)

```typescript
server: {
  host: process.env.FIGMA_DEV_SERVER_HOST || '0.0.0.0',
  port: parseInt(process.env.PORT || '8443'),
  strictPort: true,
}
```

**Risk:** **DEVELOPMENT ONLY** — binds to `0.0.0.0` (all interfaces). In Figma Make environment this is containerized. Not applicable to production.

---

## 13. Dependencies and Externally Reachable Surfaces

### Production Dependencies (4)

| Package | Version | Purpose | Reachable? |
|---------|---------|---------|------------|
| `react` | ^19.0.0 | UI framework | Runtime (bundled) |
| `react-dom` | ^19.0.0 | DOM renderer | Runtime (bundled) |
| `framer-motion` | ^13.4.4 | Animations | Runtime (bundled) |
| `lucide-react` | ^1.48.0 | Icons | Runtime (bundled) |

### Development Dependencies (Key)

| Package | Version | Purpose | Vulnerabilities |
|---------|---------|---------|-----------------|
| `vite` | ^8.0.5 | Build tool | None (v8.3.1 resolved) |
| `@vitejs/plugin-react` | ^6.0.0 | React plugin | None |
| `tailwindcss` | ^4.0.0 | CSS framework | Transitive: source-map-js |
| `@tailwindcss/vite` | ^4.0.0 | Vite plugin | Transitive: source-map-js |
| `oxfmt` | ^0.2.0 | Formatter | None |
| `typescript` | ^5.7.0 | Type checker | None |

### Vulnerability Summary

| Package | Severity | CVE | Fixed In | Action |
|---------|----------|-----|----------|--------|
| `source-map-js` | **HIGH** | GHSA-68fv-2mgg-jv7q | ≥1.2.2 | Update Tailwind/Vite |

**Dependency Attack Surface:** LOW — Only 4 runtime dependencies, all bundled. The single HIGH vulnerability is in a build-time transitive dependency (`source-map-js` used by PostCSS/Tailwind), not in production code.

---

## 14. Summary of Attack Surface

| Category | Surface Count | Risk Level |
|----------|---------------|------------|
| Public Endpoints | 12 routes | LOW (client-side only) |
| Internal Endpoints | 0 | N/A |
| Auth Surfaces | 1 (cosmetic) | LOW |
| User Inputs | 5 | LOW (client-side only) |
| File Uploads | 1 | LOW (no server) |
| Database | 0 | N/A |
| Storage | 0 (in-memory only) | LOW |
| Webhooks | 0 | N/A |
| Third-party | 3 active | LOW |
| Admin | 0 | N/A |
| Network/Deploy | Figma Make | LOW |
| Dependencies | 4 prod, 94 dev | LOW (1 HIGH transitive) |

**Overall Attack Surface: MINIMAL**

This is a **client-side prototype with no backend, no database, no real authentication, and no data transmission**. The attack surface consists almost entirely of standard browser-based threats (XSS, extensions, supply chain) with no server-side components to attack.

---

## 15. Areas Requiring Attention If Backend Added

| Area | Current State | Production Requirements |
|------|---------------|------------------------|
| Authentication | Cosmetic only | Real auth (JWT, sessions, OAuth) |
| Authorization | None | RBAC, route guards |
| API | Mock functions | REST/GraphQL with validation |
| File Upload | Client state only | Server upload, validation, scanning |
| Database | Mock data | PostgreSQL/other with parameterized queries |
| Secrets | None | Secret manager, env vars, rotation |
| Rate Limiting | None | Per-user, per-endpoint limits |
| Audit Logging | None | Structured logging for sensitive ops |