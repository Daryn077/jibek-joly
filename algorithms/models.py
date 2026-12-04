"""Доменные модели JIBEK Joly — ЕДИНСТВЕННЫЙ источник истины.

* Backend импортирует эти модели напрямую (backend/app/schemas/*).
* Frontend держит зеркальные TypeScript-типы в frontend/src/types/api.ts.
* Изменение любой модели = изменение общего контракта: согласовать со всей
  командой и одновременно обновить docs/API_CONTRACT.md и api.ts.

Зависимость только от Pydantic v2 (не от FastAPI/HTTP). Все модели
неизменяемые (frozen): алгоритмы не могут модифицировать входные объекты.
"""

from __future__ import annotations

from enum import Enum
from typing import Annotated, Any

from pydantic import BaseModel, ConfigDict, Field, ValidationInfo, field_validator, model_validator

from .time_utils import HHMM_PATTERN, MINUTES_PER_DAY, parse_hhmm

TimeHHMM = Annotated[str, Field(pattern=HHMM_PATTERN, examples=["10:00"], description="Время HH:MM")]
PlaceId = Annotated[
    str,
    Field(min_length=1, max_length=32, pattern=r"^[A-Za-z0-9_-]+$", examples=["A"]),
]


class FrozenModel(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid")


# ---------------------------------------------------------------------------
# Входные данные
# ---------------------------------------------------------------------------


class Place(FrozenModel):
    """Культурная площадка. x, y — только для схематической карты."""

    id: PlaceId
    name: str = Field(min_length=1, max_length=120)
    description: str = ""
    tags: list[str] = Field(default_factory=list, description="Коды интересов, например ['music']")
    opening_time: TimeHHMM
    closing_time: TimeHHMM
    visit_duration: int = Field(gt=0, le=MINUTES_PER_DAY, description="Минуты")
    available: bool = True
    x: float = 0
    y: float = 0

    @model_validator(mode="after")
    def _check_hours(self) -> "Place":
        if parse_hhmm(self.opening_time) >= parse_hhmm(self.closing_time):
            raise ValueError(
                f"Площадка {self.id}: opening_time ({self.opening_time}) должно быть раньше "
                f"closing_time ({self.closing_time})"
            )
        return self


class Transition(FrozenModel):
    """Направленный переход: from_id -> to_id. Симметрия НЕ предполагается."""

    from_id: PlaceId
    to_id: PlaceId
    duration_minutes: int = Field(ge=0, le=MINUTES_PER_DAY)

    @model_validator(mode="after")
    def _check_distinct(self) -> "Transition":
        if self.from_id == self.to_id:
            raise ValueError(f"Переход {self.from_id}->{self.to_id}: from_id и to_id совпадают")
        return self


class Ticket(FrozenModel):
    """Обязательное мероприятие по билету с фиксированным началом и окончанием."""

    place_id: PlaceId
    start_time: TimeHHMM
    end_time: TimeHHMM

    @model_validator(mode="after")
    def _check_window(self) -> "Ticket":
        if parse_hhmm(self.start_time) >= parse_hhmm(self.end_time):
            raise ValueError(
                f"Билет: start_time ({self.start_time}) должно быть раньше end_time ({self.end_time})"
            )
        return self


class RouteRequest(FrozenModel):
    """Полный вход для расчёта маршрута. Порядок полей важен для валидаторов."""

    start_time: TimeHHMM
    budget_minutes: int = Field(gt=0, le=MINUTES_PER_DAY)
    interest: str = Field(min_length=1, max_length=64)
    start_place_id: PlaceId = "S"
    places: list[Place] = Field(min_length=1)
    transitions: list[Transition]
    ticket: Ticket | None = None

    @field_validator("budget_minutes")
    @classmethod
    def _check_deadline(cls, budget: int, info: ValidationInfo) -> int:
        start = info.data.get("start_time")
        if start is not None and parse_hhmm(start) + budget > MINUTES_PER_DAY:
            raise ValueError("Дедлайн прогулки (start_time + budget_minutes) выходит за пределы суток")
        return budget

    @field_validator("places")
    @classmethod
    def _check_places(cls, places: list[Place], info: ValidationInfo) -> list[Place]:
        seen: set[str] = set()
        for place in places:
            if place.id in seen:
                raise ValueError(f"Повторяющийся ID площадки: {place.id}")
            seen.add(place.id)
        start_id = info.data.get("start_place_id")
        if start_id in seen:
            raise ValueError(f"ID стартовой точки {start_id} совпадает с ID площадки")
        return places

    @field_validator("transitions")
    @classmethod
    def _check_transitions(cls, transitions: list[Transition], info: ValidationInfo) -> list[Transition]:
        places = info.data.get("places")
        start_id = info.data.get("start_place_id")
        if places is None or start_id is None:
            return transitions  # ошибка уже в другом поле
        place_ids = {p.id for p in places}
        known = place_ids | {start_id}
        pairs: set[tuple[str, str]] = set()
        for i, t in enumerate(transitions):
            if t.from_id not in known:
                raise ValueError(f"transitions[{i}]: неизвестный from_id {t.from_id}")
            if t.to_id not in place_ids:
                raise ValueError(f"transitions[{i}]: to_id {t.to_id} не является площадкой")
            if (t.from_id, t.to_id) in pairs:
                raise ValueError(f"transitions[{i}]: повторяющийся переход {t.from_id}->{t.to_id}")
            pairs.add((t.from_id, t.to_id))
        missing = [
            f"{a}->{b}"
            for a in sorted(known)
            for b in sorted(place_ids)
            if a != b and (a, b) not in pairs
        ]
        if missing:
            raise ValueError("В матрице переходов отсутствуют пары: " + ", ".join(missing))
        return transitions

    @field_validator("ticket")
    @classmethod
    def _check_ticket(cls, ticket: Ticket | None, info: ValidationInfo) -> Ticket | None:
        places = info.data.get("places")
        if ticket is not None and places is not None and ticket.place_id not in {p.id for p in places}:
            raise ValueError(f"Билет ссылается на неизвестную площадку {ticket.place_id}")
        return ticket


# ---------------------------------------------------------------------------
# Результат расчёта
# ---------------------------------------------------------------------------


class RouteStatus(str, Enum):
    OK = "ok"  # маршрут построен (route может быть пустым, только если нечего посещать — см. explanation)
    NO_FEASIBLE_ROUTE = "no_feasible_route"  # ни одного выполнимого продолжения; route = []
    TICKET_UNREACHABLE = "ticket_unreachable"  # билет недостижим, ждём явного согласия пользователя


class TicketStatus(str, Enum):
    NONE = "none"  # билета нет
    PLANNED = "planned"  # сеанс включён в маршрут
    ATTENDED = "attended"  # сеанс уже посещён (в истории)
    UNREACHABLE = "unreachable"  # успеть невозможно, ждём решения пользователя
    SKIPPED = "skipped"  # пользователь явно согласился продолжить без билета


class ExclusionReason(str, Enum):
    NOT_MATCHING_INTEREST = "not_matching_interest"
    UNAVAILABLE = "unavailable"
    CLOSES_BEFORE_VISIT_END = "closes_before_visit_end"
    BUDGET_EXCEEDED = "budget_exceeded"
    ALREADY_VISITED = "already_visited"
    CONFLICTS_WITH_TICKET = "conflicts_with_ticket"
    WORSENS_OPTIMAL_ROUTE = "worsens_optimal_route"


class ExcludedPlace(FrozenModel):
    place_id: str
    place_name: str
    reason: ExclusionReason
    message: str = Field(description="Человекочитаемое объяснение, построенное из фактических чисел")
    details: dict[str, Any] = Field(
        default_factory=dict,
        description="Числа, из которых выведена причина, например {'possible_end': '11:01', 'deadline': '11:00'}",
    )


class RouteStop(FrozenModel):
    place_id: str
    place_name: str
    arrival_time: TimeHHMM
    visit_start: TimeHHMM
    visit_end: TimeHHMM
    travel_minutes: int = Field(ge=0, description="Переход от предыдущей точки до этой")
    waiting_minutes: int = Field(ge=0)
    visit_minutes: int = Field(ge=0)
    is_ticket: bool = False


class RouteResult(FrozenModel):
    """Результат расчёта.

    Для plan_route: `route` — весь маршрут от стартовой точки.
    Для replan_route: `route` — ТОЛЬКО оставшееся продолжение от текущей позиции;
    история хранится в TripState.completed_visits.
    Точная семантика каждого поля — docs/API_CONTRACT.md, раздел «Семантика RouteResult».
    """

    status: RouteStatus
    algorithm: str = "global_optimization"
    route: list[RouteStop] = Field(default_factory=list)
    route_ids: list[str] = Field(default_factory=list)
    visited_count: int = Field(ge=0, default=0)
    additional_visits_count: int = Field(ge=0, default=0)
    total_minutes: int = Field(ge=0, default=0)
    travel_minutes: int = Field(ge=0, default=0)
    waiting_minutes: int = Field(ge=0, default=0)
    remaining_minutes: int = 0
    finish_time: TimeHHMM
    deadline: TimeHHMM
    excluded_places: list[ExcludedPlace] = Field(default_factory=list)
    ticket_status: TicketStatus = TicketStatus.NONE
    earliest_ticket_arrival: TimeHHMM | None = None
    lateness_minutes: int = Field(ge=0, default=0)
    full_route_deficit_minutes: int | None = None
    explanation: str = ""


# ---------------------------------------------------------------------------
# Состояние прогулки
# ---------------------------------------------------------------------------


class TripStatus(str, Enum):
    ACTIVE = "active"
    AWAITING_TICKET_DECISION = "awaiting_ticket_decision"
    FINISHED = "finished"


class CompletedVisit(FrozenModel):
    place_id: str
    place_name: str
    arrival_time: TimeHHMM
    visit_start: TimeHHMM
    actual_end_time: TimeHHMM
    is_ticket: bool = False


class TripState(FrozenModel):
    """Состояние активной прогулки. Хранится в backend, в алгоритм передаётся только на чтение."""

    id: str
    initial_request: RouteRequest
    current_place_id: str
    current_time: TimeHHMM
    deadline: TimeHHMM = Field(description="Исходный дедлайн = start_time + budget_minutes; не меняется")
    visited_place_ids: list[str] = Field(default_factory=list)
    completed_visits: list[CompletedVisit] = Field(default_factory=list)
    current_route: RouteResult
    ticket_status: TicketStatus = TicketStatus.NONE
    trip_status: TripStatus = TripStatus.ACTIVE
    ticket_skip_confirmed: bool = False


# ---------------------------------------------------------------------------
# Эталон
# ---------------------------------------------------------------------------


class ReferenceResult(FrozenModel):
    """Результат независимого эталона (перебор перестановок)."""

    feasible: bool
    best_route_ids: list[str] = Field(default_factory=list)
    additional_visits_count: int = 0
    finish_time: TimeHHMM | None = None
    ticket_reachable: bool | None = None
    permutations_checked: int = 0
    feasible_routes_count: int = 0
    violations: list[str] = Field(default_factory=list, description="Нарушения, найденные при проверке чужого маршрута")


# ---------------------------------------------------------------------------
# Формат файлов data/*.json
# ---------------------------------------------------------------------------


class StartPoint(FrozenModel):
    id: PlaceId
    name: str
    x: float = 0
    y: float = 0


class Interest(FrozenModel):
    id: str
    label: str


class MapDefaults(FrozenModel):
    start_time: TimeHHMM
    budget_minutes: int = Field(gt=0, le=MINUTES_PER_DAY)
    interest: str


class MapData(FrozenModel):
    map_id: str
    title: str
    description: str = ""
    is_official: bool = False
    start_point: StartPoint
    interests: list[Interest]
    defaults: MapDefaults
    places: list[Place]
    transitions: list[Transition]
    ticket: Ticket | None = None

    def to_route_request(self, **overrides: Any) -> RouteRequest:
        """Собрать RouteRequest из карты (с валидацией). overrides заменяют поля по умолчанию."""
        payload: dict[str, Any] = {
            "start_time": self.defaults.start_time,
            "budget_minutes": self.defaults.budget_minutes,
            "interest": self.defaults.interest,
            "start_place_id": self.start_point.id,
            "places": [p.model_dump() for p in self.places],
            "transitions": [t.model_dump() for t in self.transitions],
            "ticket": self.ticket.model_dump() if self.ticket else None,
        }
        payload.update(overrides)
        return RouteRequest.model_validate(payload)
