"""Схемы ответов HTTP API."""

from __future__ import annotations

from typing import Any

from pydantic import BaseModel

from algorithms.models import MapData, RouteResult, TripState

__all__ = [
    "HealthResponse",
    "MapData",
    "RouteResult",
    "TripState",
    "ExperimentResultsResponse",
    "ResultSummary",
    "OperationEntry",
    "OperationsResponse",
]


class HealthResponse(BaseModel):
    status: str
    service: str
    version: str
    algorithms_version: str
    data_dir_exists: bool


class ExperimentResultsResponse(BaseModel):
    source_file: str
    runs: list[dict[str, Any]]
    summary: dict[str, Any] = {}


class ResultSummary(BaseModel):
    status: str
    route_ids: list[str]
    stops: list[str]  # например "C 10:10–10:25"
    finish_time: str
    remaining_minutes: int
    ticket_status: str
    lateness_minutes: int


class OperationEntry(BaseModel):
    id: int
    timestamp: str  # UTC, ISO 8601
    operation: str  # plan | start_trip | complete_visit | replan | skip_ticket
    stream: str  # "planner" или id прогулки
    trip_id: str | None = None
    notes: list[str] = []  # действие пользователя, например «C: выход 10:29 (план 10:25, +4 мин)»
    input_changes: list[str] = []  # что изменилось во входных данных относительно прошлой операции потока
    result: ResultSummary
    route_changes: list[str] = []  # какие остановки пересчитались и почему
    explanation: str = ""


class OperationsResponse(BaseModel):
    operations: list[OperationEntry]
