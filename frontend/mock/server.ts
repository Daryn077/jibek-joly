import { randomUUID } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Plugin } from "vite";
import type { RouteRequest, TripState } from "../src/types/api";
import defaultMap from "./default_map.json";
import ticketMap from "./ticket_scenario.json";
import { plan } from "./route";

class MockError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

const validTime = (time: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(time);
function validate(req: RouteRequest) {
  if (!req || !validTime(req.start_time) || !Number.isInteger(req.budget_minutes) || req.budget_minutes < 1 ||
      Number(req.start_time.slice(0, 2)) * 60 + Number(req.start_time.slice(3)) + req.budget_minutes > 1440 ||
      !req.interest || !Array.isArray(req.places) || !req.places.length || req.places.length > 8 ||
      req.places.some(p => !validTime(p.opening_time) || !validTime(p.closing_time) || p.opening_time >= p.closing_time ||
        !Number.isInteger(p.visit_duration) || p.visit_duration < 1 || p.visit_duration > 1440)) {
    throw new MockError(422, "Проверьте время, бюджет и параметры площадок (до 8 площадок в демо).");
  }
  const expected = new Set([req.start_place_id, ...req.places.map(p => p.id)].flatMap(from =>
    req.places.filter(p => p.id !== from).map(p => from + ":" + p.id)));
  if (new Set(req.places.map(p => p.id)).size !== req.places.length || req.places.some(p => p.id === req.start_place_id) ||
      !Array.isArray(req.transitions) || req.transitions.some(e => !expected.delete(e.from_id + ":" + e.to_id) ||
        !Number.isInteger(e.duration_minutes) || e.duration_minutes < 0 || e.duration_minutes > 1440) || expected.size) {
    throw new MockError(422, "Для каждой направленной пары требуется один корректный переход.");
  }
  if (req.ticket && (!req.places.some(p => p.id === req.ticket?.place_id) || !validTime(req.ticket.start_time) ||
      !validTime(req.ticket.end_time) || req.ticket.start_time >= req.ticket.end_time)) {
    throw new MockError(422, "Проверьте площадку и время обязательного сеанса.");
  }
}

export function mockApi(): Plugin {
  const trips = new Map<string, TripState>();
  function refresh(trip: TripState) {
    trip.current_route = plan(trip.initial_request, trip);
    trip.ticket_status = trip.current_route.ticket_status;
    trip.trip_status = trip.ticket_status === "unreachable" ? "awaiting_ticket_decision"
      : trip.current_route.route.length ? "active" : "finished";
    trips.set(trip.id, trip);
    return trip;
  }

  async function handle(req: IncomingMessage, res: ServerResponse, next: () => void) {
    const prefix = "/api/v1/";
    if (!req.url?.startsWith(prefix)) return next();
    const path = req.url.slice(prefix.length).split("?")[0];
    const send = (status: number, body: unknown) => {
      res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
      res.end(JSON.stringify(body));
    };
    try {
      if (req.method === "GET") {
        if (path === "maps/default") return send(200, defaultMap);
        if (path === "maps/ticket") return send(200, ticketMap);
        if (path === "health") return send(200, { status: "ok", service: "JIBEK Joly Mock API", version: "0.1.0", algorithms_version: "demo", data_dir_exists: true });
        if (path === "experiments/results") {
          throw new MockError(404, "Результаты команды будут доступны после публикации на сервере.");
        }
      }
      let raw = "";
      if (req.method === "POST") {
        for await (const chunk of req) {
          raw += chunk.toString();
          if (raw.length > 100_000) throw new MockError(413, "Запрос слишком большой.");
        }
      }
      let body;
      try { body = raw ? JSON.parse(raw) : {}; }
      catch { throw new MockError(422, "Некорректный JSON."); }
      if (req.method === "POST" && path === "routes/plan") {
        validate(body);
        return send(200, plan(body));
      }
      if (req.method === "POST" && path === "trips") {
        const request: RouteRequest = body.request;
        validate(request);
        const route = plan(request);
        return send(201, refresh({
          id: randomUUID(), initial_request: request, current_place_id: request.start_place_id,
          current_time: request.start_time, deadline: route.deadline, visited_place_ids: [], completed_visits: [],
          current_route: route, ticket_status: route.ticket_status, trip_status: "active", ticket_skip_confirmed: false,
        }));
      }
      const match = /^trips\/([^/]+)(?:\/(complete-visit|replan|skip-ticket))?$/.exec(path);
      if (!match) throw new MockError(404, "Эндпоинт не найден.");
      const stored = trips.get(match[1]);
      if (!stored) throw new MockError(404, "Прогулка не найдена. Постройте новый маршрут.");
      if (req.method === "GET" && !match[2]) return send(200, stored);
      if (req.method !== "POST") throw new MockError(405, "Метод не поддерживается.");
      const trip = structuredClone(stored);
      if (match[2] === "complete-visit") {
        const stop = trip.current_route.route[0];
        if (trip.trip_status !== "active" || !stop || stop.place_id !== body.place_id) {
          throw new MockError(409, "Можно завершить только следующий визит.");
        }
        if (!validTime(body.actual_end_time) || body.actual_end_time < stop.visit_start ||
            (stop.is_ticket && body.actual_end_time < stop.visit_end)) {
          throw new MockError(422, "Время выхода раньше начала визита или окончания обязательного сеанса.");
        }
        trip.current_place_id = stop.place_id;
        trip.current_time = body.actual_end_time;
        trip.visited_place_ids.push(stop.place_id);
        trip.completed_visits.push({ place_id: stop.place_id, place_name: stop.place_name,
          arrival_time: stop.arrival_time, visit_start: stop.visit_start, actual_end_time: body.actual_end_time, is_ticket: stop.is_ticket });
      } else if (match[2] === "skip-ticket") {
        if (trip.trip_status !== "awaiting_ticket_decision" || body.confirm !== true) {
          throw new MockError(409, "Для продолжения без билета требуется явное подтверждение.");
        }
        trip.ticket_skip_confirmed = true;
      } else if (match[2] === "replan") {
        if (Object.hasOwn(body, "ticket") && body.ticket === null && trip.initial_request.ticket && !trip.ticket_skip_confirmed) {
          throw new MockError(409, "Подтвердите отказ от билета отдельно.");
        }
        trip.initial_request = { ...trip.initial_request, ...Object.fromEntries(
          ["places", "transitions", "ticket"].filter(key => Object.hasOwn(body, key)).map(key => [key, body[key]])
        ) };
        validate(trip.initial_request);
      } else {
        throw new MockError(404, "Эндпоинт не найден.");
      }
      return send(200, refresh(trip));
    } catch (error) {
      const status = error instanceof MockError ? error.status : 500;
      send(status, { error: { code: path === "experiments/results" ? "EXPERIMENT_RESULTS_NOT_FOUND" : "MOCK_" + status,
        message: error instanceof MockError ? error.message : "Внутренняя ошибка демо-сервиса.", fields: [], details: {} } });
    }
  }

  return {
    name: "jibek-demo-api",
    configureServer(server) { server.middlewares.use(handle); },
    configurePreviewServer(server) { server.middlewares.use(handle); },
  };
}
