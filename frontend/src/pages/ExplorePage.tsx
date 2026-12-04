import { AddTrainingPlace } from "../components/AddTrainingPlace";
import { useEffect, useState, type FormEvent } from "react";
import { ArrowRight, Clock3, Footprints, RotateCcw, Save } from "lucide-react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { Heading, Loading, ErrorNotice, venueInfo } from "../components/Shared";
import { MapKindPicker } from "../components/MapKindPicker";
import { useMap } from "../hooks/useMap";
import { readEdits, saveEdits, timeIsValid, type MapKind } from "../state";
import type { MapData, Place } from "../types/api";

export default function ExplorePage() {
  const [query, setQuery] = useSearchParams();
  const kind = query.get("map") === "ticket" ? "ticket" : "default";
  const { hash } = useLocation();
  const data = useMap(kind);
  useEffect(() => {
    if (hash && data.map) document.getElementById(hash.slice(1))?.scrollIntoView({ block: "center" });
  }, [hash, data.map]);
  return <div className="shell section"><Heading category="Демонстрационный режим" title="Площадки">Познакомьтесь с площадками и настройте условия прогулки.</Heading>
    <div className="map-kind"><MapKindPicker kind={kind} change={value => setQuery(value === "ticket" ? { map: value } : {})}/></div>
    {data.loading && <Loading/>}
    {data.error && <><ErrorNotice>{data.error}</ErrorNotice><button className="button secondary" onClick={data.retry}>Повторить загрузку</button></>}
    {data.map && data.original && <Editor key={data.key} data={data.map} original={data.original} kind={kind}/>}
  </div>;
}

function Editor({ data, original, kind }: { data: MapData; original: MapData; kind: MapKind }) {
  const [draft, setDraft] = useState(data);
  const navigate = useNavigate();
  const [filter, setFilter] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const edit = (id: string, part: Partial<Place>) => {
    setMessage("");
    setDraft(current => ({ ...current, places: current.places.map(p => p.id === id ? { ...p, ...part } : p) }));
  };
  function save(event: FormEvent) {
    event.preventDefault();
    const invalid = draft.places.find(p => !timeIsValid(p.opening_time) || !timeIsValid(p.closing_time) || p.opening_time >= p.closing_time ||
      !Number.isInteger(p.visit_duration) || p.visit_duration < 1 || p.visit_duration > 1440);
    if (invalid) {
      const field = !timeIsValid(invalid.opening_time) ? "Открытие" : !timeIsValid(invalid.closing_time) || invalid.opening_time >= invalid.closing_time ? "Закрытие" : "Визит, мин";
      setError(invalid.name + " · поле «" + field + "». Проверьте время работы и длительность."); return;
    }
    const invalidEdge = draft.transitions.find(t => !Number.isInteger(t.duration_minutes) || t.duration_minutes < 0 || t.duration_minutes > 1440);
    if (invalidEdge) {
      setError(invalidEdge.from_id + " → " + invalidEdge.to_id + " · введите целое число от 0 до 1440 минут."); return;
    }
    saveEdits(kind, { places: draft.places, transitions: draft.transitions });
    setError("");
    if ((event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "recalculate") {
      navigate("/planner?map=" + kind, { state: { calculate: true } }); return;
    }
    setMessage("Изменения сохранены в этом браузере. Планировщик применит их к выбранному набору.");
  }
  function reset() {
    saveEdits(kind);
    setDraft(original);
    setError("");
    setMessage("Исходные условия восстановлены.");
  }

  return <><form onSubmit={save} noValidate>
    <div className="pills" aria-label="Фильтр по интересам">{[{ id: "", label: "Все площадки" }, ...data.interests].map(i =>
      <button key={i.id} type="button" aria-pressed={filter === i.id} className="pill" onClick={() => setFilter(i.id)}>{i.label}</button>)}</div>
    <div className="venue-grid">
      {draft.places.filter(p => !filter || p.tags.includes(filter)).map(place => <article className="card venue" id={place.id} key={place.id}>
        {venueInfo[place.id] && <img src={venueInfo[place.id].image} alt="" loading="lazy"/>}
        <div className="venue-body"><p className="eyebrow">{place.tags.map(tag => data.interests.find(i => i.id === tag)?.label ?? tag).join(" · ")}</p>
          <h2>{place.name}</h2><p>{venueInfo[place.id]?.description ?? place.description}</p>
          <p className="venue-meta"><Clock3 size={16}/> {place.opening_time || "—"}–{place.closing_time || "—"} <span>· {place.visit_duration || "—"} мин{!place.available && " · Недоступна"}</span></p>
          <details><summary>Изменить условия визита</summary><div className="fields two">
            <label>Открытие<input type="time" value={place.opening_time} onChange={e => edit(place.id, { opening_time: e.target.value })}/></label>
            <label>Закрытие<input type="time" value={place.closing_time} onChange={e => edit(place.id, { closing_time: e.target.value })}/></label>
          </div><label>Визит, мин<input type="number" min="1" max="1440" value={Number.isNaN(place.visit_duration) ? "" : place.visit_duration} onChange={e => edit(place.id, { visit_duration: e.target.valueAsNumber })}/></label>
          <label className="check"><input type="checkbox" checked={place.available} onChange={e => edit(place.id, { available: e.target.checked })}/> Площадка доступна</label></details>
        </div>
      </article>)}
    </div>
    {!draft.places.some(p => !filter || p.tags.includes(filter)) && <p className="notice">В этой категории пока нет площадок.</p>}
    <details className="card transition-card"><summary><Footprints size={19}/> Направленные переходы</summary>
      <p>Изменение одного направления не влияет на обратное.</p>
      <div className="fields transition-grid">{draft.transitions.map((edge, index) => <label key={edge.from_id + ":" + edge.to_id}>
        {edge.from_id} → {edge.to_id}, мин<input type="number" min="0" max="1440" step="1" value={Number.isNaN(edge.duration_minutes) ? "" : edge.duration_minutes} onChange={e => {
          const duration = e.target.valueAsNumber;
          setMessage("");
          setDraft(current => ({ ...current, transitions: current.transitions.map((t, i) => i === index ? { ...t, duration_minutes: duration } : t) }));
        }}/></label>)}</div>
    </details>
    {error && <ErrorNotice>{error}</ErrorNotice>}{message && <p className="notice" role="status">{message}</p>}
    <div className="actions editor-actions"><button className="button primary" type="submit"><Save size={17}/> Сохранить изменения</button>
      <button className="button secondary" disabled={!readEdits(kind) && draft === original} type="button" onClick={reset}><RotateCcw size={16}/> Восстановить исходные</button>
      <button className="button secondary" type="submit" value="recalculate">Сохранить и пересчитать</button>
      <Link className="text-link" to={"/planner?map=" + kind}>К планировщику <ArrowRight size={17}/></Link></div>
  </form><AddTrainingPlace map={draft} add={place => {
    setDraft(current => ({ ...current, places: [...current.places, place], transitions: [...current.transitions,
      { from_id: current.start_point.id, to_id: place.id, duration_minutes: 10 },
      ...current.places.flatMap(p => [
        { from_id: p.id, to_id: place.id, duration_minutes: 5 },
        { from_id: place.id, to_id: p.id, duration_minutes: 5 },
      ]),
    ] }));
    setFilter("");
    setMessage("Площадка добавлена. Сохраните изменения, чтобы использовать её в планировщике.");
  }}/></>;
}
