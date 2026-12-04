"""Переходник между контрактом JIBEK Joly (algorithms/models.py) и движком участника №3
(algorithms/algorithms/: planner.py — A/B/C, reference.py — независимый эталон).

Движок работает со словарями в своём формате (open_time, close_time, minutes, ...).
Здесь — только преобразование форматов, без собственной логики выбора маршрута.
Числа расписания берутся из движка как есть; backend затем независимо проверяет их
(backend/app/core/route_guard.py).
"""

from __future__ import annotations

from typing import Any

from .algorithms import planner as _planner
from .algorithms import reference as _reference
from .models import (
    ExcludedPlace,
    ExclusionReason,
    ReferenceResult,
    RouteRequest,
    RouteResult,
    RouteStatus,
    RouteStop,
    TicketStatus,
    TripState,
)
from .time_utils import format_hhmm, parse_hhmm

ALGORITHM_NAMES = {"A": "id_order", "B": "earliest_finish", "C": "global_optimization"}

_STATUS = {
    "ok": RouteStatus.OK,
    "ticket_unreachable": RouteStatus.TICKET_UNREACHABLE,
    "no_feasible_visits": RouteStatus.NO_FEASIBLE_ROUTE,
    "deadline_passed": RouteStatus.NO_FEASIBLE_ROUTE,
}

_TICKET = {
    "none": TicketStatus.NONE,
    "scheduled": TicketStatus.PLANNED,
    "pending": TicketStatus.PLANNED,
    "unreachable": TicketStatus.UNREACHABLE,
    "skipped": TicketStatus.SKIPPED,
    "completed": TicketStatus.ATTENDED,
}


# --------------------------------------------------------------- вход


def to_engine_request(request: RouteRequest) -> dict[str, Any]:
    return {
        "places": [
            {
                "id": p.id,
                "name": p.name,
                "description": p.description,
                "tags": list(p.tags) or ["-"],
                "open_time": p.opening_time,
                "close_time": p.closing_time,
                "duration_minutes": p.visit_duration,
                "available": p.available,
            }
            for p in request.places
        ],
        "transitions": [
            {"from_id": t.from_id, "to_id": t.to_id, "minutes": t.duration_minutes} for t in request.transitions
        ],
        "interests": [request.interest],
        "start_time": request.start_time,
        "budget_minutes": request.budget_minutes,
        "ticket": request.ticket.model_dump() if request.ticket else None,
    }


def to_engine_state(request: RouteRequest, trip: TripState) -> dict[str, Any]:
    if request.ticket is None:
        ticket_status = "none"
    elif any(v.is_ticket for v in trip.completed_visits):
        ticket_status = "completed"
    elif trip.ticket_skip_confirmed:
        ticket_status = "skipped"
    else:
        ticket_status = "pending"
    return {
        "current_place_id": trip.current_place_id,
        "actual_time": trip.current_time,
        "visited_ids": list(trip.visited_place_ids),
        "deadline": trip.deadline,
        "ticket_status": ticket_status,
    }


# --------------------------------------------------------------- выход


def _origin(request: RouteRequest, trip: TripState | None) -> tuple[str, int]:
    if trip is None:
        return request.start_place_id, parse_hhmm(request.start_time)
    return trip.current_place_id, parse_hhmm(trip.current_time)


def _explain(
    reason: str, place_id: str, request: RouteRequest, trip: TripState | None, deadline: int
) -> tuple[ExclusionReason, str, dict[str, Any]]:
    """Причина движка -> код контракта + текст из фактических чисел."""
    place = next(p for p in request.places if p.id == place_id)
    if reason == "already_visited":
        return ExclusionReason.ALREADY_VISITED, "площадка уже посещена в этой прогулке", {}
    if reason == "unavailable":
        return ExclusionReason.UNAVAILABLE, "площадка отмечена как недоступная", {}
    if reason == "interest_mismatch":
        tags = ", ".join(place.tags) or "—"
        return (
            ExclusionReason.NOT_MATCHING_INTEREST,
            f"тема площадки ({tags}) не совпадает с интересом «{request.interest}»",
            {"tags": list(place.tags), "interest": request.interest},
        )
    if reason == "ticket_unreachable_confirmation_required":
        return (
            ExclusionReason.CONFLICTS_WITH_TICKET,
            "маршрут не строится, пока гость не решит, продолжать ли без недостижимого сеанса",
            {},
        )
    if reason in ("direct_visit_after_closing", "direct_visit_exceeds_deadline"):
        origin, now = _origin(request, trip)
        travel = {(t.from_id, t.to_id): t.duration_minutes for t in request.transitions}[(origin, place_id)]
        arrival = now + travel
        start = max(arrival, parse_hhmm(place.opening_time))
        end = start + place.visit_duration
        details = {
            "from_id": origin,
            "arrival": format_hhmm(arrival),
            "visit_start": format_hhmm(start),
            "possible_end": format_hhmm(min(end, 1440)),
            "closing_time": place.closing_time,
            "deadline": format_hhmm(deadline),
        }
        wait = f", ожидание до {format_hhmm(start)}" if start > arrival else ""
        if reason == "direct_visit_after_closing":
            return (
                ExclusionReason.CLOSES_BEFORE_VISIT_END,
                f"прибытие из {origin} в {format_hhmm(arrival)}{wait}, визит закончился бы в "
                f"{format_hhmm(end)} — после закрытия в {place.closing_time}",
                details,
            )
        return (
            ExclusionReason.BUDGET_EXCEEDED,
            f"прибытие из {origin} в {format_hhmm(arrival)}{wait}, визит закончился бы в "
            f"{format_hhmm(end)} — позже окончания прогулки {format_hhmm(deadline)}",
            details,
        )
    # not_selected_by_algorithm / not_selected_or_no_direct_transition
    return (
        ExclusionReason.WORSENS_OPTIMAL_ROUTE,
        "площадку можно посетить отдельно, но с ней итоговый маршрут хуже по правилам кейса",
        {},
    )


def from_engine_result(
    request: RouteRequest, raw: dict[str, Any], algorithm: str, trip: TripState | None = None
) -> RouteResult:
    deadline = parse_hhmm(raw["deadline"])
    stops = [
        RouteStop(
            place_id=v["place_id"],
            place_name=v["name"],
            arrival_time=v["arrival_time"],
            visit_start=v["start_time"],
            visit_end=v["end_time"],
            travel_minutes=v["transition_minutes"],
            waiting_minutes=v["wait_minutes"],
            visit_minutes=v["visit_minutes"],
            is_ticket=v["is_ticket"],
        )
        for v in raw["visits"]
    ]
    status = _STATUS.get(raw["status"], RouteStatus.NO_FEASIBLE_ROUTE)
    if status == RouteStatus.OK and not stops:
        status = RouteStatus.NO_FEASIBLE_ROUTE
    finish = parse_hhmm(raw["end_time"])
    trip_start = parse_hhmm(request.start_time if trip is None else trip.initial_request.start_time)

    names = {p.id: p.name for p in request.places}
    full = raw.get("full_route")
    excluded = []
    for e in raw["excluded_places"]:
        code, message, details = _explain(e["reason"], e["place_id"], request, trip, deadline)
        if code == ExclusionReason.WORSENS_OPTIMAL_ROUTE and full and e["place_id"] in full["route"]:
            # Отдельно площадка выполнима, но лучший маршрут с ней не укладывается в бюджет.
            code = ExclusionReason.BUDGET_EXCEEDED
            message = (
                f"маршрут {' → '.join(full['route'])} закончился бы в {full['end_time']} — "
                f"на {full['extra_minutes']} мин позже окончания прогулки {raw['deadline']}"
            )
            details = {"full_route": full["route"], "possible_end": full["end_time"],
                       "deficit_minutes": full["extra_minutes"], "deadline": raw["deadline"]}
        excluded.append(
            ExcludedPlace(place_id=e["place_id"], place_name=names[e["place_id"]], reason=code,
                          message=message, details={"engine_reason": e["reason"], **details})
        )

    ticket = raw["ticket"]
    ticket_status = _TICKET.get(ticket["status"], TicketStatus.NONE)
    earliest = ticket.get("earliest_arrival") if ticket_status == TicketStatus.UNREACHABLE else None
    lateness = ticket.get("late_minutes") or 0 if ticket_status == TicketStatus.UNREACHABLE else 0
    deficit = full["extra_minutes"] if full else None

    route_ids = [s.place_id for s in stops]
    if status == RouteStatus.TICKET_UNREACHABLE:
        reasons = ", ".join(ticket.get("reasons", []))
        explanation = (
            f"Сеанс в {ticket['place_id']} ({ticket['start_time']}–{ticket['end_time']}) недостижим: "
            f"самое раннее прибытие {earliest or '—'}, опоздание {lateness} мин ({reasons}). "
            "Билет не отменён: продолжение без него — только после согласия гостя."
        )
    elif not stops:
        explanation = "Подходящего выполнимого продолжения нет — причины по площадкам в excluded_places."
    else:
        explanation = (
            f"Маршрут {' → '.join(route_ids)}: окончание {raw['end_time']}, "
            f"запас {deadline - finish} мин до {raw['deadline']}."
        )
        if deficit:
            explanation += f" Для маршрута {' → '.join(full['route'])} не хватает {deficit} мин."

    return RouteResult(
        status=status,
        algorithm=ALGORITHM_NAMES[algorithm],
        route=stops,
        route_ids=route_ids,
        visited_count=len(stops),
        additional_visits_count=sum(not s.is_ticket for s in stops),
        total_minutes=finish - trip_start,
        travel_minutes=sum(s.travel_minutes for s in stops),
        waiting_minutes=sum(s.waiting_minutes for s in stops),
        remaining_minutes=deadline - finish,
        finish_time=raw["end_time"],
        deadline=raw["deadline"],
        excluded_places=excluded,
        ticket_status=ticket_status,
        earliest_ticket_arrival=earliest,
        lateness_minutes=lateness,
        full_route_deficit_minutes=deficit,
        explanation=explanation,
    )


# --------------------------------------------------------------- вызовы


def run(request: RouteRequest, algorithm: str = "C") -> RouteResult:
    raw = _planner.plan_route(to_engine_request(request), algorithm)
    return from_engine_result(request, raw, algorithm)


def run_replan(request: RouteRequest, trip: TripState) -> RouteResult:
    raw = _planner.plan_route(to_engine_request(request), "C", state=to_engine_state(request, trip))
    return from_engine_result(request, raw, "C", trip)


def run_reference(request: RouteRequest) -> ReferenceResult:
    raw = _reference.reference(to_engine_request(request))
    reachable = raw.get("ticket_reachable")
    return ReferenceResult(
        feasible=bool(raw["route"]),
        best_route_ids=list(raw["route"]),
        additional_visits_count=sum(not v["is_ticket"] for v in raw["visits"]),
        finish_time=raw["end_time"],
        ticket_reachable=reachable if request.ticket else None,
    )
