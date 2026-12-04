"""Сквозная интеграция: настоящий алгоритм участника №3 + backend + проверка ответа (route_guard).

Никаких подставных движков: TripService и route_service работают с algorithms.plan_route /
replan_route, а каждый маршрут проходит независимую проверку backend. Числа — из условия кейса.
"""

from __future__ import annotations

import pytest

from algorithms import plan_baseline_a, plan_baseline_b, plan_route
from algorithms.models import RouteStatus, TicketStatus, TripStatus
from backend.app.core.route_guard import context_for_plan, find_violations
from backend.app.repositories.trip_repository import InMemoryTripRepository
from backend.app.schemas.requests import CompleteVisitRequest, ReplanRequest
from backend.app.services.operation_log import OperationLog
from backend.app.services.trip_service import TripService


def service() -> TripService:
    return TripService(InMemoryTripRepository(), id_factory=lambda: "t1", log=OperationLog())


def schedule(route):
    return [(s.place_id, s.visit_start, s.visit_end) for s in route.route]


# ------------------------------------------------------ планировщик: все режимы проходят проверку


@pytest.mark.parametrize("algo", [plan_route, plan_baseline_a, plan_baseline_b])
@pytest.mark.parametrize(
    "use_ticket,overrides",
    [
        (False, {}),
        (False, {"budget_minutes": 40}),
        (False, {"start_time": "10:35"}),
        (False, {"interest": "history", "budget_minutes": 120}),
        (False, {"interest": "cinema"}),
        (True, {}),
        (True, {"budget_minutes": 90}),
        (True, {"start_time": "10:31"}),
    ],
)
def test_every_engine_result_passes_backend_guard(default_map, ticket_map, use_ticket, overrides, algo):
    req = (ticket_map if use_ticket else default_map).to_route_request(**overrides)
    result = algo(req)
    assert find_violations(req, result, context_for_plan(req)) == []


# ------------------------------------------------------ прогулка: сценарии 4, 5, 8


def test_scenario_4_trip(make_request):
    s = service()
    trip = s.start_trip(make_request())
    assert schedule(trip.current_route) == [("C", "10:10", "10:25"), ("A", "10:30", "10:55")]
    trip = s.complete_visit("t1", CompleteVisitRequest(place_id="C", actual_end_time="10:29"))
    assert schedule(trip.current_route) == [("A", "10:34", "10:59")]
    assert trip.current_route.remaining_minutes == 1
    assert trip.deadline == "11:00" and trip.visited_place_ids == ["C"]


def test_scenario_5_trip(make_request):
    s = service()
    s.start_trip(make_request())
    trip = s.complete_visit("t1", CompleteVisitRequest(place_id="C", actual_end_time="10:31"))
    assert trip.current_route.route == []
    assert trip.trip_status == TripStatus.FINISHED
    assert trip.visited_place_ids == ["C"]
    a = next(e for e in trip.current_route.excluded_places if e.place_id == "A")
    assert a.details["possible_end"] == "11:01"


def test_scenario_8_trip_with_consent(ticket_map, make_request):
    s = service()
    trip = s.start_trip(make_request(ticket_map))
    assert schedule(trip.current_route) == [("C", "10:10", "10:25"), ("B", "10:40", "11:00"), ("A", "11:10", "11:35")]
    trip = s.complete_visit("t1", CompleteVisitRequest(place_id="C", actual_end_time="10:26"))
    assert trip.trip_status == TripStatus.AWAITING_TICKET_DECISION
    assert trip.current_route.status == RouteStatus.TICKET_UNREACHABLE
    assert trip.current_route.earliest_ticket_arrival == "10:41"
    assert trip.current_route.lateness_minutes == 1
    assert trip.visited_place_ids == ["C"]
    trip = s.skip_ticket("t1", confirm=True)
    assert schedule(trip.current_route) == [("A", "10:31", "10:56")]
    assert trip.current_route.remaining_minutes == 39
    assert trip.ticket_status == TicketStatus.SKIPPED


def test_full_ticket_trip_marks_attended(ticket_map, make_request):
    s = service()
    s.start_trip(make_request(ticket_map))
    s.complete_visit("t1", CompleteVisitRequest(place_id="C", actual_end_time="10:25"))
    trip = s.complete_visit("t1", CompleteVisitRequest(place_id="B", actual_end_time="11:00"))
    assert trip.ticket_status == TicketStatus.ATTENDED
    assert schedule(trip.current_route) == [("A", "11:10", "11:35")]
    trip = s.complete_visit("t1", CompleteVisitRequest(place_id="A", actual_end_time="11:35"))
    assert trip.trip_status == TripStatus.FINISHED
    assert trip.visited_place_ids == ["C", "B", "A"]


def test_jury_changes_one_transition(ticket_map, make_request):
    """Защита: жюри меняет C→B — успевает ли гость на сеанс."""
    def with_cb(minutes):
        items = [t.model_dump() for t in ticket_map.transitions]
        next(t for t in items if (t["from_id"], t["to_id"]) == ("C", "B"))["duration_minutes"] = minutes
        return make_request(ticket_map, transitions=items)

    late = plan_route(with_cb(16))  # из C в 10:25 + 16 = 10:41 > 10:40 — C перед сеансом невозможна
    assert late.status == RouteStatus.OK and "C" not in late.route_ids[: late.route_ids.index("B")]
    early = plan_route(with_cb(14))  # 10:39 — успевает, ожидание 1 мин
    b = next(s for s in early.route if s.is_ticket)
    assert (b.arrival_time, b.waiting_minutes) == ("10:39", 1)


def test_jury_changes_opening_hours_logged(default_map, make_request):
    """Защита: жюри меняет часы A — журнал показывает, что пересчиталось и почему."""
    from backend.app.services import route_service

    log = OperationLog()
    original, route_service.operation_log = route_service.operation_log, log
    try:
        route_service.plan(make_request())
        places = [p.model_dump() for p in default_map.places]
        next(p for p in places if p["id"] == "A")["closing_time"] = "10:50"
        route_service.plan(make_request(places=places))
    finally:
        route_service.operation_log = original
    entry = log.list()[-1]
    assert entry.input_changes == ["A.closing_time: 12:00 → 10:50"]
    assert any(c.startswith("A убрана из маршрута") and "закрытия" in c for c in entry.route_changes)


def test_replan_during_trip_with_real_engine(default_map, make_request):
    s = service()
    s.start_trip(make_request())
    places = [p.model_dump() for p in default_map.places]
    next(p for p in places if p["id"] == "A")["available"] = False
    trip = s.replan("t1", ReplanRequest.model_validate({"places": places}))
    assert trip.current_route.route_ids == ["C"]
    assert {e.place_id: e.reason.value for e in trip.current_route.excluded_places}["A"] == "unavailable"
