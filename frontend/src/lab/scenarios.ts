import type { OperationEntry, RouteRequest, RouteResult, TripState } from "../types/api";
import { api, ApiError } from "../services/api";

export type Localized = [string, string, string];
type Category = "basic" | "replan" | "ticket" | "edge";
type Stop = [id: string, start: string, end: string, arrival?: string, travel?: number];
type Expected = {
  route?: string[]; finish?: string; remaining?: number; total?: number; stops?: Stop[]; status?: RouteResult["status"];
  deficit?: number; arrival?: string; late?: number; history?: string[]; current?: string; deadline?: string;
  ticketStatus?: string; tripStatus?: string; delayExclusion?: [id: string, reason: string, deadline?: string, possibleEnd?: string];
  rejects?: string[];
};
export type Scenario = {
  id: number; category: Category; title: Localized; task: Localized; ticket?: boolean;
  alter?: (input: RouteRequest) => RouteRequest; exit?: string; skip?: boolean; repeat?: boolean; invalid?: boolean; journal?: boolean;
  expected: Expected;
};
const deadline = "11:00";
const duration = (budget_minutes: number) => (input: RouteRequest) => ({ ...input, budget_minutes });
export const categories: Record<Category, Localized> = {
  basic: ["Базовое планирование", "Бастапқы жоспарлау", "Basic planning"],
  replan: ["Динамический пересчёт", "Динамикалық қайта есептеу", "Dynamic replanning"],
  ticket: ["Обязательный билет", "Міндетті билет", "Required ticket"],
  edge: ["Граничные случаи и ошибки", "Шекаралық жағдайлар мен қателер", "Boundary cases and errors"],
};
export const scenarios: Scenario[] = [
  { id: 1, category: "basic", title: ["60 минут для музыки", "Музыкаға 60 минут", "60 minutes for music"],
    task: ["Начать в 10:00 и посетить максимум музыкальных площадок.", "10:00-де бастап, барынша көп музыка орнына барыңыз.", "Start at 10:00 and visit as many music venues as possible."],
    expected: { route: ["C","A"], stops: [["C","10:10","10:25","10:10",10],["A","10:30","10:55","10:30",5]], finish: "10:55", total: 55, remaining: 5 } },
  { id: 2, category: "basic", title: ["Бюджет 40 минут", "Бюджет 40 минут", "40-minute budget"],
    task: ["Проверить, почему A выходит за дедлайн 10:40.", "A орнының 10:40 шегінен неге асатынын тексеріңіз.", "Check why A exceeds the 10:40 deadline."],
    alter: duration(40), expected: { route: ["C"], finish: "10:25", delayExclusion: ["A","budget_exceeded","10:40"] } },
  { id: 3, category: "basic", title: ["Поздний старт", "Кеш бастау", "Late start"],
    task: ["Начать в 10:35. Проверить закрытие C.", "10:35-те бастап, C жабылуын тексеріңіз.", "Start at 10:35 and check C's closing time."],
    alter: input => ({ ...input, start_time: "10:35" }),
    expected: { route: ["A"], stops: [["A","10:45","11:10"]], finish: "11:10", delayExclusion: ["C","closes_before_visit_end"] } },
  { id: 4, category: "replan", title: ["Выход из C в 10:29", "C орнынан 10:29-да шығу", "Leave C at 10:29"],
    task: ["Создать независимую прогулку и завершить первый визит в 10:29.", "Жеке серуен құрып, бірінші сапарды 10:29-да аяқтаңыз.", "Create an independent walk and finish the first visit at 10:29."],
    exit: "10:29", expected: { route: ["A"], stops: [["A","10:34","10:59","10:34"]], finish: "10:59", remaining: 1, current: "C", deadline } },
  { id: 5, category: "replan", title: ["Выход из C в 10:31", "C орнынан 10:31-де шығу", "Leave C at 10:31"],
    task: ["Проверить, что A закончилась бы в 11:01, а история C сохранилась.", "A сапары 11:01-де аяқталар еді. C тарихта қалуы тиіс.", "Verify that A would end at 11:01 and C remains in the history."],
    exit: "10:31", expected: { route: [], history: ["C"], deadline, status: "no_feasible_route", delayExclusion: ["A","budget_exceeded",deadline,"11:01"] } },
  { id: 6, category: "replan", title: ["Изменение часов работы A", "A жұмыс уақытын өзгерту", "Change A's opening hours"],
    task: ["Сравнить исходный расчёт с закрытием A в 10:50. Часы можно отредактировать.", "Бастапқы есепті A 10:50-де жабылатын нұсқамен салыстырыңыз.", "Compare the baseline with A closing at 10:50. Opening hours can be edited."],
    alter: input => ({ ...input, places: input.places.map(p => p.id === "A" ? { ...p, closing_time: "10:50" } : p) }),
    journal: true, expected: { route: ["C"], delayExclusion: ["A","closes_before_visit_end"] } },
  { id: 7, category: "replan", title: ["Площадка недоступна", "Орын қолжетімсіз", "Venue unavailable"],
    task: ["Отключить A и проверить новый маршрут.", "A орнын өшіріп, жаңа бағытты тексеріңіз.", "Disable A and check the new route."],
    alter: input => ({ ...input, places: input.places.map(p => p.id === "A" ? { ...p, available: false } : p) }),
    journal: true, expected: { route: ["C"], delayExclusion: ["A","unavailable"] } },
  { id: 8, category: "ticket", ticket: true, title: ["Билет и 95 минут", "Билет және 95 минут", "Ticket and 95 minutes"],
    task: ["Успеть на B в 10:40 и закончить весь маршрут.", "B сеансына 10:40-та үлгеріп, бағытты аяқтаңыз.", "Reach B for 10:40 and complete the full route."],
    expected: { route: ["C","B","A"], finish: "11:35", ticketStatus: "planned" } },
  { id: 9, category: "ticket", ticket: true, title: ["Билет и 90 минут", "Билет және 90 минут", "Ticket and 90 minutes"],
    task: ["Оставить B и измерить дефицит полного маршрута.", "B орнын сақтап, толық бағытқа жетпейтін уақытты анықтаңыз.", "Keep B and measure the full route's time deficit."],
    alter: duration(90), expected: { route: ["C","B"], finish: "11:00", deficit: 5 } },
  { id: 10, category: "ticket", ticket: true, title: ["Опоздание на сеанс", "Сеансқа кешігу", "Late for the session"],
    task: ["Выйти из C в 10:26. Сохранить билет до решения пользователя.", "C орнынан 10:26-да шығыңыз. Пайдаланушы шешіміне дейін билетті сақтаңыз.", "Leave C at 10:26. Keep the ticket pending a user decision."],
    exit: "10:26", expected: { route: [], arrival: "10:41", late: 1, history: ["C"], tripStatus: "awaiting_ticket_decision", ticketStatus: "unreachable", deadline: "11:35" } },
  { id: 11, category: "ticket", ticket: true, title: ["Продолжение без билета", "Билетсіз жалғастыру", "Continue without a ticket"],
    task: ["Повторить опоздание в новой прогулке и подтвердить пропуск сеанса.", "Жаңа серуенде кешігуді қайталап, сеансты өткізіп жіберуді растаңыз.", "Repeat the delay in a new walk and confirm skipping the session."],
    exit: "10:26", skip: true, expected: { route: ["A"], stops: [["A","10:31","10:56"]], finish: "10:56", history: ["C"], ticketStatus: "skipped", deadline: "11:35" } },
  { id: 12, category: "ticket", ticket: true, title: ["Направленный переход C → B", "C → B бағытталған өтуі", "Directed transfer C → B"],
    task: ["Увеличить C→B на 5 минут и проверить, можно ли успеть на сеанс другим маршрутом.", "C→B өтуін 5 минутқа ұзартып, басқа бағытпен сеансқа үлгеруді тексеріңіз.", "Add five minutes to C→B and check whether another route reaches the session."],
    alter: input => ({ ...input, transitions: input.transitions.map(e => e.from_id === "C" && e.to_id === "B" ? { ...e, duration_minutes: e.duration_minutes + 5 } : e) }),
    journal: true, expected: { route: ["B","A"], finish: "11:35", ticketStatus: "planned" } },
  { id: 13, category: "edge", title: ["Ровно при закрытии", "Дәл жабылғанда", "Exactly at closing"],
    task: ["Старт 10:20, бюджет 25 минут. Завершить C ровно в 10:45.", "10:20-да бастаңыз, бюджет 25 минут. C сапарын дәл 10:45-те аяқтаңыз.", "Start at 10:20 with 25 minutes. Finish C exactly at 10:45."],
    alter: input => ({ ...input, start_time: "10:20", budget_minutes: 25 }),
    expected: { route: ["C"], stops: [["C","10:30","10:45","10:30"]], remaining: 0 } },
  { id: 14, category: "edge", title: ["Маршрут невозможен", "Бағыт мүмкін емес", "No feasible route"],
    task: ["Дать маршруту 5 минут и проверить ответ с причинами исключения.", "Бағытқа 5 минут беріп, орындарды алып тастау себептерін тексеріңіз.", "Allow five minutes and check the reasons venues were excluded."],
    alter: duration(5), expected: { route: [], status: "no_feasible_route", delayExclusion: ["C","budget_exceeded"] } },
  { id: 15, category: "edge", title: ["Некорректный ввод", "Қате енгізу", "Invalid input"],
    task: ["Отправить отдельные ошибочные запросы: отрицательный бюджет, неверные часы работы и время старта.", "Теріс бюджет, қате жұмыс сағаты және басталу уақытын жеке сұраулармен жіберіңіз.", "Send separate requests with a negative budget, invalid opening hours and invalid start time."],
    invalid: true, expected: { rejects: ["budget_minutes","places.0.closing_time","start_time"] } },
  { id: 16, category: "edge", title: ["Без повторного посещения", "Қайта бармау", "No repeat visits"],
    task: ["Завершить C, попытаться повторно завершить C и проверить историю.", "C сапарын аяқтап, оны қайта аяқтауға тырысыңыз және тарихты тексеріңіз.", "Complete C, attempt to complete it again, and verify the history."],
    exit: "10:29", repeat: true, expected: { route: ["A"], history: ["C"], rejects: ["ALREADY_VISITED"] } },
];

export interface Observation {
  result?: RouteResult; retained?: boolean; trip?: TripState; rejected: string[]; operation?: OperationEntry; violations: ApiError[];
}
export async function observe(scenario: Scenario, input: RouteRequest, base: RouteRequest, consent: boolean): Promise<Observation> {
  const rejected: string[] = [];
  const violations: ApiError[] = [];
  const handleRejection = (err: unknown, status: number, field?: string) => {
    if (!(err instanceof ApiError) || err.status !== status) throw err;
    violations.push(err);
    if (field) {
      const fields = err.body.fields.map(item => item.field.replace(/^body\./, "").replace(/\[(\d+)\]/g, ".$1"));
      if (fields.includes(field) || field.startsWith("places.") && fields.includes(field.split(".").slice(0, 2).join("."))) rejected.push(field);
    } else rejected.push(err.body.code);
  };
  if (scenario.invalid) {
    const place = input.places[0];
    if (!place) return { rejected, violations };
    const requests: [string, RouteRequest][] = [
      ["budget_minutes", { ...input, budget_minutes: -1 }],
      ["places.0.closing_time", { ...input, places: input.places.map((p, i) => i === 0 ? { ...p, closing_time: p.opening_time } : p) }],
      ["start_time", { ...input, start_time: "25:00" }],
    ];
    const previous = await api.planRoute(base).catch((error: unknown) => {
      if (!(error instanceof ApiError) || error.status !== 501) throw error;
      return undefined;
    });
    for (const [field, request] of requests) {
      try { await api.planRoute(request); } catch (err) { handleRejection(err, 422, field); }
    }
    return { rejected, violations, result: previous, retained: Boolean(previous) };
  }
  if (scenario.exit) {
    let trip = await api.startTrip(input);
    trip = await api.completeVisit(trip.id, "C", scenario.exit);
    if (scenario.skip && consent && trip.trip_status === "awaiting_ticket_decision") trip = await api.skipTicket(trip.id);
    if (scenario.repeat) {
      try { trip = await api.completeVisit(trip.id, "C", scenario.exit); }
      catch (err) { handleRejection(err, 409); trip = await api.getTrip(trip.id); }
    }
    return { trip, result: trip.current_route, rejected, violations };
  }
  if (scenario.journal) await api.planRoute(base);
  const result = await api.planRoute(input);
  const log = scenario.journal ? await api.getOperations("planner").catch(() => undefined) : undefined;
  const operation = log?.operations.at(-1);
  const matched = operation && operation.result.status === result.status && operation.result.finish_time === result.finish_time &&
    operation.result.route_ids.join(",") === result.route_ids.join(",") ? operation : undefined;
  return { result, rejected, violations, operation: matched };
}

export interface Comparison { field: string; expected: unknown; observed: unknown; matches: boolean }
export function compare(expected: Expected, observed: Observation): Comparison[] {
  const { result, trip } = observed;
  const rows: Comparison[] = [];
  function check(field: string, wanted: unknown, actual: unknown) {
    if (wanted !== undefined) rows.push({ field, expected: wanted, observed: actual, matches: JSON.stringify(wanted) === JSON.stringify(actual) });
  }
  check("route_ids", expected.route, result?.route_ids);
  check("finish_time", expected.finish, result?.finish_time);
  check("remaining_minutes", expected.remaining, result?.remaining_minutes);
  check("total_minutes", expected.total, result?.total_minutes);
  check("status", expected.status, result?.status);
  check("full_route_deficit_minutes", expected.deficit, result?.full_route_deficit_minutes);
  check("earliest_ticket_arrival", expected.arrival, result?.earliest_ticket_arrival);
  check("lateness_minutes", expected.late, result?.lateness_minutes);
  check("visited_place_ids", expected.history, trip?.visited_place_ids);
  check("current_place_id", expected.current, trip?.current_place_id);
  check("deadline", expected.deadline, trip?.deadline);
  check("trip_status", expected.tripStatus, trip?.trip_status);
  check("ticket_status", expected.ticketStatus, result?.ticket_status);
  check("error.fields / error.code", expected.rejects, observed.rejected);
  for (const [id, start, end, arrival, travel] of expected.stops ?? []) {
    const stop = result?.route.find(stop => stop.place_id === id);
    check(id + ".visit_start", start, stop?.visit_start);
    check(id + ".visit_end", end, stop?.visit_end);
    check(id + ".arrival_time", arrival, stop?.arrival_time);
    check(id + ".travel_minutes", travel, stop?.travel_minutes);
  }
  if (expected.delayExclusion) {
    const [id, reason, due, end] = expected.delayExclusion;
    const entry = result?.excluded_places.find(place => place.place_id === id);
    check(id + ".reason", reason, entry?.reason);
    check(id + ".message", true, Boolean(entry?.message.trim()));
    check(id + ".deadline", due, entry?.details.deadline ?? (due && entry?.message.includes(due) ? due : undefined));
    check(id + ".possible_end", end, entry?.details.possible_end ?? (end && entry?.message.includes(end) ? end : undefined));
  }
  return rows;
}
