import { cityGateway } from "../services/cityApi";
import { useState, type FormEvent } from "react";
import { Plus, Search } from "lucide-react";
import { ErrorNotice, Loading } from "../components/Shared";
import { errorMessage } from "../state";
import { categories, validPoint, type Category, type City, type Point, type Venue } from "./geo";
import { validSchedule } from "./model";

export function AddressSearch({ city, onPick }: { city: City; onPick: (point: Point) => void }) {
  const [query, setQuery] = useState("");
  const [matches, setMatches] = useState<City[]>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function find() {
    if (query.trim().length < 3 || busy) return;
    setBusy(true); setError(""); setMatches(undefined);
    try { setMatches(await cityGateway.addresses(city.id, query.trim())); }
    catch (err) { setError(errorMessage(err)); }
    finally { setBusy(false); }
  }
  return <div className="address-search">
    <label>Поиск адреса<input type="search" placeholder="Улица и номер дома" value={query} onChange={e => setQuery(e.target.value)}
      onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); void find(); } }}/></label>
    <button className="button secondary" type="button" disabled={busy || query.trim().length < 3} onClick={() => void find()}><Search size={16}/> Найти адрес</button>
    {busy && <Loading/>}{error && <ErrorNotice>{error}</ErrorNotice>}
    {matches && (matches.length ? <ul className="address-results">{matches.map(item => <li key={item.id}>
      <button type="button" className="text-link" onClick={() => { onPick(item); setMatches(undefined); }}>{item.name}</button></li>)}</ul> :
      <p className="notice">Адрес не найден. Можно указать координаты вручную.</p>)}
  </div>;
}

function ScheduleFields({ value, change }: { value: Venue; change: (value: Venue) => void }) {
  return <div className="fields place-schedule">
    <label>Открытие<input type="time" value={value.opens} required onChange={e => change({ ...value, opens: e.target.value })}/></label>
    <label>Закрытие<input type="time" value={value.closes} required onChange={e => change({ ...value, closes: e.target.value })}/></label>
    <label>Визит, мин<input type="number" min="1" max="1440" required value={value.duration ?? ""} onChange={e => change({
      ...value, duration: Number.isNaN(e.target.valueAsNumber) ? null : e.target.valueAsNumber,
    })}/></label>
  </div>;
}

export function ScheduleEditor({ venue, onSave }: { venue: Venue; onSave: (venue: Venue) => void }) {
  const [draft, setDraft] = useState(venue);
  const [error, setError] = useState("");
  function submit(e: FormEvent) {
    e.preventDefault();
    if (!validSchedule(draft)) { setError("Укажите часы работы в пределах дня и длительность визита."); return; }
    onSave(draft);
  }
  return <form className="stack" onSubmit={submit}>
    {venue.hours && <small>Расписание OSM: {venue.hours}</small>}
    <ScheduleFields value={draft} change={setDraft}/>
    <button className="button secondary" type="submit">Сохранить расписание</button>
    {error && <ErrorNotice>{error}</ErrorNotice>}
  </form>;
}

export function CustomPlaceForm({ city, onSave }: { city: City; onSave: (venue: Venue) => void }) {
  const [draft, setDraft] = useState<Venue>({ id: "", name: "", tags: ["museum"], description: "",
    lat: NaN, lon: NaN, opens: "", closes: "", duration: null });
  const [error, setError] = useState("");
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!draft.name.trim() || !validPoint(draft) || !validSchedule(draft)) {
      setError("Укажите название, корректные координаты, часы работы и длительность визита."); return;
    }
    onSave({ ...draft, name: draft.name.trim(), id: "user_" + crypto.randomUUID().replaceAll("-", "").slice(0, 23) });
  }
  return <form className="stack custom-form" onSubmit={submit}>
    <div className="fields two"><label>Название места<input required maxLength={120} value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })}/></label>
      <label>Категория<select value={draft.tags[0]} onChange={e => setDraft({ ...draft, tags: [e.target.value as Category] })}>
        {Object.entries(categories).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label></div>
    <AddressSearch city={city} onPick={point => setDraft(current => ({ ...current, lat: point.lat, lon: point.lon }))}/>
    <div className="fields two"><label>Широта места<input required type="number" step="any" min="-90" max="90"
      value={Number.isNaN(draft.lat) ? "" : draft.lat} onChange={e => setDraft({ ...draft, lat: e.target.valueAsNumber })}/></label>
      <label>Долгота места<input required type="number" step="any" min="-180" max="180"
        value={Number.isNaN(draft.lon) ? "" : draft.lon} onChange={e => setDraft({ ...draft, lon: e.target.valueAsNumber })}/></label></div>
    <ScheduleFields value={draft} change={setDraft}/>
    {error && <ErrorNotice>{error}</ErrorNotice>}
    <button className="button primary" type="submit"><Plus size={17}/> Добавить место</button>
  </form>;
}
