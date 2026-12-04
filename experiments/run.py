"""Запуск сравнительного эксперимента из корня репозитория: python -m experiments.run

Реализация — участник №3: algorithms/algorithms/experiments.py
(4 карты × 3 варианта = 12 сценариев, алгоритмы A/B/C = 36 прогонов + базовые сравнения,
каждый прогон сверяется с независимым эталоном algorithms/algorithms/reference.py).

Результаты: algorithms/algorithms/results/experiments.json, experiments.csv, control_schedules.json.
Их отдаёт GET /api/v1/experiments/results.
"""

from __future__ import annotations

import sys

from algorithms.algorithms.experiments import run


def main() -> int:
    run()
    return 0


if __name__ == "__main__":
    sys.exit(main())
