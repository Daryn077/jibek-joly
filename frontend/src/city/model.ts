import { timeIsValid } from "../state";
import type { Place, RouteRequest } from "../types/api";
import type { City, Point, Venue } from "./geo";

export const cityTripKey = "jibek-city-trip";
export const maxCandidates = 8;
export const candidateInterest = "city_candidate";

export function validSchedule(venue: Venue) {
  return timeIsValid(venue.opens) && timeIsValid(venue.closes) && venue.opens < venue.closes &&
    venue.duration !== null && Number.isInteger(venue.duration) && venue.duration >= 1 && venue.duration <= 1440;
}

export function toApiPlace(venue: Venue, selected: boolean): Place {
  return {
    id: venue.id, name: venue.name, description: venue.description,
    tags: selected ? [...venue.tags, candidateInterest] : venue.tags,
    opening_time: venue.opens, closing_time: venue.closes, visit_duration: venue.duration ?? 0, available: true,
    x: venue.lon, y: venue.lat,
  };
}

export type CityTripData = { city: City; start: Point; venues: Venue[] };
export function saveCityTrip(id: string, data: CityTripData) {
  try {
    const oldId = localStorage.getItem(cityTripKey);
    localStorage.setItem("jibek-city-data:" + id, JSON.stringify(data));
    localStorage.setItem(cityTripKey, id);
    if (oldId && oldId !== id) localStorage.removeItem("jibek-city-data:" + oldId);
  } catch { /* The trip link is still shareable without local metadata. */ }
}
export function readCityTrip(id: string, request: RouteRequest): Omit<CityTripData, "start"> & { start?: Point } {
  try {
    const raw = localStorage.getItem("jibek-city-data:" + id);
    if (raw) return JSON.parse(raw);
  } catch { /* Fall back to the coordinates on the server request. */ }
  const venues: Venue[] = request.places.map(p => ({
    id: p.id, name: p.name, description: p.description, lat: p.y, lon: p.x,
    tags: [], opens: p.opening_time, closes: p.closing_time, duration: p.visit_duration,
  }));
  const point = venues[0] ?? { lat: 48, lon: 67 };
  return { city: { id: "trip", name: "Городская прогулка", lat: point.lat, lon: point.lon },
    start: { lat: point.lat, lon: point.lon }, venues };
}
