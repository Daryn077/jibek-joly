"""Исходные данные организаторов и валидация доменных моделей.

Эти тесты работают уже сейчас: они проверяют файлы data/ и контракт моделей.
"""

from __future__ import annotations

import pytest
from pydantic import ValidationError

from algorithms.models import RouteRequest
from algorithms.time_utils import format_hhmm, parse_hhmm

OFFICIAL_PLACES = {
    # id: (name, tag, opening, closing, duration)
    "A": ("Зал домбры", "music", "10:30", "12:00", 25),
    "B": ("Мастерская орнамента", "crafts", "10:00", "11:00", 20),
    "C": ("Аудиоархив", "music", "10:00", "10:45", 15),
    "D": ("Фотогалерея", "history", "11:00", "13:00", 20),
}


def _matrix(m):
    return {(t.from_id, t.to_id): t.duration_minutes for t in m.transitions}


def test_default_map_matches_official_table(default_map):
    assert default_map.is_official
    assert default_map.start_point.id == "S"
    got = {p.id: (p.name, p.tags[0], p.opening_time, p.closing_time, p.visit_duration) for p in default_map.places}
    assert got == OFFICIAL_PLACES
    assert all(p.available for p in default_map.places)
    assert default_map.defaults.start_time == "10:00"
    assert default_map.ticket is None


def test_default_transitions_official_values(default_map):
    matrix = _matrix(default_map)
    ids = sorted(OFFICIAL_PLACES)
    for pid in ids:
        assert matrix[("S", pid)] == 10
    for a in ids:
        for b in ids:
            if a != b:
                assert matrix[(a, b)] == 5
    assert len(matrix) == 4 + 4 * 3


def test_ticket_scenario_data(ticket_map, default_map):
    assert ticket_map.ticket is not None
    assert (ticket_map.ticket.place_id, ticket_map.ticket.start_time, ticket_map.ticket.end_time) == ("B", "10:40", "11:00")
    assert ticket_map.defaults.budget_minutes == 95
    matrix = _matrix(ticket_map)
    assert matrix[("C", "B")] == 15
    assert matrix[("B", "A")] == 10
    # Направленность: обратные переходы остались 5 минут
    assert matrix[("B", "C")] == 5
    assert matrix[("A", "B")] == 5
    changed = {k for k, v in matrix.items() if v != _matrix(default_map)[k]}
    assert changed == {("C", "B"), ("B", "A")}
    assert ticket_map.places == default_map.places


@pytest.mark.parametrize("text,minutes", [("00:00", 0), ("10:00", 600), ("10:35", 635), ("23:59", 1439)])
def test_time_roundtrip(text, minutes):
    assert parse_hhmm(text) == minutes
    assert format_hhmm(minutes) == text


@pytest.mark.parametrize("bad", ["24:00", "9:00", "10:60", "10-00", "", "aa:bb"])
def test_parse_rejects_bad_time(bad):
    with pytest.raises(ValueError):
        parse_hhmm(bad)


def test_format_allows_midnight_deadline_only():
    assert format_hhmm(1440) == "24:00"
    with pytest.raises(ValueError):
        format_hhmm(1441)
    with pytest.raises(ValueError):
        format_hhmm(-1)


def _payload(m, **overrides):
    payload = m.to_route_request().model_dump(mode="json")
    payload.update(overrides)
    return payload


def _error_locs(exc: ValidationError) -> set[str]:
    return {str(e["loc"][0]) for e in exc.errors()}


@pytest.mark.parametrize(
    "overrides,field",
    [
        ({"start_time": "25:00"}, "start_time"),
        ({"budget_minutes": 0}, "budget_minutes"),
        ({"budget_minutes": -5}, "budget_minutes"),
        ({"start_time": "23:30", "budget_minutes": 60}, "budget_minutes"),
    ],
)
def test_request_rejects_invalid_scalars(default_map, overrides, field):
    with pytest.raises(ValidationError) as exc:
        RouteRequest.model_validate(_payload(default_map, **overrides))
    assert field in _error_locs(exc.value)


def test_request_rejects_duplicate_place_id(default_map):
    payload = _payload(default_map)
    payload["places"][1]["id"] = "A"
    with pytest.raises(ValidationError) as exc:
        RouteRequest.model_validate(payload)
    assert "places" in _error_locs(exc.value)


def test_request_rejects_closing_before_opening(default_map):
    payload = _payload(default_map)
    payload["places"][0]["closing_time"] = "10:00"  # A открывается в 10:30
    with pytest.raises(ValidationError) as exc:
        RouteRequest.model_validate(payload)
    assert "places" in _error_locs(exc.value)


def test_request_rejects_non_positive_duration(default_map):
    payload = _payload(default_map)
    payload["places"][0]["visit_duration"] = 0
    with pytest.raises(ValidationError):
        RouteRequest.model_validate(payload)


def test_request_rejects_missing_matrix_pair(default_map):
    payload = _payload(default_map)
    payload["transitions"] = [t for t in payload["transitions"] if not (t["from_id"] == "C" and t["to_id"] == "A")]
    with pytest.raises(ValidationError) as exc:
        RouteRequest.model_validate(payload)
    assert "transitions" in _error_locs(exc.value)
    assert "C->A" in str(exc.value)


def test_request_rejects_unknown_transition_place(default_map):
    payload = _payload(default_map)
    payload["transitions"].append({"from_id": "Z", "to_id": "A", "duration_minutes": 5})
    with pytest.raises(ValidationError) as exc:
        RouteRequest.model_validate(payload)
    assert "transitions" in _error_locs(exc.value)


def test_request_rejects_negative_transition(default_map):
    payload = _payload(default_map)
    payload["transitions"][0]["duration_minutes"] = -1
    with pytest.raises(ValidationError):
        RouteRequest.model_validate(payload)


@pytest.mark.parametrize(
    "ticket",
    [
        {"place_id": "B", "start_time": "11:00", "end_time": "10:40"},
        {"place_id": "Z", "start_time": "10:40", "end_time": "11:00"},
        {"place_id": "B", "start_time": "10:4", "end_time": "11:00"},
    ],
)
def test_request_rejects_invalid_ticket(default_map, ticket):
    with pytest.raises(ValidationError) as exc:
        RouteRequest.model_validate(_payload(default_map, ticket=ticket))
    assert "ticket" in _error_locs(exc.value)


def test_request_is_immutable(make_request):
    req = make_request()
    with pytest.raises(ValidationError):
        req.budget_minutes = 10  # type: ignore[misc]
