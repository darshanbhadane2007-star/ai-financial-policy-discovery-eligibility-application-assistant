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
            json={
                "profile": {
                    "state": "Maharashtra",
                    "district": "Jalgaon",
                    "taluka": "Amalner",
                    "village": "Marwad",
                    "age": 20,
                    "occupation": "student",
                },
                "limit": 20,
            },
        )
        assert r.status_code == 200
        body = r.json()
        assert body["total_applicable"] > 0
        assert len(body["results"]) <= 20
        assert body["state"] == "Maharashtra"
        assert body["district"] == "Jalgaon"
        assert body["taluka"] == "Amalner"
        assert body["village"] == "Marwad"


def test_jalgaon_has_15_official_talukas_and_dynamic_term():
    with TestClient(app) as client:
        r = client.get("/api/v1/locations/districts/478/talukas")
        assert r.status_code == 200
        data = r.json()
        assert data["term"] == "Taluka"
        assert data["total"] == 15
        assert data["subdistrict_data_status"] == "verified_official_lgd"
        names = {t["name"] for t in data["talukas"]}
        for expected in ("Amalner", "Bhusawal", "Chalisgaon", "Jalgaon", "Jamner", "Muktainagar", "Pachora", "Raver", "Yawal"):
            assert expected in names

        # Alias endpoint matches
        alias = client.get("/api/v1/locations/districts/478/subdistricts?q=edlabad")
        assert alias.status_code == 200
        assert any(t["name"] == "Muktainagar" for t in alias.json()["talukas"])

        # Missing district returns 404
        assert client.get("/api/v1/locations/districts/999999/talukas").status_code == 404


def test_villages_endpoint_and_not_found():
    with TestClient(app) as client:
        r = client.get("/api/v1/locations/talukas/3966/villages?limit=20&offset=0")
        assert r.status_code == 200
        data = r.json()
        assert data["taluka"]["name"] == "Jalgaon"
        assert data["village_data_status"] in ("verified_official_lgd", "pending_lgd_import", "stored_in_supabase_only")

        assert client.get("/api/v1/locations/talukas/999999/villages").status_code == 404


def test_me_location_requires_authentication():
    with TestClient(app) as client:
        r = client.put(
            "/api/v1/me/location",
            json={
                "state_lgd_code": 27,
                "district_lgd_code": 478,
                "subdistrict_lgd_code": 3966,
                "residence_type": "rural",
            },
        )
        assert r.status_code == 401


def test_assam_baksa_has_official_circles():
    with TestClient(app) as client:
        d = client.get("/api/v1/locations/states/18/districts?q=Baksa")
        assert d.status_code == 200
        baksa = next((x for x in d.json()["districts"] if x["name"] == "Baksa"), None)
        assert baksa is not None

        t = client.get(f"/api/v1/locations/districts/{baksa['lgd_code']}/talukas")
        assert t.status_code == 200
        body = t.json()
        assert body["term"] == "Circle"
        assert body["subdistrict_data_status"] == "verified_official_lgd"
        assert body["total"] >= 4
        names = {x["name"] for x in body["talukas"]}
        assert {"Baska", "Jalah", "Barama", "Baganpara"}.issubset(names)


def test_geo_aware_search_resolves_district_to_state():
    from retrieval import resolve_geo_states
    assert "Assam" in resolve_geo_states("Baksa farmer scheme")
    assert "Maharashtra" in resolve_geo_states("Jalgaon scholarship")
    assert "Maharashtra" in resolve_geo_states("Ahmednagar crop insurance")
    assert "Assam" in resolve_geo_states("Karimganj education aid")
