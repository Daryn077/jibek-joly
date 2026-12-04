"""Алгоритм C — Global Optimization (основной алгоритм UI).

Реализация — точный DFS участника №3: algorithms/algorithms/planner.py (algorithm="C").
Здесь — вызов через переходник контракта (engine_adapter.py).

Лексикографический порядок оптимизации:
  1. максимум подходящих посещённых площадок;
  2. при равенстве — самое раннее завершение маршрута;
  3. при равенстве — первый маршрут в алфавитном порядке ID.
"""

from __future__ import annotations

from .engine_adapter import run
from .models import RouteRequest, RouteResult


def plan_route(request: RouteRequest) -> RouteResult:
    """Построить глобально оптимальный маршрут от start_place_id в start_time."""
    return run(request, "C")
