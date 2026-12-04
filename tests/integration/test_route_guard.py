"""Проверка ответа алгоритма (backend/app/core/route_guard.py).

Корректные маршруты собраны вручную из чисел условия кейса (сценарии 1, 4, 5, 6, 8).
Проверка должна их пропускать и ловить каждое намеренно внесённое нарушение.
"""

from __future__ import annotations

import pytest

from algorithms.models import RouteResult, RouteStatus, RouteStop, TicketStatus
from backend.app.core.route_guard import (
    EngineResultError,
    RouteContext,
    context_for_plan,
    ensure_valid_result,
    find_violations,
)


def S(pid, name, arr, start, end, travel, wait, visit, ticket=False):
    return RouteStop(place_id=pid, place_name=name, arrival_time=arr, visit_start=start, visit_end=end,
                     travel_minutes=travel, waiting_minutes=wait, visit_minutes=visit, is_ticket=ticket)


def R(stops, *, deadline, finish, total, remaining, additional, travel, wait=0,
      status=RouteStatus.OK, ticket=TicketStatus.NONE, **extra):
    return RouteResult(status=status, route=stops, route_ids=[s.place_id for s in stops], visited_count=len(stops),
                       additional_visits_count=additional, total_minutes=total, travel_minutes=travel,
                       waiting_minutes=wait, remaining_minutes=remaining, finish_time=finish, deadline=deadline,
                       ticket_status=ticket, **extra)


# Сценарий 1: S -> C -> A, 55 мин, запас 5
SCENARIO_1 = R(
    [S("C", "Аудиоархив", "10:10", "10:10", "10:25", 10, 0, 15),
     S("A", "Зал домбры", "10:30", "10:30", "10:55", 5, 0, 25)],
    deadline="11:00", finish="10:55", total=55, remaining=5, additional=2, travel=15,
)

# Сценарий 6: S -> C -> B(билет) -> A, 95 мин, запас 0
SCENARIO_6 = R(
    [S("C", "Аудиоархив", "10:10", "10:10", "10:25", 10, 0, 15),
     S("B", "Мастерская орнамента", "10:40", "10:40", "11:00", 15, 0, 20, ticket=True),
     S("A", "Зал домбры", "11:10", "11:10", "11:35", 10, 0, 25)],
    deadline="11:35", finish="11:35", total=95, remaining=0, additional=2, travel=35, ticket=TicketStatus.PLANNED,
)


def after_c(end: str, *, deadline="11:00", skip=False, ticket_required=False):
    return RouteContext(start_place_id="C", start_time=end, trip_start_time="10:00", deadline=deadline,
                        visited_place_ids=["C"], ticket_required=ticket_required and not skip)


# ---------------------------------------------------------------- корректные


def test_scenario_1_passes(make_request):
    req = make_request()
    assert find_violations(req, SCENARIO_1, context_for_plan(req)) == []


def test_scenario_6_with_ticket_passes(ticket_map, make_request):
    req = make_request(ticket_map)
    assert find_violations(req, SCENARIO_6, context_for_plan(req)) == []


def test_scenario_4_continuation_passes(make_request):
    res = R([S("A", "Зал домбры", "10:34", "10:34", "10:59", 5, 0, 25)],
            deadline="11:00", finish="10:59", total=59, remaining=1, additional=1, travel=5)
    assert find_violations(make_request(), res, after_c("10:29")) == []


def test_scenario_5_empty_continuation_passes(make_request):
    res = R([], status=RouteStatus.NO_FEASIBLE_ROUTE, deadline="11:00", finish="10:31", total=31,
            remaining=29, additional=0, travel=0)
    assert find_violations(make_request(), res, after_c("10:31")) == []


def test_scenario_8_after_skip_passes(ticket_map, make_request):
    res = R([S("A", "Зал домбры", "10:31", "10:31", "10:56", 5, 0, 25)],
            deadline="11:35", finish="10:56", total=56, remaining=39, additional=1, travel=5,
            ticket=TicketStatus.SKIPPED)
    assert find_violations(make_request(ticket_map), res, after_c("10:26", deadline="11:35", skip=True)) == []


def test_scenario_8_unreachable_passes(ticket_map, make_request):
    res = R([], status=RouteStatus.TICKET_UNREACHABLE, deadline="11:35", finish="10:26", total=26,
            remaining=69, additional=0, travel=0, ticket=TicketStatus.UNREACHABLE,
            earliest_ticket_arrival="10:41", lateness_minutes=1)
    ctx = after_c("10:26", deadline="11:35", ticket_required=True)
    assert find_violations(make_request(ticket_map), res, ctx) == []


def test_waiting_for_opening_passes(make_request):
    # история: D открывается в 11:00, прибытие 10:10 -> ожидание 50
    res = R([S("D", "Фотогалерея", "10:10", "11:00", "11:20", 10, 50, 20)],
            deadline="12:00", finish="11:20", total=80, remaining=40, additional=1, travel=10, wait=50)
    req = make_request(interest="history", budget_minutes=120)
    assert find_violations(req, res, context_for_plan(req)) == []


# ---------------------------------------------------------------- нарушения


def _broken(result: RouteResult, stop_index: int | None = None, **changes) -> RouteResult:
    if stop_index is None:
        return result.model_copy(update=changes)
    route = list(result.route)
    route[stop_index] = route[stop_index].model_copy(update=changes)
    return result.model_copy(update={"route": route})


@pytest.mark.parametrize(
    "mutation,expected_fragment",
    [
        (lambda r: _broken(r, 1, travel_minutes=10), "travel_minutes 10 != 5"),
        (lambda r: _broken(r, 0, arrival_time="10:05"), "arrival_time 10:05 != 10:10"),
        (lambda r: _broken(r, 1, visit_start="10:31"), "visit_start 10:31 != 10:30"),
        (lambda r: _broken(r, 1, visit_end="10:50"), "visit_end 10:50 != 10:55"),
        (lambda r: _broken(r, 0, waiting_minutes=3), "waiting_minutes 3 != 0"),
        (lambda r: _broken(r, deadline="11:05"), "deadline 11:05 != исходного дедлайна 11:00"),
        (lambda r: _broken(r, route_ids=["A", "C"]), "route_ids"),
        (lambda r: _broken(r, remaining_minutes=10), "remaining_minutes 10 != 5"),
        (lambda r: _broken(r, total_minutes=50), "total_minutes 50 != 55"),
        (lambda r: _broken(r, visited_count=3), "visited_count 3 != 2"),
        (lambda r: _broken(r, finish_time="10:50"), "finish_time 10:50 != 10:55"),
        (lambda r: _broken(r, status=RouteStatus.NO_FEASIBLE_ROUTE), "route не пуст"),
    ],
)
def test_mutations_detected(make_request, mutation, expected_fragment):
    req = make_request()
    violations = find_violations(req, mutation(SCENARIO_1), context_for_plan(req))
    assert any(expected_fragment in v for v in violations), violations


def test_place_not_matching_interest(make_request):
    res = R([S("B", "Мастерская орнамента", "10:10", "10:10", "10:30", 10, 0, 20)],
            deadline="11:00", finish="10:30", total=30, remaining=30, additional=1, travel=10)
    req = make_request()
    assert any("интересу" in v for v in find_violations(req, res, context_for_plan(req)))


def test_visit_after_closing(make_request):
    # старт 10:35: C (закрытие 10:45) кончилась бы в 11:00
    res = R([S("C", "Аудиоархив", "10:45", "10:45", "11:00", 10, 0, 15)],
            deadline="11:35", finish="11:00", total=25, remaining=35, additional=1, travel=10)
    req = make_request(start_time="10:35")
    assert any("позже закрытия 10:45" in v for v in find_violations(req, res, context_for_plan(req)))


def test_visit_after_deadline(make_request):
    res = R([S("A", "Зал домбры", "10:36", "10:36", "11:01", 5, 0, 25)],
            deadline="11:00", finish="11:01", total=61, remaining=-1, additional=1, travel=5)
    assert any("позже дедлайна" in v for v in find_violations(make_request(), res, after_c("10:31")))


def test_unavailable_place(default_map, make_request):
    places = [p.model_dump() for p in default_map.places]
    next(p for p in places if p["id"] == "C")["available"] = False
    req = make_request(places=places)
    assert any("недоступна" in v for v in find_violations(req, SCENARIO_1, context_for_plan(req)))


def test_already_visited_place_repeated(make_request):
    res = R([S("C", "Аудиоархив", "10:30", "10:30", "10:45", 5, 0, 15)],
            deadline="11:00", finish="10:45", total=45, remaining=15, additional=1, travel=5)
    ctx = RouteContext(start_place_id="A", start_time="10:25", trip_start_time="10:00", deadline="11:00",
                       visited_place_ids=["C"], ticket_required=False)
    assert any("уже посещена" in v for v in find_violations(make_request(), res, ctx))


def test_late_arrival_to_ticket(ticket_map, make_request):
    # выход из C в 10:26 -> прибытие в B 10:41 > 10:40, но движок поставил сеанс
    res = R([S("B", "Мастерская орнамента", "10:41", "10:40", "11:00", 15, 0, 20, ticket=True)],
            deadline="11:35", finish="11:00", total=60, remaining=35, additional=0, travel=15,
            ticket=TicketStatus.PLANNED)
    ctx = after_c("10:26", deadline="11:35", ticket_required=True)
    assert any("позже начала сеанса" in v for v in find_violations(make_request(ticket_map), res, ctx))


def test_required_ticket_silently_dropped(ticket_map, make_request):
    # движок «забыл» билет и вернул ok — билет нельзя отменять без согласия
    res = R([S("C", "Аудиоархив", "10:10", "10:10", "10:25", 10, 0, 15),
             S("A", "Зал домбры", "10:30", "10:30", "10:55", 5, 0, 25)],
            deadline="11:35", finish="10:55", total=55, remaining=40, additional=2, travel=15)
    req = make_request(ticket_map)
    assert any("не включён" in v for v in find_violations(req, res, context_for_plan(req)))


def test_ticket_after_skip_rejected(ticket_map, make_request):
    res = R([S("B", "Мастерская орнамента", "10:31", "10:40", "11:00", 5, 9, 20, ticket=True)],
            deadline="11:35", finish="11:00", total=60, remaining=35, additional=0, travel=5, wait=9)
    ctx = after_c("10:26", deadline="11:35", skip=True)
    assert any("отказался" in v for v in find_violations(make_request(ticket_map), res, ctx))


def test_ensure_valid_raises_with_details(make_request):
    req = make_request()
    with pytest.raises(EngineResultError) as exc:
        ensure_valid_result(req, _broken(SCENARIO_1, remaining_minutes=10), context_for_plan(req))
    assert exc.value.status_code == 500
    assert exc.value.code == "ENGINE_RESULT_INVALID"
    assert exc.value.details["violations"]


# ------------------------------------------- в составе TripService


def test_invalid_engine_result_never_saved(make_request):
    from backend.app.repositories.trip_repository import InMemoryTripRepository
    from backend.app.schemas.requests import CompleteVisitRequest
    from backend.app.services.operation_log import OperationLog
    from backend.app.services.trip_service import TripService

    from .fake_engine import FakeEngine

    bad = R([S("A", "Зал домбры", "10:34", "10:34", "10:59", 5, 0, 25)],
            deadline="11:05", finish="10:59", total=59, remaining=6, additional=1, travel=5)  # дедлайн сдвинут
    engine = FakeEngine(SCENARIO_1, [bad])
    service = TripService(InMemoryTripRepository(), planner=engine.plan, replanner=engine.replan,
                          id_factory=lambda: "t1", log=OperationLog())  # настоящая проверка
    before = service.start_trip(make_request())
    with pytest.raises(EngineResultError):
        service.complete_visit("t1", CompleteVisitRequest(place_id="C", actual_end_time="10:29"))
    assert service.get_trip("t1") == before
