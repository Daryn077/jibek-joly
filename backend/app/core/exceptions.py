"""Прикладные исключения backend и их HTTP-коды."""

from __future__ import annotations

from typing import Any


class AppError(Exception):
    status_code = 400
    code = "BAD_REQUEST"

    def __init__(self, message: str, *, field: str | None = None, details: dict[str, Any] | None = None):
        super().__init__(message)
        self.message = message
        self.field = field
        self.details = details or {}


class NotFoundError(AppError):
    status_code = 404
    code = "NOT_FOUND"


class ConflictError(AppError):
    """Действие невозможно в текущем состоянии прогулки (повторный визит, нет ожидания решения и т.п.)."""

    status_code = 409
    code = "CONFLICT"


class DomainValidationError(AppError):
    """Бизнес-валидация, которую нельзя выразить схемой (например, фактическое время раньше начала визита)."""

    status_code = 422
    code = "VALIDATION_ERROR"
