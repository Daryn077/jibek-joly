"""Схемы ответов HTTP API."""

from __future__ import annotations

from typing import Any

from pydantic import BaseModel

from algorithms.models import MapData, RouteResult, TripState

__all__ = ["HealthResponse", "MapData", "RouteResult", "TripState", "ExperimentResultsResponse"]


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
