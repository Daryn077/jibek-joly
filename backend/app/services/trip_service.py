"""Управление состоянием прогулки.

TODO (участник №1):
* start_trip: plan_route -> TripState(current_place_id=start, current_time=start_time,
  deadline=start_time+budget), сохранить в репозитории;
* complete_visit: проверить (core.validation), добавить CompletedVisit в историю,
  обновить current_place_id/current_time, вызвать algorithms.replan_route;
  при status=ticket_unreachable -> trip_status=awaiting_ticket_decision;
* replan: применить изменения условий (ReplanRequest) и пересчитать;
* skip_ticket: только при trip_status=awaiting_ticket_decision и confirm=true,
  выставить ticket_skip_confirmed=True и пересчитать.
История посещений НИКОГДА не удаляется при пересчёте и ошибках.
"""

from __future__ import annotations

from algorithms.models import RouteRequest, TripState

from ..repositories.trip_repository import TripRepository
from ..schemas.requests import CompleteVisitRequest, ReplanRequest


class TripService:
    def __init__(self, repository: TripRepository):
        self.repository = repository

    def start_trip(self, request: RouteRequest) -> TripState:
        raise NotImplementedError("TODO участник №1: start_trip")

    def get_trip(self, trip_id: str) -> TripState:
        raise NotImplementedError("TODO участник №1: get_trip")

    def complete_visit(self, trip_id: str, payload: CompleteVisitRequest) -> TripState:
        raise NotImplementedError("TODO участник №1: complete_visit")

    def replan(self, trip_id: str, payload: ReplanRequest) -> TripState:
        raise NotImplementedError("TODO участник №1: replan")

    def skip_ticket(self, trip_id: str, confirm: bool) -> TripState:
        raise NotImplementedError("TODO участник №1: skip_ticket")
