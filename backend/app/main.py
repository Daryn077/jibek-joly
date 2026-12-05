"""Точка входа: python -m uvicorn backend.app.main:app --reload --port 8000 (из корня репозитория)."""

from __future__ import annotations

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse

from .api.router import api_router
from .config import REPO_ROOT, settings
from .core.exceptions import AppError
from .schemas.errors import ErrorBody, ErrorResponse, FieldError


def _error(status_code: int, body: ErrorBody) -> JSONResponse:
    return JSONResponse(status_code=status_code, content=ErrorResponse(error=body).model_dump())


def _field_path(loc: tuple) -> str:
    parts = [str(p) for p in loc if p not in ("body", "query", "path")]
    return ".".join(parts) or "body"


def create_app() -> FastAPI:
    app = FastAPI(
        title=settings.app_name,
        version=settings.version,
        description="JIBEK Joly — планирование культурных маршрутов с учётом расписания.",
        docs_url="/docs",
        openapi_url=f"{settings.api_prefix}/openapi.json",
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=False,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.exception_handler(RequestValidationError)
    async def _validation_handler(_: Request, exc: RequestValidationError) -> JSONResponse:
        fields = [
            FieldError(field=_field_path(tuple(e.get("loc", ()))), message=str(e.get("msg", "")))
            for e in exc.errors()
        ]
        return _error(422, ErrorBody(code="VALIDATION_ERROR", message="Некорректные входные данные", fields=fields))

    @app.exception_handler(AppError)
    async def _app_error_handler(_: Request, exc: AppError) -> JSONResponse:
        fields = [FieldError(field=f, message=m) for f, m in exc.fields]
        return _error(exc.status_code, ErrorBody(code=exc.code, message=exc.message, fields=fields, details=exc.details))

    @app.exception_handler(NotImplementedError)
    async def _not_implemented_handler(_: Request, exc: NotImplementedError) -> JSONResponse:
        return _error(501, ErrorBody(code="NOT_IMPLEMENTED", message=str(exc) or "Ещё не реализовано"))

    app.include_router(api_router, prefix=settings.api_prefix)
    _mount_frontend(app)
    return app


def _mount_frontend(app: FastAPI) -> None:
    """Если фронтенд собран (frontend/dist), backend отдаёт его сам: один сервис, одна ссылка.

    /api/... — только API (неизвестный путь -> JSON 404). Остальные пути — файл из dist,
    а для маршрутов приложения (/planner, /trip/...) — index.html (SPA).
    В разработке dist нет, и фронтенд работает через Vite (npm run dev).
    """
    dist = (REPO_ROOT / "frontend" / "dist").resolve()
    index = dist / "index.html"
    if not index.is_file():
        return

    @app.get("/{full_path:path}", include_in_schema=False)
    async def _frontend(full_path: str):
        if full_path == "api" or full_path.startswith("api/"):
            return _error(404, ErrorBody(code="NOT_FOUND", message=f"Неизвестный адрес API: /{full_path}"))
        candidate = (dist / full_path).resolve()
        if full_path and candidate.is_file() and candidate.is_relative_to(dist):
            return FileResponse(candidate)
        return FileResponse(index)


app = create_app()
