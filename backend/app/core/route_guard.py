"""Проверка ответа алгоритма перед отдачей пользователю.

Backend не доверяет движку вслепую: каждое расписание пересчитывается по формулам
кейса из исходных данных запроса. Если что-то не сходится — HTTP 500
ENGINE_RESULT_INVALID со списком нарушений, а не неверный маршрут на экране.

Проверяется ВЫПОЛНИМОСТЬ и согласованность чисел, НЕ оптимальность
(оптимальность — задача независимого эталона algorithms/reference.py).
Это не второй оптимизатор: маршрут не строится, только сверяется.

Формулы (docs/API_CONTRACT.md):
    arrival = prev_end + travel(prev -> place)
    обычный визит: start = max(arrival, opening), end = start + duration,
                   end <= closing, площадка доступна и соответствует интересу
    сеанс билета:  arrival <= ticket.start, start = ticket.start, end = ticket.end
    любой визит:   waiting = start - arrival, end <= deadline
"""

from __future__ import annotations

from dataclasses import dataclass, field

from algorithms.models import RouteRequest, RouteResult, RouteStatus
from algorithms.time_utils import format_hhmm, parse_hhmm

from .exceptions import AppError


class EngineResultError(AppError):
    status_code = 500
    code = "ENGINE_RESULT_INVALID"


@dataclass(frozen=True)
class RouteContext:
    """Откуда и с какими ограничениями строилось продолжение."""

    start_place_id: str
    start_time: str  # момент отправления (для plan_route — start_time запроса, для пересчёта — current_time)
    trip_start_time: str  # исходный старт прогулки (для total_minutes)
    deadline: str  # исходный дедлайн, не сдвигается
    visited_place_ids: list[str] = field(default_factory=list)
    ticket_required: bool = True  # False, если сеанс уже посещён или пользователь от него отказался


def context_for_plan(request: RouteRequest) -> RouteContext:
    return RouteContext(
        start_place_id=request.start_place_id,
        start_time=request.start_time,
        trip_start_time=request.start_time,
        deadline=format_hhmm(parse_hhmm(request.start_time) + request.budget_minutes),
        ticket_required=request.ticket is not None,
    )


def find_violations(request: RouteRequest, result: RouteResult, ctx: RouteContext) -> list[str]:
    v: list[str] = []
    places = {p.id: p for p in request.places}
    travel = {(t.from_id, t.to_id): t.duration_minutes for t in request.transitions}
    ticket = request.ticket
    deadline = parse_hhmm(ctx.deadline)

    if result.deadline != ctx.deadline:
        v.append(f"deadline {result.deadline} != исходного дедлайна {ctx.deadline}")
    if result.route_ids != [s.place_id for s in result.route]:
        v.append(f"route_ids {result.route_ids} не совпадает с порядком route")

    if result.status in (RouteStatus.NO_FEASIBLE_ROUTE, RouteStatus.TICKET_UNREACHABLE) and result.route:
        v.append(f"status={result.status.value}, но route не пуст")

    seen: set[str] = set()
    prev_id, prev_end = ctx.start_place_id, parse_hhmm(ctx.start_time)
    total_travel = total_wait = additional = ticket_stops = 0

    for i, s in enumerate(result.route):
        tag = f"route[{i}] {s.place_id}"
        place = places.get(s.place_id)
        if place is None:
            v.append(f"{tag}: неизвестная площадка")
            continue
        if s.place_id in seen:
            v.append(f"{tag}: повторное посещение в маршруте")
        if s.place_id in ctx.visited_place_ids:
            v.append(f"{tag}: площадка уже посещена ранее")
        seen.add(s.place_id)
        if not place.available:
            v.append(f"{tag}: площадка недоступна")

        expected_travel = travel.get((prev_id, s.place_id))
        if expected_travel is None:
            v.append(f"{tag}: нет перехода {prev_id}->{s.place_id}")
            expected_travel = s.travel_minutes
        elif s.travel_minutes != expected_travel:
            v.append(f"{tag}: travel_minutes {s.travel_minutes} != {expected_travel} ({prev_id}->{s.place_id})")

        arrival = prev_end + expected_travel
        if parse_hhmm(s.arrival_time) != arrival:
            v.append(f"{tag}: arrival_time {s.arrival_time} != {format_hhmm(arrival)}")

        if s.is_ticket:
            ticket_stops += 1
            if ticket is None or s.place_id != ticket.place_id:
                v.append(f"{tag}: помечен как билет, но билета на эту площадку нет")
                start, end = parse_hhmm(s.visit_start), parse_hhmm(s.visit_end)
            else:
                start, end = parse_hhmm(ticket.start_time), parse_hhmm(ticket.end_time)
                if arrival > start:
                    v.append(f"{tag}: прибытие {format_hhmm(arrival)} позже начала сеанса {ticket.start_time}")
        else:
            if request.interest not in place.tags:
                v.append(f"{tag}: не соответствует интересу {request.interest!r}")
            start = max(arrival, parse_hhmm(place.opening_time))
            end = start + place.visit_duration
            if end > parse_hhmm(place.closing_time):
                v.append(f"{tag}: окончание {format_hhmm(end)} позже закрытия {place.closing_time}")
            additional += 1

        if parse_hhmm(s.visit_start) != start:
            v.append(f"{tag}: visit_start {s.visit_start} != {format_hhmm(start)}")
        if parse_hhmm(s.visit_end) != end:
            v.append(f"{tag}: visit_end {s.visit_end} != {format_hhmm(end)}")
        if s.waiting_minutes != start - arrival:
            v.append(f"{tag}: waiting_minutes {s.waiting_minutes} != {start - arrival}")
        if s.visit_minutes != end - start:
            v.append(f"{tag}: visit_minutes {s.visit_minutes} != {end - start}")
        if end > deadline:
            v.append(f"{tag}: окончание {format_hhmm(end)} позже дедлайна {ctx.deadline}")

        total_travel += expected_travel
        total_wait += start - arrival
        prev_id, prev_end = s.place_id, end

    # --- билет
    if ticket_stops > 1:
        v.append("сеанс билета встречается в маршруте больше одного раза")
    if ctx.ticket_required and ticket is not None and result.status == RouteStatus.OK and ticket_stops == 0:
        v.append("обязательный сеанс не включён в маршрут, а status=ok (ожидался ticket_unreachable)")
    if not ctx.ticket_required and ticket_stops:
        v.append("сеанс включён, хотя он уже посещён или пользователь от него отказался")

    # --- итоги
    finish = prev_end if result.route else parse_hhmm(ctx.start_time)
    checks = {
        "visited_count": len(result.route),
        "additional_visits_count": additional,
        "travel_minutes": total_travel,
        "waiting_minutes": total_wait,
        "finish_time": format_hhmm(finish),
        "remaining_minutes": deadline - finish,
        "total_minutes": finish - parse_hhmm(ctx.trip_start_time),
    }
    for name, expected in checks.items():
        actual = getattr(result, name)
        if actual != expected:
            v.append(f"{name} {actual} != {expected}")

    in_route = {s.place_id for s in result.route}
    both = sorted(in_route & {e.place_id for e in result.excluded_places})
    if both:
        v.append(f"площадки одновременно в маршруте и в excluded_places: {both}")
    return v


def ensure_valid_result(request: RouteRequest, result: RouteResult, ctx: RouteContext) -> RouteResult:
    violations = find_violations(request, result, ctx)
    if violations:
        raise EngineResultError(
            "Алгоритм вернул маршрут, нарушающий правила кейса. Маршрут не показан пользователю.",
            details={"violations": violations, "algorithm": result.algorithm},
        )
    return result
