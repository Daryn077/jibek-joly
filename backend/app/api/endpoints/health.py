from __future__ import annotations

from fastapi import APIRouter

import algorithms

from ...config import settings
from ...schemas.responses import HealthResponse

router = APIRouter(tags=["health"])


@router.get("/health", response_model=HealthResponse, summary="Проверка backend")
def health() -> HealthResponse:
    return HealthResponse(
        status="ok",
        service=settings.app_name,
        version=settings.version,
        algorithms_version=algorithms.__version__,
        data_dir_exists=settings.data_dir.is_dir(),
    )
