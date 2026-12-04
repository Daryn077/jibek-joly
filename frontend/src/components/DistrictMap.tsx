import { useId, useState } from "react";
import { ArrowRight, Check, CircleDot, Clock3, Footprints, Ticket, X } from "lucide-react";
import type { CompletedVisit, MapData, RouteResult, RouteRequest } from "../types/api";

type Point = MapData["start_point"];
type Link = { a: Point; b: Point };
const emptyVisits: CompletedVisit[] = [];
const gardens = [[45,118],[96,108],[165,70],[215,380],[109,337],[236,206],[408,220],[453,257],[505,67],[630,239],[530,399],[400,402]];

function curve({ a, b }: Link) {
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  if (!length) return { path: "", x: a.x, y: a.y };
  const dx = (b.x - a.x) / length;
  const dy = (b.y - a.y) / length;
  const inset = Math.min(41, length * 0.24);
  const bend = Math.min(28, length * 0.18);
  const cx = (a.x + b.x) / 2 - dy * bend;
  const cy = (a.y + b.y) / 2 + dx * bend;
  return {
    path: `M ${a.x + dx * inset} ${a.y + dy * inset} Q ${cx} ${cy} ${b.x - dx * inset} ${b.y - dy * inset}`,
    x: (a.x + b.x + 2 * cx) / 4,
    y: (a.y + b.y + 2 * cy) / 4,
  };
}

export function DistrictMap({ start, request, result, current, visited = [], visits = emptyVisits }: {
  start: Point; request: RouteRequest; result?: RouteResult; current?: string; visited?: string[]; visits?: CompletedVisit[];
}) {
  const grid = useId();
  const arrow = useId();
  const historyArrow = useId();
  const title = useId();
  const description = useId();
  const [selection, select] = useState<string | null>(null);
  const points = [start, ...request.places];
  const byId = new Map(points.map(point => [point.id, point]));
  const active = current ?? start.id;
  const historyIds = visits.length ? visits.map(visit => visit.place_id) : visited;
  const chosen = byId.get(selection ?? active) ?? start;
  const venue = request.places.find(p => p.id === chosen.id);
  const stops = result?.route ?? [];
  const planned = new Map(stops.map((stop, index) => [stop.place_id, { stop, index }]));
  const excluded = result?.excluded_places.find(item => item.place_id === chosen.id);
  const activeTicket = result?.ticket_status !== "skipped" ? request.ticket : null;
  const selectedTicket = activeTicket?.place_id === chosen.id ? activeTicket : null;
  const lastVisit = visits.find(visit => visit.place_id === chosen.id);
  const seen = new Set<string>();
  const paths = request.transitions.flatMap(edge => {
    const a = byId.get(edge.from_id);
    const b = byId.get(edge.to_id);
    const id = JSON.stringify([edge.from_id, edge.to_id].sort());
    if (!a || !b || seen.has(id)) return [];
    seen.add(id);
    return [{ a, b, id }];
  });
  const segments = stops.flatMap((stop, index) => {
    const a = byId.get(index ? stops[index - 1].place_id : active);
    const b = byId.get(stop.place_id);
    return a && b ? [{ id: stop.place_id, ...curve({ a, b }), time: stop.travel_minutes }] : [];
  });
  const history = historyIds.flatMap((id, index) => {
    const a = byId.get(index ? historyIds[index - 1] : start.id);
    const b = byId.get(id);
    return a && b ? [{ id, ...curve({ a, b }) }] : [];
  });
  const xMin = Math.min(...points.map(p => p.x), 35) - 65;
  const yMin = Math.min(...points.map(p => p.y), 75) - 66;
  const width = Math.max(...points.map(p => p.x), 615) + 70 - xMin;
  const height = Math.max(...points.map(p => p.y), 385) + 54 - yMin;
  const order = stops.map(stop => stop.place_id).join(" → ");
  const blocked = result?.status === "ticket_unreachable";

  return <section className="card map-card district-card" aria-label="Схема культурного квартала">
    <div className="map-top district-head">
      <div><p className="eyebrow">Условная SVG-схема</p><h2>Культурный квартал</h2></div>
      <span className={"district-route-label" + (blocked ? " blocked" : "")} aria-live="polite">
        <Footprints size={16}/>{order || (blocked ? "Ожидается решение по билету" : result ? "Нет следующих остановок" : "Выберите параметры маршрута")}
      </span>
    </div>
    <svg className="district-svg" viewBox={[xMin, yMin, width, height].join(" ")} role="group" aria-labelledby={title + " " + description}>
      <title id={title}>Интерактивная схема культурного квартала</title>
      <desc id={description}>{order ? "Остановки " + order + ". " : ""}Откройте площадку, чтобы узнать время визита и состояние.</desc>
      <defs>
        <pattern id={grid} width="23" height="23" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1" fill="#a1ae98" opacity=".45"/></pattern>
        <marker id={arrow} markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0 0L8 4L0 8Z" fill="#146347"/></marker>
        <marker id={historyArrow} markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto"><path d="M0 0L7 3.5L0 7Z" fill="#637d69"/></marker>
      </defs>
      <rect x={xMin} y={yMin} width={width} height={height} fill="#e8ecdc"/>
      <rect x={xMin} y={yMin} width={width} height={height} fill={"url(#" + grid + ")"}/>
      <g aria-hidden="true">
        <rect x={xMin + 14} y={yMin + 14} width={width - 28} height={height - 28} rx="24" stroke="#aab69f" strokeWidth="1.2" fill="none"/>
        {gardens.map(([x,y]) => <g key={x + ":" + y} transform={`translate(${x} ${y})`}><circle r="15" fill="#d8e1cd"/><circle cx="-3" cy="-3" r="9" fill="#aabf9e"/><circle cx="6" cy="4" r="5" fill="#bdceb0"/></g>)}
        {paths.map(({ a, b, id }) => <path key={id} d={`M${a.x} ${a.y}L${b.x} ${b.y}`} stroke="#f9f4e7" strokeWidth="10" fill="none"/>)}
        <path d="M48 49l8-8 8 8-8 8zm21 0 5-5 5 5-5 5zm-36 0 5-5 5 5-5 5z" fill="none" stroke="#9d8254" strokeWidth="1.2"/>
      </g>
      {history.map(({ id, path }) => <path key={id} className="district-history" d={path} markerEnd={"url(#" + historyArrow + ")"} aria-hidden="true"/>)}
      {segments.map(({ id, path }) => <g key={id} aria-hidden="true">
        <path className="district-track-halo" d={path}/><path className="district-track" d={path} markerEnd={"url(#" + arrow + ")"}/>
      </g>)}
      {segments.map(({ id, x, y, time }) => <g className="district-time" key={id} transform={`translate(${x} ${y})`} aria-hidden="true">
        <rect x="-29" y="-13" width="58" height="26" rx="13"/><text textAnchor="middle" dominantBaseline="central">{time} мин</text>
      </g>)}
      {points.map(point => {
        const unavailable = "available" in point && !point.available;
        const ticket = activeTicket?.place_id === point.id;
        const done = historyIds.includes(point.id);
        const plannedStop = planned.get(point.id);
        const excluded = !done && result?.excluded_places.some(item => item.place_id === point.id && item.reason !== "already_visited");
        const position = point.id === active;
        const selected = chosen.id === point.id;
        const classes = ["map-point", "district-point", ticket && "is-ticket", done && "is-visited", unavailable && "is-unavailable",
          position && "is-current", excluded && "is-excluded", plannedStop && "is-route", selected && "is-selected"].filter(Boolean).join(" ");
        const status = [position && "текущая позиция", done && "посещено", unavailable && "недоступно",
          ticket && "обязательный сеанс", excluded && "исключено из маршрута", plannedStop && "остановка " + (plannedStop.index + 1)].filter(Boolean).join(", ");
        return <g className={classes} key={point.id} transform={`translate(${point.x} ${point.y})`}
          role="button" tabIndex={0} aria-label={[point.id + " · " + point.name, status].filter(Boolean).join(", ")}
          aria-pressed={selected} onClick={() => select(point.id)} onKeyDown={event => {
            if (event.key === "Enter" || event.key === " ") { event.preventDefault(); select(point.id); }
          }}>
          <rect x="-39" y="-37" width="78" height="76" rx="21" fill="transparent"/>
          <path className="district-building" d={point.id === start.id ? "M-27-20H27V21H-27Z" : "M-36-10L0-33 36-10V27H-36Z"}/>
          {position && <circle className="district-current-ring" r="30"/>}
          {selected && <circle className="district-selection" r="39"/>}
          <circle className="district-dot" r="20"/>
          <text className="district-id" textAnchor="middle" dominantBaseline="central">{point.id}</text>
          <text className="district-name" textAnchor="middle" y="51">{point.id === start.id ? "Старт" : point.name.length > 24 ? point.name.slice(0, 22) + "…" : point.name}</text>
          {(plannedStop || done || unavailable || ticket || excluded) && <g transform="translate(28 -24)">
            <circle className="district-badge" r="13"/>
            <text className="district-badge-text" textAnchor="middle" dominantBaseline="central">{plannedStop ? plannedStop.index + 1 : done ? "✓" : unavailable ? "×" : ticket ? "★" : "−"}</text>
          </g>}
        </g>;
      })}
    </svg>
    <div className="map-bottom district-bottom">
      <ul className="district-legend" aria-label="Легенда карты">
        <li><ArrowRight size={15}/> Маршрут</li><li><CircleDot size={15}/> Позиция</li>
        <li><Check size={15}/> Посещено</li><li><span aria-hidden="true">−</span> Исключено</li><li><X size={15}/> Недоступно</li>
        <li className="ticket-text"><Ticket size={15}/> Билет</li><li><span className="district-dash"/> Пройдено</li>
      </ul>
      <div className="district-picker" aria-label="Площадки на схеме">{points.map(point =>
        <button key={point.id} type="button" aria-pressed={chosen.id === point.id} onClick={() => select(point.id)}>
          <strong>{point.id}</strong> {point.id === start.id ? "Старт" : point.name}
        </button>)}</div>
      <div className="district-inspector" aria-live="polite">
        <strong>{chosen.name}</strong>
        <span><Clock3 size={15}/>{lastVisit ? "Посещено " + lastVisit.visit_start + "–" + lastVisit.actual_end_time
          : venue ? venue.opening_time + "–" + venue.closing_time + " · " + venue.visit_duration + " мин" : "Вход в квартал"}</span>
        {planned.get(chosen.id) && <span>Визит {planned.get(chosen.id)?.stop.visit_start}–{planned.get(chosen.id)?.stop.visit_end}</span>}
        {selectedTicket && <span className="ticket-text"><Ticket size={15}/> Сеанс {selectedTicket.start_time}–{selectedTicket.end_time}</span>}
        {excluded && excluded.reason !== "already_visited" && <span>{excluded.message}</span>}
      </div>
    </div>
  </section>;
}
