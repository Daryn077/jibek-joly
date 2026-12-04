"""Метрики одного прогона и сводка по алгоритмам.

Поля строки результата (CSV/JSON) — фиксированы контрактом, см. docs/EXPERIMENT_REPORT.md.
Значения берутся ТОЛЬКО из реального выполнения алгоритмов и эталона.
"""

from __future__ import annotations

from typing import Any

RUN_FIELDS = [
    "scenario_id",
    "algorithm",
    "input_conditions",
    "expected_result",
    "actual_result",
    "ticket_reachable",
    "route",
    "additional_visits_count",
    "total_visits_count",
    "travel_minutes",
    "waiting_minutes",
    "finish_time",
    "remaining_minutes",
    "lateness_minutes",
    "matches_reference",
    "runtime_ms",
]


def build_run_row(*args: Any, **kwargs: Any) -> dict[str, Any]:
    raise NotImplementedError("TODO участник №3: build_run_row")


def summarize(rows: list[dict[str, Any]]) -> dict[str, Any]:
    """По каждому алгоритму: правильные решения о достижимости билета (из 12),
    оптимальные расписания среди выполнимых случаев, число нарушений ограничений."""
    raise NotImplementedError("TODO участник №3: summarize")
