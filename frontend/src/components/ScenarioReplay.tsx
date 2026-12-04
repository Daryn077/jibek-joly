import { useState, type FormEvent } from "react";
import { RefreshCw } from "lucide-react";
import { teamApi } from "../services/api";
import { errorMessage, timeIsValid } from "../state";
import type { RouteRequest, RouteResult } from "../types/api";
import { ErrorNotice, Loading } from "./Shared";
import { RouteDetails } from "./RouteDetails";

export function scenarioRequest(input: unknown): RouteRequest | null {
  if (typeof input === "string") {
    try { return scenarioRequest(JSON.parse(input)); } catch { return null; }
  }
  if (!input || typeof input !== "object") return null;
  if ("request" in input) return scenarioRequest(input.request);
  const item = input as Partial<RouteRequest>;
  return typeof item.start_time === "string" && typeof item.budget_minutes === "number" &&
    typeof item.interest === "string" && typeof item.start_place_id === "string" &&
    Array.isArray(item.places) && item.places.every(p => typeof p?.id === "string") &&
    Array.isArray(item.transitions) && item.transitions.every(edge => typeof edge?.from_id === "string" && typeof edge?.to_id === "string") &&
    (item.ticket === null || typeof item.ticket?.place_id === "string") ? item as RouteRequest : null;
}

export function ScenarioReplay({ request }: { request: RouteRequest }) {
  const [edge, setEdge] = useState(0);
  const [minutes, setMinutes] = useState<number | null>(request.transitions[0]?.duration_minutes ?? null);
  const [start, setStart] = useState(request.ticket?.start_time ?? "");
  const [end, setEnd] = useState(request.ticket?.end_time ?? "");
  const [result, setResult] = useState<RouteResult>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function run(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (request.transitions.length && (minutes === null || !Number.isInteger(minutes) || minutes < 0 || minutes > 1440)) {
      setError("Введите длительность перехода от 0 до 1440 минут."); return;
    }
    if (request.ticket && (!timeIsValid(start) || !timeIsValid(end) || start >= end)) { setError("Проверьте время сеанса."); return; }
    setBusy(true); setError("");
    const updated: RouteRequest = {
      ...request,
      ticket: request.ticket ? { ...request.ticket, start_time: start, end_time: end } : null,
      transitions: request.transitions.map((value, index) => index === edge && minutes !== null ? { ...value, duration_minutes: minutes } : value),
    };
    try { setResult(await teamApi.planRoute(updated)); }
    catch (err) { setError(errorMessage(err)); }
    finally { setBusy(false); }
  }
  return <section className="card settings replay">
    <h2>Пересчёт сценария</h2>
    <p>Расчёт выполняется методом глобальной оптимизации через командный API. Опубликованные результаты сохраняются.</p>
    <form onSubmit={run} noValidate><fieldset disabled={busy}>
      {request.transitions.length > 0 && <div className="fields two">
        <label>Направленный переход<select value={edge} onChange={e => {
          const index = Number(e.target.value);
          setEdge(index); setMinutes(request.transitions[index].duration_minutes);
        }}>{request.transitions.map((item, i) => <option key={item.from_id + ":" + item.to_id} value={i}>{item.from_id} → {item.to_id}</option>)}</select></label>
        <label>Время перехода, мин<input type="number" min="0" max="1440" value={minutes ?? ""} onChange={e => setMinutes(Number.isNaN(e.target.valueAsNumber) ? null : e.target.valueAsNumber)}/></label>
      </div>}
      {request.ticket && <div className="fields two">
        <label>Начало сеанса<input type="time" value={start} required onChange={e => setStart(e.target.value)}/></label>
        <label>Конец сеанса<input type="time" value={end} required onChange={e => setEnd(e.target.value)}/></label>
      </div>}
      <button className="button primary" type="submit"><RefreshCw size={16}/> Повторить расчёт C</button>
    </fieldset></form>
    {busy && <Loading/>}{error && <ErrorNotice>{error}</ErrorNotice>}
    {result && <RouteDetails result={result}/>}
  </section>;
}
