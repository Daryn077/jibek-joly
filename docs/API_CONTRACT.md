# API-контракт JIBEK Joly (v0.1.0)

Источник истины для моделей — `algorithms/models.py`. TypeScript-зеркало — `frontend/src/types/api.ts`.
Swagger: http://127.0.0.1:8000/docs (OpenAPI: `/api/v1/openapi.json`).
Изменения контракта согласуются всеми тремя участниками и вносятся одновременно в три места:
`models.py`, этот файл, `api.ts`.

## 1. Функциональный интерфейс алгоритмов (пакет `algorithms`)

| Функция | Вход | Выход | Модуль |
|---|---|---|---|
| `plan_route(request)` | `RouteRequest` | `RouteResult` (весь маршрут) | `optimizer.py` (алгоритм C) |
| `replan_route(request, trip_state)` | `RouteRequest`, `TripState` | `RouteResult` (только продолжение) | `replanner.py` |
| `plan_baseline_a(request)` | `RouteRequest` | `RouteResult` (`algorithm="id_order"`) | `baseline_a.py` |
| `plan_baseline_b(request)` | `RouteRequest` | `RouteResult` (`algorithm="earliest_finish"`) | `baseline_b.py` |
| `calculate_reference(request)` | `RouteRequest` | `ReferenceResult` | `reference.py` |

Правила: функции чистые (без I/O и HTTP), не изменяют входные объекты (модели frozen),
не зависят от `backend`. Пока функция не реализована — `NotImplementedError` (backend отдаёт HTTP 501).

## 2. Время

Внутри движка — целые минуты от начала суток (`time_utils.parse_hhmm / format_hhmm`).
В JSON — строка `HH:MM` (00:00–23:59; дедлайн может быть `24:00`).

## 3. Модели

### Place
| Поле | Тип | Правила |
|---|---|---|
| id | string | `^[A-Za-z0-9_-]{1,32}$`, уникален, не равен `start_place_id` |
| name | string | 1–120 символов |
| description | string | |
| tags | string[] | коды интересов: `music`, `crafts`, `history`, … |
| opening_time / closing_time | HH:MM | opening < closing |
| visit_duration | int | 1..1440 минут |
| available | bool | |
| x, y | number | только для схемы карты, НЕ для расчёта переходов |

### Transition (направленный)
`from_id` (S или площадка) → `to_id` (площадка), `duration_minutes` 0..1440.
A→B и B→A — разные записи. Матрица обязана содержать все пары
`{S}∪places × places` (без петель); дубли запрещены. Переходы в S не нужны (возврат не требуется).

### Ticket
`place_id` (существующая площадка), `start_time < end_time`.
Сеанс заменяет обычное посещение площадки; длительность = end − start; прибытие ≤ start; ожидание учитывается.

### RouteRequest
`start_time`, `budget_minutes` (1..1440, start+budget ≤ 24:00), `interest`, `start_place_id` (по умолчанию `"S"`),
`places` (≥1), `transitions`, `ticket` (или `null`). Лишние поля запрещены.

### RouteStop
`place_id, place_name, arrival_time, visit_start, visit_end, travel_minutes` (переход от предыдущей точки),
`waiting_minutes, visit_minutes, is_ticket`.

### RouteResult — семантика полей

| Поле | plan_route (полный маршрут) | replan_route (продолжение) |
|---|---|---|
| status | `ok` / `no_feasible_route` / `ticket_unreachable` | то же |
| algorithm | `global_optimization`, `id_order`, `earliest_finish` | то же |
| route, route_ids | все визиты от S | ТОЛЬКО новые визиты от текущей позиции; история — в `TripState.completed_visits` |
| visited_count | число остановок в `route` (включая сеанс) | число новых остановок |
| additional_visits_count | остановки по интересу, без сеанса | то же для продолжения |
| total_minutes | `finish_time − start_time` | `finish_time − исходный start_time` (вся прогулка) |
| travel_minutes / waiting_minutes | сумма по `route` | сумма по продолжению |
| finish_time | конец последнего визита; если route пуст — `start_time` | конец последнего нового визита; если пуст — `current_time` |
| deadline | `start_time + budget_minutes` | исходный дедлайн, не сдвигается |
| remaining_minutes | `deadline − finish_time` | то же |
| excluded_places | каждая площадка не из `route` с одной причиной | плюс `already_visited` для истории |
| ticket_status | `none` / `planned` / `unreachable` | плюс `attended`, `skipped` |
| earliest_ticket_arrival | самое раннее возможное прибытие на сеанс, если он недостижим; иначе `null` | |
| lateness_minutes | `earliest_ticket_arrival − ticket.start_time`, иначе 0 | |
| full_route_deficit_minutes | минимальное превышение дедлайна среди маршрутов, которые выполнимы по часам работы и билету и содержат больше доп. визитов, чем выбранный; `null`, если таких нет (сценарий 7: 5) | то же |
| explanation | человекочитаемое резюме из фактических чисел | |

`status = no_feasible_route` ⇒ `route = []` и объяснение. Предыдущий маршрут никогда не подставляется.
`status = ticket_unreachable` ⇒ `route = []` до явного согласия (`skip-ticket`).

### ExcludedPlace
`place_id, place_name, reason, message, details{}`. Коды `reason`:

| Код | Когда |
|---|---|
| `not_matching_interest` | тег не совпадает с интересом и площадка не билетная |
| `unavailable` | `available = false` |
| `closes_before_visit_end` | даже при самом раннем прибытии визит не завершается до закрытия |
| `budget_exceeded` | по часам выполнимо, но конец позже дедлайна (`details.possible_end`, `details.deadline`) |
| `already_visited` | площадка в истории прогулки |
| `conflicts_with_ticket` | выполнима отдельно, но не совместима с обязательным сеансом |
| `worsens_optimal_route` | выполнима отдельно, но включение ухудшает оптимум |

### TripState
`id, initial_request, current_place_id, current_time, deadline, visited_place_ids, completed_visits[], current_route (RouteResult), ticket_status, trip_status (active | awaiting_ticket_decision | finished), ticket_skip_confirmed`.

`CompletedVisit`: `place_id, place_name, arrival_time, visit_start, actual_end_time, is_ticket`.

### MapData (формат `data/*.json`)
`map_id, title, description, is_official, start_point{id,name,x,y}, interests[{id,label}], defaults{start_time,budget_minutes,interest}, places, transitions, ticket`.

## 4. Формат ошибок (все эндпоинты)

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Некорректные входные данные",
    "fields": [{ "field": "start_time", "message": "String should match pattern ..." }],
    "details": {}
  }
}
```

| HTTP | code | Когда |
|---|---|---|
| 422 | VALIDATION_ERROR | неверный формат/значение; `fields[].field` указывает конкретное поле (`places.1.opening_time`) |
| 404 | TRIP_NOT_FOUND, EXPERIMENT_RESULTS_NOT_FOUND | нет прогулки / нет посчитанных результатов |
| 409 | ALREADY_VISITED, UNEXPECTED_PLACE, TRIP_FINISHED, TICKET_DECISION_REQUIRED, NO_TICKET_DECISION_PENDING, TICKET_ALREADY_ATTENDED | действие невозможно в текущем состоянии прогулки (см. раздел 6) |
| 500 | DATA_FILE_INVALID | файл в `data/` не соответствует формату |
| 500 | ENGINE_RESULT_INVALID | алгоритм вернул маршрут, нарушающий правила кейса; список нарушений — в `details.violations` (см. раздел 6.1). Маршрут пользователю не показывается, состояние прогулки не меняется |
| 501 | NOT_IMPLEMENTED | компонент ещё не реализован |

## 5. Эндпоинты (префикс `/api/v1`)

| Метод | URL | Request | Response | Ошибки | Статус реализации |
|---|---|---|---|---|---|
| GET | /health | — | `HealthResponse` | — | ✅ |
| GET | /maps/default | — | `MapData` | 404, 500 | ✅ |
| GET | /maps/ticket | — | `MapData` | 404, 500 | ✅ |
| POST | /routes/plan | `RouteRequest` | `RouteResult` 200 | 422, 500, 501 | валидация ✅, расчёт — 501 |
| POST | /trips | `{ "request": RouteRequest }` | `TripState` 201 | 422, 500, 501 | backend ✅, ждёт `plan_route` (501) |
| GET | /trips/{id} | — | `TripState` | 404 | ✅ |
| POST | /trips/{id}/complete-visit | `{ "place_id", "actual_end_time" }` | `TripState` | 404, 409, 422, 500, 501 | backend ✅, ждёт `replan_route` |
| POST | /trips/{id}/replan | `{ "places"?, "transitions"?, "ticket"? }` | `TripState` | 404, 409, 422, 500, 501 | backend ✅, ждёт `replan_route` |
| POST | /trips/{id}/skip-ticket | `{ "confirm": true }` | `TripState` | 404, 409, 422, 500, 501 | backend ✅, ждёт `replan_route` |
| GET | /experiments/results | — | `{ source_file, runs[], summary{} }` | 404 | ✅ (404, пока нет results.json) |
| GET | /operations?stream=&limit= | — | `{ operations: OperationEntry[] }` | 422 | ✅ (см. раздел 6.2) |

### Примеры

`GET /api/v1/health` →
```json
{ "status": "ok", "service": "JIBEK Joly API", "version": "0.1.0", "algorithms_version": "0.1.0", "data_dir_exists": true }
```

`POST /api/v1/routes/plan` (сценарий 1; `places`/`transitions` — из `GET /maps/default`):
```json
{
  "start_time": "10:00", "budget_minutes": 60, "interest": "music", "start_place_id": "S",
  "places": [ { "id": "A", "name": "Зал домбры", "description": "", "tags": ["music"],
                "opening_time": "10:30", "closing_time": "12:00", "visit_duration": 25,
                "available": true, "x": 320, "y": 80 } ],
  "transitions": [ { "from_id": "S", "to_id": "A", "duration_minutes": 10 } ],
  "ticket": null
}
```
Ожидаемый ответ (значения из условия кейса; `excluded_places` вычисляет алгоритм):
```json
{
  "status": "ok", "algorithm": "global_optimization",
  "route": [
    { "place_id": "C", "place_name": "Аудиоархив", "arrival_time": "10:10", "visit_start": "10:10", "visit_end": "10:25",
      "travel_minutes": 10, "waiting_minutes": 0, "visit_minutes": 15, "is_ticket": false },
    { "place_id": "A", "place_name": "Зал домбры", "arrival_time": "10:30", "visit_start": "10:30", "visit_end": "10:55",
      "travel_minutes": 5, "waiting_minutes": 0, "visit_minutes": 25, "is_ticket": false }
  ],
  "route_ids": ["C", "A"], "visited_count": 2, "additional_visits_count": 2,
  "total_minutes": 55, "travel_minutes": 15, "waiting_minutes": 0, "remaining_minutes": 5,
  "finish_time": "10:55", "deadline": "11:00", "excluded_places": [ "..." ],
  "ticket_status": "none", "earliest_ticket_arrival": null, "lateness_minutes": 0,
  "full_route_deficit_minutes": null, "explanation": "..."
}
```

`POST /api/v1/trips/{id}/complete-visit` (сценарий 8):
```json
{ "place_id": "C", "actual_end_time": "10:26" }
```
→ `TripState` с `trip_status: "awaiting_ticket_decision"`, `current_route.status: "ticket_unreachable"`,
`earliest_ticket_arrival: "10:41"`, `lateness_minutes: 1`, `visited_place_ids: ["C"]`.
Затем `POST /skip-ticket {"confirm": true}` → `current_route.route_ids: ["A"]`, `remaining_minutes: 39`, `ticket_status: "skipped"`.

## 6. Правила прогулки (backend)

| Действие | Условие | Ошибка |
|---|---|---|
| старт | `RouteRequest` валиден | 422 |
| старт | дедлайн = `start_time + budget_minutes`, фиксируется навсегда | — |
| complete-visit | прогулка ждёт решения по билету | 409 `TICKET_DECISION_REQUIRED` |
| complete-visit | прогулка завершена (нет запланированных визитов) | 409 `TRIP_FINISHED` |
| complete-visit | площадка уже в истории | 409 `ALREADY_VISITED` |
| complete-visit | `place_id` ≠ следующей остановке плана | 409 `UNEXPECTED_PLACE`, `details.expected_place_id` |
| complete-visit | `actual_end_time` < планового `visit_end` (визит не пройден полностью) | 422, поле `actual_end_time` |
| replan | ни одного изменения | 422 |
| replan | изменения делают запрос невалидным | 422 с путями полей |
| replan | менять билет после посещения сеанса | 409 `TICKET_ALREADY_ATTENDED` |
| skip-ticket | `confirm` ≠ true | 422, поле `confirm` |
| skip-ticket | прогулка не ждёт решения по билету | 409 `NO_TICKET_DECISION_PENDING` |

* В истории (`CompletedVisit`) фактическим является только `actual_end_time`; `arrival_time` и `visit_start` берутся из плана.
* `trip_status` выводится из ответа движка: `ticket_unreachable` → `awaiting_ticket_decision`; пустой `route` → `finished`; иначе `active`.
* `ticket_status = attended`, если сеанс есть в истории, независимо от ответа движка.
* `replan` меняет только `places`, `transitions`, `ticket`; `start_time`, `budget_minutes`, `interest` фиксированы. Явный `"ticket": null` убирает билет. Изменение билета сбрасывает `ticket_skip_confirmed`.
* Текущие условия хранятся в backend рядом с `TripState`; `initial_request` всегда остаётся исходным.
* Любая операция атомарна: при ошибке движка (в т.ч. 501) или валидации состояние не меняется.

### 6.1. Проверка ответа алгоритма

Перед отдачей пользователю backend пересчитывает каждый `RouteResult` (`backend/app/core/route_guard.py`)
и сверяет с ответом алгоритма:

* каждую остановку: переход по направленной матрице, `arrival_time`, `waiting_minutes`, `visit_start`,
  `visit_end`, `visit_minutes` — по формулам раздела 2 и таблицы «Семантика RouteResult»;
* обычный визит: площадка доступна, соответствует интересу, `visit_end ≤ closing_time`;
* сеанс билета: прибытие ≤ `ticket.start_time`, визит = `ticket.start_time–ticket.end_time`, не больше одного раза;
  обязательный сеанс не может пропасть при `status = ok`; после посещения или отказа — не включается;
* любой визит: `visit_end ≤ deadline`, площадка не повторяется и не посещалась ранее;
* итоги: `deadline`, `route_ids`, `visited_count`, `additional_visits_count`, `travel_minutes`,
  `waiting_minutes`, `finish_time`, `remaining_minutes`, `total_minutes`;
* `status = no_feasible_route | ticket_unreachable` ⇒ `route = []`; площадка не может быть одновременно
  в `route` и `excluded_places`.

Оптимальность не проверяется — это задача эталона `algorithms/reference.py`.

Пример ответа:
```json
{
  "error": {
    "code": "ENGINE_RESULT_INVALID",
    "message": "Алгоритм вернул маршрут, нарушающий правила кейса. Маршрут не показан пользователю.",
    "fields": [],
    "details": { "algorithm": "global_optimization", "violations": ["remaining_minutes 10 != 5"] }
  }
}
```

### 6.2. Журнал операций

Требование защиты (официальный кейс): «покажите, какие остановки пересчитались и почему» и
«объясните изменение результата по данным на экране или в журнале операций».

Каждый **успешный** расчёт (`POST /routes/plan`, все действия прогулки) пишется в журнал.
Неудачные операции (422, 409, 500, 501) не пишутся.

`GET /api/v1/operations?stream=planner&limit=50` — `stream`: `planner` (расчёты планировщика)
или id прогулки; без `stream` — все. `limit` 1..500. Порядок — от старых к новым.

`OperationEntry`:

| Поле | Смысл |
|---|---|
| id, timestamp | порядковый номер, время UTC (ISO 8601) |
| operation | `plan`, `start_trip`, `complete_visit`, `replan`, `skip_ticket` |
| stream, trip_id | поток и id прогулки |
| notes | действие пользователя: «C: визит завершён в 10:29 (по плану 10:25, задержка 4 мин)» |
| input_changes | изменения входа относительно прошлой операции того же потока: «A.closing_time: 12:00 → 10:50», «переход C→B: 5 → 15 мин» |
| result | `status, route_ids, stops ["C 10:10–10:25"], finish_time, remaining_minutes, ticket_status, lateness_minutes` |
| route_changes | что пересчиталось и почему: «A убрана из маршрута: <message> [budget_exceeded]», «A: прибытие 10:30 → 10:34, визит 10:30–10:55 → 10:34–10:59», «окончание 10:55 → 10:59, запас 5 → 1 мин» |
| explanation | `RouteResult.explanation` |

Пример:
```json
{
  "operations": [
    {
      "id": 2, "timestamp": "2026-12-04T13:05:10+00:00", "operation": "plan", "stream": "planner", "trip_id": null,
      "notes": [],
      "input_changes": ["budget_minutes: 60 → 40"],
      "result": { "status": "ok", "route_ids": ["C"], "stops": ["C 10:10–10:25"], "finish_time": "10:25",
                  "remaining_minutes": 15, "ticket_status": "none", "lateness_minutes": 0 },
      "route_changes": ["порядок: C → A ⇒ C", "A убрана из маршрута: ... [budget_exceeded]",
                        "окончание 10:55 → 10:25, запас 5 → 15 мин"],
      "explanation": "..."
    }
  ]
}
```

Журнал хранится в памяти (последние 500 записей) и теряется при перезапуске. Для планировщика
сравнение идёт с предыдущим расчётом на сервере — рассчитано на демонстрацию одним пользователем.

## 7. Хранение состояния

Прогулки — в памяти процесса (`InMemoryTripRepository`).
Обновление страницы: состояние сохраняется (frontend хранит `trip_id`, например в `localStorage`).
Перезапуск сервера: состояние ТЕРЯЕТСЯ. При необходимости — JSON/SQLite за тем же интерфейсом.
