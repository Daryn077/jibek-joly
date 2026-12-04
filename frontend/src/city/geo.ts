import type { Transition } from "../types/api";

export type Point = { lat: number; lon: number };
export type City = Point & { id: string; name: string };
export const categories = {
  museum: "Музеи", theatre: "Театры", music: "Музыка", history: "История", architecture: "Архитектура",
  art: "Искусство", crafts: "Ремёсла", park: "Парки", gallery: "Галереи", landmark: "Достопримечательности",
} as const;
export type Category = keyof typeof categories;
export type Venue = Point & {
  id: string; name: string; tags: Category[]; description: string; source?: string; hours?: string; cityId?: string;
  opens: string; closes: string; duration: number | null;
};
export const suggestedCities = ["Астана", "Алматы", "Караганда", "Туркестан", "Шымкент", "Тараз", "Актобе", "Костанай", "Павлодар", "Семей", "Усть-Каменогорск", "Актау", "Атырау", "Кызылорда", "Кокшетау"];
export const countryCenter: Point = { lat: 48, lon: 67 };
export const tileUrl = import.meta.env.VITE_OSM_TILE_URL || "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const geocoder = (import.meta.env.VITE_GEOCODER_URL || "https://photon.komoot.io").replace(/\/$/, "");
const overpass = import.meta.env.VITE_OVERPASS_URL || "https://overpass-api.de/api/interpreter";
const routing = (import.meta.env.VITE_FOOT_ROUTING_URL || "https://routing.openstreetmap.de/routed-foot").replace(/\/$/, "");
const cachePrefix = "jibek-geo-v1:";
const pending = new Map<string, Promise<unknown>>();
let lastRoutingRequest = 0;
let routingQueue = Promise.resolve();
const day = 86_400_000;

function store<T>(key: string, value: T, expires: number) {
  try {
    const keys = Object.keys(localStorage).filter(item => item.startsWith(cachePrefix));
    if (keys.length >= 36) {
      const oldest = keys.map(item => {
        try { return { item, expires: JSON.parse(localStorage.getItem(item) ?? "{}").expires ?? 0 }; }
        catch { return { item, expires: 0 }; }
      }).sort((a, b) => a.expires - b.expires)[0];
      localStorage.removeItem(oldest.item);
    }
    localStorage.setItem(key, JSON.stringify({ value, expires }));
  } catch { /* The browser may restrict persistent storage. */ }
}

async function cached<T>(key: string, read: () => Promise<T>, ttl = day): Promise<T> {
  const storageKey = cachePrefix + key;
  let saved: { value: T; expires: number } | null = null;
  try { saved = JSON.parse(localStorage.getItem(storageKey) ?? "null"); } catch { /* Cache miss. */ }
  if (saved && saved.expires >= Date.now()) return saved.value;
  const current = pending.get(key);
  if (current) return current as Promise<T>;
  const request = read().then(value => {
    store(storageKey, value, Date.now() + ttl);
    return value;
  }).finally(() => pending.delete(key));
  pending.set(key, request);
  return request;
}

async function get<T>(url: string, name: string) {
  let response: Response;
  try { response = await fetch(url, { signal: AbortSignal.timeout(32_000) }); }
  catch { throw new Error(name + " не отвечает. Проверьте подключение и повторите запрос."); }
  if (!response.ok) throw new Error(name + " вернул ошибку HTTP " + response.status + ". Повторите запрос позже.");
  try { return await response.json() as T; }
  catch { throw new Error(name + " вернул неполный или некорректный ответ. Повторите запрос позже."); }
}

export function validPoint(point: Point) {
  return Number.isFinite(point.lat) && Number.isFinite(point.lon) && Math.abs(point.lat) <= 90 && Math.abs(point.lon) <= 180;
}

type Feature = {
  geometry?: { coordinates: number[] };
  properties: { osm_id?: number; osm_type?: string; osm_key?: string; name?: string; city?: string; street?: string; housenumber?: string; countrycode?: string; type?: string; osm_value?: string };
};
export function geocode(query: string, city?: City): Promise<City[]> {
  const q = query.trim();
  const params = new URLSearchParams({ q, countrycode: "KZ", limit: "10" });
  if (city) {
    params.set("lat", String(city.lat));
    params.set("lon", String(city.lon));
    params.set("bbox", cityBounds(city));
  } else {
    for (const place of ["city", "town", "village", "municipality"]) params.append("osm_tag", "place:" + place);
  }
  return cached(geocoder + "?" + params, async () => {
    const data = await get<{ features: Feature[] }>(geocoder + "/api/?" + params, "Поиск адресов");
    return (data.features ?? []).flatMap(({ geometry, properties: p }) => {
      if (p.countrycode?.toUpperCase() !== "KZ" || !geometry || (!city && !["city", "town", "village", "municipality"].includes(p.type ?? "") &&
        !["city", "town", "village", "municipality"].includes(p.osm_value ?? ""))) return [];
      const [lon, lat] = geometry.coordinates;
      if (!validPoint({ lon, lat })) return [];
      const address = [p.name, [p.street, p.housenumber].filter(Boolean).join(" "), p.city].filter(Boolean);
      const name = city ? [...new Set(address)].join(", ") : (p.name || p.city || "");
      return name ? [{ lat, lon, name, id: (p.osm_type ?? "p") + (p.osm_id ?? lat + "," + lon) }] : [];
    });
  }, day * 7);
}

const osmFilters = [
  ["tourism", "museum|gallery|attraction|artwork|viewpoint"],
  ["amenity", "theatre|arts_centre|music_venue"], ["leisure", "park|garden"],
  ["historic", "."], ["building", "cathedral|palace|mosque|temple"],
  ["craft", "."], ["shop", "craft"],
] as const;
type OsmElement = {
  type: string; id: number; lat?: number; lon?: number; center?: Point; tags?: Record<string, string>;
};
function classifications(tags: Record<string, string>): Category[] {
  const found: Category[] = [];
  if (tags.tourism === "museum") found.push("museum");
  if (tags.amenity === "theatre") found.push("theatre");
  if (tags.amenity === "music_venue" || tags.theatre === "concert_hall") found.push("music");
  if (tags.historic) found.push("history");
  if (tags.building && ["cathedral", "palace", "mosque", "temple"].includes(tags.building)) found.push("architecture");
  if (tags.tourism === "artwork" || tags.amenity === "arts_centre") found.push("art");
  if (tags.craft || tags.shop === "craft") found.push("crafts");
  if (tags.leisure === "park" || tags.leisure === "garden") found.push("park");
  if (tags.tourism === "gallery") found.push("gallery", "art");
  if (["attraction", "viewpoint"].includes(tags.tourism)) found.push("landmark");
  return found.length ? found : ["landmark"];
}

export const catalogRadius = 8_000;
function cityBounds(city: City) {
  const lat = catalogRadius / 111_200;
  const lon = lat / Math.cos(city.lat * Math.PI / 180);
  return [city.lon - lon, city.lat - lat, city.lon + lon, city.lat + lat].map(n => n.toFixed(6)).join(",");
}

export function searchNamedVenues(query: string, city: City): Promise<Venue[]> {
  const params = new URLSearchParams({ q: query.trim(), countrycode: "KZ", bbox: cityBounds(city), limit: "15" });
  for (const [key, values] of osmFilters) {
    for (const value of values.split("|")) params.append("osm_tag", value === "." ? key : key + ":" + value);
  }
  return cached(geocoder + "/named?" + params, async () => {
    const data = await get<{ features: Feature[] }>(geocoder + "/api/?" + params, "Поиск мест");
    const types: Record<string, string> = { N: "node", W: "way", R: "relation" };
    return (data.features ?? []).flatMap(({ properties: p, geometry }): Venue[] => {
      const type = types[p.osm_type?.toUpperCase() ?? ""];
      if (!type || !p.osm_id || !p.osm_key || !p.osm_value || !p.name ||
          p.countrycode?.toUpperCase() !== "KZ" || !geometry) return [];
      const [lon, lat] = geometry.coordinates;
      if (!validPoint({ lon, lat })) return [];
      return [{ id: "osm_" + type[0] + p.osm_id, lat, lon, name: p.name.slice(0, 120),
        tags: classifications({ [p.osm_key]: p.osm_value }), description: [p.street, p.housenumber].filter(Boolean).join(" "),
        source: "https://www.openstreetmap.org/" + type + "/" + p.osm_id,
        opens: "", closes: "", duration: null }];
    });
  });
}
export function loadVenues(city: City): Promise<Venue[]> {
  const scope = "(around:" + catalogRadius + "," + city.lat.toFixed(5) + "," + city.lon.toFixed(5) + ")";
  const query = "[out:json][timeout:24];(" + osmFilters.map(([key, value]) =>
    'nwr' + scope + '["name"]["' + key + '"~"' + (value === "." ? value : "^(" + value + ")$") + '"];').join("") + ");out center;";
  return cached(overpass + query, async () => {
    const data = await get<{ elements?: OsmElement[]; remark?: string }>(overpass + "?" + new URLSearchParams({ data: query }), "Каталог OpenStreetMap");
    if (!data.elements || data.remark) throw new Error("Каталог OpenStreetMap не завершил поиск. Попробуйте ещё раз.");
    return data.elements.flatMap((el): Venue[] => {
      const tags = el.tags ?? {};
      const name = tags["name:ru"] || tags.name || tags["name:kk"];
      const lat = el.lat ?? el.center?.lat;
      const lon = el.lon ?? el.center?.lon;
      if (!name || lat == null || lon == null || !validPoint({ lat, lon })) return [];
      const hours = tags.opening_hours;
      const interval = hours?.match(/^(?:Mo-Su )?([01]\d|2[0-3]):([0-5]\d)-([01]\d|2[0-3]):([0-5]\d)$/);
      const range = interval ? [interval[1] + ":" + interval[2], interval[3] + ":" + interval[4]] : ["", ""];
      const duration = /^\d+$/.test(tags.duration ?? "") ? Number(tags.duration) : null;
      return [{
        id: "osm_" + el.type[0] + el.id, name: name.slice(0, 120), tags: classifications(tags), lat, lon,
        source: "https://www.openstreetmap.org/" + el.type + "/" + el.id,
        description: tags["description:ru"] || tags.description || [tags["addr:street"], tags["addr:housenumber"]].filter(Boolean).join(" "),
        opens: range[0] < range[1] ? range[0] : "", closes: range[0] < range[1] ? range[1] : "", duration, hours,
      }];
    }).sort((a, b) => a.name.localeCompare(b.name, "ru"));
  });
}

const coordinates = (points: Point[]) => points.map(p => p.lon.toFixed(6) + "," + p.lat.toFixed(6)).join(";");
function osrm<T>(path: string) {
  return cached(routing + path, async () => {
    const start = routingQueue.then(async () => {
      const delay = Math.max(0, lastRoutingRequest + 1050 - Date.now());
      if (delay) await new Promise(resolve => setTimeout(resolve, delay));
      lastRoutingRequest = Date.now();
    });
    routingQueue = start.catch(() => {});
    await start;
    const response = await get<T & { code: string }>(routing + path, "Пешеходная сеть");
    if (response.code !== "Ok") throw new Error("Пешеходная сеть не смогла связать выбранные точки.");
    return response;
  });
}

export async function pedestrianMatrix(start: Point, places: Venue[]): Promise<Transition[]> {
  const points = [start, ...places];
  const { durations } = await osrm<{ durations: (number | null)[][] }>("/table/v1/foot/" + coordinates(points) + "?annotations=duration");
  return points.flatMap((_, from) => places.flatMap((venue, to) => {
    if (from === to + 1) return [];
    const seconds = durations?.[from]?.[to + 1];
    if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds < 0 || seconds > 86_400) {
      throw new Error("Нет поддерживаемого пешеходного перехода " + (from === 0 ? "от старта" : "от «" + places[from - 1].name + "»") + " до «" + venue.name + "». Измените начало или набор площадок.");
    }
    return [{ from_id: from === 0 ? "S" : places[from - 1].id, to_id: venue.id, duration_minutes: Math.ceil(seconds / 60) }];
  }));
}

export async function pedestrianGeometry(points: Point[]): Promise<[number, number][]> {
  if (points.length < 2) return [];
  const data = await osrm<{ routes: { geometry: { coordinates: [number, number][] } }[] }>(
    "/route/v1/foot/" + coordinates(points) + "?overview=full&geometries=geojson&steps=false&continue_straight=false"
  );
  const geometry = data.routes?.[0]?.geometry?.coordinates?.map(([lon, lat]): [number, number] => [lat, lon]);
  if (!geometry || geometry.length < 2 || geometry.some(([lat, lon]) => !validPoint({ lat, lon }))) {
    throw new Error("Пешеходная сеть не вернула геометрию маршрута.");
  }
  return geometry;
}
