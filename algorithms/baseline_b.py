"""Алгоритм B — Earliest Finish / Greedy (базовый, для эксперимента). Реализация — algorithms/algorithms/planner.py."""

from __future__ import annotations

from .engine_adapter import run
from .models import RouteRequest, RouteResult


def plan_baseline_b(request: RouteRequest) -> RouteResult:
    return run(request, "B")
