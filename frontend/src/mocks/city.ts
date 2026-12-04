import type { Address, City, CityPlan, CityPlanRequest, Venue, VenuePage, VenueQuery } from "../types/city";

const astana: City = { id: "mock-astana", name: "Астана", lat: 51.1283, lon: 71.4305 };
const cities: City[] = [astana, { id: "mock-almaty", name: "Алматы", lat: 43.2389, lon: 76.8897 }];
const venues: Venue[] = [
  { id: "mock-gallery", name: "Демо-галерея", lat: 51.1294, lon: 71.4328, tags: ["gallery", "art"], description: "Условная выставочная площадка.", opens: "10:00", closes: "17:00", duration: 25 },
  { id: "mock-theatre", name: "Демо-театр", lat: 51.1307, lon: 71.4360, tags: ["theatre", "music"], description: "Условная театральная площадка.", opens: "10:00", closes: "18:00", duration: 30 },
  { id: "mock-park", name: "Демо-парк", lat: 51.1313, lon: 71.4250, tags: ["park"], description: "Условная площадка без заполненного расписания.", opens: "", closes: "", duration: null },
];
const normalize = (text: string) => text.toLocaleLowerCase("ru").trim();

export const mockExample = {
  cityId: astana.id,
  start: { lat: astana.lat, lon: astana.lon },
  venueIds: ["mock-gallery", "mock-theatre"],
  time: "10:00",
  budget: 90,
};

const example: CityPlan = {
  plan_id: null,
  venues: venues.slice(0, 2),
  geometry: [mockExample.start, { lat: 51.1294, lon: 71.4305 }, venues[0], { lat: 51.1307, lon: 71.4328 }, venues[1]],
  result: {
    status: "ok", algorithm: "mock_fixture", route_ids: mockExample.venueIds,
    route: [
      { place_id: "mock-gallery", place_name: "Демо-галерея", arrival_time: "10:08", visit_start: "10:08", visit_end: "10:33", travel_minutes: 8, waiting_minutes: 0, visit_minutes: 25, is_ticket: false },
      { place_id: "mock-theatre", place_name: "Демо-театр", arrival_time: "10:43", visit_start: "10:43", visit_end: "11:13", travel_minutes: 10, waiting_minutes: 0, visit_minutes: 30, is_ticket: false },
    ],
    visited_count: 2, additional_visits_count: 2, total_minutes: 73, travel_minutes: 18, waiting_minutes: 0,
    remaining_minutes: 17, finish_time: "11:13", deadline: "11:30", excluded_places: [], ticket_status: "none",
    earliest_ticket_arrival: null, lateness_minutes: 0, full_route_deficit_minutes: null,
    explanation: "Mock-пример расписания. Линия и время переходов условные.",
  },
};

export const mockCityGateway = {
  async cities(q = ""): Promise<City[]> {
    return cities.filter(city => normalize(city.name).includes(normalize(q)));
  },
  async venues(id: string, query: VenueQuery): Promise<VenuePage> {
    const matches = id === astana.id ? venues.filter(venue =>
      (!query.category || venue.tags.includes(query.category)) &&
      normalize(venue.name + " " + venue.description).includes(normalize(query.q ?? ""))) : [];
    const offset = Number(query.cursor ?? 0);
    const end = offset + query.limit;
    return { items: matches.slice(offset, end), next_cursor: end < matches.length ? String(end) : null };
  },
  async addresses(id: string, q: string): Promise<Address[]> {
    const name = "Демо-адрес";
    return id === astana.id && normalize(name).includes(normalize(q)) ? [{ ...mockExample.start, id: "demo-address", name }] : [];
  },
  async plan(input: CityPlanRequest): Promise<CityPlan> {
    const ids = input.selection.mode === "manual" ? input.selection.venue_ids : [];
    if (input.city_id !== mockExample.cityId || input.start.lat !== mockExample.start.lat || input.start.lon !== mockExample.start.lon ||
        input.start_time !== mockExample.time || input.budget_minutes !== mockExample.budget || input.ticket ||
        input.venue_overrides.length || ids.length !== mockExample.venueIds.length || !mockExample.venueIds.every(id => ids.includes(id))) {
      throw new Error("Mock API показывает один готовый пример. Для других условий подключите командный API.");
    }
    return example;
  },
};
