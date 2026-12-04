from __future__ import annotations

from fastapi import APIRouter

from ...schemas.errors import ErrorResponse
from ...schemas.responses import MapData
from ...services import map_service

router = APIRouter(prefix="/maps", tags=["maps"])


@router.get(
    "/default",
    response_model=MapData,
    summary="Базовые данные организаторов (сценарии 1–5)",
    responses={404: {"model": ErrorResponse}, 500: {"model": ErrorResponse}},
)
def get_default_map() -> MapData:
    return map_service.get_map("default")


@router.get(
    "/ticket",
    response_model=MapData,
    summary="Контрольные данные с обязательным билетом (сценарии 6–8)",
    responses={404: {"model": ErrorResponse}, 500: {"model": ErrorResponse}},
)
def get_ticket_map() -> MapData:
    return map_service.get_map("ticket")
