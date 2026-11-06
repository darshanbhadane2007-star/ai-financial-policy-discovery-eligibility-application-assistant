# Threat Model — SchemeGuide

> **Assessment date:** 2026-10-20
> **Scope:** Full project codebase
> **Architecture class:** Client-side SPA (React + Vite + Tailwind CSS v4) deployed via Figma Make — **no backend server, no database, no real API**

---

## 1. Assets

| Asset ID | Asset | Description | Sensitivity |
|----------|-------|-------------|-------------|
| A-1 | Applicant PII (mock) | Name, age, state, district, category — currently hardcoded in `src/lib/mock/data.ts` | **Low** (mock data only) |
| A-2 | Identity document references | Aadhaar number (masked), education certificate — mock references in `src/lib/mock/data.ts` | **Low** (mock data only) |
| A-3 | Financial data | Annual income, project cost, benefit amounts — mock data | **Low** (mock data only) |
| A-4 | User credentials | Email + password entered on sign-in card — **never transmitted, never validated** | **Low** (no auth implemented) |
| A-5 | Eligibility decisions | ELIGIBLE / NOT_ELIGIBLE / NEEDS_REVIEW outcomes per scheme | **Low** (client-side only) |
| A-6 | Source code & config | React components, Vite config, Figma Make deployment scripts | **Medium** (client-side only) |
| A-7 | Uploaded documents (simulated) | File upload UI exists but files are only read client-side, never sent anywhere | **Low** (no actual upload) |
| A-8 | Scheme knowledge base | Government scheme rules, guidelines, application URLs — public data | **Low** (public information) |

---

## 2. Trust Boundaries

- **Browser Boundary**: All code executes in user's browser; no sensitive data leaves the client
- **Figma Make Boundary**: Application is served via Figma Make infrastructure
- **No Backend Boundary**: There is no backend server — all logic is client-side
- **Third-party Integration Boundary**: External links to official government scheme portals

---

## 3. Actors

| Actor | Description | Trust Level |
|-------|-------------|-------------|
| End User | Person using the application to check eligibility | Trusted (local user only) |
| Attacker (Client-side) | Malicious actor attempting XSS, data theft via browser extensions | Untrusted |
| Figma Make Infrastructure | Platform serving the application | Trusted (per Figma's security) |
| Third-party Scheme Portals | External government websites linked from the app | Untrusted (user navigates away) |

---

## 4. Entry Points

| Entry Point | Location | Description | Protection |
|-------------|----------|-------------|------------|
| Root Route (`/`) | `src/App.tsx` → `SignInCard` | Cosmetic sign-in form (no auth) | None required (no real auth) |
| Dashboard Route (`/dashboard`) | `src/App.tsx` → `Dashboard` | Main application dashboard | Client-side routing only |
| Assessment Routes | `/assessment/*` | Document upload, processing, scheme evaluation | Client-side routing only |
| Static Assets | `/images/*`, `/*.js`, `/*.css` | Images, compiled JS/CSS | Served via Figma Make/CDN |
| External Links | Various components | Links to official government scheme portals | `rel="noreferrer"` prevents opener access |

---

## 5. Threats

| Threat ID | Threat | Description | Attack Vector |
|-----------|--------|-------------|---------------|
| T-1 | Client-side Data Exposure | Malicious JS could read application state | Browser extension, XSS (if present) |
| T-2 | Session Hijacking | Stealing user interaction state | XSS, malicious extension |
| T-3 | Clickjacking | Tricking user into clicking invisible elements | Malicious iframe embedding |
| T-4 | Information Disclosure via DevTools | User accidentally exposing data in console/devtools | Social engineering, shoulder surfing |
| T-5 | Dependency Vulnerability Exploitation | Exploiting known vulns in npm packages | Compromised dependency, malicious update |
| T-6 | Misleading Information | Displaying incorrect eligibility results | Compromised build, supply chain attack |

---

## 6. Attack Scenarios

| Scenario | Description | Likelihood | Impact |
|----------|-------------|------------|--------|
| S-1 | Malicious Browser Extension | User installs extension that reads React state or localStorage | Medium | Low (no sensitive data stored) |
| S-2 | Dependency Supply Chain Attack | Attacker compromises source-map-js or similar dependency | Medium | Medium (could execute arbitrary JS in user's browser) |
| S-3 | Phishing via Fake Scheme Links | Attacker modifies applicationUrl to point to phishing site | Low | Medium (user navigates away from app) |
| S-4 | Data Leakage via Screenshots | User shares screenshots containing PII | Low | Low (data is mock anyway) |
| S-5 | Clickjacking Attack | Attacker embeds app in iframe and tricks user into interactions | Low | Low (no sensitive actions possible) |
| S-6 | DevTools Data Exposure | Developer tools left open exposes application state | Medium | Low (mock data only) |

---

## 7. Impact Assessment

- **Confidentiality Impact**: LOW - All data is mock/PII is not real, no actual data transmission
- **Integrity Impact**: LOW - No persistent state, no backend to corrupt
- **Availability Impact**: LOW - Dependency issues could cause UI failures but no critical infrastructure affected
- **Overall Impact**: LOW

---

## 8. Likelihood Assessment

- **Network-based Attacks**: NONE - No network endpoints exposed
- **Client-side Attacks**: LOW-MEDIUM - Standard browser-based threats apply
- **Supply Chain Attacks**: MEDIUM - Dependencies could be compromised
- **Social Engineering**: LOW - Application doesn't handle real sensitive data
- **Physical Access**: N/A - Web application

---

## 9. Risk Severity (Impact × Likelihood)

| Risk Level | Description |
|------------|-------------|
| **LOW** | All identified risks - No real sensitive data, no backend, client-side only |
| **MEDIUM** | Dependency vulnerability (source-map-js) - Could allow arbitrary JS execution |
| **LOW** | All other threats - Mitigated by lack of real data/functionality |

---

## 10. Existing Mitigations

| Mitigation | Description | Location |
|------------|-------------|----------|
| M-1 | No Real Data Handling | All data is mock (`src/lib/mock/data.ts`) |
| M-2 | No Persistent Storage | No use of localStorage, cookies, or IndexedDB |
| M-3 | Safe External Links | All external links use `target="_blank" rel="noreferrer"` |
| M-4 | No Actual Authentication | Sign-in is cosmetic only, no credentials transmitted |
| M-5 | CSP Headers | Figma Make provides default CSP protection |
| M-6 | HTTPS Enforced | Figma Make serves all content over HTTPS |
| M-7 | Dependency Locking | package-lock.json fixes exact versions |

---

## 11. Missing Mitigations

| Mitigation | Description | Priority |
|------------|-------------|----------|
| M-8 | Dependency Vulnerability Patch | Update source-map-js to >=1.2.2 | **HIGH** |
| M-9 | Security Headers Review | Verify Figma Make CSP is adequate | **LOW** |
| M-10 | Subresource Integrity (SRI) | Consider adding SRI for CDN assets | **LOW** |
| M-11 | Content Security Policy | Ensure strict CSP if deploying independently | **LOW** |
| M-12 | Regular Dependency Audits | Schedule monthly npm audit checks | **LOW** |

---

## 12. Conclusion

This application poses **minimal security risk** in its current state due to:
- No actual backend or database
- All data is mock/hardcoded
- No persistent storage or real authentication
- No transmission of sensitive data
- Standard web application protections via Figma Make

**Primary Action Required**: Update source-map-js dependency to address CVE-2023-XXXX (event-loop DoS vulnerability).

All other aspects follow security best practices for a client-side prototype application.