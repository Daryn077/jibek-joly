import type { MapData, RouteRequest } from "./types/api";
import { mocked } from "./services/api";

export const tripKey = "jibek-trip-" + (mocked ? "mock" : "real");
export const mapKey = "jibek-map-edits-v1";
export type MapKind = "default" | "ticket";
type Edits = Pick<MapData, "places" | "transitions">;

export function readEdits(kind: MapKind): Edits | undefined {
  try { return JSON.parse(localStorage.getItem(mapKey) ?? "{}")[kind]; }
  catch { return undefined; }
}
export function saveEdits(kind: MapKind, map?: Edits) {
  const edits = { default: readEdits("default"), ticket: readEdits("ticket"), [kind]: map };
  localStorage.setItem(mapKey, JSON.stringify(edits));
}
export function toRequest(map: MapData): RouteRequest {
  return { ...map.defaults, start_place_id: map.start_point.id, places: map.places,
    transitions: map.transitions, ticket: map.ticket };
}
export function timeMinutes(value: string) {
  return Number(value.slice(0, 2)) * 60 + Number(value.slice(3));
}
export const timeIsValid = (value: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
export const errorMessage = (error: unknown) => error instanceof Error ? error.message : "Не удалось выполнить запрос.";
