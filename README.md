# JIBEK Joly

**Jasandy Intellektpen Bağyttardy Esepteu jäne Kesteleu Joly** —
«Жасанды интеллектпен бағыттарды есептеу және кестелеу жолы».

> Ұлы Жібек жолы — жаңа цифрлық бағыт

Сервис планирования культурных маршрутов с учётом часов работы, переходов, бюджета времени и
обязательного мероприятия по билету. IT FEST ASTANA 2026 — Co-Pilot, студенческая лига,
Culture & TravelTech, кейс «Культурный маршрут с учетом расписания».

> Фронтенд включает условную SVG-карту культурного квартала и автономный демонстрационный режим. См. [руководство фронтенда](frontend/README.md) и [журнал ИИ](frontend/AI_WORKLOG.md).
> Алгоритмы A/B/C, режим прогулки и эксперимент — заготовки (HTTP 501 / `NotImplementedError`).

## Структура

```
algorithms/   движок маршрутов (участник №3) — без FastAPI/HTTP
backend/      FastAPI (участник №1)
frontend/     React + TypeScript + Vite + Tailwind (участник №2)
data/         исходные данные организаторов (JSON)
experiments/  сравнительный эксперимент A/B/C (участник №3)
tests/        unit (алгоритмы, данные) и integration (API)
docs/         контекст, требования, архитектура, API-контракт, планы
```

## Требования

* Python **3.12+** (проверено на 3.13.1), Node.js **18+**, npm, Git.

## Запуск на Windows (PowerShell, из корня репозитория)

### Backend

```powershell
python -m venv .venv          # любой Python 3.12+ (проверено на 3.13)
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements-dev.txt
python -m uvicorn backend.app.main:app --reload --port 8000
```

Если PowerShell запрещает активацию: `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`
(или используйте CMD: `.venv\Scripts\activate.bat`).

* Health check: http://127.0.0.1:8000/api/v1/health
* Swagger: http://127.0.0.1:8000/docs

### Frontend (второй терминал)

```powershell
cd frontend
npm ci
npm run dev
```

Откройте http://127.0.0.1:5173. Демо API включён по умолчанию и запускается без FastAPI. Для подключения FastAPI используйте `VITE_API_MODE=real` в `frontend/.env.local`.

### Docker (необязательно)

```powershell
docker compose up --build
```

## Проверки

```powershell
python -m pytest                 # все тесты
python -m pytest tests/unit      # только алгоритмы/данные (нужны pydantic и pytest)
cd frontend; npm run build       # проверка типов + сборка
python -m experiments.run        # эксперимент (пока сообщает «не реализовано», код 2)
```

Контрольные сценарии 1–8 уже записаны как тесты с ожидаемыми значениями из условия кейса и помечены
`xfail(strict=True)`. Когда алгоритм заработает, pytest сообщит `XPASS(strict)` — тогда маркер нужно снять.

## Документация

* [docs/API_CONTRACT.md](docs/API_CONTRACT.md) — модели, семантика полей, эндпоинты, ошибки
* [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — архитектура и принятые решения
* [docs/REQUIREMENTS.md](docs/REQUIREMENTS.md) — требования ↔ тесты
* [docs/TEAM_ROLES.md](docs/TEAM_ROLES.md), [docs/DEVELOPMENT_PLAN.md](docs/DEVELOPMENT_PLAN.md)
* [docs/SOURCES.md](docs/SOURCES.md) — источники, библиотеки, ИИ

## Git

Ветки: `main` (конкурсная), `develop` (интеграция), `backend`, `frontend`, `algorithms`.
Коммиты — от имени автора, в стиле `feat(algorithms): ...`. Не коммитить `.env`, `node_modules`, `.venv`.

Данные условные, карта схематическая и не отражает реальную географию.
