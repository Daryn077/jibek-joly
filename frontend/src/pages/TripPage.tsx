import { useEffect, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { RouteDetails } from "../components/RouteDetails";
import OperationChanges from "../components/OperationChanges";
import { ErrorNotice, Field, fieldAttrs, fieldErrors, Loading } from "../components/Shared";
import { useLocale } from "../i18n";
import { api } from "../services/api";
import { timeIsValid, tripKey } from "../state";
import type { RouteStop, TripState } from "../types/api";

export default function TripPage() {
  const { t } = useLocale();
  const { id } = useParams();
  let saved: string | null = null;
  try { saved = localStorage.getItem(tripKey); } catch { /* Direct links use the URL. */ }
  const tripId = id ?? saved;
  return <><header className="page-title"><h1>{t("Прогулка", "Серуен", "Walk")}</h1></header>
    {tripId ? <ActiveTrip key={tripId} id={tripId}/> : <p className="notice">
      {t("Прогулка ещё не начата.", "Серуен әлі басталған жоқ.", "No walk has started.")}{" "}
      <Link to="/planner">{t("К планировщику", "Жоспарлағышқа өту", "Open planner")}</Link>
    </p>}
  </>;
}

function ActiveTrip({ id }: { id: string }) {
  const { t, name } = useLocale();
  const [trip, setTrip] = useState<TripState>();
  const [error, setError] = useState<unknown>();
  const [busy, setBusy] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const [confirm, setConfirm] = useState(false);
  useEffect(() => {
    let active = true;
    api.getTrip(id).then(result => { if (active) setTrip(result); }).catch(err => {
      if (active) setError(err);
    }).finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [id, attempt]);

  async function change(action: () => Promise<TripState>) {
    if (busy) return;
    setBusy(true); setError(undefined);
    try { setTrip(await action()); setConfirm(false); }
    catch (err) { setError(err); }
    finally { setBusy(false); }
  }

  if (!trip) return <div className="stack">{busy ? <Loading/> : <>
    <ErrorNotice error={error}/><button className="secondary" onClick={() => {
      setError(undefined); setBusy(true); setAttempt(value => value + 1);
    }}>{t("Повторить загрузку", "Қайта жүктеу", "Retry loading")}</button>
    <Link to="/planner">{t("К планировщику", "Жоспарлағышқа өту", "Open planner")}</Link>
  </>}</div>;
  const next = trip.current_route.route[0];
  const current = trip.initial_request.places.find(place => place.id === trip.current_place_id);
  const waiting = trip.trip_status === "awaiting_ticket_decision";
  return <div className="walk">
    <section className="panel stack">
      <h2>{t("Состояние прогулки", "Серуен күйі", "Walk status")}</h2>
      <dl className="metrics">
        <div><dt>{t("Текущая позиция", "Ағымдағы орын", "Current location")}</dt><dd>{name(trip.current_place_id, current?.name)}</dd></div>
        <div><dt>{t("Фактическое время", "Нақты уақыт", "Actual time")}</dt><dd>{trip.current_time}</dd></div>
        <div><dt>{t("Исходный дедлайн", "Бастапқы шекті уақыт", "Original deadline")}</dt><dd>{trip.deadline}</dd></div>
      </dl>
      {trip.trip_status === "active" && next && <VisitForm key={next.place_id + ":" + next.visit_end} stop={next} busy={busy}
        serverError={fieldErrors(error).actual_end_time} complete={time => void change(() => api.completeVisit(id, next.place_id, time))}/>}
      {waiting && <div className="notice error stack">
        <p>{t("Для продолжения требуется решение по билету.", "Жалғастыру үшін билет бойынша шешім қажет.", "A ticket decision is required to continue.")}</p>
        {confirm ? <>
          <p>{t("Подтвердите пропуск обязательного сеанса.", "Міндетті сеансты өткізіп жіберуді растаңыз.", "Confirm skipping the required session.")}</p>
          <div className="actions"><button className="primary" disabled={busy} onClick={() => void change(() => api.skipTicket(id))}>
            {t("Подтвердить и продолжить", "Растау және жалғастыру", "Confirm and continue")}</button>
            <button className="secondary" disabled={busy} onClick={() => setConfirm(false)}>{t("Отмена", "Болдырмау", "Cancel")}</button></div></> :
          <button className="secondary" disabled={busy} onClick={() => setConfirm(true)}>{t("Продолжить без билета", "Билетсіз жалғастыру", "Continue without ticket")}</button>}
      </div>}
      {trip.trip_status === "finished" && <p className="notice">{t("Прогулка завершена.", "Серуен аяқталды.", "The walk is complete.")}</p>}
      {busy && <Loading/>}<ErrorNotice error={error}/>
      <h3>{t("История посещений", "Сапар тарихы", "Visit history")}</h3>
      {trip.completed_visits.length ? <ol className="schedule">{trip.completed_visits.map(visit => <li key={visit.place_id}>
        <strong>{name(visit.place_id, visit.place_name)}</strong><p>{visit.visit_start}–{visit.actual_end_time}</p></li>)}</ol> :
        <p>{t("Завершённых визитов пока нет.", "Аяқталған сапарлар әзірге жоқ.", "No visits completed yet.")}</p>}
    </section>
    <section className="panel stack"><h2>{t("Оставшееся расписание", "Қалған кесте", "Remaining schedule")}</h2>
      <RouteDetails result={trip.current_route} ticket={trip.initial_request.ticket}/>
      <OperationChanges stream={trip.id} result={trip.current_route}/>
    </section>
  </div>;
}

function VisitForm({ stop, busy, serverError, complete }: {
  stop: RouteStop; busy: boolean; serverError?: string; complete: (value: string) => void;
}) {
  const { t, name } = useLocale();
  const [time, setTime] = useState(stop.visit_end);
  const [invalid, setInvalid] = useState(false);
  const [rejectInput, setRejectInput] = useState<string>();
  const error = invalid ? t("Укажите время не раньше ", "Уақытты бұдан ерте қоймаңыз ", "Enter a time no earlier than ") + stop.visit_end
    : rejectInput === time ? serverError : undefined;
  function submit(event: FormEvent) {
    event.preventDefault();
    const invalid = !timeIsValid(time) || time < stop.visit_end;
    setInvalid(invalid);
    if (!invalid) { setRejectInput(time); complete(time); }
  }
  return <form className="stack" onSubmit={submit} noValidate>
    <h3>{t("Следующая остановка", "Келесі аялдама", "Next stop")} · {name(stop.place_id, stop.place_name)}</h3>
    <Field id="actual_end_time" label={t("Фактическое время выхода", "Шығудың нақты уақыты", "Actual departure time")} error={error}>
      <input {...fieldAttrs("actual_end_time", error)} type="time" min={stop.visit_end} value={time} disabled={busy}
        onChange={event => { setTime(event.target.value); setInvalid(false); setRejectInput(undefined); }}/></Field>
    <button className="primary" disabled={busy}>{t("Визит завершён", "Сапар аяқталды", "Complete visit")}</button>
  </form>;
}
