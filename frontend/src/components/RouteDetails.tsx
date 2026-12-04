import { Clock3, Footprints, Hourglass, Ticket } from "lucide-react";
import type { RouteResult } from "../types/api";

export function RouteDetails({ result }: { result: RouteResult }) {
  return <section className="card route-details" aria-label="Расписание маршрута" aria-live="polite">
    <h2>Расписание</h2>
    <p>{result.explanation}</p>
    {result.lateness_minutes > 0 && <p className="notice error">Опоздание на билет — {result.lateness_minutes} мин. Раннее прибытие — {result.earliest_ticket_arrival}.</p>}
    {result.full_route_deficit_minutes != null && <p className="notice">Для более полного маршрута нужно ещё {result.full_route_deficit_minutes} мин.</p>}
    <dl className="stats">
      <div><dt><Clock3 size={16}/> Финиш</dt><dd>{result.finish_time}</dd></div>
      <div><dt><Footprints size={16}/> Переходы</dt><dd>{result.travel_minutes} мин</dd></div>
      <div><dt><Hourglass size={16}/> Ожидание</dt><dd>{result.waiting_minutes} мин</dd></div>
      <div><dt>Запас до {result.deadline}</dt><dd>{result.remaining_minutes >= 0 ? result.remaining_minutes + " мин" : "Опоздание " + -result.remaining_minutes + " мин"}</dd></div>
    </dl>
    {result.route.length > 0 && <ol className="timeline">{result.route.map(stop => <li key={stop.place_id}>
      <span className={stop.is_ticket ? "stop ticket" : "stop"}>{stop.is_ticket ? <Ticket size={17}/> : stop.place_id}</span>
      <div><small>В пути {stop.travel_minutes} мин · прибытие {stop.arrival_time}{stop.waiting_minutes > 0 && " · ожидание " + stop.waiting_minutes + " мин"}</small>
        <h3>{stop.place_name}</h3><p>{stop.visit_start}–{stop.visit_end} · {stop.visit_minutes} мин{stop.is_ticket && " · Обязательный сеанс"}</p></div>
    </li>)}</ol>}
    {result.excluded_places.length > 0 && <details className="excluded"><summary>Исключённые площадки ({result.excluded_places.length})</summary><ul>
      {result.excluded_places.map(place => <li key={place.place_id}><strong>{place.place_name}</strong> — {place.message}
        {typeof place.details.possible_end === "string" && <> Возможный финиш {place.details.possible_end}.</>}</li>)}</ul></details>}
  </section>;
}
