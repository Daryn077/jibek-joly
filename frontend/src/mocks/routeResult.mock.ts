import type { RouteResult } from "../types/api";

export const routeResultMock: RouteResult = {
  algorithm: "global_optimization",
  status: "ok",
  route_ids: ["C", "A"],
  route: [
    { place_id: "C", place_name: "Аудиоархив", arrival_time: "10:10", visit_start: "10:10", visit_end: "10:25",
      travel_minutes: 10, waiting_minutes: 0, visit_minutes: 15, is_ticket: false },
    { place_id: "A", place_name: "Зал домбры", arrival_time: "10:30", visit_start: "10:30", visit_end: "10:55",
      travel_minutes: 5, waiting_minutes: 0, visit_minutes: 25, is_ticket: false },
  ],
  visited_count: 2, additional_visits_count: 2, total_minutes: 55, travel_minutes: 15, waiting_minutes: 0,
  finish_time: "10:55", deadline: "11:00", remaining_minutes: 5,
  excluded_places: [
    { place_id: "B", place_name: "Мастерская орнамента", reason: "not_matching_interest", message: "Интерес площадки не совпадает с выбранным.", details: {} },
    { place_id: "D", place_name: "Фотогалерея", reason: "not_matching_interest", message: "Интерес площадки не совпадает с выбранным.", details: {} },
  ],
  ticket_status: "none", earliest_ticket_arrival: null, lateness_minutes: 0, full_route_deficit_minutes: null,
  explanation: "Пример интерфейса из раздела 5 API-контракта.",
};
