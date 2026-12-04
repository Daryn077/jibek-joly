import { Clock3, Flag, Footprints, Hourglass, Ticket } from "lucide-react";
import type { RouteRequest, RouteResult, Ticket as ApiTicket } from "../types/api";

const ticketLabels = {
  none: "Без билета", planned: "Сеанс включён", attended: "Сеанс посещён",
  unreachable: "Сеанс недостижим", skipped: "Пропуск подтверждён",
};

export function RouteDetails({ result, request, ticket = request?.ticket }: { result: RouteResult; request?: RouteRequest; ticket?: ApiTicket | null }) {
  const deadline = result.deadline;
  return <section className="card route-details" aria-label="Расписание маршрута" aria-live="polite">
    <div className="route-heading"><h2>Расписание</h2><span className={"ticket-status " + result.ticket_status}><Ticket size={14}/> {ticketLabels[result.ticket_status]}</span></div>
    <p>{result.explanation}</p>
    {result.ticket_status === "unreachable" && <div className="notice error ticket-notice">
      <strong>Обязательный сеанс недостижим</strong>
      {result.earliest_ticket_arrival && <span>Самое раннее прибытие — {result.earliest_ticket_arrival}.</span>}
      {result.lateness_minutes > 0 && <span>Опоздание — {result.lateness_minutes} мин. Проверьте более ранний старт или более близкую точку отправления.</span>}
      {!result.lateness_minutes && result.earliest_ticket_arrival && <span>Сверьте длительность сеанса, часы площадки и дедлайн {deadline}.</span>}
      {ticket && <span>Сеанс {ticket.start_time}–{ticket.end_time}. Условия билета можно изменить перед новым расчётом.</span>}
    </div>}
    {result.full_route_deficit_minutes != null && <p className="notice">Для более полного маршрута нужно ещё {result.full_route_deficit_minutes} мин.</p>}
    <dl className="stats">
      <div><dt><Flag size={16}/> Финиш</dt><dd>{result.finish_time}</dd></div>
      <div><dt><Clock3 size={16}/> Затрачено</dt><dd>{result.total_minutes} мин</dd></div>
      <div><dt><Footprints size={16}/> Переходы</dt><dd>{result.travel_minutes} мин</dd></div>
      <div><dt><Hourglass size={16}/> Ожидание</dt><dd>{result.waiting_minutes} мин</dd></div>
      <div><dt>Визиты по интересам</dt><dd>{result.additional_visits_count}</dd></div>
      <div><dt>Запас до {deadline}</dt><dd>{result.remaining_minutes >= 0 ? result.remaining_minutes + " мин" : "Опоздание " + -result.remaining_minutes + " мин"}</dd></div>
    </dl>
    {result.route.length > 0 && <ol className="timeline travel-timeline">{result.route.map((stop, index) => <li key={stop.place_id}>
      <span className={stop.is_ticket ? "stop ticket" : "stop"}>{stop.is_ticket ? <Ticket size={17}/> : index + 1}</span>
      <div>
        <div className="timeline-badges"><span><Footprints size={13}/> {stop.travel_minutes} мин · прибытие {stop.arrival_time}</span>
          {stop.waiting_minutes > 0 && <span className="waiting"><Hourglass size={13}/> Ожидание {stop.waiting_minutes} мин</span>}</div>
        <h3>{stop.place_name}</h3><p>{stop.visit_start}–{stop.visit_end} · {stop.visit_minutes} мин{stop.is_ticket && " · Обязательный сеанс"}</p>
      </div>
    </li>)}</ol>}
    {result.excluded_places.length > 0 && <details className="excluded" open={result.status === "ticket_unreachable" || undefined}>
      <summary>Исключённые площадки ({result.excluded_places.length})</summary><ul>
        {result.excluded_places.map(place => <li key={place.place_id}><strong>{place.place_name}</strong> — {place.message}
          {typeof place.details.possible_end === "string" && <> Возможный финиш {place.details.possible_end}.</>}</li>)}</ul></details>}
  </section>;
}
