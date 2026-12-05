# JIBEK Joly

**Jasandy Intellektpen Bağyttardy Esepteu jäne Kesteleu Joly** —
«Жасанды интеллектпен бағыттарды есептеу және кестелеу жолы».

> Ұлы Жібек жолы — жаңа цифрлық бағыт

Сервис планирования культурных маршрутов с учётом часов работы, переходов, бюджета времени и
обязательного мероприятия по билету. IT FEST ASTANA 2026 — Co-Pilot, студенческая лига,
Culture & TravelTech, кейс «Культурный маршрут с учетом расписания».

> Статус: работают расчёт маршрута (алгоритм C — точный DFS), режим прогулки (старт, «Визит завершён»,
> пересчёт, опоздание на билет и продолжение только после согласия), проверка каждого ответа алгоритма
> в backend, журнал операций, сравнительный эксперимент A/B/C (36 прогонов + эталон).
> Все 8 контрольных сценариев кейса проходят автоматические тесты.
> Интерфейс: планировщик, редактор исходных данных, прогулка, лаборатория контрольных сценариев и страница
> экспериментов — см. [руководство фронтенда](frontend/README.md) и [журнал ИИ фронтенда](frontend/AI_WORKLOG.md).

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

Откройте http://127.0.0.1:5173/planner (backend должен быть запущен). Фронтенд направляет запросы `/api/v1` в FastAPI через прокси Vite.

### Публичная демо-ссылка (один сервис)

Backend отдаёт собранный фронтенд сам: после `npm run build` в `frontend/` достаточно
`python -m uvicorn backend.app.main:app --port 8000` и открыть http://127.0.0.1:8000/planner.
Для деплоя — корневой `Dockerfile` (сборка фронтенда + FastAPI) и `render.yaml` (Render, бесплатный план).

### Docker (необязательно)

```powershell
docker compose up --build
```

## Проверки

```powershell
python -m pytest                 # все тесты
python -m pytest tests/unit      # только алгоритмы/данные (нужны pydantic и pytest)
cd frontend; npm run build       # проверка типов + сборка
python -m experiments.run        # эксперимент: 4 карты, 12 сценариев, 36 прогонов, эталон
cd algorithms; python -m pytest  # 114 тестов движка участника №3 (из папки algorithms)
```

Контрольные сценарии 1–8 записаны как тесты с ожидаемыми значениями из условия кейса
(`tests/unit`, `tests/integration/test_engine_integration.py`) и проходят на настоящем алгоритме.

Алгоритмы: движок участника №3 — `algorithms/algorithms/` (описание: `algorithms/README_ALGORITHMS.md`,
отчёт: `algorithms/ALGORITHM_REPORT.md`). Backend вызывает его через `algorithms/engine_adapter.py`.
Результаты эксперимента: `algorithms/algorithms/results/` (`experiments.csv`, `experiments.json`).

## Документация

* [docs/API_CONTRACT.md](docs/API_CONTRACT.md) — модели, семантика полей, эндпоинты, ошибки, журнал операций
* [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — архитектура и принятые решения
* [docs/REQUIREMENTS.md](docs/REQUIREMENTS.md) — требования ↔ тесты
* [docs/TEAM_ROLES.md](docs/TEAM_ROLES.md), [docs/DEVELOPMENT_PLAN.md](docs/DEVELOPMENT_PLAN.md)
* [docs/SOURCES.md](docs/SOURCES.md) — источники, библиотеки, ИИ

## Git

Ветки: `main` (конкурсная), `develop` (интеграция), `backend`, `frontend`, `algorithms`.
Коммиты — от имени автора, в стиле `feat(algorithms): ...`. Не коммитить `.env`, `node_modules`, `.venv`.

Данные условные (учебный квартал организаторов). Карта и внешние сервисы кейсом не требуются.
