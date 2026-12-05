import type { RouteResult, Ticket } from "../types/api";
import { useLocale } from "../i18n";

export function RouteDetails({ result, ticket, sample }: { result: RouteResult; ticket?: Ticket | null; sample?: boolean }) {
  const { t, name } = useLocale();
  const minutes = t("мин", "мин", "min");
  const tickets = {
    none: t("Без билета", "Билетсіз", "No ticket"),
    planned: t("Включён", "Енгізілді", "Included"),
    attended: t("Посещён", "Қатысты", "Attended"),
    unreachable: t("Недостижим", "Жету мүмкін емес", "Unreachable"),
    skipped: t("Пропущен с согласия", "Келісіммен өткізіп жіберілді", "Skipped with consent"),
  };
  return <div className="stack">
    {sample && <p className="notice">{t("Демонстрационный режим · пример из API-контракта", "Демонстрациялық режим · API келісімшартындағы мысал", "Demo mode · example from the API contract")}</p>}
    {result.status === "ok" ? <p className="route-order">{result.route_ids.join(" → ")}</p> :
      <p className="notice">{result.status === "ticket_unreachable" ? tickets.unreachable : t("Подходящий маршрут не найден", "Сәйкес бағыт табылмады", "No feasible route")}</p>}
    {result.explanation && !sample && <p>{result.explanation}</p>}
    <dl className="metrics">
      <div><dt>{t("Финиш", "Аяқталуы", "Finish")}</dt><dd>{result.finish_time}</dd></div>
      <div><dt>{t("Всего", "Барлығы", "Total")}</dt><dd>{result.total_minutes} {minutes}</dd></div>
      <div><dt>{t("Запас до", "Уақыт қоры", "Time left until")} {result.deadline}</dt><dd>{result.remaining_minutes} {minutes}</dd></div>
      <div><dt>{t("Билет", "Билет", "Ticket")}</dt><dd>{tickets[result.ticket_status]}</dd></div>
    </dl>
    {result.full_route_deficit_minutes != null && <p className="notice">
      {t("Для дополнительных визитов не хватает", "Қосымша сапарларға жетіспейді", "Additional visits need")} {result.full_route_deficit_minutes} {minutes}.</p>}
    {result.ticket_status === "unreachable" && <div className="notice error">
      {result.earliest_ticket_arrival && <p>{t("Раннее прибытие", "Ең ерте келу", "Earliest arrival")} {result.earliest_ticket_arrival}</p>}
      {ticket && <p>{t("Начало сеанса", "Сеанстың басталуы", "Session starts")} {ticket.start_time}</p>}
      {result.lateness_minutes > 0 && <p>{t("Опоздание", "Кешігу", "Late by")} {result.lateness_minutes} {minutes}</p>}
    </div>}
    {result.route.length > 0 && <ol className="schedule">{result.route.map((stop, index) =>
      <li key={stop.place_id}><strong>{index + 1}. {name(stop.place_id, stop.place_name)}</strong>
        {stop.is_ticket && <span className="ticket-label">{t("Обязательный сеанс", "Міндетті сеанс", "Required session")}</span>}
        <p>{t("Переход", "Өту", "Transfer")} {stop.travel_minutes} {minutes} · {t("Прибытие", "Келу", "Arrival")} {stop.arrival_time} · {t("Ожидание", "Күту", "Wait")} {stop.waiting_minutes} {minutes}</p>
        <p>{t("Посещение", "Сапар", "Visit")} <strong>{stop.visit_start}–{stop.visit_end}</strong> · {stop.visit_minutes} {minutes}</p>
      </li>)}</ol>}
    {result.excluded_places.length > 0 && <section><h3>{t("Исключённые площадки", "Бағытқа кірмеген орындар", "Excluded venues")}</h3>
      <ul className="line-list">{result.excluded_places.map(place => <li key={place.place_id}><strong>{name(place.place_id, place.place_name)}</strong>
        <p>{sample ? t("Интерес площадки не совпадает с выбранным.", "Орынның тақырыбы таңдалған қызығушылыққа сәйкес емес.", "The venue does not match the selected interest.") : place.message}</p></li>)}</ul>
    </section>}
  </div>;
}
