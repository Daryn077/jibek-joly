from __future__ import annotations

from fastapi import APIRouter

from ...schemas.errors import ErrorResponse
from ...schemas.requests import RouteRequest
from ...schemas.responses import RouteResult
from ...services import route_service

router = APIRouter(prefix="/routes", tags=["routes"])


@router.post(
    "/plan",
    response_model=RouteResult,
    summary="Построение маршрута (алгоритм C)",
    responses={422: {"model": ErrorResponse}, 501: {"model": ErrorResponse}},
)
def plan_route(request: RouteRequest) -> RouteResult:
    return route_service.plan(request)
