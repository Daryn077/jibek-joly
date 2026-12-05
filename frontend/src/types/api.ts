/**
 * TypeScript-зеркало доменных моделей из algorithms/models.py.
 * Источник истины — Python. Любое изменение согласуется всей командой
 * и вносится одновременно в models.py, docs/API_CONTRACT.md и этот файл.
 * Время — строка "HH:MM".
 */

export type TimeHHMM = string;

export interface Place {
  id: string;
  name: string;
  description: string;
  tags: string[];
  opening_time: TimeHHMM;
  closing_time: TimeHHMM;
  visit_duration: number;
  available: boolean;
  /** Только для схематической карты, не для расчёта переходов. */
  x: number;
  y: number;
}

export interface Transition {
  from_id: string;
  to_id: string;
  duration_minutes: number;
}

export interface Ticket {
  place_id: string;
  start_time: TimeHHMM;
  end_time: TimeHHMM;
}

export interface RouteRequest {
  start_time: TimeHHMM;
  budget_minutes: number;
  interest: string;
  start_place_id: string;
  places: Place[];
  transitions: Transition[];
  ticket: Ticket | null;
}

export type RouteStatus = "ok" | "no_feasible_route" | "ticket_unreachable";
export type TicketStatus = "none" | "planned" | "attended" | "unreachable" | "skipped";
export type TripStatus = "active" | "awaiting_ticket_decision" | "finished";
export type ExclusionReason =
  | "not_matching_interest"
  | "unavailable"
  | "closes_before_visit_end"
  | "budget_exceeded"
  | "already_visited"
  | "conflicts_with_ticket"
  | "worsens_optimal_route";

export interface ExcludedPlace {
  place_id: string;
  place_name: string;
  reason: ExclusionReason;
  message: string;
  details: Record<string, unknown>;
}

export interface RouteStop {
  place_id: string;
  place_name: string;
  arrival_time: TimeHHMM;
  visit_start: TimeHHMM;
  visit_end: TimeHHMM;
  travel_minutes: number;
  waiting_minutes: number;
  visit_minutes: number;
  is_ticket: boolean;
}

export interface RouteResult {
  status: RouteStatus;
  algorithm: string;
  route: RouteStop[];
  route_ids: string[];
  visited_count: number;
  additional_visits_count: number;
  total_minutes: number;
  travel_minutes: number;
  waiting_minutes: number;
  remaining_minutes: number;
  finish_time: TimeHHMM;
  deadline: TimeHHMM;
  excluded_places: ExcludedPlace[];
  ticket_status: TicketStatus;
  earliest_ticket_arrival: TimeHHMM | null;
  lateness_minutes: number;
  full_route_deficit_minutes: number | null;
  explanation: string;
}

export interface CompletedVisit {
  place_id: string;
  place_name: string;
  arrival_time: TimeHHMM;
  visit_start: TimeHHMM;
  actual_end_time: TimeHHMM;
  is_ticket: boolean;
}

export interface TripState {
  id: string;
  initial_request: RouteRequest;
  current_place_id: string;
  current_time: TimeHHMM;
  deadline: TimeHHMM;
  visited_place_ids: string[];
  completed_visits: CompletedVisit[];
  current_route: RouteResult;
  ticket_status: TicketStatus;
  trip_status: TripStatus;
  ticket_skip_confirmed: boolean;
}

export interface MapData {
  map_id: string;
  title: string;
  description: string;
  is_official: boolean;
  start_point: { id: string; name: string; x: number; y: number };
  interests: { id: string; label: string }[];
  defaults: { start_time: TimeHHMM; budget_minutes: number; interest: string };
  places: Place[];
  transitions: Transition[];
  ticket: Ticket | null;
}

export interface HealthResponse {
  status: string;
  service: string;
  version: string;
  algorithms_version: string;
  data_dir_exists: boolean;
}

export interface ApiFieldError {
  field: string;
  message: string;
}

export interface ApiErrorBody {
  code: string;
  message: string;
  fields: ApiFieldError[];
  details: Record<string, unknown>;
}

export interface ExperimentRun {
  scenario_id: string | number;
  algorithm: string;
  input_conditions: unknown;
  expected_result: unknown;
  actual_result: unknown;
  ticket_reachable: boolean | null;
  route: string[] | string;
  additional_visits_count: number;
  total_visits_count: number;
  travel_minutes: number;
  waiting_minutes: number;
  finish_time: string | null;
  remaining_minutes: number | null;
  lateness_minutes: number | null;
  matches_reference: boolean | null;
  runtime_ms: number;
  earliest_ticket_arrival?: TimeHHMM | null;
}

export interface ExperimentResults {
  source_file: string;
  runs: ExperimentRun[];
  summary: Record<string, unknown>;
}

export interface OperationEntry {
  id: number;
  timestamp: string;
  operation: "plan" | "start_trip" | "complete_visit" | "replan" | "skip_ticket";
  stream: string;
  trip_id: string | null;
  notes: string[];
  input_changes: string[];
  route_changes: string[];
  result: Pick<RouteResult, "status" | "route_ids" | "finish_time" | "remaining_minutes" | "ticket_status" | "lateness_minutes"> & { stops: string[] };
  explanation: string;
}
