import type { RouteResult, Ticket } from "../types/api";
import { useLocale } from "../i18n";
import { RouteTimeline } from "./RouteTimeline";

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
  const ticketTone = result.ticket_status === "unreachable" ? "bad" : result.ticket_status === "none" ? "" : "good";
  const slackTone = result.remaining_minutes < 0 ? "bad" : result.remaining_minutes === 0 ? "tight" : "good";
  return <div className="stack route-details">
    {sample && <p className="notice">{t("Демонстрационный режим · пример из API-контракта", "Демонстрациялық режим · API келісімшартындағы мысал", "Demo mode · example from the API contract")}</p>}
    {result.status === "ok" ? <ol className="route-chips" aria-label={t("Порядок посещения", "Бару реті", "Visit order")}>
      {result.route.map(stop => <li key={stop.place_id} className={stop.is_ticket ? "chip-ticket" : undefined}
        title={name(stop.place_id, stop.place_name)}><b>{stop.place_id}</b><span>{stop.visit_start}</span></li>)}
    </ol> :
      <p className={"route-status" + (result.status === "ticket_unreachable" ? " bad" : "")}>
        {result.status === "ticket_unreachable" ? tickets.unreachable : t("Подходящий маршрут не найден", "Сәйкес бағыт табылмады", "No feasible route")}</p>}
    {result.ticket_status === "unreachable" && <div className="ticket-alert" role="alert">
      <strong>{result.lateness_minutes > 0
        ? t("Опоздание на сеанс", "Сеансқа кешігу", "Late for the session") + ": " + result.lateness_minutes + " " + minutes
        : t("Сеанс недостижим", "Сеансқа жету мүмкін емес", "Session unreachable")}</strong>
      <p>{result.earliest_ticket_arrival && <>{t("Раннее прибытие", "Ең ерте келу", "Earliest arrival")} <b>{result.earliest_ticket_arrival}</b></>}
        {ticket && <> · {t("Начало сеанса", "Сеанстың басталуы", "Session starts")} <b>{ticket.start_time}</b></>}</p>
      <p>{t("Билет не отменён: продолжить без него можно только с согласия гостя.", "Билет жойылған жоқ: онсыз тек қонақтың келісімімен жалғастыруға болады.", "The ticket is not cancelled: continuing without it requires the guest's consent.")}</p>
    </div>}
    <dl className="kpis">
      <div><dt>{t("Площадки", "Орындар", "Venues")}</dt><dd>{result.visited_count}</dd></div>
      <div><dt>{t("Финиш", "Аяқталуы", "Finish")}</dt><dd>{result.finish_time}</dd></div>
      <div className={"kpi-" + slackTone}><dt>{t("Запас до", "Уақыт қоры", "Time left until")} {result.deadline}</dt><dd>{result.remaining_minutes} <small>{minutes}</small></dd></div>
      <div><dt>{t("Всего", "Барлығы", "Total")}</dt><dd>{result.total_minutes} <small>{minutes}</small></dd></div>
      <div><dt>{t("Переходы", "Өтулер", "Transfers")}</dt><dd>{result.travel_minutes} <small>{minutes}</small></dd></div>
      <div><dt>{t("Ожидание", "Күту", "Wait")}</dt><dd>{result.waiting_minutes} <small>{minutes}</small></dd></div>
      <div className={ticketTone ? "kpi-" + ticketTone : undefined}><dt>{t("Билет", "Билет", "Ticket")}</dt><dd className="kpi-text">{tickets[result.ticket_status]}</dd></div>
    </dl>
    <RouteTimeline result={result} ticket={ticket}/>
    {result.full_route_deficit_minutes != null && <p className="notice">
      {t("Для дополнительных визитов не хватает", "Қосымша сапарларға жетіспейді", "Additional visits need")} {result.full_route_deficit_minutes} {minutes}.</p>}
    {result.explanation && !sample && <p className="explanation">{result.explanation}</p>}
    {result.route.length > 0 && <ol className="schedule">{result.route.map((stop, index) =>
      <li key={stop.place_id} className={stop.is_ticket ? "is-ticket" : undefined}><strong>{index + 1}. {name(stop.place_id, stop.place_name)}</strong>
        {stop.is_ticket && <span className="ticket-label">{t("Обязательный сеанс", "Міндетті сеанс", "Required session")}</span>}
        <p>{t("Переход", "Өту", "Transfer")} {stop.travel_minutes} {minutes} · {t("Прибытие", "Келу", "Arrival")} {stop.arrival_time} · {t("Ожидание", "Күту", "Wait")} {stop.waiting_minutes} {minutes}</p>
        <p>{t("Посещение", "Сапар", "Visit")} <strong>{stop.visit_start}–{stop.visit_end}</strong> · {stop.visit_minutes} {minutes}</p>
      </li>)}</ol>}
    {result.excluded_places.length > 0 && <section><h3>{t("Исключённые площадки", "Бағытқа кірмеген орындар", "Excluded venues")}</h3>
      <ul className="line-list excluded">{result.excluded_places.map(place => <li key={place.place_id}><strong>{name(place.place_id, place.place_name)}</strong>
        <p>{sample ? t("Интерес площадки не совпадает с выбранным.", "Орынның тақырыбы таңдалған қызығушылыққа сәйкес емес.", "The venue does not match the selected interest.") : place.message}</p></li>)}</ul>
    </section>}
  </div>;
}
