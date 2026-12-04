from __future__ import annotations

import pytest

from tests.conftest import request_payload


def test_complete_visit_validates_time_format(client):
    r = client.post("/api/v1/trips/any/complete-visit", json={"place_id": "C", "actual_end_time": "1029"})
    assert r.status_code == 422
    assert "actual_end_time" in [f["field"] for f in r.json()["error"]["fields"]]


def test_skip_ticket_requires_confirm_field(client):
    r = client.post("/api/v1/trips/any/skip-ticket", json={})
    assert r.status_code == 422
    assert "confirm" in [f["field"] for f in r.json()["error"]["fields"]]


@pytest.mark.xfail(strict=True, reason="управление прогулкой ещё не реализовано (501)")
def test_scenario_4_via_api(client, default_map):
    r = client.post("/api/v1/trips", json={"request": request_payload(default_map)})
    assert r.status_code == 201
    trip_id = r.json()["id"]
    r = client.post(f"/api/v1/trips/{trip_id}/complete-visit", json={"place_id": "C", "actual_end_time": "10:29"})
    assert r.status_code == 200
    trip = r.json()
    assert trip["visited_place_ids"] == ["C"]
    assert trip["current_route"]["route_ids"] == ["A"]
    assert trip["current_route"]["remaining_minutes"] == 1
    assert trip["deadline"] == "11:00"


@pytest.mark.xfail(strict=True, reason="управление прогулкой ещё не реализовано (501)")
def test_unknown_trip_returns_404(client):
    r = client.get("/api/v1/trips/does-not-exist")
    assert r.status_code == 404
