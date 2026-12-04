"""Загрузка JSON-карт из data/. Без HTTP и без зависимостей от backend."""

from __future__ import annotations

import json
from pathlib import Path

from .models import MapData

REPO_ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = REPO_ROOT / "data"
DEFAULT_MAP_PATH = DATA_DIR / "default_map.json"
TICKET_MAP_PATH = DATA_DIR / "ticket_scenario.json"


def load_map(path: str | Path) -> MapData:
    """Прочитать и провалидировать файл карты (UTF-8)."""
    with open(path, encoding="utf-8") as fh:
        return MapData.model_validate(json.load(fh))
