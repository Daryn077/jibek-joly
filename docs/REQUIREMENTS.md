# Обязательные требования и их трассировка

Статусы: ⬜ не начато · 🟨 каркас/контракт · ✅ реализовано и проверено тестом.
Полный текст требований — `PROJECT_CONTEXT.md`. Официальные документы имеют приоритет.

## Контрольные сценарии

| № | Сценарий | Ожидание (из условия) | Тест | Статус |
|---|---|---|---|---|
| 1 | 10:00, музыка, 60 мин | S→C→A, C 10:10–10:25, A 10:30–10:55, 55 мин, запас 5 | `test_optimizer::test_scenario_1_basic_route` | 🟨 |
| 2 | бюджет 40 | только C, конец 10:25, запас 15, A — бюджет | `test_optimizer::test_scenario_2_reduced_budget` | 🟨 |
| 3 | старт 10:35 | только A 10:45–11:10, C — закрытие | `test_optimizer::test_scenario_3_late_start` | 🟨 |
| 4 | выход из C в 10:29 | A 10:34–10:59, запас 1 | `test_replanning::test_scenario_4_delay_still_fits` | 🟨 |
| 5 | выход из C в 10:31 | A кончилась бы в 11:01, новых визитов нет, C в истории | `test_replanning::test_scenario_5_delay_breaks_budget` | 🟨 |
| 6 | билет B 10:40–11:00, 95 мин | S→C→B→A, 95 мин, запас 0 | `test_tickets::test_scenario_6_ticket_budget_95` | 🟨 |
| 7 | то же, 90 мин | S→C→B, конец 11:00, не хватает 5 мин | `test_tickets::test_scenario_7_ticket_budget_90` | 🟨 |
| 8 | выход из C в 10:26 | прибытие в B 10:41, опоздание 1; после согласия C→A 10:31–10:56, запас 39 | `test_replanning::test_scenario_8_*` | 🟨 |

## Дополнительные проверки

| Проверка | Тест | Статус |
|---|---|---|
| Завершение ровно при закрытии | `test_visit_may_end_exactly_at_closing`, `test_end_exactly_at_closing_is_allowed` | 🟨 |
| Прибытие на сеанс ровно в начало | `test_arrival_exactly_at_ticket_start` | 🟨 |
| Ожидание открытия | `test_waiting_for_opening`, `test_visit_formula_with_waiting` | 🟨 |
| Площадка недоступна | `test_unavailable_place` | 🟨 |
| Нет объектов по интересу | `test_no_places_for_interest` | 🟨 |
| Нет выполнимых маршрутов | `test_no_feasible_route` | 🟨 |
| Невалидный ввод (время, бюджет, ID, дубли, часы, длительность, переходы, билет, матрица) | `test_data_and_models.py`, `integration/test_routes_api.py` | ✅ (модели) / 🟨 (API — не запускались здесь) |
| Изменение расписания / одного направленного перехода | `test_directed_transition_change_affects_result` | 🟨 |
| Повторное посещение запрещено | `test_completed_place_never_revisited`, `test_ticket_place_not_visited_twice` | 🟨 |
| Сохранение истории после пересчёта | `test_scenario_5_delay_breaks_budget` | 🟨 |
| Детерминированный выбор по ID при равенстве | TODO участник №3 | ⬜ |
| Входные объекты не изменяются | `test_input_request_is_not_mutated`, `test_request_is_immutable` | 🟨 / ✅ |
| Данные организаторов совпадают с таблицей кейса | `test_default_map_matches_official_table`, `test_ticket_scenario_data` | ✅ |

## Функциональные блоки

| Блок | Ответственный | Статус |
|---|---|---|
| 5.1 Настройка маршрута (UI) | №2 | ⬜ |
| 5.2 Оптимизация (алгоритм C) | №3 | 🟨 |
| 5.3 Объяснение и причины исключения | №3 (расчёт), №2 (показ) | 🟨 |
| 5.4 Режим прогулки | №1 (API/состояние ✅, `test_trip_service.py`), №3 (replan), №2 (UI) | 🟨 |
| 5.5 Обязательное мероприятие | №3 | 🟨 |
| 5.6 Направленные переходы | №3 | 🟨 (данные и валидация ✅) |
| 5.7 Опоздание на билет | №3 (расчёт), №1 (ожидание согласия ✅) | 🟨 |
| 5.8 Обработка ошибок | №1, №2 | 🟨 (схемы ✅) |
| 7 Сравнительный эксперимент | №3 | 🟨 |
