import type { ExperimentRun } from "../types/api";

export const algorithmLabels: Record<string, string> = {
  A: "A · Последовательный выбор", id_order: "A · Последовательный выбор",
  B: "B · Локальная оптимизация", earliest_finish: "B · Локальная оптимизация",
  C: "C · Глобальная оптимизация", global_optimization: "C · Глобальная оптимизация",
};

export const algorithmLetter = (name: string) => algorithmLabels[name]?.[0] ?? name;

function expectedReachability(input: unknown): boolean | undefined {
  if (typeof input === "string" && input.trim().startsWith("{")) {
    try { return expectedReachability(JSON.parse(input)); } catch { return undefined; }
  }
  if (!input || typeof input !== "object") return undefined;
  if ("ticket_reachable" in input && typeof input.ticket_reachable === "boolean") return input.ticket_reachable;
  if ("feasible_ticket" in input && typeof input.feasible_ticket === "boolean") return input.feasible_ticket;
  if ("result" in input) return expectedReachability(input.result);
  return undefined;
}

const count = (values: boolean[]) => values.length ? values.filter(Boolean).length + "/" + values.length : "—";
const known = (values: (boolean | null | undefined)[]) => values.filter((value): value is boolean => typeof value === "boolean");

export function AlgorithmComparison({ runs, summary }: { runs: ExperimentRun[]; summary: Record<string, unknown> }) {
  const names = [...new Set(runs.map(run => algorithmLetter(run.algorithm)))].sort();
  return <section className="card table-wrap" tabIndex={0} aria-label="Сравнение алгоритмов">
    <table><caption>Сравнение с независимым эталоном</caption>
      <thead><tr><th scope="col">Алгоритм</th><th scope="col">Верная достижимость билета</th>
        <th scope="col">Оптимальные выполнимые расписания</th><th scope="col">Нарушения ограничений</th><th scope="col">Средний расчёт, мс</th></tr></thead>
      <tbody>{names.map(name => {
        const list = runs.filter(run => algorithmLetter(run.algorithm) === name);
        const official = Object.entries(summary).find(([key]) => algorithmLetter(key) === name)?.[1];
        const officialFields = official && typeof official === "object" ? official as Record<string, unknown> : {};
        const metric = (keys: string[]) => keys.map(key => officialFields[key]).find(value => typeof value === "number");
        const decisions = known(list.map(row => {
          const expected = expectedReachability(row.expected_result);
          return typeof expected === "boolean" && typeof row.ticket_reachable === "boolean" ? expected === row.ticket_reachable : undefined;
        }));
        const feasible = list.filter(row => expectedReachability(row.expected_result) === true);
        const matching = known(feasible.map(row => row.matches_reference));
        const runtime = list.map(run => run.runtime_ms).filter(Number.isFinite);
        return <tr key={name}><th scope="row">{algorithmLabels[name] ?? name}</th>
          <td>{decisions.length ? count(decisions) : String(metric(["ticket_reachability_correct", "correct_ticket_decisions"]) ?? "—")}</td>
          <td>{matching.length ? count(matching) : String(metric(["optimal_feasible_count", "optimal_schedules"]) ?? "—")}</td>
          <td>{String(metric(["constraint_violations", "violations_count"]) ?? "—")}</td>
          <td>{runtime.length ? (runtime.reduce((a, b) => a + b, 0) / runtime.length).toFixed(2) : "—"}</td>
        </tr>;
      })}</tbody>
    </table>
  </section>;
}
