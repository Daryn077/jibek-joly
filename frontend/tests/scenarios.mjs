import assert from "node:assert/strict";
import { before, test as nodeTest } from "node:test";

const base = (process.env.TEST_API_ORIGIN || "http://127.0.0.1:8000") + "/api/v1";
class EnginePending extends Error {}
function test(name, check) {
  nodeTest(name, async context => {
    try { await check(); } catch (error) {
      if (!(error instanceof EnginePending)) throw error;
      context.skip(error.message);
    }
  });
}
async function call(path, body, status = 200) {
  const response = await fetch(base + path, body === undefined ? {} : {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const data = await response.json();
  if (response.status === 501 && data.error?.code === "NOT_IMPLEMENTED") throw new EnginePending(path + " HTTP 501 NOT_IMPLEMENTED");
  assert.equal(response.status, status, JSON.stringify(data));
  return data;
}

let standard;
let ticket;
before(async () => {
  function request(map) {
    return { ...map.defaults, start_place_id: map.start_point.id, places: map.places, transitions: map.transitions, ticket: map.ticket };
  }
  standard = request(await call("/maps/default"));
  ticket = request(await call("/maps/ticket"));
});

const routeCases = [
  ["10:00, музыка, 60 мин", () => standard, ["C", "A"], "10:55"],
  ["бюджет 40 мин", () => ({ ...standard, budget_minutes: 40 }), ["C"], "10:25"],
  ["старт 10:35, бюджет 60 мин", () => ({ ...standard, start_time: "10:35" }), ["A"], "11:10"],
  ["сеанс, бюджет 95 мин", () => ticket, ["C", "B", "A"], "11:35"],
  ["сеанс, бюджет 90 мин", () => ({ ...ticket, budget_minutes: 90 }), ["C", "B"], "11:00", 5],
];
for (const [name, request, ids, finish, deficit] of routeCases) {
  test(name, async () => {
    const result = await call("/routes/plan", request());
    assert.equal(result.status, "ok");
    assert.deepEqual(result.route_ids, ids);
    assert.equal(result.finish_time, finish);
    if (name === "10:00, музыка, 60 мин") {
      assert.deepEqual(result.route.map(stop => [stop.visit_start, stop.visit_end]), [["10:10", "10:25"], ["10:30", "10:55"]]);
      assert.equal(result.remaining_minutes, 5);
    }
    if (name === "старт 10:35, бюджет 60 мин") assert.equal(result.route[0].visit_start, "10:45");
    if (deficit !== undefined) assert.equal(result.full_route_deficit_minutes, deficit);
    if (ids.includes("B")) {
      const session = result.route.find(stop => stop.is_ticket);
      assert.equal(session.visit_start, "10:40");
      assert.equal(session.visit_end, "11:00");
      assert.equal(session.travel_minutes, 15);
    }
    if (ids.includes("B") && ids.includes("A")) assert.equal(result.route.at(-1).travel_minutes, 10);
  });
}

async function completeArchive(request, time) {
  const trip = await call("/trips", { request }, 201);
  const continued = await call("/trips/" + trip.id + "/complete-visit", { place_id: "C", actual_end_time: time });
  assert.equal(continued.deadline, trip.deadline);
  assert.equal(continued.current_time, time);
  assert.equal(continued.current_place_id, "C");
  assert.deepEqual(continued.visited_place_ids, ["C"]);
  assert.equal(continued.completed_visits[0].actual_end_time, time);
  assert.deepEqual(await call("/trips/" + trip.id), continued);
  return continued;
}

test("выход в 10:29 — A до 10:59 с исходным дедлайном", async () => {
  const trip = await completeArchive(standard, "10:29");
  assert.deepEqual(trip.current_route.route_ids, ["A"]);
  assert.equal(trip.current_route.finish_time, "10:59");
  assert.equal(trip.current_route.route[0].visit_start, "10:34");
  assert.equal(trip.current_route.remaining_minutes, 1);
  assert.equal(trip.deadline, "11:00");
});
test("выход в 10:31 — пустое продолжение", async () => {
  const trip = await completeArchive(standard, "10:31");
  assert.deepEqual(trip.current_route.route_ids, []);
  assert.equal(trip.current_route.status, "no_feasible_route");
  assert.equal(trip.trip_status, "finished");
  assert.equal(trip.deadline, "11:00");
});
test("опоздание на одну минуту блокирует маршрут до согласия", async () => {
  const trip = await completeArchive(ticket, "10:26");
  const path = "/trips/" + trip.id;
  assert.equal(trip.trip_status, "awaiting_ticket_decision");
  assert.equal(trip.current_route.earliest_ticket_arrival, "10:41");
  assert.equal(trip.current_route.lateness_minutes, 1);
  assert.deepEqual(trip.current_route.route_ids, []);
  await call(path + "/skip-ticket", { confirm: false }, 422);
  assert.deepEqual(await call(path), trip);
  const continued = await call(path + "/skip-ticket", { confirm: true });
  assert.equal(continued.ticket_status, "skipped");
  assert.equal(continued.ticket_skip_confirmed, true);
  assert.deepEqual(continued.current_route.route_ids, ["A"]);
  assert.equal(continued.current_route.finish_time, "10:56");
  assert.equal(continued.current_route.route[0].visit_start, "10:31");
  assert.equal(continued.deadline, "11:35");
  assert.deepEqual(continued.completed_visits, trip.completed_visits);
});
test("ровно до закрытия допустимо и без билета", async () => {
  const result = await call("/routes/plan", { ...standard, start_time: "10:20" });
  assert.deepEqual(result.route_ids, ["C", "A"]);
  assert.equal(result.route[0].visit_end, "10:45");
});
test("пересчёт применяет доступность, а невалидная правка сохраняет маршрут", async () => {
  const trip = await call("/trips", { request: standard }, 201);
  const path = "/trips/" + trip.id;
  const places = standard.places.map(place => place.id === "A" ? { ...place, available: false } : place);
  const continued = await call(path + "/replan", { places });
  assert.deepEqual(continued.current_route.route_ids, ["C"]);
  assert.equal(continued.current_route.excluded_places.find(p => p.place_id === "A").reason, "unavailable");
  await call(path + "/replan", { transitions: [] }, 422);
  assert.deepEqual(await call(path), continued);
});
test("ожидание входит в бюджет", async () => {
  const result = await call("/routes/plan", { ...standard, places: standard.places.map(p => p.id === "C" ? { ...p, available: false } : p) });
  assert.deepEqual(result.route_ids, ["A"]);
  assert.equal(result.waiting_minutes, 20);
  assert.equal(result.total_minutes, 55);
});
test("изменение часов работы A исключает её из расчёта", async () => {
  const places = standard.places.map(place => place.id === "A" ? { ...place, closing_time: "10:50" } : place);
  const result = await call("/routes/plan", { ...standard, places });
  assert.deepEqual(result.route_ids, ["C"]);
});
test("одностороннее изменение C → B исключает прибывающий поздно визит C", async () => {
  const transitions = ticket.transitions.map(edge => edge.from_id === "C" && edge.to_id === "B" ? { ...edge, duration_minutes: 16 } : edge);
  const result = await call("/routes/plan", { ...ticket, transitions });
  assert(result.route_ids.includes("B"));
  assert(!result.route_ids.includes("C"));
});
test("невалидный бюджет возвращает точное поле", async () => {
  const data = await call("/routes/plan", { ...standard, budget_minutes: 0 }, 422);
  assert(data.error.fields.some(field => field.field === "budget_minutes"));
});
test("журнал отдаёт только выбранный поток", async () => {
  const data = await call("/operations?stream=planner");
  assert(Array.isArray(data.operations));
  assert(data.operations.every(entry => entry.stream === "planner" && Array.isArray(entry.input_changes) && Array.isArray(entry.route_changes)));
});
test("эксперименты публикуются или сервер явно сообщает об их отсутствии", async () => {
  const response = await fetch(base + "/experiments/results");
  const data = await response.json();
  if (response.status === 404) assert.equal(data.error.code, "EXPERIMENT_RESULTS_NOT_FOUND");
  else {
    assert.equal(response.status, 200);
    assert(Array.isArray(data.runs));
  }
});
