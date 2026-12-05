import type { ExperimentResults, ExperimentRun, RouteRequest } from "../types/api";
import report from "./algorithm-report/experiments.json";
import first from "./algorithm-report/map1_wait.json";
import second from "./algorithm-report/map2_boundary.json";
import third from "./algorithm-report/map3_greedy_trap.json";
import fourth from "./algorithm-report/map4_unreachable.json";

const datasets = [first, second, third, fourth];
const baseline = new Set(["base_60", "base_40", "late_start", "exact_closing"]);
type ReportRow = (typeof report.runs)[number] | (typeof report.baseline_runs)[number];
function adapt(run: ReportRow): ExperimentRun {
  const [id, variant] = run.scenario.split("__");
  const data = datasets.find(input => input.id === id);
  const original = data?.request;
  const shift = (time: string) => {
    const [hours, minutes] = time.split(":").map(Number);
    const total = hours * 60 + minutes - 5;
    return String(Math.floor(total / 60)).padStart(2, "0") + ":" + String(total % 60).padStart(2, "0");
  };
  const input: RouteRequest | undefined = original && data && {
    start_place_id: "S", start_time: original.start_time, budget_minutes: original.budget_minutes, interest: original.interests[0],
    places: original.places.map(p => ({
      id: p.id, name: p.name, description: "", tags: p.tags, available: p.available,
      opening_time: p.open_time, closing_time: p.close_time, visit_duration: p.duration_minutes, x: 0, y: 0,
    })),
    transitions: original.transitions.map(edge => ({
      from_id: edge.from_id, to_id: edge.to_id,
      duration_minutes: edge.minutes + (variant === "transition_plus_5" && edge.from_id === data.changed_transition[0] && edge.to_id === data.changed_transition[1] ? 5 : 0),
    })),
    ticket: variant === "ticket_minus_5"
      ? { ...original.ticket, start_time: shift(original.ticket.start_time), end_time: shift(original.ticket.end_time) }
      : original.ticket,
  };
  return {
    scenario_id: run.scenario, algorithm: run.algorithm, input_conditions: input ?? { archived_baseline: baseline.has(run.scenario) },
    expected_result: run.expected, actual_result: run.actual, ticket_reachable: run.ticket_reachable,
    route: run.route, additional_visits_count: run.actual.visits.filter(visit => !visit.is_ticket).length,
    total_visits_count: run.visit_count, travel_minutes: run.actual.transition_minutes, waiting_minutes: run.wait_minutes,
    finish_time: run.end_time, remaining_minutes: run.actual.remaining_minutes, lateness_minutes: run.late_minutes,
    matches_reference: run.matches_reference, earliest_ticket_arrival: run.earliest_arrival, runtime_ms: run.execution_ms,
  };
}
export const algorithmReport: ExperimentResults = {
  source_file: "origin/algorithms · cdb83fd · experiments.json",
  runs: [...report.baseline_runs.filter(run => baseline.has(run.scenario)).map(adapt), ...report.runs.map(adapt)],
  summary: report.summary,
};
