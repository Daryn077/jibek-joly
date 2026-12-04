"""Отдаёт результаты эксперимента, если они реально были посчитаны (experiments/run.py)."""

from __future__ import annotations

import json
from pathlib import Path

from ..config import settings
from ..core.exceptions import NotFoundError
from ..schemas.responses import ExperimentResultsResponse

RESULTS_FILE = "results.json"


def get_results(results_dir: Path | None = None) -> ExperimentResultsResponse:
    path = (results_dir or settings.results_dir) / RESULTS_FILE
    if not path.exists():
        err = NotFoundError(
            "Результаты эксперимента ещё не рассчитаны. Запустите: python -m experiments.run"
        )
        err.code = "EXPERIMENT_RESULTS_NOT_FOUND"
        raise err
    with open(path, encoding="utf-8") as fh:
        data = json.load(fh)
    return ExperimentResultsResponse(
        source_file=path.name,
        runs=data.get("runs", []),
        summary=data.get("summary", {}),
    )
