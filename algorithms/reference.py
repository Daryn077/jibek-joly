"""Независимый эталон.

TODO (участник №3). ВАЖНО: этот модуль НЕ импортирует optimizer.py, constraints.py
и explanations.py — он сам перебирает перестановки (itertools.permutations) всех
подмножеств площадок и сам пересчитывает расписание по формулам кейса.
Так эталон остаётся независимой проверкой алгоритма C.

Проверяет: достижимость билета, переходы, ожидание, соблюдение часов работы,
бюджет, количество дополнительных визитов, оптимальность и правила равенства.
"""

from __future__ import annotations

from .models import ReferenceResult, RouteRequest


def calculate_reference(request: RouteRequest) -> ReferenceResult:
    """Найти оптимум полным перебором перестановок."""
    raise NotImplementedError("TODO участник №3: эталон ещё не реализован")


def verify_route(request: RouteRequest, route_ids: list[str]) -> ReferenceResult:
    """Независимо пересчитать заданный маршрут и вернуть список нарушений (violations)."""
    raise NotImplementedError("TODO участник №3: verify_route ещё не реализован")
