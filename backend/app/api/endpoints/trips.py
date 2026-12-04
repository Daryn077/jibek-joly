from __future__ import annotations

from fastapi import APIRouter, status

from ...repositories.trip_repository import trip_repository
from ...schemas.errors import ErrorResponse
from ...schemas.requests import CompleteVisitRequest, ReplanRequest, SkipTicketRequest, StartTripRequest
from ...schemas.responses import TripState
from ...services.trip_service import TripService

router = APIRouter(prefix="/trips", tags=["trips"])
service = TripService(trip_repository)

_ERRORS = {
    404: {"model": ErrorResponse},
    409: {"model": ErrorResponse},
    422: {"model": ErrorResponse},
    501: {"model": ErrorResponse},
}


@router.post("", response_model=TripState, status_code=status.HTTP_201_CREATED, responses=_ERRORS,
             summary="Начало прогулки")
def start_trip(payload: StartTripRequest) -> TripState:
    return service.start_trip(payload.request)


@router.get("/{trip_id}", response_model=TripState, responses=_ERRORS, summary="Состояние прогулки")
def get_trip(trip_id: str) -> TripState:
    return service.get_trip(trip_id)


@router.post("/{trip_id}/complete-visit", response_model=TripState, responses=_ERRORS,
             summary="Визит завершён (фактическое время выхода)")
def complete_visit(trip_id: str, payload: CompleteVisitRequest) -> TripState:
    return service.complete_visit(trip_id, payload)


@router.post("/{trip_id}/replan", response_model=TripState, responses=_ERRORS,
             summary="Пересчёт после изменения условий")
def replan(trip_id: str, payload: ReplanRequest) -> TripState:
    return service.replan(trip_id, payload)


@router.post("/{trip_id}/skip-ticket", response_model=TripState, responses=_ERRORS,
             summary="Явное согласие продолжить без билета")
def skip_ticket(trip_id: str, payload: SkipTicketRequest) -> TripState:
    return service.skip_ticket(trip_id, payload.confirm)
