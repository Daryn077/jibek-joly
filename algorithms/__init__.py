"""JIBEK Joly — Algorithm Engine.

Независимый Python-пакет: не зависит от FastAPI, HTTP и frontend.
Публичный контракт (см. docs/API_CONTRACT.md, раздел 1):

    plan_route(request) -> RouteResult                 # алгоритм C
    replan_route(request, trip_state) -> RouteResult   # продолжение прогулки
    plan_baseline_a(request) -> RouteResult            # алгоритм A
    plan_baseline_b(request) -> RouteResult            # алгоритм B
    calculate_reference(request) -> ReferenceResult    # независимый эталон
"""

from .baseline_a import plan_baseline_a
from .baseline_b import plan_baseline_b
from .optimizer import plan_route
from .reference import calculate_reference
from .replanner import replan_route

__all__ = [
    "plan_route",
    "replan_route",
    "plan_baseline_a",
    "plan_baseline_b",
    "calculate_reference",
]

__version__ = "0.1.0"
