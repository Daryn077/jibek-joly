"""Запуск эксперимента: python -m experiments.run

TODO (участник №3):
  1. scenarios = build_scenarios()                      # 12 сценариев
  2. для каждого сценария: calculate_reference(...)     # эталон
  3. для каждого алгоритма A, B, C: замер time.perf_counter(), build_run_row(...)
  4. сохранить experiments/results/results.csv и results.json ({"runs": [...], "summary": {...}})

Файлы результатов создаются только этим скриптом по итогам реальных вычислений.
"""

from __future__ import annotations

import sys
from pathlib import Path

RESULTS_DIR = Path(__file__).resolve().parent / "results"


def main() -> int:
    try:
        from .scenarios import build_scenarios

        build_scenarios()
    except NotImplementedError as exc:
        print(f"Эксперимент ещё не реализован: {exc}", file=sys.stderr)
        return 2
    raise NotImplementedError("TODO участник №3: прогоны и сохранение результатов")


if __name__ == "__main__":
    sys.exit(main())
