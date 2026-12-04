"""Логика прогулки в backend (TripService) с подставным движком.

Работает без FastAPI. Проверяет инварианты состояния: дедлайн, история,
запрет повторного визита, ожидание решения по билету, атомарность при сбое движка.
"""

from __future__ import annotations

import pytest

from algorithms.models import RouteStatus, TicketStatus, TripStatus
from backend.app.core.exceptions import ConflictError, DomainValidationError, NotFoundError
from backend.app.repositories.trip_repository import InMemoryTripRepository
from backend.app.schemas.requests import CompleteVisitRequest, ReplanRequest
from backend.app.services.operation_log import OperationLog
from backend.app.services.trip_service import TripService

from .fake_engine import FakeEngine, accept_any, result, stop

PLAN_C_A = result(stop("C", "10:10", "10:10", "10:25", travel=10), stop("A", "10:30", "10:30", "10:55"))


def make_service(engine: FakeEngine) -> tuple[TripService, InMemoryTripRepository]:
    repo = InMemoryTripRepository()
    service = TripService(repo, planner=engine.plan, replanner=engine.replan, id_factory=lambda: "t1", checker=accept_any, log=OperationLog())
    return service, repo


def visit(place_id: str, end: str) -> CompleteVisitRequest:
    return CompleteVisitRequest(place_id=place_id, actual_end_time=end)


# ----------------------------------------------------------------- start / get


def test_start_trip_initial_state(make_request):
    engine = FakeEngine(PLAN_C_A)
    service, _ = make_service(engine)
    req = make_request()
    trip = service.start_trip(req)
    assert engine.plan_calls == [req]
    assert (trip.id, trip.current_place_id, trip.current_time, trip.deadline) == ("t1", "S", "10:00", "11:00")
    assert trip.visited_place_ids == [] and trip.completed_visits == []
    assert trip.trip_status == TripStatus.ACTIVE
    assert trip.current_route.route_ids == ["C", "A"]
    assert service.get_trip("t1") == trip


def test_deadline_from_start_and_budget(make_request):
    service, _ = make_service(FakeEngine(result(deadline="11:15")))
    trip = service.start_trip(make_request(start_time="10:35", budget_minutes=40))
    assert trip.deadline == "11:15"


def test_start_with_empty_route_is_finished(make_request):
    service, _ = make_service(FakeEngine(result(status=RouteStatus.NO_FEASIBLE_ROUTE, explanation="нет")))
    assert service.start_trip(make_request()).trip_status == TripStatus.FINISHED


def test_start_with_unreachable_ticket_waits_for_decision(ticket_map, make_request):
    plan = result(status=RouteStatus.TICKET_UNREACHABLE, ticket_status=TicketStatus.UNREACHABLE,
                  earliest_ticket_arrival="10:50", lateness_minutes=10, deadline="11:35")
    service, _ = make_service(FakeEngine(plan))
    trip = service.start_trip(make_request(ticket_map, start_time="10:40"))
    assert trip.trip_status == TripStatus.AWAITING_TICKET_DECISION
    assert trip.ticket_status == TicketStatus.UNREACHABLE


def test_unknown_trip_404():
    service, _ = make_service(FakeEngine(PLAN_C_A))
    with pytest.raises(NotFoundError) as exc:
        service.get_trip("nope")
    assert exc.value.code == "TRIP_NOT_FOUND"


def test_engine_not_implemented_on_start_saves_nothing(make_request):
    def broken(_):
        raise NotImplementedError("TODO")

    repo = InMemoryTripRepository()
    service = TripService(repo, planner=broken, replanner=broken, id_factory=lambda: "t1", checker=accept_any, log=OperationLog())
    with pytest.raises(NotImplementedError):
        service.start_trip(make_request())
    assert repo.get("t1") is None


# -------------------------------------------------------------- complete visit


def test_complete_visit_updates_history_and_passes_state_to_engine(make_request):
    after_c = result(stop("A", "10:34", "10:34", "10:59"), remaining_minutes=1)
    engine = FakeEngine(PLAN_C_A, [after_c])
    service, _ = make_service(engine)
    service.start_trip(make_request())

    trip = service.complete_visit("t1", visit("C", "10:29"))

    assert trip.current_place_id == "C" and trip.current_time == "10:29"
    assert trip.visited_place_ids == ["C"]
    v = trip.completed_visits[0]
    assert (v.place_id, v.arrival_time, v.visit_start, v.actual_end_time) == ("C", "10:10", "10:10", "10:29")
    assert trip.deadline == "11:00"  # дедлайн не сдвинулся
    assert trip.current_route.route_ids == ["A"]
    assert trip.trip_status == TripStatus.ACTIVE
    # движок получил уже обновлённое состояние
    req_seen, state_seen = engine.replan_calls[0]
    assert req_seen == make_request()
    assert (state_seen.current_place_id, state_seen.current_time, state_seen.visited_place_ids) == ("C", "10:29", ["C"])
    assert state_seen.deadline == "11:00"


def test_no_continuation_keeps_history_and_finishes(make_request):
    empty = result(status=RouteStatus.NO_FEASIBLE_ROUTE, finish="10:31", explanation="A закончится в 11:01")
    service, _ = make_service(FakeEngine(PLAN_C_A, [empty]))
    service.start_trip(make_request())
    trip = service.complete_visit("t1", visit("C", "10:31"))
    assert trip.trip_status == TripStatus.FINISHED
    assert trip.visited_place_ids == ["C"]
    assert trip.current_route.route == []
    with pytest.raises(ConflictError) as exc:
        service.complete_visit("t1", visit("A", "11:05"))
    assert exc.value.code == "TRIP_FINISHED"


def test_wrong_next_place_conflict_and_state_unchanged(make_request):
    service, _ = make_service(FakeEngine(PLAN_C_A))
    before = service.start_trip(make_request())
    with pytest.raises(ConflictError) as exc:
        service.complete_visit("t1", visit("A", "10:55"))
    assert exc.value.code == "UNEXPECTED_PLACE"
    assert exc.value.details == {"expected_place_id": "C"}
    assert service.get_trip("t1") == before


def test_actual_end_before_planned_end_rejected(make_request):
    service, _ = make_service(FakeEngine(PLAN_C_A))
    before = service.start_trip(make_request())
    with pytest.raises(DomainValidationError) as exc:
        service.complete_visit("t1", visit("C", "10:24"))
    assert exc.value.fields[0][0] == "actual_end_time"
    assert service.get_trip("t1") == before


def test_actual_end_exactly_at_planned_end_accepted(make_request):
    service, _ = make_service(FakeEngine(PLAN_C_A, [result(stop("A", "10:30", "10:30", "10:55"))]))
    service.start_trip(make_request())
    assert service.complete_visit("t1", visit("C", "10:25")).current_time == "10:25"


def test_repeat_visit_forbidden(make_request):
    # Даже если движок по ошибке снова предложит C, backend не даст посетить её повторно.
    buggy = result(stop("C", "10:30", "10:30", "10:45"))
    service, _ = make_service(FakeEngine(PLAN_C_A, [buggy]))
    service.start_trip(make_request())
    service.complete_visit("t1", visit("C", "10:25"))
    with pytest.raises(ConflictError) as exc:
        service.complete_visit("t1", visit("C", "10:45"))
    assert exc.value.code == "ALREADY_VISITED"


def test_engine_failure_on_replan_is_atomic(make_request):
    service, _ = make_service(FakeEngine(PLAN_C_A, [NotImplementedError("TODO")]))
    before = service.start_trip(make_request())
    with pytest.raises(NotImplementedError):
        service.complete_visit("t1", visit("C", "10:29"))
    assert service.get_trip("t1") == before  # история не изменилась частично


def test_completing_ticket_stop_marks_attended(ticket_map, make_request):
    plan = result(
        stop("C", "10:10", "10:10", "10:25", travel=10),
        stop("B", "10:40", "10:40", "11:00", travel=15, ticket=True),
        stop("A", "11:10", "11:10", "11:35", travel=10),
        deadline="11:35", ticket_status=TicketStatus.PLANNED,
    )
    replans = [
        result(stop("B", "10:40", "10:40", "11:00", ticket=True), stop("A", "11:10", "11:10", "11:35"),
               deadline="11:35", ticket_status=TicketStatus.PLANNED),
        # движок вернул «planned», но сеанс уже в истории — backend выставит attended
        result(stop("A", "11:10", "11:10", "11:35"), deadline="11:35", ticket_status=TicketStatus.PLANNED),
    ]
    service, _ = make_service(FakeEngine(plan, replans))
    service.start_trip(make_request(ticket_map))
    service.complete_visit("t1", visit("C", "10:25"))
    trip = service.complete_visit("t1", visit("B", "11:00"))
    assert trip.ticket_status == TicketStatus.ATTENDED
    assert trip.completed_visits[-1].is_ticket is True


# ----------------------------------------------------------------- ticket flow


def _late_for_ticket(ticket_map, make_request):
    plan = result(
        stop("C", "10:10", "10:10", "10:25", travel=10),
        stop("B", "10:40", "10:40", "11:00", travel=15, ticket=True),
        stop("A", "11:10", "11:10", "11:35", travel=10),
        deadline="11:35", ticket_status=TicketStatus.PLANNED,
    )
    unreachable = result(status=RouteStatus.TICKET_UNREACHABLE, ticket_status=TicketStatus.UNREACHABLE,
                         earliest_ticket_arrival="10:41", lateness_minutes=1, deadline="11:35", finish="10:26")
    after_skip = result(stop("A", "10:31", "10:31", "10:56"), deadline="11:35",
                        ticket_status=TicketStatus.SKIPPED, remaining_minutes=39)
    engine = FakeEngine(plan, [unreachable, after_skip])
    service, _ = make_service(engine)
    service.start_trip(make_request(ticket_map))
    trip = service.complete_visit("t1", visit("C", "10:26"))
    return service, engine, trip


def test_ticket_unreachable_waits_for_consent(ticket_map, make_request):
    service, _, trip = _late_for_ticket(ticket_map, make_request)
    assert trip.trip_status == TripStatus.AWAITING_TICKET_DECISION
    assert trip.ticket_status == TicketStatus.UNREACHABLE
    assert trip.current_route.lateness_minutes == 1
    assert trip.visited_place_ids == ["C"]
    assert trip.ticket_skip_confirmed is False
    # пока нет решения, визиты не принимаются
    with pytest.raises(ConflictError) as exc:
        service.complete_visit("t1", visit("A", "10:56"))
    assert exc.value.code == "TICKET_DECISION_REQUIRED"


def test_skip_ticket_requires_true(ticket_map, make_request):
    service, _, before = _late_for_ticket(ticket_map, make_request)
    with pytest.raises(DomainValidationError) as exc:
        service.skip_ticket("t1", confirm=False)
    assert exc.value.fields[0][0] == "confirm"
    assert service.get_trip("t1") == before


def test_skip_ticket_after_consent(ticket_map, make_request):
    service, engine, _ = _late_for_ticket(ticket_map, make_request)
    trip = service.skip_ticket("t1", confirm=True)
    _, state_seen = engine.replan_calls[-1]
    assert state_seen.ticket_skip_confirmed is True
    assert trip.ticket_skip_confirmed is True
    assert trip.ticket_status == TicketStatus.SKIPPED
    assert trip.trip_status == TripStatus.ACTIVE
    assert trip.current_route.route_ids == ["A"]
    assert trip.visited_place_ids == ["C"]
    assert trip.deadline == "11:35"


def test_skip_ticket_without_pending_decision_conflict(make_request):
    service, _ = make_service(FakeEngine(PLAN_C_A))
    service.start_trip(make_request())
    with pytest.raises(ConflictError) as exc:
        service.skip_ticket("t1", confirm=True)
    assert exc.value.code == "NO_TICKET_DECISION_PENDING"


# ---------------------------------------------------------------------- replan


def _transitions_with(default_map, pair, minutes):
    items = [t.model_dump() for t in default_map.transitions]
    next(t for t in items if (t["from_id"], t["to_id"]) == pair)["duration_minutes"] = minutes
    return items


def test_replan_applies_changed_transition(default_map, make_request):
    engine = FakeEngine(PLAN_C_A, [result(stop("C", "10:10", "10:10", "10:25", travel=10))])
    service, _ = make_service(engine)
    service.start_trip(make_request())
    trip = service.replan("t1", ReplanRequest.model_validate(
        {"transitions": _transitions_with(default_map, ("C", "A"), 30)}))
    req_seen, _ = engine.replan_calls[0]
    assert {(t.from_id, t.to_id): t.duration_minutes for t in req_seen.transitions}[("C", "A")] == 30
    assert req_seen.start_time == "10:00" and req_seen.budget_minutes == 60  # дедлайн не меняется
    assert trip.current_route.route_ids == ["C"]
    assert trip.initial_request == make_request()  # исходные условия сохранены


def test_changed_conditions_used_for_next_visit(default_map, make_request):
    engine = FakeEngine(PLAN_C_A, [PLAN_C_A, result(stop("A", "11:00", "11:00", "11:25"))])
    service, _ = make_service(engine)
    service.start_trip(make_request())
    service.replan("t1", ReplanRequest.model_validate({"transitions": _transitions_with(default_map, ("C", "A"), 30)}))
    service.complete_visit("t1", visit("C", "10:30"))
    req_seen, _ = engine.replan_calls[-1]
    assert {(t.from_id, t.to_id): t.duration_minutes for t in req_seen.transitions}[("C", "A")] == 30


def test_replan_invalid_changes_422_and_state_unchanged(default_map, make_request):
    service, _ = make_service(FakeEngine(PLAN_C_A))
    before = service.start_trip(make_request())
    broken = [t.model_dump() for t in default_map.transitions][1:]  # нет S->A
    with pytest.raises(DomainValidationError) as exc:
        service.replan("t1", ReplanRequest.model_validate({"transitions": broken}))
    assert exc.value.fields[0][0] == "transitions"
    assert service.get_trip("t1") == before


def test_replan_without_changes_rejected(make_request):
    service, _ = make_service(FakeEngine(PLAN_C_A))
    service.start_trip(make_request())
    with pytest.raises(DomainValidationError):
        service.replan("t1", ReplanRequest())


def test_replan_ticket_change_resets_skip_flag(ticket_map, make_request):
    service, engine, _ = _late_for_ticket(ticket_map, make_request)
    engine.replans = [result(stop("A", "10:31", "10:31", "10:56"), deadline="11:35",
                             ticket_status=TicketStatus.SKIPPED)]
    service.skip_ticket("t1", confirm=True)
    engine.replans = [result(stop("B", "10:31", "10:40", "11:10", ticket=True), deadline="11:35",
                             ticket_status=TicketStatus.PLANNED)]
    trip = service.replan("t1", ReplanRequest.model_validate(
        {"ticket": {"place_id": "B", "start_time": "10:40", "end_time": "11:10"}}))
    _, state_seen = engine.replan_calls[-1]
    assert state_seen.ticket_skip_confirmed is False
    assert trip.ticket_status == TicketStatus.PLANNED


def test_replan_explicit_null_removes_ticket(ticket_map, make_request):
    engine = FakeEngine(result(deadline="11:35"), [result(deadline="11:35")])
    service, _ = make_service(engine)
    service.start_trip(make_request(ticket_map))
    service.replan("t1", ReplanRequest.model_validate({"ticket": None}))
    req_seen, _ = engine.replan_calls[0]
    assert req_seen.ticket is None
