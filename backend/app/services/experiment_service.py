"""Отдаёт результаты эксперимента, если они реально были посчитаны (experiments/run.py)."""

from __future__ import annotations

import json
from pathlib import Path

from ..config import settings
from ..core.exceptions import NotFoundError
from ..schemas.responses import ExperimentResultsResponse

RESULTS_FILE = "experiments.json"  # создаётся python -m experiments.run


def get_results(results_dir: Path | None = None) -> ExperimentResultsResponse:
    path = (results_dir or settings.results_dir) / RESULTS_FILE
    if not path.exists():
        raise NotFoundError(
            "Результаты эксперимента ещё не рассчитаны. Запустите: python -m experiments.run",
            code="EXPERIMENT_RESULTS_NOT_FOUND",
        )
    with open(path, encoding="utf-8") as fh:
        data = json.load(fh)
    return ExperimentResultsResponse(
        source_file=path.name,
        runs=data.get("runs", []),
        summary={**data.get("summary", {}), "baseline_runs": data.get("baseline_runs", []), "note": data.get("note", "")},
    )
