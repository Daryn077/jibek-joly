"""Контрольные сценарии 6–7: обязательное мероприятие по билету."""

from __future__ import annotations

from algorithms import plan_route
from algorithms.models import TicketStatus

from ._helpers import pending_engine, schedule


@pending_engine
def test_scenario_6_ticket_budget_95(ticket_map, make_request):
    res = plan_route(make_request(ticket_map, budget_minutes=95))
    assert res.route_ids == ["C", "B", "A"]
    assert [(s.place_id, s.visit_start, s.visit_end) for s in res.route] == [
        ("C", "10:10", "10:25"),
        ("B", "10:40", "11:00"),
        ("A", "11:10", "11:35"),
    ]
    assert [s.is_ticket for s in res.route] == [False, True, False]
    assert res.additional_visits_count == 2
    assert res.visited_count == 3
    assert res.total_minutes == 95
    assert res.remaining_minutes == 0
    assert res.ticket_status == TicketStatus.PLANNED


@pending_engine
def test_scenario_7_ticket_budget_90(ticket_map, make_request):
    res = plan_route(make_request(ticket_map, budget_minutes=90))
    assert res.route_ids == ["C", "B"]
    assert res.finish_time == "11:00"
    assert res.full_route_deficit_minutes == 5


@pending_engine
def test_arrival_exactly_at_ticket_start(ticket_map, make_request):
    # C->B = 15: выход из C в 10:25 -> прибытие в B ровно в 10:40, без ожидания.
    res = plan_route(make_request(ticket_map, budget_minutes=95))
    b = next(s for s in res.route if s.is_ticket)
    assert (b.arrival_time, b.visit_start, b.waiting_minutes) == ("10:40", "10:40", 0)


@pending_engine
def test_ticket_place_not_visited_twice(ticket_map, make_request):
    res = plan_route(make_request(ticket_map, interest="crafts", budget_minutes=95))
    assert res.route_ids.count("B") == 1
