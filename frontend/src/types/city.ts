import type { RouteResult, Ticket } from "./api";

export const categories = {
  museum: "Музеи", theatre: "Театры", music: "Музыка", history: "История", architecture: "Архитектура",
  art: "Искусство", crafts: "Ремёсла", park: "Парки", gallery: "Галереи", landmark: "Достопримечательности",
} as const;
export type Category = keyof typeof categories;
export type Point = { lat: number; lon: number };
export type City = Point & { id: string; name: string };
export type Address = Point & { id: string; name: string };
export type Venue = Point & {
  id: string; name: string; tags: Category[]; description: string; source?: string; hours?: string;
  opens: string; closes: string; duration: number | null; cityId?: string;
};
export interface VenueQuery {
  q?: string;
  category?: Category;
  cursor?: string;
  limit: number;
}
export interface VenuePage {
  items: Venue[];
  next_cursor: string | null;
}
export interface CityPlanRequest {
  city_id: string;
  start: Point;
  start_time: string;
  budget_minutes: number;
  selection: { mode: "manual"; venue_ids: string[] } | { mode: "automatic"; interests: Category[] };
  venue_overrides: Venue[];
  ticket: Ticket | null;
}
export interface CityPlan {
  plan_id: string | null;
  venues: Venue[];
  result: RouteResult;
  geometry: Point[] | null;
}
export interface CityTripGeometry {
  geometry: Point[] | null;
}
