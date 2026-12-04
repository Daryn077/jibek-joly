"""Контрольные сценарии 4, 5, 8: пересчёт во время прогулки. Каждый — независимый прогон."""

from __future__ import annotations

from algorithms import replan_route
from algorithms.models import ExclusionReason, RouteStatus, TicketStatus

from ._helpers import pending_engine, schedule, trip_after_visit


@pending_engine
def test_scenario_4_delay_still_fits(make_request):
    req = make_request(budget_minutes=60)
    trip = trip_after_visit(req, "C", "10:10", "10:10", "10:29")
    res = replan_route(req, trip)
    assert schedule(res) == [("A", "10:34", "10:34", "10:59")]
    assert res.remaining_minutes == 1
    assert res.deadline == "11:00"


@pending_engine
def test_scenario_5_delay_breaks_budget(make_request):
    req = make_request(budget_minutes=60)
    trip = trip_after_visit(req, "C", "10:10", "10:10", "10:31")
    res = replan_route(req, trip)
    assert res.route == []
    assert res.deadline == "11:00"
    a = next(e for e in res.excluded_places if e.place_id == "A")
    assert a.reason == ExclusionReason.BUDGET_EXCEEDED
    assert a.details.get("possible_end") == "11:01"
    assert {e.place_id: e.reason for e in res.excluded_places}["C"] == ExclusionReason.ALREADY_VISITED
    assert trip.visited_place_ids == ["C"]  # история не тронута


@pending_engine
def test_scenario_8_ticket_lateness_waits_for_consent(ticket_map, make_request):
    req = make_request(ticket_map, budget_minutes=95)
    trip = trip_after_visit(req, "C", "10:10", "10:10", "10:26")
    res = replan_route(req, trip)
    assert res.status == RouteStatus.TICKET_UNREACHABLE
    assert res.ticket_status == TicketStatus.UNREACHABLE
    assert res.earliest_ticket_arrival == "10:41"
    assert res.lateness_minutes == 1
    assert res.route == []  # без согласия маршрут без билета не строится


@pending_engine
def test_scenario_8_after_consent(ticket_map, make_request):
    req = make_request(ticket_map, budget_minutes=95)
    trip = trip_after_visit(req, "C", "10:10", "10:10", "10:26", ticket_skip_confirmed=True)
    res = replan_route(req, trip)
    assert schedule(res) == [("A", "10:31", "10:31", "10:56")]
    assert res.remaining_minutes == 39
    assert res.ticket_status == TicketStatus.SKIPPED


@pending_engine
def test_completed_place_never_revisited(make_request):
    req = make_request(budget_minutes=120)
    trip = trip_after_visit(req, "C", "10:10", "10:10", "10:25")
    res = replan_route(req, trip)
    assert "C" not in res.route_ids
