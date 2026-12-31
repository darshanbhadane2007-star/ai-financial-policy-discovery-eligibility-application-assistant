from fastapi.testclient import TestClient
from main import app


def test_lgd_states_contains_36_entities():
    with TestClient(app) as client:
        r = client.get("/api/v1/locations/states")
        assert r.status_code == 200
        data = r.json()
        assert data["total"] == 36
        names = {s["name"] for s in data["states"]}
        assert "Maharashtra" in names
        assert "Ladakh" in names
        assert "Delhi" in names


def test_maharashtra_has_all_36_official_districts():
    with TestClient(app) as client:
        r = client.get("/api/v1/locations/states/27/districts")
        assert r.status_code == 200
        data = r.json()
        assert data["total"] == 36
        assert data["district_data_status"] == "verified_official_lgd"
        names = {d["name"] for d in data["districts"]}
        for expected in ("Pune", "Ahilyanagar", "Chhatrapati Sambhajinagar", "Dharashiv", "Palghar", "Mumbai City"):
            assert expected in names

        # Search by former name finds Ahilyanagar
        q = client.get("/api/v1/locations/states/27/districts?q=ahmednagar")
        assert q.status_code == 200
        assert any(d["name"] == "Ahilyanagar" for d in q.json()["districts"])


def test_district_detail_and_not_found():
    with TestClient(app) as client:
        ok = client.get("/api/v1/locations/districts/490")
        assert ok.status_code == 200
        assert ok.json()["district"]["name"] == "Pune"
        assert ok.json()["state"]["name"] == "Maharashtra"

        missing = client.get("/api/v1/locations/districts/999999")
        assert missing.status_code == 404


def test_recommendations_filters_to_national_and_selected_state():
    with TestClient(app) as client:
        r = client.post(
            "/api/v1/schemes/recommendations",
            json={"profile": {"state": "Maharashtra", "age": 20, "occupation": "student"}, "limit": 20},
        )
        assert r.status_code == 200
        body = r.json()
        assert body["total_applicable"] > 0
        assert len(body["results"]) <= 20
        assert body["state"] == "Maharashtra"
