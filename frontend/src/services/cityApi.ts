import type { TripState } from "../types/api";
import type { Address, City, CityPlan, CityPlanRequest, CityTripGeometry, VenuePage, VenueQuery } from "../types/city";
import { teamRequest } from "./api";
import { mockCityGateway } from "../mocks/city";

export const cityMocked = import.meta.env.VITE_CITY_API_MODE !== "real";
const cityPath = (id: string) => "/city/cities/" + encodeURIComponent(id);

export const realCityGateway = {
  cities: (q = "") => teamRequest<City[]>("/city/cities?" + new URLSearchParams(q ? { q } : {})),
  venues: (id: string, query: VenueQuery) => {
    const params = new URLSearchParams({ limit: String(query.limit) });
    if (query.q) params.set("q", query.q);
    if (query.category) params.set("category", query.category);
    if (query.cursor) params.set("cursor", query.cursor);
    return teamRequest<VenuePage>(cityPath(id) + "/venues?" + params);
  },
  addresses: (id: string, q: string) => teamRequest<Address[]>(cityPath(id) + "/geocode?" + new URLSearchParams({ q })),
  plan: (input: CityPlanRequest) => teamRequest<CityPlan>("/city/routes/plan", { method: "POST", body: JSON.stringify(input) }),
  startTrip: (planId: string) => teamRequest<TripState>("/city/trips", { method: "POST", body: JSON.stringify({ plan_id: planId }) }),
  tripGeometry: (id: string) => teamRequest<CityTripGeometry>("/city/trips/" + encodeURIComponent(id) + "/geometry"),
};

export const cityGateway = cityMocked ? { ...realCityGateway, ...mockCityGateway } : realCityGateway;
