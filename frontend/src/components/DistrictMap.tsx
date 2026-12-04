import { useId, useState } from "react";
import { MapPin } from "lucide-react";
import type { MapData, RouteResult, RouteRequest } from "../types/api";

export function DistrictMap({ start, request, result, current, visited = [] }: {
  start: MapData["start_point"]; request: RouteRequest; result?: RouteResult; current?: string; visited?: string[];
}) {
  const pattern = useId();
  const arrow = useId();
  const [selection, select] = useState<string | null>(null);
  const points = [start, ...request.places];
  const active = current ?? start.id;
  const chosen = points.find(p => p.id === selection);
  const venue = request.places.find(p => p.id === selection);
  const xMin = Math.min(...points.map(p => p.x), 80) - 65;
  const yMin = Math.min(...points.map(p => p.y), 80) - 50;
  const width = Math.max(...points.map(p => p.x), 560) + 70 - xMin;
  const height = Math.max(...points.map(p => p.y), 360) + 63 - yMin;
  const segments = result?.route.flatMap((stop, index, route) => {
    const a = points.find(p => p.id === (index ? route[index - 1].place_id : active));
    const b = points.find(p => p.id === stop.place_id);
    if (!a || !b) return [];
    const distance = Math.hypot(a.x - b.x, a.y - b.y) || 1;
    const dx = (b.x - a.x) / distance;
    const dy = (b.y - a.y) / distance;
    const offset = Math.min(36, distance / 3);
    return [{ id: stop.place_id, a, b, path: "M " + (a.x + dx * offset) + " " + (a.y + dy * offset) + " L " + (b.x - dx * offset) + " " + (b.y - dy * offset), time: stop.travel_minutes }];
  }) ?? [];
  return <section className="card map-card"><div className="map-top"><div><p className="eyebrow">Схема квартала</p><h2>Карта маршрута</h2></div><MapPin size={23}/></div>
    <svg viewBox={[xMin, yMin, width, height].join(" ")} role="group" aria-label="Интерактивная карта культурного квартала">
      <defs><pattern id={pattern} width="28" height="28" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1" fill="#aebda4"/></pattern>
        <marker id={arrow} markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0 0L8 4L0 8Z" fill="#28705a"/></marker></defs>
      <rect x={xMin} y={yMin} width={width} height={height} fill="#e8ecdd"/>
      <rect x={xMin} y={yMin} width={width} height={height} fill={"url(#" + pattern + ")"}/>
      <g aria-hidden="true">
        <path d="M20 220H610 M320 65V370 M560 125V370 M270 140H565 M290 320H580" stroke="#fcf8ed" strokeWidth="36" strokeLinecap="round" fill="none"/>
        <path d="M20 220H610 M320 65V370 M560 125V370 M270 140H565 M290 320H580" stroke="#c4c6ad" strokeWidth="1.5" strokeDasharray="5 7" fill="none"/>
        {[[150,105],[184,122],[220,105],[398,175],[440,167],[470,185],[125,310],[146,335],[196,305],[451,360],[481,381]].map(([x,y]) =>
          <g key={x}><circle cx={x} cy={y} r="12" fill="#c3d0b7"/><circle cx={x-2} cy={y-2} r="7" fill="#a1b598"/></g>)}
        <path d="M75 48l5 15-5-3-5 3z" fill="#426658"/><text x="75" y="44" textAnchor="middle" fontSize="12" fill="#426658">С</text>
      </g>
      {segments.map(({ id, a, b, path, time }) => <g key={id} aria-hidden="true">
        <path d={path} stroke="#fffaf0" strokeWidth="9" fill="none" strokeLinecap="round"/>
        <path d={path} stroke="#28705a" strokeWidth="3.5" fill="none" markerEnd={"url(#" + arrow + ")"}/>
        <g transform={"translate(" + ((a.x + b.x) / 2 + 22) + " " + ((a.y + b.y) / 2 - 12) + ")"}>
          <rect x="-24" y="-12" width="48" height="23" rx="11" fill="#fffaf0" stroke="#c4c6ad"/><text textAnchor="middle" dominantBaseline="central" fontSize="14" fontWeight="700" fill="#123d32">{time} мин</text>
        </g></g>)}
      {points.map(point => {
        const unavailable = "available" in point && !point.available;
        const ticket = request.ticket?.place_id === point.id;
        const done = visited.includes(point.id);
        const onRoute = result?.route_ids.includes(point.id);
        const color = unavailable ? "#6e766e" : ticket && !done ? "#8d611f" : onRoute || point.id === active ? "#123d32" : "#486456";
        return <g className="map-point" key={point.id} transform={"translate(" + point.x + " " + point.y + ")"}
          role="button" tabIndex={0} aria-label={point.name + (point.id === active ? ", текущая позиция" : "") + (ticket ? ", билет" : "") + (done ? ", посещено" : "") + (unavailable ? ", недоступно" : "")}
          aria-pressed={selection === point.id} onClick={() => select(point.id)} onKeyDown={e => {
            if (e.key === "Enter" || e.key === " ") { e.preventDefault(); select(point.id); }
          }}>
          {point.id !== start.id && <path d="M-42 -9 L0 -34 L42 -9 V29 H-42 Z" fill={ticket ? "#e8d5a9" : "#f7f3ea"} stroke={color} strokeWidth="2" opacity={unavailable ? 0.6 : 1}/>}
          {(point.id === active || selection === point.id) && <circle r="28" fill="none" stroke={color} strokeWidth="2" strokeDasharray="3 3"/>}
          <circle r="19" fill={color} stroke="#fff" strokeWidth="2"/>
          <text textAnchor="middle" dominantBaseline="central" fill="white" fontSize="16" fontWeight="700">{done ? "✓" : point.id}</text>
          <text y="50" textAnchor={point.id === start.id ? "start" : "middle"} x={point.id === start.id ? -35 : 0} fontSize="15" fontWeight="700" fill="#203e32" stroke="#e8ecdd" strokeWidth="4" paintOrder="stroke">{point.id === start.id ? "Старт" : point.name}</text>
        </g>;
      })}
    </svg>
    <div className="map-bottom"><p className="map-legend"><span>◎ Текущая позиция</span><span>→ Маршрут</span><span>✓ Посещено</span><span className="ticket-text">● Билет</span><span className="muted">● Недоступно</span></p>
      <p aria-live="polite">{chosen ? <><strong>{chosen.name}</strong>{venue ? " · " + venue.opening_time + "–" + venue.closing_time + (venue.available ? "" : " · недоступно") : " · вход в квартал"}
        {request.ticket?.place_id === chosen.id && " · Сеанс " + request.ticket.start_time + "–" + request.ticket.end_time}</> : "Нажмите на площадку, чтобы увидеть её расписание."}</p></div>
  </section>;
}
