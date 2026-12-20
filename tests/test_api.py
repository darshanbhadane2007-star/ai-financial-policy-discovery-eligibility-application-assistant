from fastapi.testclient import TestClient
from main import app, resources

def test_health():
    with TestClient(app) as client:
        response = client.get("/health")
        assert response.status_code == 200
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


def test_catalog_guides():
    with TestClient(app) as client:
        catalog = client.get("/api/v1/schemes").json()["schemes"]
        assert len(catalog) == len(resources["schemes"]) > 0
        for entry in catalog:
            guide = client.get("/api/v1/schemes/" + entry["schemeId"] + "/guide")
            assert guide.status_code == 200
            assert guide.json()["scheme_id"] == entry["schemeId"]


def test_occupation_and_other_conditions():
    from rules.engine import UserProfile, evaluate_scheme_eligibility
    scheme = {"id": "example", "name": "Example", "criteria": {"occupation": "farmer"}}
    assert evaluate_scheme_eligibility(scheme, UserProfile(occupation="a")).status == "unknown"
    assert evaluate_scheme_eligibility(scheme, UserProfile(occupation="Farmer")).status == "eligible"
    scheme["criteria"]["other"] = "Must own farmland"
    assert evaluate_scheme_eligibility(scheme, UserProfile(occupation="Farmer")).status == "unknown"
