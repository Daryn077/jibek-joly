"""Пересчёт продолжения маршрута из текущей позиции (режим прогулки).

Реализация — движок участника №3 (algorithms/algorithms/planner.py, state=...).
Дедлайн — исходный (trip_state.deadline), посещённые площадки исключаются,
недостижимый билет без согласия возвращает status=ticket_unreachable и route=[].
"""

from __future__ import annotations

from .engine_adapter import run_replan
from .models import RouteRequest, RouteResult, TripState


def replan_route(request: RouteRequest, trip_state: TripState) -> RouteResult:
    """request — актуальные условия (могут отличаться от trip_state.initial_request)."""
    return run_replan(request, trip_state)
