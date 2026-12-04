from __future__ import annotations

from fastapi import APIRouter, Query

from ...schemas.responses import OperationsResponse
from ...services.operation_log import operation_log

router = APIRouter(prefix="/operations", tags=["operations"])


@router.get("", response_model=OperationsResponse, summary="Журнал операций: что изменилось и почему")
def list_operations(
    stream: str | None = Query(None, description='"planner" или id прогулки; пусто — все'),
    limit: int = Query(50, ge=1, le=500),
) -> OperationsResponse:
    return OperationsResponse(operations=operation_log.list(stream=stream, limit=limit))
