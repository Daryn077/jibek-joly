import type { Point } from "../types/city";

export { categories } from "../types/city";
export type { Category, City, Point, Venue } from "../types/city";

export const countryCenter: Point = { lat: 48, lon: 67 };
export const tileUrl = import.meta.env.VITE_OSM_TILE_URL || "https://tile.openstreetmap.org/{z}/{x}/{y}.png";

export function validPoint(point: Point) {
  return Number.isFinite(point.lat) && Number.isFinite(point.lon) && Math.abs(point.lat) <= 90 && Math.abs(point.lon) <= 180;
}
