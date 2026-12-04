# Распределение обязанностей

| Участник | Роль | Каталоги | Ветка |
|---|---|---|---|
| №1 | Team Lead / Backend | `backend/`, `tests/integration/`, `docker-compose.yml`, `README.md`, `docs/` (архитектура, контракт) | `backend` |
| №2 | Frontend / UI/UX | `frontend/`, презентация, демо | `frontend` |
| №3 | Algorithm Engineer / QA | `algorithms/`, `data/`, `experiments/`, `tests/unit/` | `algorithms` |

Общие контракты (`algorithms/models.py`, `docs/API_CONTRACT.md`, `frontend/src/types/api.ts`) меняются только
по согласованию всех трёх. Участник №1 не пишет алгоритмы A/B/C, а интегрирует модуль участника №3.
Frontend не дублирует оптимизатор.

Полные списки задач — `PROJECT_CONTEXT.md`, раздел 8. Ближайшие задачи — `DEVELOPMENT_PLAN.md`.
