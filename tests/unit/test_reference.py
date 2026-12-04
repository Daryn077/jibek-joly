"""Независимый эталон: совпадение с условием кейса и с алгоритмом C."""

from __future__ import annotations

import ast
from pathlib import Path

from algorithms import calculate_reference, plan_route

from ._helpers import pending_engine

REFERENCE_SRC = Path(__file__).resolve().parents[2] / "algorithms" / "reference.py"


def test_reference_does_not_import_optimizer():
    """Эталон должен быть независимым: никаких импортов optimizer/constraints/explanations."""
    tree = ast.parse(REFERENCE_SRC.read_text(encoding="utf-8"))
    imported: set[str] = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.ImportFrom) and node.module:
            imported.add(node.module.split(".")[-1])
            imported.update(alias.name for alias in node.names)
        elif isinstance(node, ast.Import):
            imported.update(alias.name.split(".")[-1] for alias in node.names)
    assert not imported & {"optimizer", "constraints", "explanations", "plan_route"}


@pending_engine
def test_reference_scenario_1(make_request):
    ref = calculate_reference(make_request())
    assert ref.feasible and ref.best_route_ids == ["C", "A"] and ref.finish_time == "10:55"


@pending_engine
def test_reference_scenario_6(ticket_map, make_request):
    ref = calculate_reference(make_request(ticket_map, budget_minutes=95))
    assert ref.best_route_ids == ["C", "B", "A"] and ref.ticket_reachable is True


@pending_engine
def test_reference_agrees_with_optimizer(ticket_map, make_request):
    for req in (make_request(), make_request(budget_minutes=40), make_request(ticket_map, budget_minutes=90)):
        assert calculate_reference(req).best_route_ids == plan_route(req).route_ids
