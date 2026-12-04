"""Журнал операций (требование защиты кейса).

Официальный кейс: «измените часы работы одной площадки ... покажите, какие остановки
пересчитались и почему» и «объясните изменение результата по данным на экране
или в журнале операций».

Каждый успешный расчёт записывается в журнал:
* что изменилось во входных данных по сравнению с предыдущей операцией того же потока;
* итог расчёта (маршрут, окончание, запас, статус билета);
* какие остановки появились, пропали или сдвинулись — с причиной из excluded_places.

Поток (stream): "planner" — расчёты POST /routes/plan; id прогулки — действия прогулки.
Хранится в памяти процесса (последние MAX_ENTRIES), теряется при перезапуске.
Для планировщика сравнение идёт с предыдущим расчётом на сервере — рассчитано на демо
с одним пользователем.
"""

from __future__ import annotations

from collections import deque
from datetime import datetime, timezone
from threading import Lock

from algorithms.models import RouteRequest, RouteResult

from ..schemas.responses import OperationEntry, ResultSummary

MAX_ENTRIES = 500
PLANNER_STREAM = "planner"

_PLACE_FIELDS = ("opening_time", "closing_time", "visit_duration", "available", "tags")


def _fmt_ticket(request: RouteRequest) -> str:
    t = request.ticket
    return "нет" if t is None else f"{t.place_id} {t.start_time}–{t.end_time}"


def describe_request_changes(old: RouteRequest | None, new: RouteRequest) -> list[str]:
    """Человекочитаемый список изменений входных данных."""
    if old is None:
        return []
    changes: list[str] = []
    for name in ("start_time", "budget_minutes", "interest"):
        a, b = getattr(old, name), getattr(new, name)
        if a != b:
            changes.append(f"{name}: {a} → {b}")

    old_places = {p.id: p for p in old.places}
    new_places = {p.id: p for p in new.places}
    for pid in sorted(old_places.keys() - new_places.keys()):
        changes.append(f"площадка {pid} удалена")
    for pid in sorted(new_places.keys() - old_places.keys()):
        changes.append(f"площадка {pid} добавлена")
    for pid in sorted(old_places.keys() & new_places.keys()):
        for f in _PLACE_FIELDS:
            a, b = getattr(old_places[pid], f), getattr(new_places[pid], f)
            if a != b:
                changes.append(f"{pid}.{f}: {a} → {b}")

    old_tr = {(t.from_id, t.to_id): t.duration_minutes for t in old.transitions}
    new_tr = {(t.from_id, t.to_id): t.duration_minutes for t in new.transitions}
    for key in sorted(old_tr.keys() | new_tr.keys()):
        a, b = old_tr.get(key), new_tr.get(key)
        if a != b:
            changes.append(f"переход {key[0]}→{key[1]}: {a} → {b} мин")

    if _fmt_ticket(old) != _fmt_ticket(new):
        changes.append(f"билет: {_fmt_ticket(old)} → {_fmt_ticket(new)}")
    return changes


def summarize(result: RouteResult) -> ResultSummary:
    return ResultSummary(
        status=result.status.value,
        route_ids=list(result.route_ids),
        stops=[
            f"{s.place_id} {s.visit_start}–{s.visit_end}" + (" (билет)" if s.is_ticket else "")
            for s in result.route
        ],
        finish_time=result.finish_time,
        remaining_minutes=result.remaining_minutes,
        ticket_status=result.ticket_status.value,
        lateness_minutes=result.lateness_minutes,
    )


def describe_route_changes(old: RouteResult | None, new: RouteResult) -> list[str]:
    """Какие остановки пересчитались и почему (причины — из excluded_places нового результата)."""
    if old is None:
        return []
    changes: list[str] = []
    old_stops = {s.place_id: s for s in old.route}
    new_stops = {s.place_id: s for s in new.route}
    reasons = {e.place_id: e for e in new.excluded_places}

    if old.route_ids != new.route_ids:
        changes.append(f"порядок: {' → '.join(old.route_ids) or '—'} ⇒ {' → '.join(new.route_ids) or '—'}")
    for pid in old.route_ids:
        if pid not in new_stops:
            why = reasons.get(pid)
            reason = f": {why.message} [{why.reason.value}]" if why else ""
            changes.append(f"{pid} убрана из маршрута{reason}")
    for pid in new.route_ids:
        if pid not in old_stops:
            s = new_stops[pid]
            changes.append(f"{pid} добавлена: {s.visit_start}–{s.visit_end}")
    for pid in new.route_ids:
        if pid in old_stops:
            a, b = old_stops[pid], new_stops[pid]
            if (a.arrival_time, a.visit_start, a.visit_end) != (b.arrival_time, b.visit_start, b.visit_end):
                changes.append(
                    f"{pid}: прибытие {a.arrival_time} → {b.arrival_time}, "
                    f"визит {a.visit_start}–{a.visit_end} → {b.visit_start}–{b.visit_end}"
                    + (f", ожидание {b.waiting_minutes} мин" if b.waiting_minutes else "")
                )
    if old.finish_time != new.finish_time or old.remaining_minutes != new.remaining_minutes:
        changes.append(
            f"окончание {old.finish_time} → {new.finish_time}, запас {old.remaining_minutes} → {new.remaining_minutes} мин"
        )
    if old.ticket_status != new.ticket_status:
        changes.append(f"билет: {old.ticket_status.value} → {new.ticket_status.value}")
    return changes


class OperationLog:
    def __init__(self, max_entries: int = MAX_ENTRIES) -> None:
        self._entries: deque[OperationEntry] = deque(maxlen=max_entries)
        self._last: dict[str, tuple[RouteRequest, RouteResult]] = {}
        self._next_id = 1
        self._lock = Lock()

    def record(
        self,
        operation: str,
        stream: str,
        request: RouteRequest,
        result: RouteResult,
        *,
        trip_id: str | None = None,
        notes: list[str] | None = None,
    ) -> OperationEntry:
        with self._lock:
            prev = self._last.get(stream)
            prev_request, prev_result = prev if prev else (None, None)
            entry = OperationEntry(
                id=self._next_id,
                timestamp=datetime.now(timezone.utc).isoformat(timespec="seconds"),
                operation=operation,
                stream=stream,
                trip_id=trip_id,
                notes=list(notes or []),
                input_changes=describe_request_changes(prev_request, request),
                result=summarize(result),
                route_changes=describe_route_changes(prev_result, result),
                explanation=result.explanation,
            )
            self._next_id += 1
            self._entries.append(entry)
            self._last[stream] = (request, result)
            return entry

    def list(self, stream: str | None = None, limit: int = 50) -> list[OperationEntry]:
        with self._lock:
            items = [e for e in self._entries if stream is None or e.stream == stream]
        return items[-limit:]


operation_log = OperationLog()
