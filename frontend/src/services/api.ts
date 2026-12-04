import type {
  ApiErrorBody,
  ExperimentResults,
  HealthResponse,
  MapData,
  RouteRequest,
  RouteResult,
  TripState,
} from "../types/api";

export const mocked = import.meta.env.VITE_API_MODE !== "real";
const BASE = `${mocked ? "" : (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/$/, "")}/api/v1`;

/** Ошибка API в едином формате backend: { error: { code, message, fields, details } }. */
export class ApiError extends Error {
  readonly status: number;
  readonly body: ApiErrorBody;

  constructor(status: number, body: ApiErrorBody) {
    super([body.message, ...body.fields.map(field => field.field + " — " + field.message)].join(" "));
    this.status = status;
    this.body = body;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${BASE}${path}`, {
      headers: init?.body ? { Accept: "application/json", "Content-Type": "application/json" } : { Accept: "application/json" },
      ...init,
    });
  } catch {
    throw new ApiError(0, {
      code: "NETWORK_ERROR",
      message: mocked ? "Демо API недоступен. Проверьте запуск Vite." : "API недоступен. Проверьте адрес и запуск FastAPI.",
      fields: [],
      details: {},
    });
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const body: ApiErrorBody = data?.error ?? {
      code: `HTTP_${response.status}`,
      message: response.statusText,
      fields: [],
      details: {},
    };
    throw new ApiError(response.status, body);
  }
  if (data === null) throw new Error("Сервер вернул ответ в неизвестном формате.");
  return data as T;
}

const post = <T>(path: string, body: unknown) =>
  request<T>(path, { method: "POST", body: JSON.stringify(body) });

export const api = {
  health: () => request<HealthResponse>("/health"),
  getDefaultMap: () => request<MapData>("/maps/default"),
  getTicketMap: () => request<MapData>("/maps/ticket"),
  planRoute: (req: RouteRequest) => post<RouteResult>("/routes/plan", req),
  startTrip: (req: RouteRequest) => post<TripState>("/trips", { request: req }),
  getTrip: (id: string) => request<TripState>(`/trips/${encodeURIComponent(id)}`),
  completeVisit: (id: string, placeId: string, actualEndTime: string) =>
    post<TripState>(`/trips/${encodeURIComponent(id)}/complete-visit`, {
      place_id: placeId,
      actual_end_time: actualEndTime,
    }),
  getExperimentResults: () => request<ExperimentResults>("/experiments/results"),
  replan: (id: string, changes: Partial<Pick<RouteRequest, "places" | "transitions" | "ticket">> = {}) =>
    post<TripState>(`/trips/${encodeURIComponent(id)}/replan`, changes),
  skipTicket: (id: string) =>
    post<TripState>(`/trips/${encodeURIComponent(id)}/skip-ticket`, { confirm: true }),
};
