"""Бизнес-валидация, не выразимая Pydantic-схемой.

Структурная валидация (формат HH:MM, дубли ID, часы работы, матрица переходов,
параметры билета) выполняется доменными моделями algorithms.models.RouteRequest.
"""

from __future__ import annotations

from typing import Any

from pydantic import ValidationError

from algorithms.models import RouteRequest, RouteStop, TripState, TripStatus
from algorithms.time_utils import parse_hhmm

from .exceptions import ConflictError, DomainValidationError


def validate_complete_visit(trip: TripState, place_id: str, actual_end_time: str) -> RouteStop:
    """Проверить завершение визита и вернуть остановку плана, которая завершается.

    Правила:
    * прогулка активна (не завершена и не ждёт решения по билету) — иначе 409;
    * площадка ещё не посещалась — иначе 409 (повторный визит запрещён);
    * площадка — следующая остановка текущего плана — иначе 409;
    * фактический выход не раньше планового окончания визита (визит должен быть
      пройден полностью) — иначе 422 по полю actual_end_time.
    Ограничения сверху нет: задержка допустима, её последствия считает пересчёт.
    """
    if trip.trip_status == TripStatus.AWAITING_TICKET_DECISION:
        raise ConflictError(
            "Обязательный сеанс недостижим: сначала подтвердите продолжение без билета (skip-ticket)",
            code="TICKET_DECISION_REQUIRED",
        )
    if trip.trip_status == TripStatus.FINISHED:
        raise ConflictError("Прогулка завершена: в маршруте больше нет визитов", code="TRIP_FINISHED")
    if place_id in trip.visited_place_ids:
        raise ConflictError(
            f"Площадка {place_id} уже посещена; повторное посещение запрещено",
            field="place_id",
            code="ALREADY_VISITED",
        )
    if not trip.current_route.route:
        raise ConflictError("В текущем маршруте нет запланированных визитов", code="TRIP_FINISHED")

    next_stop = trip.current_route.route[0]
    if place_id != next_stop.place_id:
        raise ConflictError(
            f"Следующая площадка по маршруту — {next_stop.place_id}, а не {place_id}",
            field="place_id",
            code="UNEXPECTED_PLACE",
            details={"expected_place_id": next_stop.place_id},
        )

    if parse_hhmm(actual_end_time) < parse_hhmm(next_stop.visit_end):
        raise DomainValidationError(
            f"Фактическое время выхода {actual_end_time} раньше планового окончания визита "
            f"{next_stop.visit_end}: визит должен быть пройден полностью",
            field="actual_end_time",
            details={"planned_visit_end": next_stop.visit_end},
        )
    return next_stop


def fields_from_validation_error(exc: ValidationError, prefix: str = "") -> list[tuple[str, str]]:
    """Pydantic ValidationError -> [(путь_к_полю, сообщение)] для единого формата ошибок."""
    result = []
    for err in exc.errors():
        path = ".".join(str(p) for p in err.get("loc", ()))
        if prefix:
            path = f"{prefix}.{path}" if path else prefix
        result.append((path or "body", str(err.get("msg", ""))))
    return result


def merge_request(current: RouteRequest, changes: dict[str, Any]) -> RouteRequest:
    """Применить изменения условий к запросу с ПОЛНОЙ повторной валидацией.

    model_copy(update=...) не валидирует, поэтому собираем запрос заново.
    При ошибке — 422 с путями к полям; исходный запрос не меняется.
    """
    payload = current.model_dump(mode="json")
    payload.update(changes)
    try:
        return RouteRequest.model_validate(payload)
    except ValidationError as exc:
        raise DomainValidationError(
            "Некорректные изменения условий прогулки",
            fields=fields_from_validation_error(exc),
        ) from exc
