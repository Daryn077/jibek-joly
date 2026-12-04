"""Алгоритм A — ID Order (базовый, для эксперимента). Реализация — algorithms/algorithms/planner.py."""

from __future__ import annotations

from .engine_adapter import run
from .models import RouteRequest, RouteResult


def plan_baseline_a(request: RouteRequest) -> RouteResult:
    return run(request, "A")
