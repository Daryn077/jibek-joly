"""Построение маршрута: алгоритм C + проверка его ответа + запись в журнал операций."""

from __future__ import annotations

import algorithms
from algorithms.models import RouteRequest, RouteResult

from ..core.route_guard import context_for_plan, ensure_valid_result
from .operation_log import PLANNER_STREAM, operation_log


def plan(request: RouteRequest) -> RouteResult:
    # NotImplementedError от движка превращается в HTTP 501 (main.py).
    result = algorithms.plan_route(request)
    result = ensure_valid_result(request, result, context_for_plan(request))
    # В журнал попадают только успешные проверенные расчёты.
    operation_log.record("plan", PLANNER_STREAM, request, result)
    return result
