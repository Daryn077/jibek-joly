"""Пересчёт продолжения маршрута из текущей позиции (режим прогулки).

TODO (участник №3).

Правила:
* старт продолжения — trip_state.current_place_id в trip_state.current_time;
* дедлайн — trip_state.deadline (исходный, НЕ сдвигается из-за задержек);
* trip_state.visited_place_ids исключаются с причиной already_visited;
* если билет ещё не посещён и trip_state.ticket_skip_confirmed == False —
  сеанс обязателен; если он недостижим — вернуть status=ticket_unreachable
  с earliest_ticket_arrival и lateness_minutes, route=[];
* если ticket_skip_confirmed == True — планировать без сеанса (ticket_status=skipped);
* если продолжения нет — status=no_feasible_route, route=[], объяснение с числами.
  Нельзя подставлять предыдущий маршрут.

Возвращаемый RouteResult описывает ТОЛЬКО продолжение (см. docs/API_CONTRACT.md).
"""

from __future__ import annotations

from .models import RouteRequest, RouteResult, TripState


def replan_route(request: RouteRequest, trip_state: TripState) -> RouteResult:
    """request — актуальные условия (могут отличаться от trip_state.initial_request)."""
    raise NotImplementedError("TODO участник №3: replan_route ещё не реализован")
