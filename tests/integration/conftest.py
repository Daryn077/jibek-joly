from __future__ import annotations

import pytest


@pytest.fixture
def client():
    # Импорт внутри фикстуры: тесты сервиса (test_trip_service.py) работают и без FastAPI.
    from fastapi.testclient import TestClient

    from backend.app.main import create_app

    return TestClient(create_app())
