"""Настройки backend. Переопределяются переменными окружения (см. .env.example)."""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]


def _split(value: str) -> list[str]:
    return [item.strip() for item in value.split(",") if item.strip()]


@dataclass(frozen=True)
class Settings:
    app_name: str = "JIBEK Joly API"
    version: str = "0.1.0"
    api_prefix: str = "/api/v1"
    data_dir: Path = field(default_factory=lambda: Path(os.getenv("JIBEK_DATA_DIR", REPO_ROOT / "data")))
    results_dir: Path = field(
        default_factory=lambda: Path(os.getenv("JIBEK_RESULTS_DIR", REPO_ROOT / "algorithms" / "algorithms" / "results"))
    )
    cors_origins: list[str] = field(
        default_factory=lambda: _split(
            os.getenv("JIBEK_CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173")
        )
    )


settings = Settings()
