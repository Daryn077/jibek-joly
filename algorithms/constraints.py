"""Проверка временных ограничений и расчёт одного визита.

TODO (участник №3): реализовать. Формулы из кейса:

    arrival      = current_time + travel_time
    visit_start  = max(arrival, opening_time)
    waiting_time = visit_start - arrival
    visit_end    = visit_start + visit_duration

Визит допустим, если площадка доступна, ещё не посещалась, соответствует
интересу (или это обязательный сеанс), visit_end <= closing_time и
visit_end <= исходного дедлайна прогулки. Окончание ровно в момент закрытия допустимо.
Все вычисления — в целых минутах (algorithms.time_utils).
"""

from __future__ import annotations

from dataclasses import dataclass

from .models import Place, Transition

TravelMatrix = dict[tuple[str, str], int]


@dataclass(frozen=True)
class VisitTiming:
    """Расписание одного визита в минутах от начала суток."""

    arrival: int
    visit_start: int
    waiting: int
    visit_end: int


def build_travel_matrix(transitions: list[Transition]) -> TravelMatrix:
    """Направленная матрица {(from_id, to_id): минуты}. A->B и B->A — разные ключи."""
    raise NotImplementedError("TODO участник №3: build_travel_matrix")


def compute_visit(current_time: int, travel_minutes: int, place: Place) -> VisitTiming:
    """Рассчитать arrival/visit_start/waiting/visit_end без проверки допустимости."""
    raise NotImplementedError("TODO участник №3: compute_visit")


def fits_schedule(timing: VisitTiming, place: Place, deadline: int) -> bool:
    """visit_end <= closing_time и visit_end <= deadline."""
    raise NotImplementedError("TODO участник №3: fits_schedule")
