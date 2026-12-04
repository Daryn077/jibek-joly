# JIBEK Joly — Algorithm Engineer / QA (участник №3)

Самостоятельный Python-модуль для Culture & TravelTech, кейс «Культурный маршрут с учётом расписания». Не требует FastAPI, БД, ключей или сети. Реализация рассчитана на небольшие учебные карты (4–7 площадок). Источник базовых данных: задание Co-Pilot Student Final Balanced 2026, стр. 19–22, и распределение команды `message(1).txt`. Название JIBEK Joly принято из контекста команды; в распределении ещё фигурирует QAZWAY.

## Запуск на Windows (PowerShell, из корня общего репозитория)

```powershell
py --version
py -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-algorithms.txt
.\.venv\Scripts\python.exe -m pytest tests/test_algorithms.py -q
.\.venv\Scripts\python.exe -m algorithms.experiments
.\.venv\Scripts\python.exe -m algorithms --case ticket_95
```

Python 3.10+; проверено на Python 3.13.5 / pytest 9.0.2. Если `py` отсутствует, используйте установленный `python`. Если виртуальное окружение уже создано для backend, используйте его интерпретатор. Активация PowerShell не обязательна. Все команды из корня. В рабочем алгоритме используются только стандартные библиотеки Python; pytest — для тестов. CSV через стандартный csv, Pandas не требуется.

## Содержимое

- `algorithms/data/default_map.json`: четыре площадки и 16 направленных переходов из задания. Координаты x/y условные, описания краткие.
- `algorithms/models.py`: валидация и перевод времени в минуты.
- `algorithms/planner.py`: A (ID), B (жадный), C (точный DFS), билет, динамический пересчёт, причины исключения и дефицит.
- `algorithms/reference.py`: независимый перебор через `itertools.permutations`, самостоятельная симуляция расписаний. Не импортирует алгоритмы и модели.
- `algorithms/experiments.py`: 4 учебные авторские карты по 5–7 площадок, 12 сценариев, 36 основных прогонов и дополнительные базовые сравнения.
- `algorithms/results/experiments.json`: результаты для frontend/backend, включая детальные ожидаемые/фактические расписания; `experiments.csv` — плоская таблица 36 строк; `control_schedules.json` — контрольные сценарии; `pytest.log` — фактический прогон.
- `tests/test_algorithms.py`: автоматические тесты, включая 60 фиксированных случайных наборов для сопоставления с независимым эталоном.
- `ALGORITHM_REPORT.md`: результаты эксперимента и объяснение для защиты. `AI_LOG_DRAFT.md`: черновик записи журнала ИИ, которую участник проверяет и вносит лично.

## Контракт для участника №1 (согласовать с текущими Pydantic-схемами)

```python
from algorithms import load_default_map, plan_route, replan_route

request = {
    **load_default_map(),
    "start_time": "10:00",
    "budget_minutes": 95,
    "interests": ["music"],
    "ticket": {"place_id": "B", "start_time": "10:40", "end_time": "11:00"},
}
for edge in request["transitions"]:
    pair = edge["from_id"], edge["to_id"]
    if pair == ("C", "B"):
        edge["minutes"] = 15
    if pair == ("B", "A"):
        edge["minutes"] = 10
result = plan_route(request)   # C по умолчанию
assert result["route"] == ["C", "B", "A"]

state = {
    "current_place_id": "C",
    "actual_time": "10:26",
    "visited_ids": ["C"],
    "deadline": "11:35",
    "ticket_status": "pending",
}
blocked = replan_route(request, state)
assert blocked["result"]["late_minutes"] == 1
# Только после подтверждения гостя:
continued = replan_route(request, state, skip_ticket=True)
assert continued["result"]["end_time"] == "10:56"
```

### Поля

`places`: список объектов `id`, `name`, `tags` (массив), `open_time`, `close_time`, `duration_minutes`, `available` (по умолчанию true); описание, категория и x/y могут присутствовать. `transitions`: список `{from_id,to_id,minutes}`; направленные, отсутствующий переход означает отсутствие прямого пути. `S` — специальная стартовая точка, отдельная запись в places не нужна. `interests` — строка или массив (также поддерживается поле `interest`), `music`, `crafts`, `history`, `all`, русские эквиваленты. `ticket` опционально null. Время HH:MM или целое число минут с полуночи. План в рамках одних суток. Интервалы не могут быть отрицательными; время визита положительное, переход может быть нулевым.

`plan_route(request, algorithm='C', state=None)` возвращает словарь, пригодный для JSON. Основные поля: `route`, `visits` (каждый визит с временем отправления, прибытия, ожидания, начала, конца, временем перехода и посещения), `visit_count`, `deadline`, `end_time`, `total_minutes` (от фактического времени), `elapsed_total_minutes` (от исходного старта), `remaining_minutes`, `wait_minutes`, `transition_minutes`, `visit_minutes`, `excluded_places` (код причины), `visited_ids`, `ticket`, `late_minutes`, `deficit_minutes`, `full_route`.

`full_route` для C: если увеличить бюджет без изменения часов работы, более длинный по количеству объектов оптимальный маршрут и сколько дополнительных минут потребуется. При 90 мин: 5 минут. Если такого маршрута нет — null. Это дефицит для максимального достижимого количества при снятии ограничения бюджета, а не обещание, что все объекты вообще можно посетить. A/B не вызывают C ради этой метрики, чтобы не искажать сравнение эвристик.

`ticket.status`: `scheduled`, `unreachable`, `completed`, `skipped`, `none`; входной `state.ticket_status`: `pending`, `completed`, `skipped`, `none`. `ticket.reachable` null при отсутствии/отказе, true при запланированном/завершённом, false при невозможном. `ticket.requires_skip_confirmation` true при невозможности. В случае недостижимости `route=[]`, билет остаётся pending, `ticket.earliest_arrival`, `ticket.late_minutes`, `ticket.reasons` объясняют проблему. Самое раннее прибытие рассчитывается среди прямого перехода и последовательностей выполнимых дополнительных посещений, не через произвольные транзитные остановки. При отсутствии пути время null. Коды причин можно локализовать на фронте: `ticket_late`, `ticket_exceeds_deadline`, `ticket_place_unavailable`, `ticket_outside_opening_hours`, `no_transition_to_ticket`, `heuristic_could_not_find_ticket_route`, `interest_mismatch`, `already_visited`, `unavailable`, `direct_visit_after_closing`, `direct_visit_exceeds_deadline`, `not_selected_by_algorithm`, `not_selected_or_no_direct_transition`, `ticket_unreachable_confirmation_required`.

`replan_route(request,state,place_updates=None,transition_updates=None,skip_ticket=False,algorithm='C')` возвращает `{result,request,state}`. Обновления площадок: `{ "A": {"available": false, "open_time": "10:45"} }`; переходов: `[{"from_id":"C","to_id":"B","minutes":20}]`. Функции не изменяют входные словари. Исходный дедлайн всегда вычисляется из исходного запроса, поле state.deadline проверяется на совпадение. Backend обязан хранить исходный start_time/budget неизменными, историю визитов с фактическими временами, текущее состояние, разрешать `completed` только после завершения билета и `skipped` только после подтверждения. Доверенные `state` и `request` загружаются на сервере, а не целиком из клиента. Ошибки ValueError следует преобразовывать в HTTP 422; состояние сохранять только после успешной валидации. На ошибке возвращать предыдущий корректный план через сохранённое серверное состояние.

Рекомендуемая интеграция: `POST /api/routes/plan` вызывает `plan_route(body.model_dump(mode="json"))` после приведения названий полей; `POST /api/trips/{id}/replan` вызывает `replan_route` с серверными request/state; `skip-ticket` передаёт `skip_ticket=True`. `GET /api/experiments/results` возвращает JSON из `algorithms/results/experiments.json` (путь определить относительно модуля). Pydantic `time` может сериализоваться с секундами — привести к HH:MM перед вызовом. В этом пакете намеренно нет веб-приложения и собственной базы: они принадлежат участнику №1. Реальные схемы и API команды не были предоставлены; E2E тесты FastAPI нужно выполнить при интеграции.

## Демонстрация для жюри

```powershell
python -m algorithms --case base_60
python -m algorithms --case ticket_90
python -m algorithms --case ticket_95
python -m algorithms --case ticket_late_1
python -m algorithms --case ticket_late_1 --skip-ticket
python -m algorithms --case ticket_95 --transition C B 20
python -m algorithms.experiments
```

Для проверки независимым эталоном передайте обычный JSON запроса, содержащий start_time, budget_minutes, interests, places, transitions, ticket:

```powershell
python -m algorithms.reference request.json
```

## Git

Сначала убедитесь, что открыта рабочая папка общего репозитория; не копируйте архив поверх чужих файлов. Перенесите `algorithms/`, `tests/test_algorithms.py` и документы/requirements из архива в корень. Если структура проекта отличается, согласуйте расположение пакета с участником №1. Пример:

```powershell
git fetch origin
git switch algorithms
# Если ветки нет локально: git switch -c algorithms --track origin/algorithms
# Если ветки нет вообще: git switch -c algorithms origin/develop
python -m pytest tests/test_algorithms.py -q
git status
git add algorithms tests/test_algorithms.py requirements-algorithms.txt README_ALGORITHMS.md ALGORITHM_REPORT.md AI_LOG_DRAFT.md
git commit -m "feat: implement route optimization, ticket replanning and QA experiments"
git push -u origin algorithms
```

Создайте pull request `algorithms → develop`, согласуйте поля API и совместно проверьте реальные эндпоинты. Коммит выполняет сам участник под своим аккаунтом. Не включайте `.venv`, `__pycache__`, `.pytest_cache`, секреты. Раскройте использование ChatGPT и синтетические карты в журнале.
