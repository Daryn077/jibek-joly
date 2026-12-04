"""Контрольные сценарии 1–3 и дополнительные проверки алгоритма C.

Ожидаемые значения взяты из условия кейса. Пока plan_route не реализован,
тесты помечены xfail(strict) и автоматически превратятся в обычные.
"""

from __future__ import annotations

from algorithms import plan_route
from algorithms.models import ExclusionReason, RouteStatus

from ._helpers import pending_engine, schedule


@pending_engine
def test_scenario_1_basic_route(make_request):
    res = plan_route(make_request(start_time="10:00", interest="music", budget_minutes=60))
    assert res.status == RouteStatus.OK
    assert res.route_ids == ["C", "A"]
    assert schedule(res) == [("C", "10:10", "10:10", "10:25"), ("A", "10:30", "10:30", "10:55")]
    assert [s.travel_minutes for s in res.route] == [10, 5]
    assert res.visited_count == 2
    assert res.total_minutes == 55
    assert res.remaining_minutes == 5
    assert res.finish_time == "10:55" and res.deadline == "11:00"


@pending_engine
def test_scenario_2_reduced_budget(make_request):
    res = plan_route(make_request(budget_minutes=40))
    assert res.route_ids == ["C"]
    assert res.finish_time == "10:25"
    assert res.remaining_minutes == 15
    reasons = {e.place_id: e.reason for e in res.excluded_places}
    assert reasons["A"] == ExclusionReason.BUDGET_EXCEEDED


@pending_engine
def test_scenario_3_late_start(make_request):
    res = plan_route(make_request(start_time="10:35", budget_minutes=60))
    assert res.route_ids == ["A"]
    assert schedule(res) == [("A", "10:45", "10:45", "11:10")]
    reasons = {e.place_id: e.reason for e in res.excluded_places}
    assert reasons["C"] == ExclusionReason.CLOSES_BEFORE_VISIT_END


@pending_engine
def test_non_matching_places_are_excluded_with_reason(make_request):
    res = plan_route(make_request())
    reasons = {e.place_id: e.reason for e in res.excluded_places}
    assert reasons["B"] == ExclusionReason.NOT_MATCHING_INTEREST
    assert reasons["D"] == ExclusionReason.NOT_MATCHING_INTEREST


@pending_engine
def test_unavailable_place(default_map, make_request):
    places = [p.model_dump() for p in default_map.places]
    next(p for p in places if p["id"] == "C")["available"] = False
    res = plan_route(make_request(places=places))
    assert res.route_ids == ["A"]
    assert {e.place_id: e.reason for e in res.excluded_places}["C"] == ExclusionReason.UNAVAILABLE


@pending_engine
def test_visit_may_end_exactly_at_closing(default_map, make_request):
    # C: 10:00–10:45, 15 мин. Старт 10:20 -> прибытие 10:30, визит 10:30–10:45 ровно до закрытия.
    res = plan_route(make_request(start_time="10:20", budget_minutes=25))
    assert res.route_ids == ["C"]
    assert res.route[0].visit_end == "10:45"


@pending_engine
def test_waiting_for_opening(make_request):
    # Интерес «история»: D открывается в 11:00, прибытие в 10:10 -> ожидание 50 мин.
    res = plan_route(make_request(interest="history", budget_minutes=120))
    assert res.route_ids == ["D"]
    stop = res.route[0]
    assert (stop.arrival_time, stop.visit_start, stop.waiting_minutes) == ("10:10", "11:00", 50)


@pending_engine
def test_no_places_for_interest(make_request):
    res = plan_route(make_request(interest="cinema"))
    assert res.route == []
    assert res.explanation


@pending_engine
def test_no_feasible_route(make_request):
    # Бюджет 15 мин: ни один визит по музыке не помещается.
    res = plan_route(make_request(budget_minutes=15))
    assert res.status == RouteStatus.NO_FEASIBLE_ROUTE
    assert res.route == []


@pending_engine
def test_directed_transition_change_affects_result(default_map, make_request):
    # C->A = 30 мин: A начнётся в 10:55 и не уложится в 60-минутный бюджет.
    transitions = [t.model_dump() for t in default_map.transitions]
    next(t for t in transitions if (t["from_id"], t["to_id"]) == ("C", "A"))["duration_minutes"] = 30
    res = plan_route(make_request(transitions=transitions))
    assert res.route_ids != ["C", "A"]


@pending_engine
def test_input_request_is_not_mutated(make_request):
    req = make_request()
    before = req.model_dump()
    plan_route(req)
    assert req.model_dump() == before
