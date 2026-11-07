# SchemeGuide: AI Financial Policy Discovery & Eligibility Assistant

An AI-powered civic-tech assistant that helps Indian citizens discover government welfare schemes, check eligibility criteria, and get application guidance.

> **Disclaimer**: All scheme recommendations and checks are indicative only. Please verify rules, eligibility, and official forms at [myscheme.gov.in](https://www.myscheme.gov.in/).

---

## Architecture Overview

- **Frontend**: React 19 + Vite 8 + Tailwind CSS v4, hosted on [Vercel](https://vercel.com). Includes automatic cold-start wake-up notification and retry logic for Render free tier instances.
- **Backend**: FastAPI web service using an ultra-light TF-IDF search matrix (`scikit-learn` + `scipy`), fitting comfortably inside [Render](https://render.com)'s free tier (512 MB RAM ceiling, running under 220 MB RAM).
- **Rules Engine**: Deterministic eligibility evaluation (`rules/engine.py` & `rules/schemes.json`) grounded in official government scheme documentation.

---

## Local Setup

### 1. Backend Setup
```bash
# Create and activate virtual environment
python -m venv .venv
source .venv/bin/activate  # On Windows: .venv\Scripts\activate

# Install runtime dependencies
pip install -r requirements.txt

# (Optional) Rebuild TF-IDF matrix if schemes.pkl changes
python build_tfidf.py

# Run test suite
pytest -v

# Start FastAPI server
uvicorn main:app --host 0.0.0.0 --port 8000 --reload
```

### 2. Frontend Setup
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
  "index_size": 10520
}
```

### 2. Semantic Scheme Search
`POST /api/v1/search`

**Request:**
```bash
curl -X POST http://localhost:8000/api/v1/search \
  -H "Content-Type: application/json" \
  -d '{"profile": "farmer, 45, Maharashtra, low income"}'
```

**Response:**
```json
{
  "query": "farmer, 45, Maharashtra, low income",
  "matches": [
    {
      "rank": 1,
      "score": 0.2272,
      "source": "aos.pdf",
      "preview": "month to a family.Benefits1) The Assam govt. run this Scheme for those women who belong to the low-income groups of society to support them financially..."
    },
    {
      "rank": 2,
      "score": 0.2163,
      "source": "aaas-assam.pdf",
      "preview": "The scheme 'Atal Amrit Abhiyan Scheme' is a flagship scheme of the Government of Assam to provide cashless treatment and coverage of critical care..."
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
    "occupation": "farmer"
  }'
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

## Deployment Steps

### Backend (Render Web Service)
1. Push repository to GitHub.
2. Sign in to [Render Dashboard](https://dashboard.render.com).
3. Click **New +** -> **Web Service** -> select your GitHub repository.
4. Settings:
   - **Name**: `schemeguide-api`
   - **Region**: `Singapore` (or closest region)
   - **Branch**: `main`
   - **Root Directory**: *(leave blank)*
   - **Runtime**: `Python 3`
   - **Build Command**: `pip install -r requirements.txt`
   - **Start Command**: `uvicorn main:app --host 0.0.0.0 --port $PORT --workers 1`
   - **Instance Type**: `Free` (512 MB RAM)
   - **Health Check Path**: `/health`
5. In **Environment Variables**, set:
   - `ALLOWED_ORIGINS` = `http://localhost:5173`
   - `PYTHON_VERSION` = `3.12.0`
6. Click **Deploy Web Service** and copy your live URL.

### Frontend (Vercel)
1. Sign in to [Vercel Dashboard](https://vercel.com).
2. Click **Add New...** -> **Project** -> import the GitHub repository.
3. Configure Project:
   - **Framework Preset**: `Vite`
   - **Root Directory**: `./`
   - **Build Command**: `pnpm build`
   - **Output Directory**: `dist`
4. Under **Environment Variables**, add:
   - `VITE_API_URL`: Your Render backend URL (e.g. `https://schemeguide-api.onrender.com` without trailing slash).
5. Click **Deploy**.
6. Once deployed, add your Vercel URL to Render's `ALLOWED_ORIGINS`.

---

## Known Limits & Operational Notes

1. **Free Tier Cold Start**: Render spins down inactive free tier instances after 15 minutes. The first request will take ~50 seconds to wake up. The frontend UI contains automatic retry logic and displays a waking status message.
2. **Memory Footprint**: The TF-IDF sparse matrix and FastAPI service consume ~214 MB WorkingSet RAM, well below Render's 512 MB limit.
3. **Indicative Grounding**: Criteria not explicitly mentioned in the source documents evaluate to `unknown` rather than guessing.
