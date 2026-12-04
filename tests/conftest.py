"""Общие фикстуры. Тесты запускаются из корня: python -m pytest"""

from __future__ import annotations

from typing import Any, Callable

import pytest

from algorithms.data_io import DEFAULT_MAP_PATH, TICKET_MAP_PATH, load_map
from algorithms.models import MapData, RouteRequest


@pytest.fixture
def default_map() -> MapData:
    return load_map(DEFAULT_MAP_PATH)


@pytest.fixture
def ticket_map() -> MapData:
    return load_map(TICKET_MAP_PATH)


@pytest.fixture
def make_request(default_map: MapData) -> Callable[..., RouteRequest]:
    """make_request(start_time='10:35') — запрос по данным организаторов с переопределениями."""

    def _make(source: MapData | None = None, **overrides: Any) -> RouteRequest:
        return (source or default_map).to_route_request(**overrides)

    return _make


def request_payload(m: MapData, **overrides: Any) -> dict[str, Any]:
    """JSON-совместимый payload RouteRequest для HTTP-тестов."""
    return m.to_route_request(**overrides).model_dump(mode="json")
