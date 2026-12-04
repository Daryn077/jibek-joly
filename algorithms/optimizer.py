"""Алгоритм C — Global Optimization (основной алгоритм UI).

TODO (участник №3): DFS / backtracking с отсечением заведомо невыполнимых веток.

Лексикографический порядок оптимизации (строго в этом порядке):
  1. максимум подходящих посещённых площадок (additional_visits_count);
  2. при равенстве — самое раннее завершение маршрута;
  3. при равенстве — первый маршрут в алфавитном порядке ID (сравнение списков route_ids).

Обязательный сеанс (request.ticket) включается всегда, если достижим, заменяет
обычное посещение своей площадки и не считается в additional_visits_count.
Если сеанс недостижим — status=ticket_unreachable, ticket_status=unreachable,
earliest_ticket_arrival и lateness_minutes заполнены, билет НЕ отменяется.

Функция чистая: не изменяет request, не читает файлы, не делает I/O.
"""

from __future__ import annotations

from .models import RouteRequest, RouteResult


def plan_route(request: RouteRequest) -> RouteResult:
    """Построить глобально оптимальный маршрут от start_place_id в start_time."""
    raise NotImplementedError("TODO участник №3: алгоритм C (plan_route) ещё не реализован")
