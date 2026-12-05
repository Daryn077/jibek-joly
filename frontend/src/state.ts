import type { MapData, RouteRequest } from "./types/api";

export const tripKey = "jibek-trip-real";
export function toRequest(data: MapData): RouteRequest {
  return { ...data.defaults, start_place_id: data.start_point.id, places: data.places, transitions: data.transitions, ticket: data.ticket };
}
export function timeMinutes(value: string) {
  return Number(value.slice(0, 2)) * 60 + Number(value.slice(3));
}
export const timeIsValid = (value: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
