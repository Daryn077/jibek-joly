"""Подставной движок для тестов backend.

Это НЕ алгоритм: он возвращает заранее заданные RouteResult по очереди и
записывает, с какими аргументами его вызвали. Так проверяется логика backend
(состояние, история, дедлайн, статусы), независимо от готовности алгоритма C.
"""

from __future__ import annotations

from algorithms.models import RouteRequest, RouteResult, RouteStatus, RouteStop, TicketStatus, TripState


def stop(place_id: str, arrival: str, start: str, end: str, *, travel: int = 5, wait: int = 0,
         visit: int = 0, ticket: bool = False) -> RouteStop:
    return RouteStop(
        place_id=place_id, place_name=f"Площадка {place_id}", arrival_time=arrival, visit_start=start,
        visit_end=end, travel_minutes=travel, waiting_minutes=wait, visit_minutes=visit, is_ticket=ticket,
    )


def result(*stops: RouteStop, status: RouteStatus = RouteStatus.OK, deadline: str = "11:00",
           finish: str | None = None, ticket_status: TicketStatus = TicketStatus.NONE, **extra) -> RouteResult:
    return RouteResult(
        status=status, algorithm="fake", route=list(stops), route_ids=[s.place_id for s in stops],
        visited_count=len(stops), finish_time=finish or (stops[-1].visit_end if stops else "10:00"),
        deadline=deadline, ticket_status=ticket_status, **extra,
    )


class FakeEngine:
    def __init__(self, plan: RouteResult, replans: list[RouteResult | Exception] | None = None):
        self.plan_result = plan
        self.replans = list(replans or [])
        self.plan_calls: list[RouteRequest] = []
        self.replan_calls: list[tuple[RouteRequest, TripState]] = []

    def plan(self, request: RouteRequest) -> RouteResult:
        self.plan_calls.append(request)
        return self.plan_result

    def replan(self, request: RouteRequest, trip_state: TripState) -> RouteResult:
        self.replan_calls.append((request, trip_state))
        if not self.replans:
            raise AssertionError("FakeEngine: неожиданный вызов replan")
        nxt = self.replans.pop(0)
        if isinstance(nxt, Exception):
            raise nxt
        return nxt


def accept_any(request, result, ctx):
    """Проверка ответа отключена: тесты логики прогулки используют упрощённые
    маршруты FakeEngine. Сама проверка тестируется в test_route_guard.py."""
    return result
