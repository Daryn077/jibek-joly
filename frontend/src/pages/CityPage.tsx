import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowRight, Clock3, MapPin, Plus, Route, Search, Ticket as TicketIcon } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { Empty, ErrorNotice, Heading, Loading } from "../components/Shared";
import { RouteDetails } from "../components/RouteDetails";
import CityMap from "../city/CityMap";
import { AddressSearch, CustomPlaceForm, ScheduleEditor } from "../city/PlaceForms";
import { categories, validPoint, type Category, type City, type Point, type Venue } from "../city/geo";
import { saveCityTrip, validSchedule } from "../city/model";
import { cityGateway, cityMocked } from "../services/cityApi";
import { mockExample } from "../mocks/city";
import { errorMessage, timeIsValid, timeMinutes } from "../state";
import type { CityPlan, CityPlanRequest } from "../types/city";
import type { Ticket } from "../types/api";

const pageSize = cityMocked ? 2 : 18;
type LocalVenues = Record<string, Venue>;
const profileKey = "jibek-city-place-edits-v1";
function readProfile(): LocalVenues {
  try { return JSON.parse(localStorage.getItem(profileKey) ?? "{}"); }
  catch { return {}; }
}

export default function CityPage() {
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<City[]>();
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [city, setCity] = useState<City>();
  const [cityList, setCityList] = useState<City[]>([]);
  const [listAttempt, setListAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    cityGateway.cities().then(items => { if (active) setCityList(items); })
      .catch(err => { if (active) setSearchError(errorMessage(err)); });
    return () => { active = false; };
  }, [listAttempt]);
  async function search(name: string) {
    if (name.trim().length < 2 || searching) return;
    setSearching(true); setSearchError(""); setSuggestions(undefined);
    try {
      const found = await cityGateway.cities(name.trim());
      if (found.length === 1) setCity(found[0]);
      else setSuggestions(found);
    } catch (err) { setSearchError(errorMessage(err)); }
    finally { setSearching(false); }
  }
  return <div className="shell section city-page">
    <Heading category="Путешествие по городу" title="Казахстан пешком">Выберите город и места, которые хотите увидеть. Выберите начало прогулки и посмотрите маршрут на карте.</Heading>
    <div className="mode-links"><span aria-current="page">Путешествие по городу</span><Link to="/planner">Демонстрационный режим</Link></div>
    {cityMocked && <p className="notice" role="status">Mock API · Площадки, адреса, расписание и линия маршрута условные.</p>}
    <section className="card city-search">
      <form className="city-selector" onSubmit={e => { e.preventDefault(); void search(query); }}>
        <label>Город<select aria-label="Город" value={city?.id ?? ""} onChange={e => {
          setCity([...cityList, ...(suggestions ?? [])].find(item => item.id === e.target.value));
        }} disabled={searching}><option value="">Выберите город</option>{[...new Map([...cityList, ...(city ? [city] : [])].map(item => [item.id, item])).values()].map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label>Найти другой город<input type="search" value={query} placeholder="Название города" onChange={e => setQuery(e.target.value)}/></label>
        <button className="button primary" type="submit" disabled={searching || query.trim().length < 2}><Search size={17}/> Найти</button>
      </form>
      {searching && <Loading>Ищем город…</Loading>}{searchError && <><ErrorNotice>{searchError}</ErrorNotice><button className="text-link" type="button" onClick={() => { setSearchError(""); setListAttempt(n => n + 1); }}>Обновить список городов</button></>}
      {suggestions && (suggestions.length ? <ul className="city-matches">{suggestions.map(match => <li key={match.id}>
        <button className="text-link" onClick={() => { setCity(match); setSuggestions(undefined); }}>{match.name} · {match.lat.toFixed(3)}, {match.lon.toFixed(3)}</button>
      </li>)}</ul> : <p className="notice">Такой город в Казахстане не найден. Проверьте написание.</p>)}
    </section>
    {city ? <CityPlanner key={city.id} city={city}/> : <CityMap venues={[]}/>}
  </div>;
}

type PlanSnapshot = CityPlan & { request: CityPlanRequest; version: number };
function CityPlanner({ city }: { city: City }) {
  const [raw, setRaw] = useState<Venue[]>([]);
  const [profile, setProfile] = useState(readProfile);
  const [loading, setLoading] = useState(true);
  const [catalogError, setCatalogError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [filter, setFilter] = useState<Category | "">("");
  const [search, setSearch] = useState("");
  const [catalogQuery, setCatalogQuery] = useState("");
  const [cursor, setCursor] = useState<string>();
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [known, setKnown] = useState<Record<string, Venue>>({});
  const [selected, setSelected] = useState<string[]>([]);
  const [manual, setManual] = useState(true);
  const [interests, setInterests] = useState<Category[]>([]);
  const [start, setStart] = useState<Point>();
  const [begins, setBegins] = useState("10:00");
  const [budget, setBudget] = useState<number | null>(180);
  const [withTicket, setWithTicket] = useState(false);
  const [ticketDraft, setTicketDraft] = useState<Ticket>({ place_id: "", start_time: "", end_time: "" });
  const [editing, setEditing] = useState("");
  const [custom, setCustom] = useState(false);
  const [busy, setBusy] = useState<"plan" | "trip">();
  const [error, setError] = useState("");
  const [last, setLast] = useState<PlanSnapshot>();

  const [version, setVersion] = useState(0);
  const resultRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const change = () => setVersion(n => n + 1);

  useEffect(() => {
    let active = true;
    cityGateway.venues(city.id, { q: catalogQuery, category: filter || undefined, cursor, limit: pageSize }).then(page => {
      if (!active) return;
      setRaw(prior => cursor ? [...new Map([...prior, ...page.items].map(v => [v.id, v])).values()] : page.items);
      setKnown(prior => ({ ...prior, ...Object.fromEntries(page.items.map(v => [v.id, v])) }));
      setNextCursor(page.next_cursor);
      setLoading(false);
    }).catch(err => {
      if (active) { setCatalogError(errorMessage(err)); setLoading(false); }
    });
    return () => { active = false; };
  }, [city.id, catalogQuery, filter, cursor, attempt]);
  const local = Object.values(profile).filter(v => v.cityId === city.id && v.id.startsWith("user_"));
  const all = { ...known, ...Object.fromEntries(local.map(v => [v.id, v])) };
  const shown = [
    ...local.filter(v => (!filter || v.tags.includes(filter)) && v.name.toLocaleLowerCase("ru").includes(catalogQuery.toLocaleLowerCase("ru"))),
    ...raw.map(v => profile[v.id] ?? v),
  ];
  const ticket = withTicket ? ticketDraft : null;
  const chosen = selected.flatMap(id => all[id] ? [profile[id] ?? all[id]] : []);
  const ticketVenue = ticket ? profile[ticket.place_id] ?? all[ticket.place_id] : undefined;
  const mapVenues = [...new Map([...shown, ...chosen, ...(ticketVenue ? [ticketVenue] : []), ...(last?.venues ?? [])].map(v => [v.id, v])).values()];
  const ticketOptions = [...new Map([...shown, ...chosen, ...(ticketVenue ? [ticketVenue] : [])].map(v => [v.id, v])).values()];

  function resetCatalog() {
    setRaw([]);
    setCursor(undefined);
    setNextCursor(null);
    setCatalogError("");
    setLoading(true);
    setAttempt(n => n + 1);
  }

  function pickPoint(point: Point) { if (!busy) { setStart(point); change(); } }
  function pickVenue(id: string) {
    if (busy) return;
    toggleVenue(id);
  }
  function toggleVenue(id: string) {
    setManual(true);
    setSelected(current => current.includes(id) ? current.filter(value => value !== id) : [...current, id]);
    change();
  }
  function saveVenue(venue: Venue) {
    const isNew = venue.id.startsWith("user_") && !profile[venue.id];
    const next = { ...profile, [venue.id]: { ...venue, cityId: city.id } };
    setProfile(next);
    try { localStorage.setItem(profileKey, JSON.stringify(next)); } catch { /* Edits remain available for this session. */ }
    if (isNew) { setSelected(current => [...current, venue.id]); setManual(true); setCustom(false); }
    setEditing("");
    change();
  }
  async function requestPlan(request: CityPlanRequest, revision: number) {
    setBusy("plan");
    setError("");
    try {
      const plan = await cityGateway.plan(request);
      setLast({ ...plan, request, version: revision });
      requestAnimationFrame(() => resultRef.current?.scrollIntoView({ block: "start", behavior: "smooth" }));
    } catch (err) { setError(errorMessage(err)); }
    finally { setBusy(undefined); }
  }

  function calculate(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!start || !validPoint(start)) { setError("Укажите начальную точку на карте или найдите адрес."); return; }
    if (budget === null || !Number.isInteger(budget) || budget < 1 ||
        !timeIsValid(begins) || timeMinutes(begins) + budget > 1440) {
      setError("Проверьте время старта и бюджет. Прогулка должна закончиться в пределах дня."); return;
    }
    if (ticket && (!ticket.place_id || !timeIsValid(ticket.start_time) || !timeIsValid(ticket.end_time) || ticket.start_time >= ticket.end_time)) {
      setError("Выберите площадку, время начала и окончания сеанса."); return;
    }
    if (manual && !selected.length && !ticket) { setError("Выберите площадки в каталоге."); return; }
    const selection: CityPlanRequest["selection"] = manual ? { mode: "manual", venue_ids: selected } : { mode: "automatic", interests };
    const venue_overrides = Object.values(profile).filter(v => v.cityId === city.id &&
      (!manual || selected.includes(v.id) || ticket?.place_id === v.id));
    void requestPlan({ city_id: city.id, start, start_time: begins, budget_minutes: budget, selection, venue_overrides, ticket }, version);
  }

  function showExample() {
    const { start, time, budget, venueIds } = mockExample;
    const revision = version + 1;
    setVersion(revision); setStart(start); setBegins(time); setBudget(budget); setSelected(venueIds); setManual(true); setWithTicket(false);
    void requestPlan({ city_id: city.id, start, start_time: time, budget_minutes: budget,
      selection: { mode: "manual", venue_ids: venueIds }, venue_overrides: [], ticket: null }, revision);
  }
  async function beginTrip() {
    if (busy || !last?.plan_id || last.version !== version) return;
    setBusy("trip"); setError("");
    try {
      const trip = await cityGateway.startTrip(last.plan_id);
      saveCityTrip(trip.id, { city, start: last.request.start, venues: last.venues });
      navigate("/city/trip/" + encodeURIComponent(trip.id));
    } catch (err) { setError(errorMessage(err)); }
    finally { setBusy(undefined); }
  }

  return <>
    <div className="city-workspace">
      <form className="card settings city-settings" onSubmit={calculate} noValidate>
        <h2><Route size={21}/> Условия прогулки</h2>
        <fieldset disabled={Boolean(busy)}>
          <p className="city-start"><MapPin size={17}/> {start && validPoint(start) ? start.lat.toFixed(5) + ", " + start.lon.toFixed(5) : "Старт не выбран"}</p>
          {!start && <button className="text-link" type="button" onClick={() => pickPoint(city)}>Начать в центре города</button>}
          <details><summary>Указать адрес или координаты старта</summary>
            <AddressSearch city={city} onPick={pickPoint}/>
            <div className="fields two"><label>Широта старта<input type="number" min="-90" max="90" step="any" value={start && Number.isFinite(start.lat) ? start.lat : ""}
              onChange={e => { setStart({ lat: e.target.valueAsNumber, lon: start?.lon ?? NaN }); change(); }}/></label>
              <label>Долгота старта<input type="number" min="-180" max="180" step="any" value={start && Number.isFinite(start.lon) ? start.lon : ""}
                onChange={e => { setStart({ lat: start?.lat ?? NaN, lon: e.target.valueAsNumber }); change(); }}/></label></div>
          </details>
          <div className="fields two"><label>Время старта<input type="time" required value={begins} onChange={e => { setBegins(e.target.value); change(); }}/></label>
            <label>Бюджет, мин<input type="number" min="1" max="1440" step="1" required value={budget ?? ""} onChange={e => {
              setBudget(Number.isNaN(e.target.valueAsNumber) ? null : e.target.valueAsNumber); change();
            }}/></label></div>
          <label>Подбор площадок<select value={manual ? "manual" : "auto"} onChange={e => { setManual(e.target.value === "manual"); change(); }}>
            <option value="manual">Выберу самостоятельно</option><option value="auto">Подобрать по интересам</option></select></label>
          {!manual && <div className="city-interests" aria-label="Интересы">{Object.entries(categories).map(([id, label]) =>
            <button key={id} type="button" className="pill" aria-pressed={interests.includes(id as Category)} onClick={() => {
              setInterests(current => current.includes(id as Category) ? current.filter(tag => tag !== id) : [...current, id as Category]); change();
            }}>{label}</button>)}</div>}
          <p>{manual ? "Выбрано мест: " + selected.length : "Кандидатов подберёт командный API."}</p>
          <label className="check"><input type="checkbox" checked={withTicket} onChange={e => { setWithTicket(e.target.checked); change(); }}/> <TicketIcon size={16}/> У меня есть билет</label>
          {ticket && <div className="ticket-fields">
            <label>Площадка мероприятия<select value={ticket.place_id} onChange={e => { setTicketDraft({ ...ticket, place_id: e.target.value }); change(); }}>
              <option value="">Выберите место</option>{ticketOptions.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}</select></label>
            <div className="fields two"><label>Начало сеанса<input type="time" value={ticket.start_time} onChange={e => { setTicketDraft({ ...ticket, start_time: e.target.value }); change(); }}/></label>
              <label>Конец сеанса<input type="time" value={ticket.end_time} onChange={e => { setTicketDraft({ ...ticket, end_time: e.target.value }); change(); }}/></label></div>
          </div>}
          <button className="button primary full" type="submit"><Route size={17}/> Построить маршрут</button>
        </fieldset>
        {cityMocked && city.id === mockExample.cityId && <button className="button secondary" type="button" disabled={Boolean(busy)} onClick={showExample}>Показать mock-маршрут</button>}
        {busy && <Loading>{busy === "trip" ? "Открываем прогулку…" : "Запрашиваем оптимальный маршрут…"}</Loading>}
        {error && <ErrorNotice>{error}</ErrorNotice>}
        {last && last.version !== version && <p className="notice">На карте сохранён предыдущий расчёт. Постройте маршрут с новыми условиями.</p>}
      </form>
      <div className="stack" ref={resultRef}>
        <CityMap city={city} start={last?.request.start ?? (start && validPoint(start) ? start : undefined)} venues={mapVenues} picked={selected}
          result={last?.result} geometry={last?.geometry} mock={cityMocked} ticket={last ? last.request.ticket : ticket} selectStart={busy ? undefined : pickPoint} toggleVenue={busy ? undefined : pickVenue}/>
        {last && <RouteDetails result={last.result} ticket={last.request.ticket}/>}
        {last?.plan_id && last.result.status === "ok" && last.version === version &&
          <button className="button primary start-button" type="button" disabled={Boolean(busy)} onClick={() => void beginTrip()}>Начать прогулку <ArrowRight size={17}/></button>}

      </div>
    </div>
    <section className="city-catalog">
      <div className="section-title"><div><p className="eyebrow">{city.name}</p><h2>Куда заглянуть</h2></div>
        <button className="button secondary" type="button" disabled={Boolean(busy)} onClick={() => setCustom(!custom)} aria-expanded={custom}><Plus size={19}/> Добавить своё место</button></div>
      {custom && <div className="card settings"><CustomPlaceForm city={city} onSave={saveVenue}/></div>}
      <form className="catalog-tools fields two" onSubmit={e => { e.preventDefault(); setCatalogQuery(search.trim()); resetCatalog(); }}>
        <label>Поиск по местам<input type="search" placeholder="Название или адрес" value={search} onChange={e => setSearch(e.target.value)}/></label>
        <label>Категория<select aria-label="Категория" value={filter} onChange={e => { setFilter(e.target.value as Category | ""); resetCatalog(); }}>
          <option value="">Все категории</option>{Object.entries(categories).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
        <button className="button secondary" type="submit"><Search size={17}/> Найти места</button>
      </form>
      <p className="catalog-summary">{shown.length} показано · выбрано {selected.length}</p>
      {loading && <Loading>Загружаем площадки…</Loading>}
      {catalogError && <><ErrorNotice>{catalogError}</ErrorNotice><button className="button secondary" type="button" onClick={() => {
        setCatalogError(""); setLoading(true); setAttempt(n => n + 1);
      }}>Повторить поиск мест</button></>}
      {!loading && !catalogError && !shown.length && <Empty>Места по этому запросу не найдены. Измените фильтр или добавьте своё место.</Empty>}
      <div className="city-venues">{shown.map(venue => {
        const checked = selected.includes(venue.id);
        return <article key={venue.id} className={"card city-venue" + (checked ? " picked" : "")}>
          <div className="city-venue-title"><p className="eyebrow">{venue.tags.map(tag => categories[tag]).join(" · ")}</p>
            <h3>{venue.name}</h3></div>
          {venue.description && !venue.id.startsWith("user_") && <p>{venue.description}</p>}
          <p className="venue-meta"><Clock3 size={16}/>{validSchedule(venue) ? venue.opens + "–" + venue.closes + " · " + venue.duration + " мин" : "Уточните часы и длительность"}</p>
          <div className="actions">
            <button className={checked ? "button primary" : "button secondary"} type="button" disabled={Boolean(busy)} aria-pressed={checked} onClick={() => toggleVenue(venue.id)}>
              {checked ? "Выбрано" : "Выбрать"}</button>
            <button className="text-link" type="button" disabled={Boolean(busy)} onClick={() => setEditing(id => id === venue.id ? "" : venue.id)} aria-expanded={editing === venue.id}>Расписание</button>
          </div>
          {editing === venue.id && <ScheduleEditor key={venue.id} venue={venue} onSave={saveVenue}/>}
          {venue.source && <a className="source-link" href={venue.source} target="_blank" rel="noreferrer">OpenStreetMap ↗</a>}
        </article>;
      })}</div>
      {nextCursor && !loading && !catalogError && <button className="button secondary load-more" onClick={() => { setLoading(true); setCursor(nextCursor); }}>Показать ещё</button>}
    </section>
  </>;
}
