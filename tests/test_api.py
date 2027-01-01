from fastapi.testclient import TestClient
from main import app, resources

def test_health():
    with TestClient(app) as client:
        response = client.get("/health")
        assert response.status_code == 200
        assert response.headers.get("cache-control") == "no-store"
        assert response.headers.get("x-frame-options") == "DENY"
        assert response.headers.get("referrer-policy") == "strict-origin-when-cross-origin"
        data = response.json()
        assert data["status"] == "ok"
        assert data["model_loaded"] is True
        assert data["index_size"] > 0

def test_search_real_query():
    with TestClient(app) as client:
        response = client.post(
            "/api/v1/search",
            json={"profile": "farmer, 45, Maharashtra, low income"}
        )
        assert response.status_code == 200
        assert response.headers.get("cache-control") == "no-store"
        assert response.headers.get("x-frame-options") == "DENY"
        assert response.headers.get("referrer-policy") == "strict-origin-when-cross-origin"
        data = response.json()
        assert data["query"] == "farmer, 45, Maharashtra, low income"
        matches = data["matches"]
        assert len(matches) > 0
        assert len(matches) <= 5

        # Check rankings, scores, sources, and previews
        seen_sources = set()
        prev_score = 1.01
        for m in matches:
            assert m["score"] > 0
            assert m["score"] <= prev_score
            prev_score = m["score"]
            assert m["source"] not in seen_sources
            seen_sources.add(m["source"])
            assert len(m["preview"]) <= 400
            assert "farmer" in m["preview"].lower() or "income" in m["preview"].lower() or "scheme" in m["preview"].lower()

def test_search_validation_error_too_short():
    with TestClient(app) as client:
        response = client.post(
            "/api/v1/search",
            json={"profile": "ab"}  # < 3 chars
        )
        assert response.status_code == 422

def test_search_validation_error_too_long():
    with TestClient(app) as client:
        response = client.post(
            "/api/v1/search",
            json={"profile": "a" * 1001}  # > 1000 chars
        )
        assert response.status_code == 422

def test_search_service_unavailable():
    # Test 503 error when resources are missing
    with TestClient(app) as client:
        saved_docs = resources.get("docs")
        try:
            resources["docs"] = None
            response = client.post(
                "/api/v1/search",
                json={"profile": "valid search profile"}
            )
            assert response.status_code == 503
        finally:
            resources["docs"] = saved_docs


def test_eligibility_full_catalog():
    with TestClient(app) as client:
        response = client.post(
            "/api/v1/eligibility",
            json={
                "age": 35,
                "annual_income": 80000,
                "state": "Assam",
                "gender": "female",
                "category": "SC",
            },
        )
        assert response.status_code == 200
        results = response.json()["results"]
        assert len(results) >= 500
        order = {"eligible": 0, "unknown": 1, "not_eligible": 2}
        ranks = [order[r["status"]] for r in results]
        assert ranks == sorted(ranks)


def test_scheme_guide_returns_real_content():
    with TestClient(app) as client:
        response = client.get("/api/v1/schemes/aaby/guide")
        assert response.status_code == 200
        guide = response.json()
        assert guide["scheme_id"] == "aaby"
        assert "are you sure" not in guide["scheme_name"].lower()
        assert guide["official_link"] != ""
        assert guide["required_documents"] != "not stated in source"
        assert guide["application_steps"] != "not stated in source"


def test_scheme_guide_not_found():
    with TestClient(app) as client:
        response = client.get("/api/v1/schemes/does-not-exist-xyz/guide")
        assert response.status_code == 404


def test_schemes_catalog_and_stats():
    with TestClient(app) as client:
        stats_res = client.get("/api/v1/schemes/stats")
        assert stats_res.status_code == 200
        assert stats_res.headers.get("x-content-type-options") == "nosniff"
        stats = stats_res.json()
        assert stats["total_schemes"] >= 550
        assert stats["with_documents"] >= 550
        assert stats["with_application_steps"] >= 550

        list_res = client.get("/api/v1/schemes?q=tractor&limit=10")
        assert list_res.status_code == 200
        body = list_res.json()
        assert body["total"] >= 1
        assert len(body["items"]) >= 1

        search_res = client.post("/api/v1/search", json={"profile": "farmer tractor subsidy Gujarat"})
        assert search_res.status_code == 200
        matches = search_res.json()["matches"]
        assert len(matches) >= 1
        assert any(m.get("scheme_id") for m in matches)


def test_ready_and_request_id():
    with TestClient(app) as client:
        res = client.get("/ready", headers={"X-Request-Id": "req-trace-123"})
        assert res.status_code == 200
        assert res.headers.get("x-request-id") == "req-trace-123"
        assert res.json()["status"] == "ready"

        saved_schemes = resources["schemes"]
        try:
            resources["schemes"] = []
            not_ready = client.get("/ready")
            assert not_ready.status_code == 503
        finally:
            resources["schemes"] = saved_schemes


def test_eligibility_string_criteria_and_boundaries():
    from rules.engine import UserProfile, evaluate_scheme_eligibility

    scheme = {
        "id": "boundary-test",
        "name": "Boundary Test Scheme",
        "source_file": "unit-test",
        "criteria": {
            "min_age": 18,
            "max_age": 60,
            "max_annual_income": 200000,
            "states": "Maharashtra",
            "category": "SC",
        },
    }
    ok = evaluate_scheme_eligibility(
        scheme, UserProfile(age=18, annual_income=200000, state="maharashtra", category="sc")
    )
    assert ok.status == "eligible"

    too_old = evaluate_scheme_eligibility(
        scheme, UserProfile(age=61, annual_income=100000, state="Maharashtra", category="SC")
    )
    assert too_old.status == "not_eligible"

    missing = evaluate_scheme_eligibility(scheme, UserProfile(age=25))
    assert missing.status == "unknown"
    assert missing.decision_label == "NEEDS_MORE_INFORMATION"
    assert "annual_income" in missing.missing_info
    assert "state" in missing.missing_info
    assert "category" in missing.missing_info


def test_search_modes_and_bm25_fallback():
    with TestClient(app) as client:
        for mode in ("bm25", "tfidf", "hybrid"):
            res = client.post(
                "/api/v1/search",
                json={"profile": "widow pension financial assistance", "mode": mode},
            )
            assert res.status_code == 200
            body = res.json()
            assert len(body["matches"]) > 0
            assert all(0 < m["score"] <= 1.0 for m in body["matches"])

        saved_bm25 = resources.get("bm25")
        try:
            resources["bm25"] = None
            res = client.post("/api/v1/search", json={"profile": "student scholarship", "mode": "bm25"})
            assert res.status_code == 200
            assert res.json()["retrieval_mode"] == "tfidf"
        finally:
            resources["bm25"] = saved_bm25


def test_extended_eligibility_criteria():
    from rules.engine import UserProfile, evaluate_scheme_eligibility

    scheme = {
        "id": "ext-test",
        "name": "Extended Criteria Scheme",
        "source_file": "unit-test",
        "criteria": {
            "bpl_required": True,
            "disability_required": True,
            "min_disability_percentage": 40,
            "farmer_required": True,
            "max_landholding_acres": 5.0,
            "widow_required": True,
            "minority_required": True,
            "rural_or_urban": "rural",
        },
    }
    full_ok = evaluate_scheme_eligibility(
        scheme,
        UserProfile(
            bpl_status=True,
            disability_status=True,
            disability_percentage=45,
            farmer_status=True,
            landholding_acres=2.5,
            widow_status=True,
            minority_status=True,
            rural_or_urban="rural",
        ),
    )
    assert full_ok.decision_label == "ELIGIBLE"
    assert len(full_ok.verified_conditions) == 7

    fail_pct = evaluate_scheme_eligibility(
        scheme,
        UserProfile(
            bpl_status=True,
            disability_status=True,
            disability_percentage=30,
            farmer_status=True,
            landholding_acres=2.5,
            widow_status=True,
            minority_status=True,
            rural_or_urban="rural",
        ),
    )
    assert fail_pct.decision_label == "NOT_ELIGIBLE"
    assert any("30%" in c for c in fail_pct.failed_conditions)

    incomplete = evaluate_scheme_eligibility(scheme, UserProfile(bpl_status=True))
    assert incomplete.decision_label == "NEEDS_MORE_INFORMATION"
    assert "disability_status" in incomplete.missing_info
    assert "rural_or_urban" in incomplete.missing_info


def test_unverified_and_empty_criteria_never_claim_eligible():
    from rules.engine import UserProfile, evaluate_scheme_eligibility

    # Empty criteria must never falsely claim ELIGIBLE
    empty_res = evaluate_scheme_eligibility(
        {"id": "empty-crit", "name": "Unparsed Scheme", "criteria": {}},
        UserProfile(age=22, state="Maharashtra"),
    )
    assert empty_res.status == "unknown"
    assert empty_res.decision_label == "POTENTIALLY_ELIGIBLE"
    assert len(empty_res.unverified_conditions) >= 1

    # Unsupported structured criterion key must stay POTENTIALLY_ELIGIBLE
    unsupported_res = evaluate_scheme_eligibility(
        {
            "id": "unsup-crit",
            "name": "Marks Scheme",
            "criteria": {"states": ["Maharashtra"], "min_marks_pct": 60},
        },
        UserProfile(state="Maharashtra"),
    )
    assert unsupported_res.status == "unknown"
    assert unsupported_res.decision_label == "POTENTIALLY_ELIGIBLE"
    assert any("min_marks_pct" in u for u in unsupported_res.unverified_conditions)

    # Descriptive eligibility_conditions must prevent false ELIGIBLE
    desc_res = evaluate_scheme_eligibility(
        {
            "id": "desc-crit",
            "name": "Scholarship With Extra Rules",
            "criteria": {"states": ["Maharashtra"]},
            "eligibility_conditions": ["Must maintain 75% attendance during the academic year"],
        },
        UserProfile(state="Maharashtra"),
    )
    assert desc_res.status == "unknown"
    assert desc_res.decision_label == "POTENTIALLY_ELIGIBLE"
    assert any("75% attendance" in u for u in desc_res.unverified_conditions)

    # Hard mandatory failure still yields NOT_ELIGIBLE even with descriptive conditions
    fail_res = evaluate_scheme_eligibility(
        {
            "id": "desc-fail",
            "name": "Maharashtra Only Scheme",
            "criteria": {"states": ["Maharashtra"]},
            "eligibility_conditions": ["Must maintain 75% attendance"],
        },
        UserProfile(state="Assam"),
    )
    assert fail_res.status == "not_eligible"
    assert fail_res.decision_label == "NOT_ELIGIBLE"
