"""Причины исключения площадок (ExclusionReason) — вычисляются из фактических данных.

TODO (участник №3). Для каждой площадки, не вошедшей в маршрут, определить первую
подходящую причину по приоритету:
  already_visited -> unavailable -> not_matching_interest ->
  closes_before_visit_end -> budget_exceeded -> conflicts_with_ticket ->
  worsens_optimal_route
и заполнить details числами, из которых причина выведена
(например possible_end, closing_time, deadline, deficit_minutes).
Заранее написанные ответы запрещены.
"""

from __future__ import annotations

from .models import ExcludedPlace, RouteRequest, RouteStop


def explain_exclusions(
    request: RouteRequest,
    chosen_route: list[RouteStop],
    visited_place_ids: list[str] | None = None,
) -> list[ExcludedPlace]:
    raise NotImplementedError("TODO участник №3: explain_exclusions ещё не реализован")
