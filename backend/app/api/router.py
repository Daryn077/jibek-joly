from __future__ import annotations

from fastapi import APIRouter

from .endpoints import experiments, health, maps, operations, routes, trips

api_router = APIRouter()
api_router.include_router(health.router)
api_router.include_router(maps.router)
api_router.include_router(routes.router)
api_router.include_router(trips.router)
api_router.include_router(experiments.router)
api_router.include_router(operations.router)
