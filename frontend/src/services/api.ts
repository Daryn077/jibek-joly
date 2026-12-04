import type {
  ApiErrorBody,
  HealthResponse,
  MapData,
  RouteRequest,
  RouteResult,
  TripState,
} from "../types/api";

const BASE = `${import.meta.env.VITE_API_BASE_URL ?? ""}/api/v1`;

/** Ошибка API в едином формате backend: { error: { code, message, fields, details } }. */
export class ApiError extends Error {
  readonly status: number;
  readonly body: ApiErrorBody;

  constructor(status: number, body: ApiErrorBody) {
    super(body.message);
    this.status = status;
    this.body = body;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${BASE}${path}`, {
      headers: { "Content-Type": "application/json" },
      ...init,
    });
  } catch {
    throw new ApiError(0, {
      code: "NETWORK_ERROR",
      message: "Backend недоступен. Проверьте, что FastAPI запущен на порту 8000.",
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
  skipTicket: (id: string) =>
    post<TripState>(`/trips/${encodeURIComponent(id)}/skip-ticket`, { confirm: true }),
};
