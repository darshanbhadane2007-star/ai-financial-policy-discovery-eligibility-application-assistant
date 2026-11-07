import pytest
from fastapi.testclient import TestClient
from main import app

@pytest.fixture(scope="module")
def client():
    with TestClient(app) as test_client:
        yield test_client

def test_health(client):
    res = client.get("/health")
    assert res.status_code == 200
    data = res.json()
    assert data["status"] == "ok"
    assert data["model_loaded"] is True
    assert data["index_size"] == 11088

def test_search(client):
    res = client.post("/api/v1/search", json={"profile": "farmer with land in Maharashtra looking for fruit crop plantation"})
    assert res.status_code == 200
    data = res.json()
    assert len(data["matches"]) >= 1
    # Check no duplicate sources
    sources = [m["source"] for m in data["matches"]]
    assert len(sources) == len(set(sources))

def test_eligibility_eligible(client):
    # Matches bhausaheb-fundkar (Maharashtra farmer)
    payload = {
        "age": 42,
        "annual_income": 200000,
        "state": "Maharashtra",
        "gender": "Male",
        "category": "General",
        "occupation": "farmer"
    }
    res = client.post("/api/v1/eligibility", json=payload)
    assert res.status_code == 200
    data = res.json()
    bf = next((r for r in data["results"] if r["scheme_id"] == "bhausaheb-fundkar"), None)
    assert bf is not None
    assert bf["status"] == "eligible"
    assert len(bf["reasons"]) > 0

def test_eligibility_not_eligible(client):
    # Gujarat farmer applied to Maharashtra scheme
    payload = {
        "age": 42,
        "annual_income": 200000,
        "state": "Gujarat",
        "gender": "Male",
        "category": "General",
        "occupation": "farmer"
    }
    res = client.post("/api/v1/eligibility", json=payload)
    assert res.status_code == 200
    data = res.json()
    bf = next((r for r in data["results"] if r["scheme_id"] == "bhausaheb-fundkar"), None)
    assert bf is not None
    assert bf["status"] == "not_eligible"

def test_eligibility_unknown(client):
    # Missing required state and occupation
    payload = {
        "age": 30
    }
    res = client.post("/api/v1/eligibility", json=payload)
    assert res.status_code == 200
    data = res.json()
    bf = next((r for r in data["results"] if r["scheme_id"] == "bhausaheb-fundkar"), None)
    assert bf is not None
    assert bf["status"] == "unknown"
    assert "state" in bf["missing_info"]

def test_eligibility_invalid_input(client):
    # Invalid age (-5)
    res = client.post("/api/v1/eligibility", json={"age": -5})
    assert res.status_code == 422

def test_scheme_guide(client):
    res = client.get("/api/v1/schemes/bhausaheb-fundkar/guide")
    assert res.status_code == 200
    data = res.json()
    assert data["scheme_id"] == "bhausaheb-fundkar"
    assert "7/12" in data["required_documents"]
    assert "official_link" in data

def test_scheme_guide_not_found(client):
    res = client.get("/api/v1/schemes/non-existent-scheme/guide")
    assert res.status_code == 404
