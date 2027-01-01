# SchemeGuide Testing Guide

This guide describes the test suites that exist in the repository and how to run them locally.

## Prerequisites

- Node.js 22 and pnpm 10.34.3 for the root frontend.
- Python 3.12 for the FastAPI service and Python tests.
- Git LFS installed and the model/index artifacts downloaded before running FastAPI tests.
- Dependencies installed in the root, Python and `server/` workspaces as described below.

## 1. Install dependencies

~~~bash
corepack enable
pnpm install

python -m venv .venv
# Windows PowerShell: .venv\Scripts\Activate.ps1
# macOS / Linux:      source .venv/bin/activate
python -m pip install --upgrade pip
pip install -r requirements.txt -r requirements-dev.txt

cd server
pnpm install
cd ..
~~~

The Python test suite starts the FastAPI application and its lifespan loader. Use `git lfs pull` after cloning so serialized retrieval artifacts are actual files rather than LFS pointer text.

## 2. Run the suites individually

### Root frontend build

~~~bash
pnpm build
~~~

### WCAG contrast audit

~~~bash
pnpm test:contrast
~~~

### Python FastAPI, retrieval, eligibility, locations and API Setu connector tests

~~~bash
python -m pytest -q
~~~

### Express and Razorpay service tests

~~~bash
cd server
pnpm test
~~~

### Playwright end-to-end tests

~~~bash
pnpm test:e2e
~~~

Install the Playwright browser binaries for the configured project before the first run:

~~~bash
pnpm exec playwright install chromium
~~~

The E2E suite is configured in `playwright.config.ts` and uses `e2e/`.

## 3. Unified local command

After installing all dependencies and activating the Python virtual environment, run:

~~~bash
pnpm test:all
~~~

The root script runs the contrast audit, root production build, Express tests, Python tests and Playwright suite in sequence. It stops on the first failing command.

## 4. Continuous integration

The repository CI workflow is defined in `.github/workflows/ci.yml`. It runs the root frontend build and contrast audit, the Python test suite, and the Express test suite on pushes and pull requests targeting `main`.

The workflow uses Git LFS checkout because the Python application loads versioned retrieval artifacts during test startup.

## 5. Current test coverage map

| Suite | Main areas |
| --- | --- |
| `tests/test_api.py` | FastAPI health, search and eligibility safeguards |
| `tests/test_locations.py` | LGD State, district, sub-district and location behaviour |
| `tests/test_apisetu_myscheme.py` | Connector configuration, authentication, retries, rate limits, provenance, sync and secret redaction |
| `server/src/payments/__tests__/` | Quote, order, payment verification, webhook, refund and access-control scenarios |
| `e2e/` | Browser navigation and responsive application flows |
| `scripts/check-contrast.js` | Colour contrast checks for design tokens |

## 6. Screenshots and generated output

The repository documents E2E screenshot paths under `reports/screenshots/`. Treat checked-in screenshot files as fixtures or prior report artefacts, not proof that a new E2E run passed. Use the current test output and CI run as the evidence for the code under test.
