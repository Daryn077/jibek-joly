import type {
  ApiErrorBody, ExperimentResults, HealthResponse, MapData, RouteRequest, RouteResult, TripState,
} from "../types/api";

export const mocked = import.meta.env.VITE_API_MODE !== "real";
const configured = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/$/, "");
const cityBase = configured ? configured + "/api/v1" : mocked ? "/team-api/v1" : "/api/v1";

export class ApiError extends Error {
  constructor(readonly status: number, readonly body: ApiErrorBody) {
    super([body.message, ...body.fields.map(field => field.field + " — " + field.message)].join(" "));
  }
}

function createApi(base: string, demo: boolean) {
  async function request<T>(path: string, init?: RequestInit): Promise<T> {
    let response: Response;
    try {
      response = await fetch(base + path, {
        headers: init?.body ? { Accept: "application/json", "Content-Type": "application/json" } : { Accept: "application/json" },
        ...init,
        signal: init?.signal ?? AbortSignal.timeout(30_000),
      });
    } catch {
      throw new ApiError(0, {
        code: "NETWORK_ERROR", message: demo ? "Демо API недоступен. Проверьте запуск Vite." : "Командный API недоступен. Проверьте адрес и запуск FastAPI.",
        fields: [], details: {},
      });
    }
    const data = await response.json().catch(() => null);
    if (!response.ok) {
      const body: ApiErrorBody = data?.error ?? {
        code: "HTTP_" + response.status, message: response.status >= 500 ? "Командный API не выполнил запрос." : response.statusText,
        fields: [], details: {},
      };
      if (!demo && (response.status === 501 || (!data && response.status >= 500))) {
        body.message = response.status === 501 ? "Командный API ещё не реализовал эту операцию." : "Нет ответа от командного API. Проверьте FastAPI.";
      }
      throw new ApiError(response.status, body);
    }
    if (data === null) throw new Error("Сервер вернул ответ в неизвестном формате.");
    return data as T;
  }
  const post = <T>(path: string, body: unknown) => request<T>(path, { method: "POST", body: JSON.stringify(body) });
  const pathFor = (id: string) => "/trips/" + encodeURIComponent(id);
  return {
    request,
    health: () => request<HealthResponse>("/health"),
    getDefaultMap: () => request<MapData>("/maps/default"),
    getTicketMap: () => request<MapData>("/maps/ticket"),
    planRoute: (req: RouteRequest) => post<RouteResult>("/routes/plan", req),
    startTrip: (req: RouteRequest) => post<TripState>("/trips", { request: req }),
    getTrip: (id: string) => request<TripState>(pathFor(id)),
    completeVisit: (id: string, placeId: string, actualEndTime: string) =>
      post<TripState>(pathFor(id) + "/complete-visit", { place_id: placeId, actual_end_time: actualEndTime }),
    getExperimentResults: () => request<ExperimentResults>("/experiments/results"),
    replan: (id: string, changes: Partial<Pick<RouteRequest, "places" | "transitions" | "ticket">> = {}) =>
      post<TripState>(pathFor(id) + "/replan", changes),
    skipTicket: (id: string) => post<TripState>(pathFor(id) + "/skip-ticket", { confirm: true }),
  };
}

export const api = createApi(mocked ? "/api/v1" : cityBase, mocked);
export const cityApi = createApi(cityBase, false);

export const teamRequest = cityApi.request;
