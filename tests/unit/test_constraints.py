"""Формулы одного визита и направленная матрица."""

from __future__ import annotations

from algorithms.constraints import build_travel_matrix, compute_visit, fits_schedule
from algorithms.time_utils import parse_hhmm

from ._helpers import pending_engine


def _place(m, pid):
    return next(p for p in m.places if p.id == pid)


@pending_engine
def test_matrix_is_directed(ticket_map):
    matrix = build_travel_matrix(ticket_map.transitions)
    assert matrix[("C", "B")] == 15
    assert matrix[("B", "C")] == 5


@pending_engine
def test_visit_formula_with_waiting(default_map):
    # S->A: 10:00 + 10 = 10:10, A открывается в 10:30 -> ожидание 20, конец 10:55
    t = compute_visit(parse_hhmm("10:00"), 10, _place(default_map, "A"))
    assert (t.arrival, t.visit_start, t.waiting, t.visit_end) == (610, 630, 20, 655)


@pending_engine
def test_end_exactly_at_closing_is_allowed(default_map):
    c = _place(default_map, "C")  # закрытие 10:45, 15 мин
    t = compute_visit(parse_hhmm("10:20"), 10, c)
    assert t.visit_end == parse_hhmm("10:45")
    assert fits_schedule(t, c, deadline=parse_hhmm("11:00"))


@pending_engine
def test_end_after_deadline_rejected(default_map):
    a = _place(default_map, "A")
    t = compute_visit(parse_hhmm("10:31"), 5, a)  # конец 11:01
    assert not fits_schedule(t, a, deadline=parse_hhmm("11:00"))
