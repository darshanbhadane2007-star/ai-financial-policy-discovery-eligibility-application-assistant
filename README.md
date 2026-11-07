# SchemeGuide: AI Financial Policy Discovery & Eligibility Assistant

An AI-powered civic-tech assistant that helps Indian citizens discover government welfare schemes, check deterministic eligibility criteria with machine-learning ranking, and get step-by-step application guidance.

> **Disclaimer**: All eligibility checks and scheme recommendations are indicative only. Please verify rules, eligibility, and official forms at [myscheme.gov.in](https://www.myscheme.gov.in/).

---

## Architecture Overview

- **Frontend**: React 19 + Vite 8 + Tailwind CSS v4, deployed to [Vercel](https://vercel.com). Includes automatic cold-start wake-up notification and retry logic for Render free tier instances.
- **Backend**: FastAPI web service with memory-mapped FAISS index (`faiss.IndexFlatIP`) and FastEmbed (`BAAI/bge-small-en-v1.5`), deployed to [Render](https://render.com) (free tier 512 MB RAM, Singapore region).
- **Rules Engine**: Deterministic criteria evaluation (`rules/engine.py` & `rules/schemes.json`) backed strictly by source government scheme documents.
- **ML Classifier**: Scikit-learn Logistic Regression pipeline (`clf.joblib` & `metrics.json`) trained on 5,500 labeled synthetic citizen profiles to compute probability scoring without overriding rule authority.

---

## Local Setup

### 1. Prerequisites
- Python 3.12 (or 3.14 compatible)
- Node.js 20+ & `pnpm` (or `npm`)

### 2. Backend Setup
```bash
# Create and activate virtual environment
python -m venv .venv
source .venv/bin/activate  # On Windows: .venv\Scripts\activate

# Install runtime dependencies
pip install -r requirements.txt

# (Optional) Install training requirements to retrain index or classifier
pip install -r requirements-train.txt

# Run test suite
pytest -v

# Start FastAPI backend
uvicorn main:app --host 0.0.0.0 --port 8000 --reload
```

### 3. Frontend Setup
```bash
# Install frontend dependencies
pnpm install

# Start Vite dev server
pnpm dev

# Build for production
pnpm build
```

---

## API Endpoints & Sample Requests

### 1. Health Check
`GET /health`
```json
{
  "status": "ok",
  "model_loaded": true,
  "index_size": 11088
}
```

### 2. Semantic Scheme Search
`POST /api/v1/search`

**Request:**
```bash
curl -X POST http://localhost:8000/api/v1/search \
  -H "Content-Type: application/json" \
  -d '{"profile": "farmer, 45, Maharashtra, low income", "top_k": 3}'
```

**Response:**
```json
{
  "query": "farmer, 45, Maharashtra, low income",
  "matches": [
    {
      "rank": 1,
      "score": 0.7681,
      "source": "data/myscheme/kisan-credit-card-kcc.txt",
      "preview": "Kisan Credit Card (KCC) scheme provides adequate and timely credit support from the banking system to farmers for their cultivation and other needs..."
    },
    {
      "rank": 2,
      "score": 0.7423,
      "source": "data/myscheme/pm-kisan-samman-nidhi.txt",
      "preview": "Pradhan Mantri Kisan Samman Nidhi (PM-KISAN) is a Central Sector scheme with 100% funding from Government of India..."
    }
  ]
}
```

### 3. Citizen Profile Eligibility
`POST /api/v1/eligibility`

**Request:**
```bash
curl -X POST http://localhost:8000/api/v1/eligibility \
  -H "Content-Type: application/json" \
  -d '{
    "age": 45,
    "annual_income": 120000,
    "state": "Maharashtra",
    "gender": "Male",
    "category": "General",
    "occupation": "Farmer"
  }'
```

**Response:**
```json
{
  "profile": {
    "age": 45,
    "annual_income": 120000,
    "state": "Maharashtra",
    "gender": "Male",
    "category": "General",
    "occupation": "Farmer"
  },
  "ml_any_eligible_probability": 0.9421,
  "results": [
    {
      "scheme_id": "pm-kisan",
      "scheme_name": "Pradhan Mantri Kisan Samman Nidhi (PM-KISAN)",
      "status": "eligible",
      "reasons": [
        "Age 45 satisfies eligible age limit",
        "Occupation 'Farmer' matches scheme criteria"
      ],
      "missing_info": [],
      "source": "data/myscheme/pm-kisan-samman-nidhi.txt",
      "ml_probability": 0.9421
    }
  ]
}
```

### 4. Application Guide
`GET /api/v1/schemes/{scheme_id}/guide`

**Request:**
```bash
curl http://localhost:8000/api/v1/schemes/pm-kisan/guide
```

**Response:**
```json
{
  "scheme_id": "pm-kisan",
  "scheme_name": "Pradhan Mantri Kisan Samman Nidhi (PM-KISAN)",
  "source_file": "data/myscheme/pm-kisan-samman-nidhi.txt",
  "official_link": "https://pmkisan.gov.in",
  "required_documents": "Aadhaar Card, Landholding papers, Savings Bank Account passbook details.",
  "application_steps": "1. Visit the official PM-KISAN portal (pmkisan.gov.in) -> Farmers Corner.\n2. Click on 'New Farmer Registration'.\n3. Enter Aadhaar number and captcha, select state, and fill land record details."
}
```

---

## Environment Variables

| Variable | Target | Description | Example / Default |
|---|---|---|---|
| `ALLOWED_ORIGINS` | Backend | Comma-separated CORS allowed domains (no `*`) | `http://localhost:5173,https://your-app.vercel.app` |
| `PORT` | Backend | Port assigned by Render or local runner | `8000` (defaults to `$PORT` in production) |
| `PYTHON_VERSION` | Backend | Python runtime version pinned on Render | `3.12.0` |
| `VITE_API_URL` | Frontend | Base URL of deployed FastAPI backend | `https://schemeguide-api.onrender.com` |

---

## Deployment Instructions

### Backend (Render Web Service)
1. Push repository to GitHub.
2. Sign in to [Render Dashboard](https://dashboard.render.com).
3. Click **New +** -> **Web Service** -> connect your GitHub repository.
4. Settings:
   - **Name**: `schemeguide-api`
   - **Region**: `Singapore` (ap-southeast-1)
   - **Branch**: `main`
   - **Root Directory**: *(leave blank)*
   - **Runtime**: `Python 3`
   - **Build Command**: `pip install -r requirements.txt`
   - **Start Command**: `uvicorn main:app --host 0.0.0.0 --port $PORT --workers 1`
   - **Instance Type**: `Free` (512 MB RAM)
   - **Health Check Path**: `/health`
5. In **Environment Variables**, set:
   - `PYTHON_VERSION` = `3.12.0`
   - `ALLOWED_ORIGINS` = `http://localhost:5173,https://<your-vercel-app>.vercel.app`
6. Click **Deploy Web Service** and copy your live URL (e.g., `https://schemeguide-api.onrender.com`).

### Frontend (Vercel)
1. Sign in to [Vercel Dashboard](https://vercel.com).
2. Click **Add New...** -> **Project** -> import the GitHub repository.
3. Configure Project:
   - **Framework Preset**: `Vite`
   - **Root Directory**: `./`
   - **Build Command**: `pnpm build` (or `npm run build`)
   - **Output Directory**: `dist`
4. Under **Environment Variables**, add:
   - `VITE_API_URL`: Your Render backend URL (e.g. `https://schemeguide-api.onrender.com` without trailing slash).
5. Click **Deploy**.
6. Once deployed, copy your Vercel production URL and ensure it is included in Render's `ALLOWED_ORIGINS`.

---

## Known Limits & Operational Notes

1. **Free Tier Cold Start**: Render spins down inactive free instances. The first request after idle can take ~50 seconds to boot. The frontend UI includes an automatic wake-up alert and retry timer to guide citizens gracefully.
2. **Memory Footprint**: Total memory footprint is strictly budgeted under 400 MB (measured ~362 MB with FastEmbed ONNX, memory-mapped FAISS index, and scikit-learn classifier) to run reliably inside Render's 512 MB ceiling without OOMs.
3. **Indicative Grounding**: Eligibility rules evaluate the 20 central schemes cataloged in `rules/schemes.json`. Criteria not explicitly mentioned in the source documents evaluate to `unknown` rather than guessing.
