"""Чтение исходных данных организаторов из data/."""

from __future__ import annotations

from pathlib import Path

from pydantic import ValidationError

from algorithms.data_io import load_map
from algorithms.models import MapData

from ..config import settings
from ..core.exceptions import AppError, NotFoundError

MAP_FILES = {
    "default": "default_map.json",
    "ticket": "ticket_scenario.json",
}


def get_map(name: str, data_dir: Path | None = None) -> MapData:
    filename = MAP_FILES.get(name)
    if filename is None:
        raise NotFoundError(f"Неизвестная карта: {name}")
    path = (data_dir or settings.data_dir) / filename
    if not path.exists():
        raise NotFoundError(f"Файл данных не найден: {path.name}")
    try:
        return load_map(path)
    except ValidationError as exc:
        err = AppError(
            f"Файл {path.name} не соответствует формату MapData",
            code="DATA_FILE_INVALID",
            details={"errors": exc.errors(include_url=False, include_context=False)},
        )
        err.status_code = 500
        raise err from exc
