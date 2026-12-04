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
from ..core.route_guard import RouteContext, context_for_plan, ensure_valid_result
from ..core.validation import merge_request, validate_complete_visit
from ..repositories.trip_repository import TripRecord, TripRepository
from ..schemas.requests import CompleteVisitRequest, ReplanRequest
from .operation_log import OperationLog, operation_log

Planner = Callable[[RouteRequest], RouteResult]
Replanner = Callable[[RouteRequest, TripState], RouteResult]
ResultChecker = Callable[[RouteRequest, RouteResult, RouteContext], RouteResult]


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
        checker: ResultChecker | None = None,
        log: OperationLog | None = None,
    ):
        self.repository = repository
        self.planner = planner or _default_planner
        self.replanner = replanner or _default_replanner
        self.id_factory = id_factory or (lambda: uuid.uuid4().hex)
        # Проверка ответа движка (core/route_guard.py). В тестах логики можно подменить.
        self.checker = checker or ensure_valid_result
        self.log = log if log is not None else operation_log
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

    @staticmethod
    def _context_for(state: TripState, request: RouteRequest) -> RouteContext:
        ticket_attended = any(v.is_ticket for v in state.completed_visits)
        return RouteContext(
            start_place_id=state.current_place_id,
            start_time=state.current_time,
            trip_start_time=state.initial_request.start_time,
            deadline=state.deadline,
            visited_place_ids=list(state.visited_place_ids),
            ticket_required=request.ticket is not None and not ticket_attended and not state.ticket_skip_confirmed,
        )

    def _replan_and_save(
        self, state: TripState, request: RouteRequest, operation: str, notes: list[str]
    ) -> TripState:
        """Пересчитать продолжение, проверить и сохранить.
        Если движок бросил исключение или вернул некорректный маршрут — ничего не сохраняется."""
        route = self.checker(request, self.replanner(request, state), self._context_for(state, request))
        new_state = self._apply_route(state, route)
        self.repository.save(TripRecord(state=new_state, current_request=request))
        self.log.record(operation, state.id, request, route, trip_id=state.id, notes=notes)
        return new_state

    # --------------------------------------------------------------- use cases

    def start_trip(self, request: RouteRequest) -> TripState:
        route = self.checker(request, self.planner(request), context_for_plan(request))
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
            self.log.record(
                "start_trip", state.id, request, route, trip_id=state.id,
                notes=[f"старт {request.start_time}, бюджет {request.budget_minutes} мин, дедлайн {deadline}"],
            )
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
            delay = parse_hhmm(payload.actual_end_time) - parse_hhmm(stop.visit_end)
            note = (
                f"{stop.place_id}: визит завершён в {payload.actual_end_time} "
                f"(по плану {stop.visit_end}" + (f", задержка {delay} мин)" if delay else ")")
            )
            return self._replan_and_save(moved, record.current_request, "complete_visit", [note])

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
            return self._replan_and_save(
                state, new_request, "replan", [f"изменены условия: {', '.join(sorted(changes))}"]
            )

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
            return self._replan_and_save(
                confirmed, record.current_request, "skip_ticket", ["гость согласился продолжить без билета"]
            )
