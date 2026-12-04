"""HTTP API прогулки.

1. Тесты с подставным движком (FakeEngine): коды ответов, формат ошибок, связка эндпоинтов.
2. Сквозные тесты на настоящем движке (контрольные сценарии 4, 5, 8) — xfail(strict),
   пока алгоритм не реализован. Когда пройдут — снять маркер.
"""

from __future__ import annotations

import pytest

from algorithms.models import RouteStatus, TicketStatus
from backend.app.api.endpoints.trips import get_trip_service
from backend.app.repositories.trip_repository import InMemoryTripRepository
from backend.app.services.operation_log import OperationLog
from backend.app.services.trip_service import TripService
from tests.conftest import request_payload

from .fake_engine import FakeEngine, accept_any, result, stop

PLAN_C_A = result(stop("C", "10:10", "10:10", "10:25", travel=10), stop("A", "10:30", "10:30", "10:55"))


@pytest.fixture
def fake_client(client):
    """client + функция подстановки движка."""

    def use(engine: FakeEngine):
        service = TripService(InMemoryTripRepository(), planner=engine.plan, replanner=engine.replan,
                              id_factory=lambda: "t1", checker=accept_any, log=OperationLog())
        client.app.dependency_overrides[get_trip_service] = lambda: service
        return client

    yield use
    client.app.dependency_overrides.clear()


def _fields(r):
    return [f["field"] for f in r.json()["error"]["fields"]]


# ------------------------------------------------------------ валидация схем


def test_complete_visit_validates_time_format(client):
    r = client.post("/api/v1/trips/any/complete-visit", json={"place_id": "C", "actual_end_time": "1029"})
    assert r.status_code == 422
    assert "actual_end_time" in _fields(r)


def test_skip_ticket_requires_confirm_field(client):
    r = client.post("/api/v1/trips/any/skip-ticket", json={})
    assert r.status_code == 422
    assert "confirm" in _fields(r)


def test_start_trip_invalid_request_reports_field(client, default_map):
    payload = request_payload(default_map)
    payload["budget_minutes"] = 0
    r = client.post("/api/v1/trips", json={"request": payload})
    assert r.status_code == 422
    assert "request.budget_minutes" in _fields(r)


def test_unknown_trip_returns_404(client):
    r = client.get("/api/v1/trips/does-not-exist")
    assert r.status_code == 404
    assert r.json()["error"]["code"] == "TRIP_NOT_FOUND"


# ------------------------------------------------- логика с подставным движком


def test_trip_flow_http(fake_client, default_map):
    after_c = result(stop("A", "10:34", "10:34", "10:59"), remaining_minutes=1)
    c = fake_client(FakeEngine(PLAN_C_A, [after_c]))

    r = c.post("/api/v1/trips", json={"request": request_payload(default_map)})
    assert r.status_code == 201
    assert r.json()["id"] == "t1" and r.json()["deadline"] == "11:00"

    r = c.post("/api/v1/trips/t1/complete-visit", json={"place_id": "C", "actual_end_time": "10:29"})
    assert r.status_code == 200
    trip = r.json()
    assert trip["visited_place_ids"] == ["C"]
    assert trip["current_route"]["route_ids"] == ["A"]

    r = c.get("/api/v1/trips/t1")
    assert r.status_code == 200 and r.json() == trip


def test_wrong_place_is_409(fake_client, default_map):
    c = fake_client(FakeEngine(PLAN_C_A))
    c.post("/api/v1/trips", json={"request": request_payload(default_map)})
    r = c.post("/api/v1/trips/t1/complete-visit", json={"place_id": "A", "actual_end_time": "10:55"})
    assert r.status_code == 409
    err = r.json()["error"]
    assert err["code"] == "UNEXPECTED_PLACE"
    assert err["fields"][0]["field"] == "place_id"
    assert err["details"]["expected_place_id"] == "C"


def test_early_exit_is_422_with_field(fake_client, default_map):
    c = fake_client(FakeEngine(PLAN_C_A))
    c.post("/api/v1/trips", json={"request": request_payload(default_map)})
    r = c.post("/api/v1/trips/t1/complete-visit", json={"place_id": "C", "actual_end_time": "10:20"})
    assert r.status_code == 422
    assert _fields(r) == ["actual_end_time"]


def test_ticket_decision_flow_http(fake_client, ticket_map):
    plan = result(stop("C", "10:10", "10:10", "10:25", travel=10),
                  stop("B", "10:40", "10:40", "11:00", travel=15, ticket=True),
                  deadline="11:35", ticket_status=TicketStatus.PLANNED)
    unreachable = result(status=RouteStatus.TICKET_UNREACHABLE, ticket_status=TicketStatus.UNREACHABLE,
                         earliest_ticket_arrival="10:41", lateness_minutes=1, deadline="11:35", finish="10:26")
    after_skip = result(stop("A", "10:31", "10:31", "10:56"), deadline="11:35", ticket_status=TicketStatus.SKIPPED)
    c = fake_client(FakeEngine(plan, [unreachable, after_skip]))
    c.post("/api/v1/trips", json={"request": request_payload(ticket_map)})

    r = c.post("/api/v1/trips/t1/complete-visit", json={"place_id": "C", "actual_end_time": "10:26"})
    assert r.json()["trip_status"] == "awaiting_ticket_decision"

    r = c.post("/api/v1/trips/t1/skip-ticket", json={"confirm": False})
    assert r.status_code == 422 and _fields(r) == ["confirm"]

    r = c.post("/api/v1/trips/t1/skip-ticket", json={"confirm": True})
    assert r.status_code == 200
    assert r.json()["ticket_status"] == "skipped"
    assert r.json()["current_route"]["route_ids"] == ["A"]


def test_replan_invalid_transitions_422(fake_client, default_map):
    c = fake_client(FakeEngine(PLAN_C_A))
    c.post("/api/v1/trips", json={"request": request_payload(default_map)})
    transitions = request_payload(default_map)["transitions"][1:]
    r = c.post("/api/v1/trips/t1/replan", json={"transitions": transitions})
    assert r.status_code == 422
    assert "transitions" in _fields(r)


def test_engine_not_ready_is_501_without_state_change(fake_client, default_map):
    c = fake_client(FakeEngine(PLAN_C_A, [NotImplementedError("TODO участник №3")]))
    c.post("/api/v1/trips", json={"request": request_payload(default_map)})
    r = c.post("/api/v1/trips/t1/complete-visit", json={"place_id": "C", "actual_end_time": "10:29"})
    assert r.status_code == 501
    assert r.json()["error"]["code"] == "NOT_IMPLEMENTED"
    assert c.get("/api/v1/trips/t1").json()["visited_place_ids"] == []


# --------------------------------------------- сквозные: настоящий алгоритм


@pytest.mark.xfail(strict=True, reason="алгоритм ещё не реализован (501)")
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


@pytest.mark.xfail(strict=True, reason="алгоритм ещё не реализован (501)")
def test_scenario_5_via_api(client, default_map):
    trip_id = client.post("/api/v1/trips", json={"request": request_payload(default_map)}).json()["id"]
    r = client.post(f"/api/v1/trips/{trip_id}/complete-visit", json={"place_id": "C", "actual_end_time": "10:31"})
    trip = r.json()
    assert trip["visited_place_ids"] == ["C"]
    assert trip["current_route"]["route"] == []
    assert trip["trip_status"] == "finished"


@pytest.mark.xfail(strict=True, reason="алгоритм ещё не реализован (501)")
def test_scenario_8_via_api(client, ticket_map):
    trip_id = client.post("/api/v1/trips", json={"request": request_payload(ticket_map)}).json()["id"]
    r = client.post(f"/api/v1/trips/{trip_id}/complete-visit", json={"place_id": "C", "actual_end_time": "10:26"})
    trip = r.json()
    assert trip["trip_status"] == "awaiting_ticket_decision"
    assert trip["current_route"]["earliest_ticket_arrival"] == "10:41"
    assert trip["current_route"]["lateness_minutes"] == 1
    r = client.post(f"/api/v1/trips/{trip_id}/skip-ticket", json={"confirm": True})
    trip = r.json()
    assert trip["current_route"]["route_ids"] == ["A"]
    assert trip["current_route"]["remaining_minutes"] == 39
    assert trip["visited_place_ids"] == ["C"]
