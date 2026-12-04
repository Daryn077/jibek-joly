"""Построение маршрута: тонкая обёртка над алгоритмом C."""

from __future__ import annotations

import algorithms
from algorithms.models import RouteRequest, RouteResult


def plan(request: RouteRequest) -> RouteResult:
    # Пока алгоритм не реализован, algorithms.plan_route бросает NotImplementedError,
    # который main.py превращает в HTTP 501 NOT_IMPLEMENTED.
    return algorithms.plan_route(request)
