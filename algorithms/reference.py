"""Независимый эталон.

Реализация — algorithms/algorithms/reference.py участника №3: полный перебор
перестановок (itertools.permutations) с собственным пересчётом расписания.
Не использует оптимизатор: импортируется только эталон и преобразование входа.
"""

from __future__ import annotations

from .algorithms import reference as _reference
from .engine_adapter import to_engine_request
from .models import ReferenceResult, RouteRequest


def calculate_reference(request: RouteRequest) -> ReferenceResult:
    """Найти оптимум полным перебором перестановок."""
    raw = _reference.reference(to_engine_request(request))
    return ReferenceResult(
        feasible=bool(raw["route"]),
        best_route_ids=list(raw["route"]),
        additional_visits_count=sum(not v["is_ticket"] for v in raw["visits"]),
        finish_time=raw["end_time"],
        ticket_reachable=raw.get("ticket_reachable") if request.ticket else None,
    )
