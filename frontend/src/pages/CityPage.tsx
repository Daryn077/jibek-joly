import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { ArrowRight, Clock3, MapPin, Plus, Route, Search, Ticket as TicketIcon } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { Empty, ErrorNotice, Heading, Loading } from "../components/Shared";
import { RouteDetails } from "../components/RouteDetails";
import CityMap from "../city/CityMap";
import { AddressSearch, CustomPlaceForm, ScheduleEditor } from "../city/PlaceForms";
import { categories, catalogRadius, geocode, loadVenues, pedestrianMatrix, searchNamedVenues, suggestedCities, validPoint, type Category, type City, type Point, type Venue } from "../city/geo";
import { candidateInterest, maxCandidates, saveCityTrip, toApiPlace, validSchedule } from "../city/model";
import { cityApi } from "../services/api";
import { errorMessage, timeIsValid, timeMinutes } from "../state";
import type { RouteRequest, RouteResult, Ticket } from "../types/api";

const pageSize = 18;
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
  async function search(name: string) {
    if (name.trim().length < 2 || searching) return;
    setSearching(true); setSearchError(""); setSuggestions(undefined);
    try {
      const found = await geocode(name);
      if (found.length === 1 || suggestedCities.includes(name) && found[0]) setCity(found[0]);
      else setSuggestions(found);
    } catch (err) { setSearchError(errorMessage(err)); }
    finally { setSearching(false); }
  }
  return <div className="shell section city-page">
    <Heading category="Путешествие по городу" title="Казахстан пешком">Выберите город и места, которые хотите увидеть. Соберите прогулку по реальным пешеходным улицам.</Heading>
    <div className="mode-links"><span aria-current="page">Путешествие по городу</span><Link to="/planner">Демонстрационный режим</Link></div>
    <section className="card city-search">
      <form className="city-selector" onSubmit={e => { e.preventDefault(); void search(query); }}>
        <label>Город<select aria-label="Город" value={suggestedCities.includes(query) ? query : ""} onChange={e => {
          setQuery(e.target.value); if (e.target.value) void search(e.target.value);
        }} disabled={searching}><option value="">Выберите город</option>{suggestedCities.map(name => <option key={name}>{name}</option>)}</select></label>
        <label>Найти другой город<input type="search" value={query} placeholder="Название города" onChange={e => setQuery(e.target.value)}/></label>
        <button className="button primary" type="submit" disabled={searching || query.trim().length < 2}><Search size={17}/> Найти</button>
      </form>
      {searching && <Loading>Ищем город…</Loading>}{searchError && <ErrorNotice>{searchError}</ErrorNotice>}
      {suggestions && (suggestions.length ? <ul className="city-matches">{suggestions.map(match => <li key={match.id}>
        <button className="text-link" onClick={() => { setCity(match); setSuggestions(undefined); }}>{match.name} · {match.lat.toFixed(3)}, {match.lon.toFixed(3)}</button>
      </li>)}</ul> : <p className="notice">Такой город в Казахстане не найден. Проверьте написание.</p>)}
    </section>
    {city ? <CityPlanner key={city.id} city={city}/> : <CityMap venues={[]}/>}
  </div>;
}

interface PlanSnapshot {
  result: RouteResult; request: RouteRequest; start: Point; venues: Venue[]; version: number;
}
function CityPlanner({ city }: { city: City }) {
  const [raw, setRaw] = useState<Venue[]>([]);
  const [profile, setProfile] = useState(readProfile);
  const [found, setFound] = useState<Venue[]>([]);
  const [namedMatches, setNamedMatches] = useState(() => new Map<string, string[]>());
  const [finding, setFinding] = useState(false);
  const [findMessage, setFindMessage] = useState("");
  const [findError, setFindError] = useState("");
  const [loading, setLoading] = useState(true);
  const [catalogError, setCatalogError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [filter, setFilter] = useState<Category | "">("");
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(pageSize);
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
  const [busy, setBusy] = useState<"matrix" | "plan" | "trip">();
  const [error, setError] = useState("");
  const [last, setLast] = useState<PlanSnapshot>();
  const [excluded, setExcluded] = useState<Venue[]>([]);
  const [version, setVersion] = useState(0);
  const resultRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const change = () => setVersion(n => n + 1);

  useEffect(() => {
    let active = true;
    loadVenues(city).then(items => {
      if (active) { setRaw(items); setLoading(false); }
    }).catch(err => {
      if (active) { setCatalogError(errorMessage(err)); setLoading(false); }
    });
    return () => { active = false; };
  }, [city, attempt]);
  const all = useMemo(() => {
    const catalog = new Map([...found, ...raw].map(venue => [venue.id, profile[venue.id] ?? venue]));
    return [...Object.values(profile).filter(p => p.cityId === city.id), ...catalog.values()];
  }, [city.id, profile, raw, found]);
  const normalizedSearch = search.trim().toLocaleLowerCase("ru");
  const shown = all.filter(v => (!filter || v.tags.includes(filter)) &&
    (!normalizedSearch || (v.name + " " + v.description).toLocaleLowerCase("ru").includes(normalizedSearch) || namedMatches.get(normalizedSearch)?.includes(v.id)));
  const ticket = withTicket ? ticketDraft : null;
  const chosen = all.filter(v => selected.includes(v.id));
  const ticketVenue = all.find(v => v.id === ticket?.place_id);
  const eligible = all.filter(v => (!interests.length || v.tags.some(tag => interests.includes(tag))) && v.id !== ticket?.place_id);
  const mapVenues = useMemo(() => {
    if (last) return last.venues;
    return [...new Map([...shown.slice(0, limit), ...chosen, ...(ticketVenue ? [ticketVenue] : [])].map(v => [v.id, v])).values()];
  }, [last, shown, limit, chosen, ticketVenue]);

  async function findNamedPlaces() {
    if (search.trim().length < 3 || finding) return;
    setFinding(true); setFindMessage(""); setFindError("");
    try {
      const results = await searchNamedVenues(search, city);
      setFound(prior => [...new Map([...prior, ...results].map(place => [place.id, place])).values()]);
      setNamedMatches(prior => new Map(prior).set(normalizedSearch, results.map(place => place.id)));
      setFindMessage(results.length ? "Найдено через поиск по карте: " + results.length + "." : "Поиск по карте не нашёл мест. Попробуйте точное название на казахском или английском.");
    } catch (err) { setFindError(errorMessage(err)); }
    finally { setFinding(false); }
  }

  function pickPoint(point: Point) { if (!busy) { setStart(point); change(); } }
  function pickVenue(id: string) {
    if (busy || last) return;
    toggleVenue(id);
  }
  function toggleVenue(id: string) {
    setManual(true);
    setSelected(current => current.includes(id) ? current.filter(value => value !== id) : [...current, id]);
    change();
  }
  function saveVenue(venue: Venue) {
    const isNew = venue.id.startsWith("user_") && !profile[venue.id];
    const next = { ...profile, [venue.id]: isNew ? { ...venue, cityId: city.id } : venue };
    setProfile(next);
    try { localStorage.setItem(profileKey, JSON.stringify(next)); } catch { /* Edits remain available for this session. */ }
    if (isNew) { setSelected(current => [...current, venue.id]); setManual(true); setCustom(false); }
    setEditing("");
    change();
  }
  async function calculate(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError("");
    if (!start || !validPoint(start)) { setError("Укажите начальную точку на карте или найдите адрес."); return; }
    if (budget === null || !Number.isInteger(budget) || budget < 1 ||
        !timeIsValid(begins) || timeMinutes(begins) + budget > 1440) {
      setError("Проверьте время старта и бюджет. Прогулка должна закончиться в пределах дня."); return;
    }
    if (ticket && (!ticketVenue || !timeIsValid(ticket.start_time) || !timeIsValid(ticket.end_time) || ticket.start_time >= ticket.end_time)) {
      setError("Выберите площадку, время начала и окончания сеанса."); return;
    }
    const room = maxCandidates - Number(Boolean(ticketVenue));
    const automatic = eligible.filter(validSchedule).sort((a, b) => distanceFrom(a, start) - distanceFrom(b, start));
    const candidates = manual ? chosen.filter(v => v.id !== ticketVenue?.id) : automatic.slice(0, room);
    const ticketMinutes = ticket ? timeMinutes(ticket.end_time) - timeMinutes(ticket.start_time) : 0;
    const ticketPlace = ticketVenue ? { ...ticketVenue, duration: ticketVenue.duration ?? ticketMinutes } : undefined;
    const venues = [...candidates, ...(ticketPlace ? [ticketPlace] : [])];
    if (!venues.length) {
      setError(manual ? "Выберите площадки в каталоге." : "Для выбранных интересов нет площадок с полным расписанием. Укажите часы работы и длительность визита.");
      return;
    }
    if (venues.length > maxCandidates) {
      setError("Выбрано " + venues.length + " площадок. Оставьте до " + maxCandidates + " кандидатов с учётом билета."); return;
    }
    const unready = venues.filter(v => !validSchedule(v));
    if (unready.length) {
      setError("Заполните параметры посещения для мест: " + unready.map(v => v.name).join(", ") + "."); return;
    }
    setBusy("matrix");
    try {
      const transitions = await pedestrianMatrix(start, venues);
      const request: RouteRequest = { start_place_id: "S", start_time: begins, budget_minutes: budget, interest: candidateInterest,
        places: venues.map(v => toApiPlace(v, v.id !== ticket?.place_id || (manual ? selected.includes(v.id) : !interests.length || v.tags.some(tag => interests.includes(tag))))), transitions, ticket };
      setBusy("plan");
      const result = await cityApi.planRoute(request);
      setLast({ request, result, start, venues, version });
      setExcluded(manual ? [] : eligible.filter(v => !venues.some(item => item.id === v.id)));
      requestAnimationFrame(() => resultRef.current?.scrollIntoView({ block: "start", behavior: "smooth" }));
    } catch (err) { setError(errorMessage(err)); }
    finally { setBusy(undefined); }
  }
  async function beginTrip() {
    if (busy || !last || last.version !== version) return;
    setBusy("trip"); setError("");
    try {
      const trip = await cityApi.startTrip(last.request);
      saveCityTrip(trip.id, { city, start: last.start, venues: last.venues });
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
          <p>{manual ? "Выбрано мест: " + chosen.length + ". " : "С расписанием по вашим интересам: " + eligible.filter(validSchedule).length + ". "}
            В одном расчёте до {maxCandidates} площадок с учётом билета.</p>
          <label className="check"><input type="checkbox" checked={withTicket} onChange={e => { setWithTicket(e.target.checked); change(); }}/> <TicketIcon size={16}/> У меня есть билет</label>
          {ticket && <div className="ticket-fields">
            <label>Площадка мероприятия<select value={ticket.place_id} onChange={e => { setTicketDraft({ ...ticket, place_id: e.target.value }); change(); }}>
              <option value="">Выберите место</option>{all.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}</select></label>
            <div className="fields two"><label>Начало сеанса<input type="time" value={ticket.start_time} onChange={e => { setTicketDraft({ ...ticket, start_time: e.target.value }); change(); }}/></label>
              <label>Конец сеанса<input type="time" value={ticket.end_time} onChange={e => { setTicketDraft({ ...ticket, end_time: e.target.value }); change(); }}/></label></div>
          </div>}
          <button className="button primary full" type="submit"><Route size={17}/> Построить маршрут</button>
        </fieldset>
        {busy && <Loading>{busy === "matrix" ? "Считаем переходы по пешеходной сети…" : busy === "trip" ? "Открываем прогулку…" : "Запрашиваем оптимальный маршрут…"}</Loading>}
        {error && <ErrorNotice>{error}</ErrorNotice>}
        {last && last.version !== version && <p className="notice">На карте сохранён предыдущий расчёт. Постройте маршрут с новыми условиями.</p>}
      </form>
      <div className="stack" ref={resultRef}>
        <CityMap city={city} start={last?.start ?? (start && validPoint(start) ? start : undefined)} venues={mapVenues} picked={selected}
          result={last?.result} ticket={last ? last.request.ticket : ticket} selectStart={busy ? undefined : pickPoint} toggleVenue={last || busy ? undefined : pickVenue}/>
        {last && <RouteDetails result={last.result} request={last.request}/>}
        {last?.result.status === "ok" && last.version === version &&
          <button className="button primary start-button" type="button" disabled={Boolean(busy)} onClick={() => void beginTrip()}>Начать прогулку <ArrowRight size={17}/></button>}
        {excluded.length > 0 && <details className="card settings"><summary>Не вошли в автоматическую подборку ({excluded.length})</summary>
          <ul className="city-omissions">{excluded.map(v => <li key={v.id}>{v.name} — {validSchedule(v) ? "в первую очередь выбраны места ближе к старту" : "нужно подтвердить часы и длительность"}</li>)}</ul></details>}
      </div>
    </div>
    <section className="city-catalog">
      <div className="section-title"><div><p className="eyebrow">{city.name}</p><h2>Куда заглянуть</h2></div>
        <button className="button secondary" type="button" disabled={Boolean(busy)} onClick={() => setCustom(!custom)} aria-expanded={custom}><Plus size={19}/> Добавить своё место</button></div>
      {custom && <div className="card settings"><CustomPlaceForm city={city} onSave={saveVenue}/></div>}
      <div className="catalog-tools fields two"><label>Поиск по местам<input type="search" placeholder="Название или адрес" value={search} onChange={e => { setSearch(e.target.value); setLimit(pageSize); }}/></label>
        <label>Категория<select aria-label="Категория" value={filter} onChange={e => { setFilter(e.target.value as Category | ""); setLimit(pageSize); }}>
          <option value="">Все категории</option>{Object.entries(categories).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label></div>
      {(catalogError || (search.trim().length >= 3 && !shown.length)) && <button className="button secondary" type="button" disabled={finding || search.trim().length < 3} onClick={() => void findNamedPlaces()}><Search size={17}/> Найти это место на карте</button>}
      {finding && <Loading>Ищем объект по названию…</Loading>}{findMessage && <p className="notice" role="status">{findMessage}</p>}{findError && <ErrorNotice>{findError}</ErrorNotice>}
      <p className="catalog-summary">{shown.length} найдено · в радиусе {catalogRadius / 1000} км от центра · выбранных {selected.length}</p>
      {loading && <Loading>Загружаем культурные места OpenStreetMap…</Loading>}
      {catalogError && <><ErrorNotice>{catalogError}</ErrorNotice><button className="button secondary" type="button" onClick={() => {
        setCatalogError(""); setLoading(true); setAttempt(n => n + 1);
      }}>Повторить поиск мест</button></>}
      {!loading && !catalogError && !shown.length && <Empty>Места по этому запросу не найдены. Измените фильтр или добавьте своё место.</Empty>}
      <div className="city-venues">{shown.slice(0, limit).map(venue => {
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
      {shown.length > limit && <button className="button secondary load-more" onClick={() => setLimit(n => n + pageSize)}>Показать ещё</button>}
    </section>
  </>;
}

function distanceFrom(point: Point, start: Point) {
  const longitude = (point.lon - start.lon) * Math.cos(start.lat * Math.PI / 180);
  return Math.hypot(point.lat - start.lat, longitude);
}
