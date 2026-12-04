"""Построение маршрута: алгоритм C + проверка его ответа."""

from __future__ import annotations

import algorithms
from algorithms.models import RouteRequest, RouteResult

from ..core.route_guard import context_for_plan, ensure_valid_result


def plan(request: RouteRequest) -> RouteResult:
    # NotImplementedError от движка превращается в HTTP 501 (main.py).
    result = algorithms.plan_route(request)
    return ensure_valid_result(request, result, context_for_plan(request))
