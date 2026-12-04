"""Бизнес-валидация, не выразимая Pydantic-схемой.

Структурная валидация (формат HH:MM, дубли ID, часы работы, матрица переходов,
параметры билета) уже выполняется доменными моделями algorithms.models.RouteRequest.

TODO (участник №1): validate_complete_visit — фактическое время выхода
не раньше visit_start текущего визита и не раньше trip.current_time;
place_id совпадает с ожидаемой следующей остановкой; площадка не посещена ранее.
"""

from __future__ import annotations

from algorithms.models import TripState


def validate_complete_visit(trip: TripState, place_id: str, actual_end_time: str) -> None:
    raise NotImplementedError("TODO участник №1: validate_complete_visit")
