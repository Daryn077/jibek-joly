from __future__ import annotations


def test_health(client):
    r = client.get("/api/v1/health")
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "ok"
    assert body["service"] == "JIBEK Joly API"
    assert body["data_dir_exists"] is True


def test_default_map_endpoint(client):
    r = client.get("/api/v1/maps/default")
    assert r.status_code == 200
    body = r.json()
    assert body["map_id"] == "official_default"
    assert [p["id"] for p in body["places"]] == ["A", "B", "C", "D"]
    assert body["ticket"] is None


def test_ticket_map_endpoint(client):
    r = client.get("/api/v1/maps/ticket")
    assert r.status_code == 200
    assert r.json()["ticket"] == {"place_id": "B", "start_time": "10:40", "end_time": "11:00"}


def test_cors_allows_vite_dev_origin(client):
    r = client.options(
        "/api/v1/health",
        headers={"Origin": "http://localhost:5173", "Access-Control-Request-Method": "GET"},
    )
    assert r.headers.get("access-control-allow-origin") == "http://localhost:5173"


def test_experiment_results_absent_returns_404(client, monkeypatch):
    """Каталог без results.json -> 404. Не использует tmp_path (на Windows папка pytest-of-* бывает недоступна)."""
    from dataclasses import replace
    from pathlib import Path

    from backend.app.services import experiment_service

    missing_dir = Path(__file__).resolve().parent / "__no_experiment_results__"
    assert not missing_dir.exists()
    # Settings — frozen dataclass: подменяем объект целиком, а не его атрибут.
    monkeypatch.setattr(experiment_service, "settings", replace(experiment_service.settings, results_dir=missing_dir))
    r = client.get("/api/v1/experiments/results")
    assert r.status_code == 404
    assert r.json()["error"]["code"] == "EXPERIMENT_RESULTS_NOT_FOUND"


def test_experiment_results_from_algorithms_engine(client):
    """Реальные результаты участника №3 (algorithms/algorithms/results/experiments.json)."""
    r = client.get("/api/v1/experiments/results")
    assert r.status_code == 200
    body = r.json()
    assert body["source_file"] == "experiments.json"
    assert len(body["runs"]) == 36
    assert set(body["summary"]) >= {"A", "B", "C"}
