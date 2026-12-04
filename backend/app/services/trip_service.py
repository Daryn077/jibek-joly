"""Управление состоянием прогулки (участник №1).

Backend отвечает за состояние, историю и проверки; расчёт маршрута делает
пакет algorithms (plan_route / replan_route), подключаемый через конструктор.
Так логику прогулки можно тестировать подставным движком, не дожидаясь оптимизатора.

Инварианты:
* дедлайн = start_time + budget_minutes фиксируется при старте и не меняется;
* история посещений только дополняется и никогда не удаляется;
* повторный визит запрещён;
* при недостижимом билете прогулка ждёт явного согласия (skip-ticket);
  билет автоматически не отменяется;
* операция атомарна: если движок упал (в т.ч. 501), состояние не меняется.
"""

from __future__ import annotations

import uuid
from threading import RLock
from typing import Callable

import algorithms
from algorithms.models import (
    CompletedVisit,
    RouteRequest,
    RouteResult,
    RouteStatus,
    TicketStatus,
    TripState,
    TripStatus,
)
from algorithms.time_utils import format_hhmm, parse_hhmm

from ..core.exceptions import ConflictError, DomainValidationError, NotFoundError
from ..core.validation import merge_request, validate_complete_visit
from ..repositories.trip_repository import TripRecord, TripRepository
from ..schemas.requests import CompleteVisitRequest, ReplanRequest

Planner = Callable[[RouteRequest], RouteResult]
Replanner = Callable[[RouteRequest, TripState], RouteResult]


def _default_planner(request: RouteRequest) -> RouteResult:
    return algorithms.plan_route(request)


def _default_replanner(request: RouteRequest, trip_state: TripState) -> RouteResult:
    return algorithms.replan_route(request, trip_state)


def _trip_status_for(route: RouteResult) -> TripStatus:
    if route.status == RouteStatus.TICKET_UNREACHABLE:
        return TripStatus.AWAITING_TICKET_DECISION
    if not route.route:
        return TripStatus.FINISHED
    return TripStatus.ACTIVE


def _ticket_status_for(state: TripState, route: RouteResult) -> TicketStatus:
    # Посещённый сеанс остаётся посещённым, что бы ни вернул пересчёт.
    if any(v.is_ticket for v in state.completed_visits):
        return TicketStatus.ATTENDED
    return route.ticket_status


class TripService:
    def __init__(
        self,
        repository: TripRepository,
        planner: Planner | None = None,
        replanner: Replanner | None = None,
        id_factory: Callable[[], str] | None = None,
    ):
        self.repository = repository
        self.planner = planner or _default_planner
        self.replanner = replanner or _default_replanner
        self.id_factory = id_factory or (lambda: uuid.uuid4().hex)
        # Одна блокировка на сервис: чтение-изменение-запись прогулки не перемежаются.
        self._lock = RLock()

    # ------------------------------------------------------------------ helpers

    def _get_record(self, trip_id: str) -> TripRecord:
        record = self.repository.get(trip_id)
        if record is None:
            raise NotFoundError(f"Прогулка {trip_id} не найдена", code="TRIP_NOT_FOUND")
        return record

    def _apply_route(self, state: TripState, route: RouteResult) -> TripState:
        return state.model_copy(
            update={
                "current_route": route,
                "trip_status": _trip_status_for(route),
                "ticket_status": _ticket_status_for(state, route),
            }
        )

    def _replan_and_save(self, state: TripState, request: RouteRequest) -> TripState:
        """Пересчитать продолжение и сохранить. Если движок бросил исключение — ничего не сохраняется."""
        route = self.replanner(request, state)
        new_state = self._apply_route(state, route)
        self.repository.save(TripRecord(state=new_state, current_request=request))
        return new_state

    # --------------------------------------------------------------- use cases

    def start_trip(self, request: RouteRequest) -> TripState:
        route = self.planner(request)
        deadline = format_hhmm(parse_hhmm(request.start_time) + request.budget_minutes)
        state = TripState(
            id=self.id_factory(),
            initial_request=request,
            current_place_id=request.start_place_id,
            current_time=request.start_time,
            deadline=deadline,
            visited_place_ids=[],
            completed_visits=[],
            current_route=route,
            ticket_status=route.ticket_status,
            trip_status=_trip_status_for(route),
            ticket_skip_confirmed=False,
        )
        with self._lock:
            self.repository.save(TripRecord(state=state, current_request=request))
        return state

    def get_trip(self, trip_id: str) -> TripState:
        return self._get_record(trip_id).state

    def complete_visit(self, trip_id: str, payload: CompleteVisitRequest) -> TripState:
        with self._lock:
            record = self._get_record(trip_id)
            state = record.state
            stop = validate_complete_visit(state, payload.place_id, payload.actual_end_time)

            # Фактически известен только момент выхода; прибытие и начало берём из плана.
            visit = CompletedVisit(
                place_id=stop.place_id,
                place_name=stop.place_name,
                arrival_time=stop.arrival_time,
                visit_start=stop.visit_start,
                actual_end_time=payload.actual_end_time,
                is_ticket=stop.is_ticket,
            )
            moved = state.model_copy(
                update={
                    "current_place_id": stop.place_id,
                    "current_time": payload.actual_end_time,
                    "visited_place_ids": [*state.visited_place_ids, stop.place_id],
                    "completed_visits": [*state.completed_visits, visit],
                    "ticket_status": TicketStatus.ATTENDED if stop.is_ticket else state.ticket_status,
                }
            )
            return self._replan_and_save(moved, record.current_request)

    def replan(self, trip_id: str, payload: ReplanRequest) -> TripState:
        with self._lock:
            record = self._get_record(trip_id)
            state = record.state
            changes = {
                name: getattr(payload, name)
                for name in ("places", "transitions", "ticket")
                if name in payload.model_fields_set
            }
            if not changes:
                raise DomainValidationError("Не передано ни одного изменения (places, transitions, ticket)")
            if "ticket" in changes and state.ticket_status == TicketStatus.ATTENDED:
                raise ConflictError(
                    "Обязательный сеанс уже посещён: параметры билета менять нельзя",
                    field="ticket",
                    code="TICKET_ALREADY_ATTENDED",
                )
            serializable = {
                k: (None if v is None else [i.model_dump() for i in v] if isinstance(v, list) else v.model_dump())
                for k, v in changes.items()
            }
            new_request = merge_request(record.current_request, serializable)
            # Если билет изменили, предыдущее решение «продолжить без билета» больше не относится к нему.
            if "ticket" in changes:
                state = state.model_copy(update={"ticket_skip_confirmed": False})
            return self._replan_and_save(state, new_request)

    def skip_ticket(self, trip_id: str, confirm: bool) -> TripState:
        with self._lock:
            if not confirm:
                raise DomainValidationError(
                    "Для продолжения без билета нужно явное согласие: confirm=true",
                    field="confirm",
                )
            record = self._get_record(trip_id)
            state = record.state
            if state.trip_status != TripStatus.AWAITING_TICKET_DECISION:
                raise ConflictError(
                    "Продолжение без билета возможно только когда сеанс недостижим",
                    code="NO_TICKET_DECISION_PENDING",
                )
            confirmed = state.model_copy(update={"ticket_skip_confirmed": True})
            return self._replan_and_save(confirmed, record.current_request)
