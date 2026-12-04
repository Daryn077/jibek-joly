import type { ApiErrorBody, ExperimentResults, MapData, OperationEntry, RouteRequest, RouteResult, TripState } from "../types/api";

const base = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/$/, "") + "/api/v1";
export class ApiError extends Error {
  constructor(readonly status: number, readonly body: ApiErrorBody) { super(body.message || body.code); }
}

async function request<T>(path: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(base + path, {
      method: body === undefined ? "GET" : "POST",
      headers: body === undefined ? { Accept: "application/json" } : { Accept: "application/json", "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new ApiError(0, { code: "NETWORK_ERROR", message: "", fields: [], details: {} });
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const error = data?.error;
    throw new ApiError(response.status, {
      code: error?.code ?? "HTTP_" + response.status,
      message: error?.message ?? "",
      fields: Array.isArray(error?.fields) ? error.fields : [],
      details: error?.details ?? {},
    });
  }
  if (data == null || typeof data !== "object") throw new ApiError(response.status, { code: "INVALID_RESPONSE", message: "", fields: [], details: {} });
  return data as T;
}

const trip = (id: string) => "/trips/" + encodeURIComponent(id);
export const api = {
  getDefaultMap: () => request<MapData>("/maps/default"),
  getTicketMap: () => request<MapData>("/maps/ticket"),
  planRoute: (input: RouteRequest) => request<RouteResult>("/routes/plan", input),
  startTrip: (input: RouteRequest) => request<TripState>("/trips", { request: input }),
  getTrip: (id: string) => request<TripState>(trip(id)),
  completeVisit: (id: string, placeId: string, time: string) =>
    request<TripState>(trip(id) + "/complete-visit", { place_id: placeId, actual_end_time: time }),
  skipTicket: (id: string) => request<TripState>(trip(id) + "/skip-ticket", { confirm: true }),
  getOperations: (stream: string) =>
    request<{ operations: OperationEntry[] }>("/operations?" + new URLSearchParams({ stream, limit: "10" })),
  getExperimentResults: () => request<ExperimentResults>("/experiments/results"),
};
