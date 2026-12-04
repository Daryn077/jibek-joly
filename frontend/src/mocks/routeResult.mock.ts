import type { RouteResult } from "../types/api";

/**
 * MOCK для вёрстки до готовности backend. НЕ результат алгоритма.
 * Значения вручную перенесены из контрольного сценария №1 условия кейса
 * (старт 10:00, музыка, бюджет 60 мин: S → C → A).
 * Поля excluded_places здесь условные — в реальном ответе их вычисляет алгоритм.
 */
export const mockScenario1Result: RouteResult = {
  status: "ok",
  algorithm: "mock",
  route: [
    {
      place_id: "C",
      place_name: "Аудиоархив",
      arrival_time: "10:10",
      visit_start: "10:10",
      visit_end: "10:25",
      travel_minutes: 10,
      waiting_minutes: 0,
      visit_minutes: 15,
      is_ticket: false,
    },
    {
      place_id: "A",
      place_name: "Зал домбры",
      arrival_time: "10:30",
      visit_start: "10:30",
      visit_end: "10:55",
      travel_minutes: 5,
      waiting_minutes: 0,
      visit_minutes: 25,
      is_ticket: false,
    },
  ],
  route_ids: ["C", "A"],
  visited_count: 2,
  additional_visits_count: 2,
  total_minutes: 55,
  travel_minutes: 15,
  waiting_minutes: 0,
  remaining_minutes: 5,
  finish_time: "10:55",
  deadline: "11:00",
  excluded_places: [
    {
      place_id: "B",
      place_name: "Мастерская орнамента",
      reason: "not_matching_interest",
      message: "MOCK: интерес площадки — ремёсла",
      details: {},
    },
    {
      place_id: "D",
      place_name: "Фотогалерея",
      reason: "not_matching_interest",
      message: "MOCK: интерес площадки — история",
      details: {},
    },
  ],
  ticket_status: "none",
  earliest_ticket_arrival: null,
  lateness_minutes: 0,
  full_route_deficit_minutes: null,
  explanation: "MOCK-данные для разработки интерфейса.",
};
