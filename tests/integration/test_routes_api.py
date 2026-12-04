from __future__ import annotations

import pytest

from tests.conftest import request_payload


def test_invalid_time_reports_exact_field(client, default_map):
    payload = request_payload(default_map)
    payload["start_time"] = "10:7"
    r = client.post("/api/v1/routes/plan", json=payload)
    assert r.status_code == 422
    err = r.json()["error"]
    assert err["code"] == "VALIDATION_ERROR"
    assert "start_time" in [f["field"] for f in err["fields"]]


def test_duplicate_ids_rejected(client, default_map):
    payload = request_payload(default_map)
    payload["places"][1]["id"] = "A"
    r = client.post("/api/v1/routes/plan", json=payload)
    assert r.status_code == 422
    assert "places" in [f["field"] for f in r.json()["error"]["fields"]]


def test_missing_transition_rejected(client, default_map):
    payload = request_payload(default_map)
    payload["transitions"] = payload["transitions"][1:]  # удалён S->A
    r = client.post("/api/v1/routes/plan", json=payload)
    assert r.status_code == 422
    assert "transitions" in [f["field"] for f in r.json()["error"]["fields"]]


def test_plan_reports_not_implemented_honestly(client, default_map):
    """Пока алгоритм C не подключён, API честно отвечает 501, а не выдуманным маршрутом.
    Удалить этот тест, когда plan_route будет реализован (его заменит тест ниже)."""
    r = client.post("/api/v1/routes/plan", json=request_payload(default_map))
    if r.status_code == 501:
        assert r.json()["error"]["code"] == "NOT_IMPLEMENTED"
    else:
        pytest.skip("plan_route уже реализован — удалите этот тест")


@pytest.mark.xfail(strict=True, reason="алгоритм C ещё не реализован (501)")
def test_plan_scenario_1_via_api(client, default_map):
    r = client.post("/api/v1/routes/plan", json=request_payload(default_map))
    assert r.status_code == 200
    body = r.json()
    assert body["route_ids"] == ["C", "A"]
    assert body["remaining_minutes"] == 5
