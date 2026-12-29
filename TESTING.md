# SchemeGuide Testing Documentation

This document outlines the testing architecture, automated quality gates, and procedures to run tests locally and in CI/CD.

---

## 1. Unified Test Runner

Run all quality checks and test suites across frontend, Express backend, FastAPI AI backend, accessibility, and E2E in one command:

```bash
pnpm run test:all
```

The unified suite executes in strict sequence and fails on any non-zero exit code:
1. **WCAG 2.2 AA Color Contrast Checker** (`node scripts/check-contrast.js`)
2. **Frontend Type-Check & Production Build** (`pnpm run build`)
3. **Express Core & Payment Sandbox Matrix** (`cd server && pnpm test`)
4. **FastAPI AI Discovery & Scheme Engine Tests** (`.venv\Scripts\pytest`)
5. **Playwright Multi-Viewport E2E & Axe-core A11y Tests** (`playwright test`)

---

## 2. Individual Test Suites

### A. WCAG 2.2 AA Contrast Checker
Validates that text tokens meet `>= 4.5:1` and interactive border/component tokens meet `>= 3.0:1`:
```bash
pnpm run test:contrast
```

### B. Express & Payment Gateway Sandbox Suite
Tests server-side quote generation, integer paise arithmetic, approval guards, order creation, HMAC signature verification, and webhook deduplication:
```bash
pnpm run test:server
```

### C. FastAPI Python AI Discovery Engine
Tests vector search rankings, query expansion, length validation, and rule evaluation:
```bash
pnpm run test:fastapi
```

### D. Playwright E2E & Accessibility Suite
Tests full app navigation, multi-viewport rendering (360px mobile, 768px tablet, 1280px desktop), form labels, and Axe-core accessibility rules:
```bash
pnpm run test:e2e
```

---

## 3. Screenshots Artifacts

During E2E test runs, screenshots are automatically saved to `reports/screenshots/`:
- `dashboard-360px-mobile.png` (Mobile viewport validation without horizontal scroll)
- `dashboard-768px-tablet.png` (Tablet viewport layout)
- `dashboard-1280px-desktop.png` (Full desktop view)
- `search-results-1280px.png` (Interactive search and evaluation flow)
- `payment-history-1280px.png` (Service quotes and payment records table)

