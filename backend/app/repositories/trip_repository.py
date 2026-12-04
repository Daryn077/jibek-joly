"""Хранилище прогулок.

MVP: в памяти процесса. Состояние переживает обновление страницы
(клиент хранит trip_id), но ТЕРЯЕТСЯ при перезапуске сервера.
Если понадобится переживать перезапуск — заменить на JSON/SQLite с атомарной записью,
сохранив этот интерфейс.
"""

from __future__ import annotations

from dataclasses import dataclass
from threading import Lock
from typing import Protocol

from algorithms.models import RouteRequest, TripState


@dataclass(frozen=True)
class TripRecord:
    """Запись хранилища.

    state           — публичное состояние (отдаётся в API как TripState);
    current_request — актуальные условия прогулки. Совпадает с state.initial_request,
                      пока условия не меняли через POST /trips/{id}/replan.
                      Хранится отдельно, чтобы не менять общую модель TripState.
    """

    state: TripState
    current_request: RouteRequest


class TripRepository(Protocol):
    def get(self, trip_id: str) -> TripRecord | None: ...

    def save(self, record: TripRecord) -> None: ...


class InMemoryTripRepository:
    def __init__(self) -> None:
        self._items: dict[str, TripRecord] = {}
        self._lock = Lock()

    def get(self, trip_id: str) -> TripRecord | None:
        with self._lock:
            return self._items.get(trip_id)

    def save(self, record: TripRecord) -> None:
        with self._lock:
            self._items[record.state.id] = record


trip_repository = InMemoryTripRepository()
