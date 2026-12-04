"""Алгоритм B — Earliest Finish / Greedy (базовый, для эксперимента).

TODO (участник №3):
* на каждом шаге выбирает допустимую площадку с самым ранним visit_end,
  при равенстве — с меньшим ID;
* перед билетом проверяет, что после очередного визита пользователь успевает
  напрямую на сеанс.
"""

from __future__ import annotations

from .models import RouteRequest, RouteResult


def plan_baseline_b(request: RouteRequest) -> RouteResult:
    raise NotImplementedError("TODO участник №3: алгоритм B (Greedy) ещё не реализован")
