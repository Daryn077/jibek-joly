import type { ExcludedPlace, Place, RouteRequest, RouteResult, RouteStop, TripState } from "../src/types/api";

const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
const clock = (value: number) => [Math.floor(value / 60), value % 60].map(n => String(n).padStart(2, "0")).join(":");

export function plan(req: RouteRequest, trip?: TripState): RouteResult {
  const origin = minutes(req.start_time);
  const now = trip ? minutes(trip.current_time) : origin;
  const deadline = origin + req.budget_minutes;
  const from = trip?.current_place_id ?? req.start_place_id;
  const visited = new Set(trip?.visited_place_ids);
  const ticket = trip?.ticket_skip_confirmed || visited.has(req.ticket?.place_id ?? "") ? null : req.ticket;
  const travel = new Map(req.transitions.map(edge => [edge.from_id + ":" + edge.to_id, edge.duration_minutes]));
  const candidates = req.places.filter(p => p.available && !visited.has(p.id) && (p.id === ticket?.place_id || p.tags.includes(req.interest)));

  function visit(place: Place, id: string, time: number): RouteStop | null {
    const walk = travel.get(id + ":" + place.id);
    if (walk === undefined) return null;
    const arrival = time + walk;
    const session = ticket?.place_id === place.id ? ticket : null;
    const start = session ? minutes(session.start_time) : Math.max(arrival, minutes(place.opening_time));
    const end = session ? minutes(session.end_time) : start + place.visit_duration;
    if (arrival > start || start < minutes(place.opening_time) || end > minutes(place.closing_time)) return null;
    return { place_id: place.id, place_name: place.name, arrival_time: clock(arrival), visit_start: clock(start),
      visit_end: clock(end), travel_minutes: walk, waiting_minutes: start - arrival,
      visit_minutes: end - start, is_ticket: Boolean(session) };
  }

  interface Choice { stops: RouteStop[]; finish: number; ids: string }
  const bestByCount = new Map<number, Choice>();
  const earliestWithPlace = new Map<string, number>();
  const seen = new Set<string>();
  let earliest = Infinity;
  const ticketPlace = candidates.find(p => p.id === ticket?.place_id);
  function search(id: string, time: number, stops: RouteStop[], remaining: Place[], attended: boolean) {
    const key = JSON.stringify([id, time, remaining.map(p => p.id), attended]);
    if (seen.has(key)) return;
    seen.add(key);
    if (ticketPlace && !attended) {
      const walk = travel.get(id + ":" + ticketPlace.id);
      if (walk !== undefined) earliest = Math.min(earliest, time + walk);
    }
    if (!ticket || attended) {
      for (const stop of stops) {
        earliestWithPlace.set(stop.place_id, Math.min(time, earliestWithPlace.get(stop.place_id) ?? Infinity));
      }
      const ids = stops.map(s => s.place_id).join(",");
      const previous = bestByCount.get(stops.length);
      if (!previous || time < previous.finish || (time === previous.finish && ids < previous.ids)) {
        bestByCount.set(stops.length, { stops, finish: time, ids });
      }
    }
    for (const place of remaining) {
      const next = visit(place, id, time);
      if (next) search(place.id, minutes(next.visit_end), [...stops, next], remaining.filter(p => p !== place), attended || next.is_ticket);
    }
  }
  search(from, now, [], [...candidates].sort((a, b) => a.id < b.id ? -1 : 1), false);
  const choices = [...bestByCount.values()].sort((a, b) => b.stops.length - a.stops.length);
  const choice = choices.find(item => item.finish <= deadline);
  const route = choice?.stops ?? [];
  const finish = choice?.finish ?? now;
  const ids = route.map(stop => stop.place_id);
  const status = ticket && !choice ? "ticket_unreachable" : route.length ? "ok" : "no_feasible_route";
  const lateness = ticket && status === "ticket_unreachable" && Number.isFinite(earliest)
    ? Math.max(0, earliest - minutes(ticket.start_time)) : 0;
  const deficits = choices.filter(item => item.stops.length > route.length && item.finish > deadline).map(item => item.finish - deadline);
  const excluded: ExcludedPlace[] = req.places.filter(p => !ids.includes(p.id)).map(p => {
    const direct = visit(p, from, now);
    const after = route.length ? visit(p, route[route.length - 1].place_id, finish) : null;
    const best = [direct, after].filter(s => s !== null).sort((a,b) => a.visit_end.localeCompare(b.visit_end))[0];
    const possible = earliestWithPlace.get(p.id);
    const reason = visited.has(p.id) ? "already_visited" : !p.available ? "unavailable"
      : !candidates.includes(p) ? "not_matching_interest" : !best && p.id === ticket?.place_id ? "conflicts_with_ticket"
      : possible !== undefined && possible > deadline ? "budget_exceeded"
      : !best && possible === undefined ? "closes_before_visit_end"
      : ticket ? "conflicts_with_ticket" : "worsens_optimal_route";
    const messages: Record<ExcludedPlace["reason"], string> = {
      already_visited: "Площадка уже посещена.", unavailable: "Площадка недоступна.",
      not_matching_interest: "Категория не совпадает с выбранным интересом.",
      closes_before_visit_end: "Визит не помещается в часы работы.",
      budget_exceeded: "Визит завершится после дедлайна.",
      conflicts_with_ticket: "Площадка не помещается в маршрут с обязательным сеансом.",
      worsens_optimal_route: "Включение площадки ухудшает выбранное расписание."
    };
    return { place_id: p.id, place_name: p.name, reason, message: messages[reason],
      details: reason === "budget_exceeded" && possible !== undefined ? { possible_end: clock(possible), deadline: clock(deadline) } : {} };
  });
  return {
    status, algorithm: "mock_schedule_search", route, route_ids: ids, visited_count: route.length,
    additional_visits_count: route.filter(stop => !stop.is_ticket).length, total_minutes: finish - origin,
    travel_minutes: route.reduce((sum, s) => sum + s.travel_minutes, 0),
    waiting_minutes: route.reduce((sum, s) => sum + s.waiting_minutes, 0),
    remaining_minutes: deadline - finish, finish_time: clock(finish), deadline: clock(deadline),
    excluded_places: excluded, ticket_status: ticket ? (choice ? "planned" : "unreachable")
      : trip?.ticket_skip_confirmed ? "skipped" : req.ticket ? "attended" : "none",
    earliest_ticket_arrival: status === "ticket_unreachable" && earliest < 1440 ? clock(earliest) : null,
    lateness_minutes: lateness, full_route_deficit_minutes: deficits.length ? Math.min(...deficits) : null,
    explanation: status === "ok" ? "Расписание учитывает часы работы, переходы и ожидание."
      : status === "no_feasible_route" ? "В оставшееся время подходящие визиты не помещаются."
      : lateness ? "Переход до площадки занимает больше времени, чем осталось до начала сеанса."
      : "Обязательный сеанс недоступен или не помещается в часы работы и бюджет прогулки.",
  };
}
