# Implementation Status Tracker

This document tracks all 19 items across 6 phases. An item is marked **DONE** only with real command output as proof, or **BLOCKED** with a specific reason.

---

## Phase 1: Audit and Repo
- [ ] 1. Run backend and frontend locally; fix every root cause error.
- [ ] 2. `git ls-files src/lib` lists every imported file.
- [ ] 3. `.gitignore`, `.env.example`, `.python-version`, pinned `requirements.txt`.

---

## Phase 2: Small Model and RAM
- [ ] 4. Switch to `BAAI/bge-small-en-v1.5` with FastEmbed (query_embed vs embed).
- [ ] 5. Rebuild index: ftfy clean, skip copy/README, chunk ~512, dedup, IndexFlatIP.
- [ ] 6. Measure server RAM stage-by-stage (target < 400 MB).

---

## Phase 3: Backend Features
- [ ] 7. Endpoints: `GET /health` & `POST /api/v1/search` (no duplicate sources, 503 if missing).
- [ ] 8. Eligibility rules: `rules/schemes.json` for 20 schemes from real text.
- [ ] 9. `POST /api/v1/eligibility` deterministic rules engine with pytest suite.
- [ ] 10. Application guide: `GET /api/v1/schemes/{id}/guide` (steps, docs, link from text).
- [ ] 11. Trained ML Model: `gen.py` (5,000+ profiles) + `clf.py` (scikit-learn), metrics.
- [ ] 12. Run pytest with 100% passing tests.

---

## Phase 4: Frontend
- [ ] 13. Wire UI to search, eligibility, and scheme guide with Render cold-start retry & disclaimer.
- [ ] 14. `pnpm build` passes and 3 UI features tested locally.

---

## Phase 5: Deploy Files
- [ ] 15. `render.yaml` with Singapore region, strict CORS, and health checks.
- [ ] 16. `README.md` with endpoints, samples, limits, setup.
- [ ] 17. Clean git status on `origin main`.

---

## Phase 6: Deploy and Live Test
- [ ] 18. Deploy to Render & Vercel (or step-by-step instructions and prompt for URLs).
- [ ] 19. Live verification of `/health`, search, eligibility, guide, and CORS.

