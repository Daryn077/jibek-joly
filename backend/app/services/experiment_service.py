"""Результаты сравнительного эксперимента (участник №3) в формате контракта API.

Движок пишет прогоны в собственном формате (scenario, wait_minutes, end_time,
execution_ms, ...). Здесь они приводятся к строке контракта (scenario_id,
waiting_minutes, finish_time, runtime_ms, input_conditions как RouteRequest, ...),
которую показывает страница «Эксперименты» и по которой можно повторить расчёт.
Числа не меняются и не досчитываются — только переименование полей и сборка входа.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from algorithms.time_utils import format_hhmm, parse_hhmm

from ..config import settings
from ..core.exceptions import NotFoundError
from ..schemas.responses import ExperimentResultsResponse

RESULTS_FILE = "experiments.json"  # создаётся python -m experiments.run
ALGORITHM_NAMES = {"A": "id_order", "B": "earliest_finish", "C": "global_optimization"}
# Базовые прогоны без билета на данных организаторов (часть baseline_runs движка).
BASELINE_SCENARIOS = ("base_60", "base_40", "late_start", "exact_closing")


def _load(path: Path) -> Any:
    with open(path, encoding="utf-8") as fh:
        return json.load(fh)


def _maps(results_dir: Path) -> dict[str, dict[str, Any]]:
    data_dir = results_dir.parent / "data"
    maps: dict[str, dict[str, Any]] = {}
    for path in sorted(data_dir.glob("map*.json")):
        m = _load(path)
        maps[m["id"]] = m
    return maps


def scenario_input(scenario: str, maps: dict[str, dict[str, Any]]) -> dict[str, Any] | None:
    """Вход сценария эксперимента как RouteRequest (JSON). None — если карта неизвестна."""
    map_id, _, variant = scenario.partition("__")
    m = maps.get(map_id)
    if m is None:
        return None
    q = m["request"]
    changed = tuple(m.get("changed_transition") or ())
    ticket = q.get("ticket")
    if ticket and variant == "ticket_minus_5":
        ticket = {
            **ticket,
            "start_time": format_hhmm(parse_hhmm(ticket["start_time"]) - 5),
            "end_time": format_hhmm(parse_hhmm(ticket["end_time"]) - 5),
        }
    return {
        "start_time": q["start_time"],
        "budget_minutes": q["budget_minutes"],
        "interest": q["interests"][0],
        "start_place_id": "S",
        "places": [
            {
                "id": p["id"], "name": p["name"], "description": "", "tags": p["tags"],
                "opening_time": p["open_time"], "closing_time": p["close_time"],
                "visit_duration": p["duration_minutes"], "available": p["available"], "x": 0, "y": 0,
            }
            for p in q["places"]
        ],
        "transitions": [
            {
                "from_id": e["from_id"], "to_id": e["to_id"],
                "duration_minutes": e["minutes"]
                + (5 if variant == "transition_plus_5" and (e["from_id"], e["to_id"]) == changed else 0),
            }
            for e in q["transitions"]
        ],
        "ticket": ticket,
    }


def adapt_run(run: dict[str, Any], maps: dict[str, dict[str, Any]]) -> dict[str, Any]:
    actual = run.get("actual") or {}
    request = scenario_input(run["scenario"], maps)
    return {
        "scenario_id": run["scenario"],
        "algorithm": ALGORITHM_NAMES.get(run["algorithm"], run["algorithm"]),
        "input_conditions": request if request is not None else {"archived_baseline": True},
        "expected_result": run.get("expected"),
        "actual_result": actual,
        "ticket_reachable": run.get("ticket_reachable"),
        "ticket_decision_correct": run.get("ticket_decision_correct"),
        "route": run.get("route", []),
        "additional_visits_count": sum(not v.get("is_ticket") for v in actual.get("visits", [])),
        "total_visits_count": run.get("visit_count"),
        "travel_minutes": actual.get("transition_minutes"),
        "waiting_minutes": run.get("wait_minutes"),
        "finish_time": run.get("end_time"),
        "remaining_minutes": actual.get("remaining_minutes"),
        "lateness_minutes": run.get("late_minutes"),
        "earliest_ticket_arrival": run.get("earliest_arrival"),
        "matches_reference": run.get("matches_reference"),
        "runtime_ms": run.get("execution_ms"),
    }


def get_results(results_dir: Path | None = None) -> ExperimentResultsResponse:
    results_dir = results_dir or settings.results_dir
    path = results_dir / RESULTS_FILE
    if not path.exists():
        raise NotFoundError(
            "Результаты эксперимента ещё не рассчитаны. Запустите: python -m experiments.run",
            code="EXPERIMENT_RESULTS_NOT_FOUND",
        )
    data = _load(path)
    maps = _maps(results_dir)
    baseline = [r for r in data.get("baseline_runs", []) if r.get("scenario") in BASELINE_SCENARIOS]
    runs = [adapt_run(r, maps) for r in [*baseline, *data.get("runs", [])]]
    return ExperimentResultsResponse(
        source_file=path.name,
        runs=runs,
        summary={**data.get("summary", {}), "note": data.get("note", "")},
    )
