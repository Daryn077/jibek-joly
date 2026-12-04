"""Генерация 12 сценариев: 4 карты × 3 варианта (каждый — независимо от исходной карты).

Варианты:
  base           — исходные условия карты;
  transition_+5  — один выбранный переход увеличен на 5 минут;
  ticket_-5      — начало и конец сеанса сдвинуты на 5 минут раньше.

TODO (участник №3): заполнить TRANSITION_TO_INCREASE для каждой карты (какой переход
увеличиваем и почему) и реализовать build_scenarios().
"""

from __future__ import annotations

from dataclasses import dataclass

from algorithms.models import RouteRequest

MAP_FILES = ["map_01.json", "map_02.json", "map_03.json", "map_04.json"]
VARIANTS = ["base", "transition_+5", "ticket_-5"]

# map_id -> (from_id, to_id) — переход, увеличиваемый на 5 минут в варианте transition_+5.
TRANSITION_TO_INCREASE: dict[str, tuple[str, str]] = {}


@dataclass(frozen=True)
class Scenario:
    scenario_id: str  # например "map_01/transition_+5"
    map_id: str
    variant: str
    request: RouteRequest
    description: str


def build_scenarios() -> list[Scenario]:
    raise NotImplementedError("TODO участник №3: build_scenarios (нужны data/test_maps/map_0*.json)")
