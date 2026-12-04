# Отчёт о сравнительном эксперименте

> Заполняется только по реальным результатам `python -m experiments.run` (`experiments/results/`).
> Числа ниже не вписывать вручную и не подгонять.

## Постановка
* 4 карты (`data/test_maps/`), по 3 варианта: base, transition_+5, ticket_-5 → 12 сценариев.
* Алгоритмы: A (ID Order), B (Earliest Finish), C (Global Optimization) → 36 прогонов + эталон.

## Поля строки результата
`scenario_id, algorithm, input_conditions, expected_result, actual_result, ticket_reachable, route,
additional_visits_count, total_visits_count, travel_minutes, waiting_minutes, finish_time,
remaining_minutes, lateness_minutes, matches_reference, runtime_ms`

## Сводка (TODO после запуска)
| Алгоритм | Верная достижимость билета (из 12) | Оптимальных расписаний среди выполнимых | Нарушений ограничений |
|---|---|---|---|
| A | | | |
| B | | | |
| C | | | |

## Пример проигрыша жадного выбора (TODO)
## Базовый эксперимент с алфавитным обходом (TODO)
## Ограничения решения (TODO)
## Как воспроизвести
```
python -m experiments.run
```
