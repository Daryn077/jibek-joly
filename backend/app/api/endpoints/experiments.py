from __future__ import annotations

from fastapi import APIRouter

from ...schemas.errors import ErrorResponse
from ...schemas.responses import ExperimentResultsResponse
from ...services import experiment_service

router = APIRouter(prefix="/experiments", tags=["experiments"])


@router.get("/results", response_model=ExperimentResultsResponse,
            responses={404: {"model": ErrorResponse}}, summary="Результаты сравнительного эксперимента")
def get_results() -> ExperimentResultsResponse:
    return experiment_service.get_results()
