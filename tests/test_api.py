import pytest
from fastapi.testclient import TestClient
from main import app, ml_resources

@pytest.fixture(scope="module")
def client():
    with TestClient(app) as test_client:
        yield test_client

def test_health_check(client):
    response = client.get("/health")
    assert response.status_code == 200
    data = response.json()
    assert "status" in data
    assert "model_loaded" in data
    assert "index_size" in data
    assert data["model_loaded"] is True
    assert data["index_size"] == 11093

def test_search_endpoint(client):
    payload = {
        "profile": "farmer, 45, Maharashtra, low income looking for crop insurance and subsidy",
        "top_k": 3
    }
    response = client.post("/api/v1/search", json=payload)
    assert response.status_code == 200
    data = response.json()
    assert data["query"] == payload["profile"]
    assert len(data["matches"]) == 3
    assert data["matches"][0]["rank"] == 1
    assert "score" in data["matches"][0]
    assert "source" in data["matches"][0]

def test_search_validation_error(client):
    # Too short input
    response = client.post("/api/v1/search", json={"profile": "a"})
    assert response.status_code == 422

