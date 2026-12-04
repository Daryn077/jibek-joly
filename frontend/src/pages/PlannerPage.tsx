import { useEffect, useState, type FormEvent } from "react";
import { ArrowRight, Route, Settings2 } from "lucide-react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../services/api";
import { DistrictMap } from "../components/DistrictMap";
import { ErrorNotice, Heading, Loading } from "../components/Shared";
import { MapKindPicker } from "../components/MapKindPicker";
import { RouteDetails } from "../components/RouteDetails";
import { TicketDecision } from "../components/TicketDecision";
import { useMap } from "../hooks/useMap";
import { errorMessage, timeIsValid, timeMinutes, toRequest, tripKey, type MapKind } from "../state";
import type { MapData, RouteRequest, RouteResult, Ticket } from "../types/api";

const demoTicket = { place_id: "B", start_time: "10:40", end_time: "11:00" };
export default function PlannerPage() {
  const [query, setQuery] = useSearchParams();
  const kind = query.get("map") === "ticket" ? "ticket" : "default";
  const data = useMap(kind);
  const { state } = useLocation();
  return <div className="shell section">
    <Heading category="Культурный квартал" title="Планировщик">Соберите маршрут по площадкам A, B, C и D. Схема показывает последовательность остановок и время переходов.</Heading>
    {data.loading && <Loading>Загружаем культурный квартал…</Loading>}
    {data.error && <><ErrorNotice>{data.error}</ErrorNotice><button className="button secondary" onClick={data.retry}>Повторить загрузку</button></>}
    {data.map && <Planner key={data.key} map={data.map} calculateOnOpen={state?.calculate === true} kind={kind} changeKind={value => setQuery(value === "ticket" ? { map: value } : {})}/>}
  </div>;
}

function Planner({ map, kind, changeKind, calculateOnOpen }: { map: MapData; calculateOnOpen: boolean; kind: MapKind; changeKind: (kind: MapKind) => void }) {
  const [request, setRequest] = useState(() => toRequest(map));
  const [ticketDraft, setTicketDraft] = useState<Ticket>(() => map.ticket ?? (map.places.some(p => p.id === "B") ? demoTicket : {
    ...demoTicket, place_id: map.places[0].id,
  }));
  const [last, setLast] = useState<{ request: RouteRequest; result: RouteResult; revision: number }>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<"plan" | "trip" | undefined>(calculateOnOpen ? "plan" : undefined);
  const navigate = useNavigate();
  useEffect(() => {
    if (!calculateOnOpen) return;
    let active = true;
    const input = toRequest(map);
    setRequest(input);
    api.planRoute(input).then(result => {
      if (active) setLast({ request: input, result, revision: 1 });
    }).catch(err => { if (active) setError(errorMessage(err)); })
      .finally(() => { if (active) setBusy(undefined); });
    return () => { active = false; };
  }, [calculateOnOpen, map]);
  const update = (part: Partial<RouteRequest>) => setRequest(current => ({ ...current, ...part }));
  const updateTicket = (part: Partial<Ticket>) => {
    const updated = { ...ticketDraft, ...part };
    setTicketDraft(updated);
    update({ ticket: updated });
  };

  async function calculate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError("");
    if (!timeIsValid(request.start_time) || !Number.isInteger(request.budget_minutes) ||
        request.budget_minutes < 1 || timeMinutes(request.start_time) + request.budget_minutes > 1440) {
      setError("Поля «Время старта» и «Бюджет, мин» должны задавать прогулку в пределах дня. Бюджет — целое число минут.");
      return;
    }
    if (request.ticket && (!timeIsValid(request.ticket.start_time) || !timeIsValid(request.ticket.end_time) ||
        request.ticket.start_time >= request.ticket.end_time)) {
      setError("Поле «Конец сеанса» должно содержать время позже поля «Начало сеанса».");
      return;
    }
    await runPlan(request);
  }

  async function runPlan(input: RouteRequest, skipConfirmed = false) {
    setBusy("plan"); setError("");
    try {
      const result = await api.planRoute(input);
      setLast(previous => ({ request: input, result, revision: (previous?.revision ?? 0) + 1 }));
      if (skipConfirmed) setRequest(input);
    }
    catch (err) { setError(errorMessage(err)); }
    finally { setBusy(undefined); }
  }

  async function start() {
    if (busy || !last || last.request !== request) return;
    setBusy("trip");
    setError("");
    try {
      const trip = await api.startTrip(last.request);
      localStorage.setItem(tripKey, trip.id);
      navigate("/trip/" + encodeURIComponent(trip.id));
    } catch (err) { setError(errorMessage(err)); }
    finally { setBusy(undefined); }
  }

  return <div className="planner-grid">
    <form className="card settings" onSubmit={calculate}>
      <h2><Settings2 size={21}/> Параметры</h2>
      <fieldset disabled={Boolean(busy)}>
        <MapKindPicker kind={kind} change={changeKind}/>
        <div className="fields two"><label>Время старта<input type="time" required value={request.start_time} onChange={e => update({ start_time: e.target.value })}/></label>
          <label>Бюджет, мин<input type="number" min="1" max="1440" step="1" required value={Number.isNaN(request.budget_minutes) ? "" : request.budget_minutes} onChange={e => update({ budget_minutes: e.target.valueAsNumber })}/></label></div>
        <label>Интерес<select value={request.interest} onChange={e => update({ interest: e.target.value })}>{map.interests.map(i => <option key={i.id} value={i.id}>{i.label}</option>)}</select></label>
        <label className="check"><input type="checkbox" checked={Boolean(request.ticket)} onChange={e => update({ ticket: e.target.checked ? ticketDraft : null })}/> Обязательный билет</label>
        {request.ticket && <div className="ticket-fields"><label>Площадка сеанса<select value={ticketDraft.place_id} onChange={e => updateTicket({ place_id: e.target.value })}>{map.places.map(p => <option value={p.id} key={p.id}>{p.name}</option>)}</select></label>
          <div className="fields two"><label>Начало сеанса<input type="time" required value={ticketDraft.start_time} onChange={e => updateTicket({ start_time: e.target.value })}/></label>
            <label>Конец сеанса<input type="time" required value={ticketDraft.end_time} onChange={e => updateTicket({ end_time: e.target.value })}/></label></div></div>}
        <button className="button primary full" type="submit"><Route size={18}/> Построить маршрут</button>
      </fieldset>
      <Link className="text-link" to={"/explore?map=" + kind}>Настроить площадки и переходы <ArrowRight size={16}/></Link>
      {busy && <Loading>{busy === "plan" ? "Строим маршрут…" : "Запускаем прогулку…"}</Loading>}
      {error && <ErrorNotice>{error}</ErrorNotice>}
    </form>
    <div className="stack"><DistrictMap start={map.start_point} request={last?.request ?? request} result={last?.result}/>
      {last && last.request !== request && <p className="notice">На карте предыдущий расчёт. Постройте маршрут с новыми параметрами.</p>}
      {last && <RouteDetails result={last.result} request={last.request}/>}
      {last?.result.status === "ticket_unreachable" && last.request === request && request.ticket &&
        <TicketDecision key={last.revision} result={last.result} busy={Boolean(busy)} onConfirm={() => void runPlan({ ...request, ticket: null }, true)}/>}
      {last?.result.status === "ok" && last.request === request &&
        <button className="button primary start-button" disabled={Boolean(busy)} onClick={() => void start()}>Начать прогулку <ArrowRight size={18}/></button>}
    </div>
  </div>;
}
