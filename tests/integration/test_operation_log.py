"""Журнал операций: «какие остановки пересчитались и почему».

Маршруты собраны вручную из чисел условия кейса (см. test_route_guard.py).
"""

from __future__ import annotations

from algorithms.models import ExcludedPlace, ExclusionReason

from backend.app.repositories.trip_repository import InMemoryTripRepository
from backend.app.schemas.requests import CompleteVisitRequest, ReplanRequest
from backend.app.services.operation_log import (
    PLANNER_STREAM,
    OperationLog,
    describe_request_changes,
    describe_route_changes,
)
from backend.app.services.trip_service import TripService

from .fake_engine import FakeEngine, accept_any
from .test_route_guard import R, S, SCENARIO_1

# Бюджет 40 минут: только C, A не помещается
SCENARIO_2 = R(
    [S("C", "Аудиоархив", "10:10", "10:10", "10:25", 10, 0, 15)],
    deadline="10:40", finish="10:25", total=25, remaining=15, additional=1, travel=10,
    excluded_places=[ExcludedPlace(
        place_id="A", place_name="Зал домбры", reason=ExclusionReason.BUDGET_EXCEEDED,
        message="визит закончился бы в 10:55, позже дедлайна 10:40",
        details={"possible_end": "10:55", "deadline": "10:40"},
    )],
)


def test_request_changes_hours_transition_ticket(default_map, ticket_map, make_request):
    old = make_request()
    places = [p.model_dump() for p in default_map.places]
    next(p for p in places if p["id"] == "A")["closing_time"] = "10:50"
    new = make_request(places=places, budget_minutes=40)
    assert describe_request_changes(old, new) == ["budget_minutes: 60 → 40", "A.closing_time: 12:00 → 10:50"]
    assert describe_request_changes(old, make_request(ticket_map)) == [
        "budget_minutes: 60 → 95",
        "переход B→A: 5 → 10 мин",
        "переход C→B: 5 → 15 мин",
        "билет: нет → B 10:40–11:00",
    ]
    assert describe_request_changes(None, new) == []


def test_route_changes_explain_removed_stop_with_reason():
    changes = describe_route_changes(SCENARIO_1, SCENARIO_2)
    assert "порядок: C → A ⇒ C" in changes
    assert "A убрана из маршрута: визит закончился бы в 10:55, позже дедлайна 10:40 [budget_exceeded]" in changes
    assert "окончание 10:55 → 10:25, запас 5 → 15 мин" in changes


def test_planner_stream_compares_with_previous_plan(make_request):
    log = OperationLog()
    first = log.record("plan", PLANNER_STREAM, make_request(), SCENARIO_1)
    second = log.record("plan", PLANNER_STREAM, make_request(budget_minutes=40), SCENARIO_2)
    assert first.input_changes == [] and first.route_changes == []
    assert first.result.stops == ["C 10:10–10:25", "A 10:30–10:55"]
    assert second.input_changes == ["budget_minutes: 60 → 40"]
    assert any(c.startswith("A убрана") for c in second.route_changes)
    assert [e.id for e in log.list(PLANNER_STREAM)] == [1, 2]


def test_streams_are_independent(make_request):
    log = OperationLog()
    log.record("plan", PLANNER_STREAM, make_request(), SCENARIO_1)
    trip_entry = log.record("start_trip", "t1", make_request(budget_minutes=40), SCENARIO_2, trip_id="t1")
    assert trip_entry.input_changes == []  # сравнение только внутри потока t1
    assert len(log.list("t1")) == 1 and len(log.list()) == 2


def test_trip_actions_logged_with_delay_note(make_request):
    after_c = R([S("A", "Зал домбры", "10:34", "10:34", "10:59", 5, 0, 25)],
                deadline="11:00", finish="10:59", total=59, remaining=1, additional=1, travel=5)
    log = OperationLog()
    service = TripService(InMemoryTripRepository(), planner=FakeEngine(SCENARIO_1, [after_c]).plan,
                          replanner=FakeEngine(SCENARIO_1, [after_c]).replan,
                          id_factory=lambda: "t1", checker=accept_any, log=log)
    service.start_trip(make_request())
    service.complete_visit("t1", CompleteVisitRequest(place_id="C", actual_end_time="10:29"))
    start, visit = log.list("t1")
    assert start.operation == "start_trip"
    assert start.notes == ["старт 10:00, бюджет 60 мин, дедлайн 11:00"]
    assert visit.operation == "complete_visit"
    assert visit.notes == ["C: визит завершён в 10:29 (по плану 10:25, задержка 4 мин)"]
    assert "A: прибытие 10:30 → 10:34, визит 10:30–10:55 → 10:34–10:59" in visit.route_changes
    assert "окончание 10:55 → 10:59, запас 5 → 1 мин" in visit.route_changes


def test_replan_logs_input_diff(default_map, make_request):
    log = OperationLog()
    engine = FakeEngine(SCENARIO_1, [SCENARIO_1])
    service = TripService(InMemoryTripRepository(), planner=engine.plan, replanner=engine.replan,
                          id_factory=lambda: "t1", checker=accept_any, log=log)
    service.start_trip(make_request())
    transitions = [t.model_dump() for t in default_map.transitions]
    next(t for t in transitions if (t["from_id"], t["to_id"]) == ("C", "A"))["duration_minutes"] = 7
    service.replan("t1", ReplanRequest.model_validate({"transitions": transitions}))
    entry = log.list("t1")[-1]
    assert entry.notes == ["изменены условия: transitions"]
    assert entry.input_changes == ["переход C→A: 5 → 7 мин"]


def test_failed_operation_not_logged(make_request):
    log = OperationLog()
    engine = FakeEngine(SCENARIO_1, [NotImplementedError("TODO")])
    service = TripService(InMemoryTripRepository(), planner=engine.plan, replanner=engine.replan,
                          id_factory=lambda: "t1", checker=accept_any, log=log)
    service.start_trip(make_request())
    try:
        service.complete_visit("t1", CompleteVisitRequest(place_id="C", actual_end_time="10:29"))
    except NotImplementedError:
        pass
    assert [e.operation for e in log.list("t1")] == ["start_trip"]


# ------------------------------------------------------------------- HTTP


def test_operations_endpoint(client, make_request, monkeypatch):
    from backend.app.api.endpoints import operations

    log = OperationLog()
    monkeypatch.setattr(operations, "operation_log", log)
    log.record("plan", PLANNER_STREAM, make_request(), SCENARIO_1)
    log.record("plan", PLANNER_STREAM, make_request(budget_minutes=40), SCENARIO_2)
    r = client.get("/api/v1/operations", params={"stream": "planner"})
    assert r.status_code == 200
    ops = r.json()["operations"]
    assert [o["id"] for o in ops] == [1, 2]
    assert ops[1]["input_changes"] == ["budget_minutes: 60 → 40"]
    assert client.get("/api/v1/operations", params={"limit": 0}).status_code == 422


def test_plan_endpoint_writes_log(client, default_map, monkeypatch):
    from backend.app.services import route_service

    from tests.conftest import request_payload

    log = OperationLog()
    monkeypatch.setattr(route_service, "operation_log", log)
    monkeypatch.setattr(route_service.algorithms, "plan_route", lambda req: SCENARIO_1)
    assert client.post("/api/v1/routes/plan", json=request_payload(default_map)).status_code == 200
    assert [e.operation for e in log.list()] == ["plan"]
