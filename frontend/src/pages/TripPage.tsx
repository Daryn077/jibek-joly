import { useEffect, useState, type FormEvent } from "react";
import { Check, Clock3, RefreshCw, Ticket } from "lucide-react";
import { useParams } from "react-router-dom";
import { DistrictMap } from "../components/DistrictMap";
import { RouteDetails } from "../components/RouteDetails";
import { Empty, ErrorNotice, Heading, Loading } from "../components/Shared";
import { api, ApiError } from "../services/api";
import { errorMessage, timeIsValid, tripKey } from "../state";
import type { TripState } from "../types/api";

export default function TripPage() {
  const { id } = useParams();
  const tripId = id ?? localStorage.getItem(tripKey);
  return <div className="shell section">
    <Heading category="По кварталу" title="Моя прогулка">Следите за расписанием и отмечайте фактическое время выхода.</Heading>
    {tripId ? <ActiveTrip key={tripId} id={tripId}/> : <Empty planner>Активной прогулки пока нет. Постройте маршрут и нажмите «Начать прогулку».</Empty>}
  </div>;
}

function ActiveTrip({ id }: { id: string }) {
  const [trip, setTrip] = useState<TripState>();
  const [error, setError] = useState("");
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [confirm, setConfirm] = useState(false);
  useEffect(() => {
    let current = true;
    api.getTrip(id).then(item => { if (current) setTrip(item); }).catch(err => {
      if (!current) return;
      setError(errorMessage(err));
      setMissing(err instanceof ApiError && err.status === 404);
    });
    return () => { current = false; };
  }, [id, attempt]);

  async function change(action: () => Promise<TripState>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try { setTrip(await action()); setConfirm(false); }
    catch (err) { setError(errorMessage(err)); }
    finally { setBusy(false); }
  }

  if (!trip) {
    if (missing) return <><ErrorNotice>{error}</ErrorNotice><Empty planner>Начните новую прогулку.</Empty></>;
    if (error) return <><ErrorNotice>{error}</ErrorNotice><button className="button secondary" onClick={() => { setError(""); setAttempt(n => n + 1); }}>Повторить загрузку</button></>;
    return <Loading>Открываем прогулку…</Loading>;
  }
  const next = trip.current_route.route[0];
  const awaiting = trip.trip_status === "awaiting_ticket_decision";
  const start = { id: trip.initial_request.start_place_id, x: 80, y: 220, name: "Стартовая точка" };
  const currentName = trip.initial_request.places.find(p => p.id === trip.current_place_id)?.name ?? start.name;
  return <div className="planner-grid">
    <div className="stack">
      <section className="card settings"><h2><Clock3 size={21}/> Ход прогулки</h2>
        <p className="journey-meta">Текущая позиция <strong>{currentName}</strong> <span>{trip.current_time}</span></p>
        <p className="journey-meta">Исходный дедлайн <strong>{trip.deadline}</strong></p>
        {trip.trip_status === "finished" && <p className="notice"><Check size={18}/> Прогулка завершена.</p>}
        {trip.ticket_status === "skipped" && <p className="notice">Билет пропущен с вашего согласия.</p>}
        {trip.ticket_status === "attended" && <p className="notice">Обязательный сеанс посещён.</p>}
        {next && trip.trip_status === "active" && <VisitForm key={next.place_id + next.visit_end} name={next.place_name}
          defaultTime={next.visit_end} minTime={next.is_ticket ? next.visit_end : next.visit_start} disabled={busy}
          onComplete={time => void change(() => api.completeVisit(id, next.place_id, time))}/>}
        {awaiting && <div className="decision"><h3><Ticket size={18}/> Обязательный сеанс недостижим</h3>
          <p>{trip.current_route.explanation} {trip.current_route.lateness_minutes > 0 && <>Опоздание — {trip.current_route.lateness_minutes} мин.</>}</p>
          {confirm ? <div className="stack"><p>Пропустить обязательный сеанс и пересчитать маршрут?</p>
            <button className="button primary" disabled={busy} onClick={() => void change(() => api.skipTicket(id))}>Подтвердить и продолжить</button>
            <button className="button secondary" disabled={busy} onClick={() => setConfirm(false)}>Отмена</button></div>
            : <button className="button secondary" disabled={busy} onClick={() => setConfirm(true)}>Продолжить без билета</button>}
        </div>}
        {trip.trip_status !== "finished" && <button className="button secondary" disabled={busy} onClick={() => void change(() => api.replan(id))}><RefreshCw size={16}/> Пересчитать</button>}
        {busy && <Loading>Обновляем маршрут…</Loading>}{error && <ErrorNotice>{error}</ErrorNotice>}
      </section>
      <section className="card settings"><h2>История посещений</h2>
        {!trip.completed_visits.length ? <p>Завершённых визитов пока нет.</p> :
          <ol className="timeline">{trip.completed_visits.map(visit => <li key={visit.place_id}><span className="stop"><Check size={18}/></span><div>
            <h3>{visit.place_name}</h3><p>{visit.visit_start}–{visit.actual_end_time}{visit.is_ticket && " · Сеанс"}</p></div></li>)}</ol>}
      </section>
    </div>
    <div className="stack"><DistrictMap start={start} request={trip.initial_request} result={trip.current_route} current={trip.current_place_id} visited={trip.visited_place_ids}/><RouteDetails result={trip.current_route}/></div>
  </div>;
}

function VisitForm({ name, defaultTime, minTime, disabled, onComplete }: {
  name: string; defaultTime: string; minTime: string; disabled: boolean; onComplete: (time: string) => void;
}) {
  const [time, setTime] = useState(defaultTime);
  const [error, setError] = useState("");
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!timeIsValid(time) || time < minTime) { setError("Укажите время выхода не раньше " + minTime + "."); return; }
    setError("");
    onComplete(time);
  }
  return <form className="visit-form" onSubmit={submit} noValidate><h3>Следующий визит — {name}</h3>
    <fieldset disabled={disabled}><label>Фактическое время выхода<input type="time" required min={minTime} value={time} onChange={e => setTime(e.target.value)}/></label>
      <button className="button primary full" type="submit"><Check size={18}/> Визит завершён</button></fieldset>
    {error && <ErrorNotice>{error}</ErrorNotice>}
  </form>;
}
