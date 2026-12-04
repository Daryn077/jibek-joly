"""Вспомогательные функции для тестов режима прогулки."""

from __future__ import annotations

from algorithms.models import CompletedVisit, RouteRequest, RouteResult, RouteStatus, TicketStatus, TripState
from algorithms.time_utils import format_hhmm, parse_hhmm

# Маркер для контрольных тестов, пока алгоритм не реализован.
# strict=True: как только реализация появится и тест пройдёт, pytest сообщит XPASS как ошибку —
# тогда маркер нужно удалить. Если реализация есть, но результат неверен — тест упадёт.
import pytest

pending_engine = pytest.mark.xfail(raises=NotImplementedError, strict=True, reason="алгоритм ещё не реализован")


def trip_after_visit(
    request: RouteRequest,
    place_id: str,
    arrival: str,
    visit_start: str,
    actual_end: str,
    *,
    ticket_skip_confirmed: bool = False,
) -> TripState:
    """TripState после одного завершённого визита (история = [place_id])."""
    deadline = format_hhmm(parse_hhmm(request.start_time) + request.budget_minutes)
    name = next(p.name for p in request.places if p.id == place_id)
    placeholder = RouteResult(status=RouteStatus.OK, finish_time=request.start_time, deadline=deadline)
    return TripState(
        id="test-trip",
        initial_request=request,
        current_place_id=place_id,
        current_time=actual_end,
        deadline=deadline,
        visited_place_ids=[place_id],
        completed_visits=[
            CompletedVisit(
                place_id=place_id,
                place_name=name,
                arrival_time=arrival,
                visit_start=visit_start,
                actual_end_time=actual_end,
            )
        ],
        current_route=placeholder,
        ticket_status=TicketStatus.PLANNED if request.ticket else TicketStatus.NONE,
        ticket_skip_confirmed=ticket_skip_confirmed,
    )


def schedule(result: RouteResult) -> list[tuple[str, str, str, str]]:
    return [(s.place_id, s.arrival_time, s.visit_start, s.visit_end) for s in result.route]
