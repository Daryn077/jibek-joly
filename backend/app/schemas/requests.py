"""Схемы запросов HTTP API.

Доменные модели не дублируются: RouteRequest и пр. импортируются из algorithms.models.
"""

from __future__ import annotations

from pydantic import BaseModel, ConfigDict, Field

from algorithms.models import Place, PlaceId, RouteRequest, Ticket, TimeHHMM, Transition

__all__ = [
    "RouteRequest",
    "StartTripRequest",
    "CompleteVisitRequest",
    "ReplanRequest",
    "SkipTicketRequest",
]


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class StartTripRequest(_Strict):
    request: RouteRequest


class CompleteVisitRequest(_Strict):
    place_id: PlaceId = Field(description="Площадка, визит в которую завершён")
    actual_end_time: TimeHHMM = Field(description="Фактическое время выхода HH:MM")


class ReplanRequest(_Strict):
    """Изменение условий во время прогулки.

    Не переданные поля остаются прежними. "ticket": null, переданный ЯВНО, убирает билет
    (это осознанное действие пользователя, а не автоматическая отмена).
    start_time, budget_minutes и interest не меняются: дедлайн прогулки фиксирован.
    """

    places: list[Place] | None = None
    transitions: list[Transition] | None = None
    ticket: Ticket | None = None


class SkipTicketRequest(_Strict):
    confirm: bool = Field(description="Должно быть true — явное согласие продолжить без билета")
