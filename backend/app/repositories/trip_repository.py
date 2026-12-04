"""Хранилище прогулок.

MVP: в памяти процесса. Состояние переживает обновление страницы
(клиент хранит trip_id), но ТЕРЯЕТСЯ при перезапуске сервера.
Если понадобится переживать перезапуск — заменить на JSON/SQLite с атомарной записью,
сохранив этот интерфейс.
"""

from __future__ import annotations

from threading import Lock
from typing import Protocol

from algorithms.models import TripState


class TripRepository(Protocol):
    def get(self, trip_id: str) -> TripState | None: ...

    def save(self, trip: TripState) -> None: ...


class InMemoryTripRepository:
    def __init__(self) -> None:
        self._items: dict[str, TripState] = {}
        self._lock = Lock()

    def get(self, trip_id: str) -> TripState | None:
        with self._lock:
            return self._items.get(trip_id)

    def save(self, trip: TripState) -> None:
        with self._lock:
            self._items[trip.id] = trip


trip_repository = InMemoryTripRepository()
