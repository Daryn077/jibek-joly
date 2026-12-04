import { useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { LocateFixed, MapPin } from "lucide-react";
import { DistrictMap } from "../components/DistrictMap";
import { ErrorNotice, Loading } from "../components/Shared";
import { errorMessage } from "../state";
import type { RouteResult, Ticket } from "../types/api";
import { categories, countryCenter, pedestrianGeometry, tileUrl, type City, type Point, type Venue } from "./geo";
import { toApiPlace } from "./model";

interface Props {
  city?: City; start?: Point; venues: Venue[]; picked?: string[]; ticket?: Ticket | null;
  result?: RouteResult; currentId?: string; visited?: string[]; unavailableIds?: string[]; showLocation?: boolean;
  selectStart?: (point: Point) => void; toggleVenue?: (id: string) => void;
}
const latLng = (p: Point): L.LatLngTuple => [p.lat, p.lon];
function popup(title: string, text: string, link?: string) {
  const content = document.createElement("div");
  const heading = document.createElement("strong");
  heading.textContent = title;
  const body = document.createElement("p");
  body.textContent = text;
  content.append(heading, body);
  if (link) {
    const source = document.createElement("a");
    source.href = link;
    source.target = "_blank";
    source.rel = "noreferrer";
    source.textContent = "Открыть в OpenStreetMap";
    content.append(source);
  }
  return content;
}

function symbol(text: string, style: string) {
  return L.divIcon({
    className: "geo-pin " + style,
    html: text,
    iconSize: [32, 32], iconAnchor: [16, 16], popupAnchor: [0, -17],
  });
}
const attribution = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · <a href="https://www.openstreetmap.org/fixthemap">Исправить карту</a> · <a href="https://routing.openstreetmap.de/about.html">OSRM/FOSSGIS</a>';

export default function CityMap({ city, start, venues, picked, ticket, result, currentId, visited, unavailableIds, showLocation, selectStart, toggleVenue }: Props) {
  const node = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const lastView = useRef("");
  const allowPick = useRef<((point: Point) => void) | undefined>(selectStart);
  const [picking, setPicking] = useState(false);
  const [gps, setGps] = useState<Point>();
  const [locationError, setLocationError] = useState("");
  const selecting = useRef(false);
  const [tileFault, setTileFault] = useState(false);
  const [fallback, setFallback] = useState(false);
  const [retry, setRetry] = useState(0);
  const [geometry, setGeometry] = useState<{ key: string; line?: [number, number][]; error?: string }>();
  const origin = venues.find(p => p.id === currentId) ?? start;
  const stops = result?.route ?? [];
  const path = origin && stops.length ? [origin, ...stops.flatMap(s => {
    const venue = venues.find(p => p.id === s.place_id);
    return venue ? [venue] : [];
  })] : [];
  const pathKey = JSON.stringify(path.map(({ lat, lon }) => ({ lat, lon })));
  const walk = useMemo(() => JSON.parse(pathKey) as Point[], [pathKey]);
  const shape = geometry?.key === pathKey ? geometry : undefined;
  const line = shape?.line;

  useEffect(() => { allowPick.current = selectStart; }, [selectStart]);
  useEffect(() => {
    if (!node.current || fallback) return;
    const instance = L.map(node.current, { scrollWheelZoom: false, preferCanvas: true }).setView(latLng(countryCenter), 5);
    map.current = instance;
    const base = L.tileLayer(tileUrl, { attribution, maxZoom: 19, detectRetina: false });
    let failures = 0;
    base.on("tileerror", () => {
      failures += 1;
      if (failures >= 2) setTileFault(true);
    });
    base.on("tileload", () => { failures = 0; });
    base.addTo(instance);
    layer.current = L.layerGroup().addTo(instance);
    instance.on("click", ({ latlng }: L.LeafletMouseEvent) => {
      if (!selecting.current || !allowPick.current) return;
      allowPick.current({ lat: latlng.lat, lon: latlng.lng });
      selecting.current = false;
      setPicking(false);
    });
    const observer = new ResizeObserver(() => instance.invalidateSize({ pan: false }));
    observer.observe(node.current);
    return () => {
      observer.disconnect();
      instance.remove();
      map.current = null;
      layer.current = null;
      lastView.current = "";
    };
  }, [fallback, retry]);

  useEffect(() => {
    if (walk.length < 2) return;
    let active = true;
    pedestrianGeometry(walk).then(line => { if (active) setGeometry({ key: pathKey, line }); })
      .catch(error => { if (active) setGeometry({ key: pathKey, error: errorMessage(error) }); });
    return () => { active = false; };
  }, [pathKey, walk, retry]);

  useEffect(() => {
    const instance = map.current;
    const markers = layer.current;
    if (!instance || !markers) return;
    markers.clearLayers();
    if (line?.length) {
      L.polyline(line, { color: "#f8f5e8", weight: 8, interactive: false }).addTo(markers);
      L.polyline(line, { color: "#197252", weight: 5, interactive: false }).addTo(markers);
      const count = Math.min(5, Math.max(1, stops.length));
      const step = Math.max(1, Math.floor((line.length - 1) / (count + 1)));
      for (let i = step; i < line.length - 1 && i <= count * step; i += step) {
        const a = instance.project(line[i], 15);
        const b = instance.project(line[i + 1], 15);
        const deg = Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI;
        L.marker(line[i], { interactive: false, keyboard: false,
          icon: L.divIcon({ className: "geo-direction", html: '<span style="transform:rotate(' + deg + 'deg)">➜</span>', iconSize: [21, 21], iconAnchor: [11, 11] }) }).addTo(markers);
      }
    }
    if (start) {
      L.marker(latLng(start), { icon: symbol("⌖", currentId && currentId !== "S" ? "start" : "current"), title: "Старт" })
        .bindPopup(popup("Начальная точка", start.lat.toFixed(5) + ", " + start.lon.toFixed(5))).addTo(markers);
    }
    if (gps) L.marker(latLng(gps), { icon: symbol("◎", "gps"), title: "GPS-позиция", zIndexOffset: 300 })
      .bindPopup(popup("Ваше местоположение", "Позиция устройства")).addTo(markers);
    venues.forEach(venue => {
      const position = stops.findIndex(stop => stop.place_id === venue.id);
      const stop = stops[position];
      const isDone = visited?.includes(venue.id);
      const hasTicket = venue.id === ticket?.place_id;
      const isPicked = picked?.includes(venue.id);
      const unavailable = unavailableIds?.includes(venue.id);
      const classes = [currentId === venue.id && "current", isDone && "done", hasTicket && "ticket",
        (isPicked || stop) && "selected", unavailable && "unavailable"].filter(Boolean).join(" ");
      const marker = L.marker(latLng(venue), { icon: symbol(isDone ? "✓" : stop ? String(position + 1) : hasTicket ? "★" : "•", classes),
        title: venue.name, alt: venue.name, zIndexOffset: stop || hasTicket ? 200 : 0 });
      const information = [venue.tags.map(tag => categories[tag]).join(", "),
        unavailable && "Недоступно",
        venue.opens && venue.closes && venue.opens + "–" + venue.closes,
        hasTicket && "Сеанс " + ticket.start_time + "–" + ticket.end_time,
        stop && "Пешком " + stop.travel_minutes + " мин · прибытие " + stop.arrival_time + " · визит " + stop.visit_start + "–" + stop.visit_end,
      ].filter(Boolean).join(" · ");
      const content = popup(venue.name, information || venue.description || "Площадка прогулки", venue.source);
      if (toggleVenue) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "geo-popup-button";
        button.textContent = isPicked ? "Убрать из выбора" : "Выбрать место";
        button.addEventListener("click", () => toggleVenue(venue.id));
        content.append(button);
      }
      marker.bindPopup(content).addTo(markers);
      if (stop) marker.bindTooltip("Пешком " + stop.travel_minutes + " мин", { direction: "top", offset: [0, -16] });
    });
    const signature = (city ? city.id + ":" + city.lat + ":" + city.lon : "country") + (result ? pathKey + Boolean(line) : "");
    if (signature !== lastView.current) {
      if (line?.length) instance.fitBounds(L.latLngBounds(line), { padding: [32, 32], maxZoom: 16, animate: false });
      else if (walk.length > 1) instance.fitBounds(L.latLngBounds(walk.map(latLng)), { padding: [32, 32], maxZoom: 16, animate: false });
      else instance.setView(latLng(city ?? countryCenter), city ? 13 : 5, { animate: false });
      lastView.current = signature;
    }
  }, [city, start, venues, picked, ticket, result, stops, visited, currentId, fallback, retry, line, pathKey, walk, toggleVenue, gps, unavailableIds]);

  function locate() {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      const point = { lat: coords.latitude, lon: coords.longitude };
      if (allowPick.current) allowPick.current(point);
      else setGps(point);
      map.current?.setView(latLng(point), 15);
      setLocationError("");
    }, () => setLocationError(selectStart ? "Позиция недоступна. Укажите старт на карте или найдите адрес." : "Позиция устройства недоступна. На карте отмечена текущая площадка."), { timeout: 8000, maximumAge: 60000 });
  }
  const schematicVenues = venues.filter(v => result?.route_ids.includes(v.id) || v.id === ticket?.place_id ||
    v.id === currentId || visited?.includes(v.id) || picked?.includes(v.id));
  return <section className="card geo-card">
    <div className="geo-head"><div><p className="eyebrow">{city?.name ?? "Казахстан"}</p><h2>{fallback ? "Схема остановок" : "Карта города"}</h2></div>
      <div className="actions">
        {selectStart && !fallback && <button className="button secondary" type="button" aria-pressed={picking} onClick={() => {
          selecting.current = !picking;
          setPicking(!picking);
        }}><MapPin size={17}/>{picking ? "Укажите старт на карте" : "Старт на карте"}</button>}
        {(selectStart || showLocation) && !fallback && navigator.geolocation && <button className="button secondary" type="button" onClick={locate}><LocateFixed size={17}/> Моё местоположение</button>}
      </div>
    </div>
    {fallback ? <DistrictMap start={{ id: "S", name: "Старт", x: 80, y: 220 }}
      request={{ start_place_id: "S", interest: "city_candidate", start_time: "00:00", budget_minutes: 1, transitions: [],
        places: schematicVenues.map((v, i) => ({ ...toApiPlace(v, true), available: !unavailableIds?.includes(v.id), x: 235 + (i % 3) * 175, y: 105 + Math.floor(i / 3) * 125 })), ticket: ticket ?? null }}
      result={result} current={currentId} visited={visited}/>
      : <div className={"geo-map" + (picking ? " choosing" : "")} ref={node} role="region" aria-label="Интерактивная карта OpenStreetMap"/>}
    <div className="geo-caption">
      {tileFault && !fallback && <ErrorNotice>Фон OpenStreetMap загрузился не полностью. Маркеры доступны, можно открыть схему остановок.</ErrorNotice>}
      {locationError && <ErrorNotice>{locationError}</ErrorNotice>}
      {!fallback && walk.length > 1 && !shape && <Loading>Загружаем пешеходный путь…</Loading>}
      {!fallback && shape?.error && <ErrorNotice>{shape.error} Расписание доступно отдельно.</ErrorNotice>}
      <div className="actions">
        {(shape?.error || tileFault || fallback) && <button className="text-link" type="button" onClick={() => {
          selecting.current = false; setPicking(false); setFallback(!fallback);
        }}>{fallback ? "Вернуться к OpenStreetMap" : "Открыть схему остановок"}</button>}
        {(shape?.error || tileFault) && <button className="text-link" type="button" onClick={() => {
          setTileFault(false); setGeometry(undefined); setRetry(n => n + 1);
        }}>Повторить загрузку карты</button>}
      </div>
      <p><a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a> · <a href="https://www.openstreetmap.org/fixthemap">Исправить карту</a> · <a href="https://routing.openstreetmap.de/about.html">Пешком по данным OSRM/FOSSGIS</a></p>
    </div>
  </section>;
}
