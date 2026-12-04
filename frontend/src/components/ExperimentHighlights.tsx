import type { ExperimentRun } from "../types/api";
import { algorithmLabels, algorithmLetter } from "./AlgorithmComparison";
import { scenarioRequest } from "./ScenarioReplay";

function runIds(run: ExperimentRun) {
  return Array.isArray(run.route) ? run.route.join(" → ") : run.route;
}

export function ExperimentHighlights({ runs }: { runs: ExperimentRun[] }) {
  const baseline = runs.filter(run => scenarioRequest(run.input_conditions)?.ticket === null);
  const globalByScenario = new Map(runs.filter(run => algorithmLetter(run.algorithm) === "C").map(run => [run.scenario_id, run]));
  const example = runs.flatMap(local => {
    if (algorithmLetter(local.algorithm) !== "B") return [];
    const global = globalByScenario.get(local.scenario_id);
    if (!global || ![global.total_visits_count, local.total_visits_count].every(Number.isFinite)) return [];
    if (global.ticket_reachable === true && local.ticket_reachable === false) {
      return [{ local, global, reason: "C нашёл выполнимый маршрут с обязательным сеансом." }];
    }
    if (global.ticket_reachable === false && local.ticket_reachable === true) return [];
    if (global.total_visits_count > local.total_visits_count) {
      return [{ local, global, reason: "C включил больше посещений." }];
    }
    return global.total_visits_count === local.total_visits_count && global.finish_time && local.finish_time &&
      global.finish_time < local.finish_time ? [{ local, global, reason: "При равном числе визитов маршрут C заканчивается раньше." }] : [];
  })[0];
  return <div className="stack">
    <section className="card settings"><h2>Базовое сравнение без билета</h2>
      {baseline.length === 0 ? <p>Команда пока не опубликовала прогоны без билета со структурированными входными данными.</p> :
        <div className="table-wrap" tabIndex={0}><table>
          <thead><tr>{["Сценарий", "Алгоритм", "Посещения", "Ожидание, мин", "Финиш", "Визит завершён ровно при закрытии"].map(label => <th scope="col" key={label}>{label}</th>)}</tr></thead>
          <tbody>{baseline.map(run => {
            const request = scenarioRequest(run.input_conditions);
            const endAtClosing = request?.places.filter(place => {
              const actual = run.actual_result;
              if (!actual || typeof actual !== "object" || !("route" in actual) || !Array.isArray(actual.route)) return false;
              return actual.route.some(stop => stop?.place_id === place.id && stop.visit_end === place.closing_time);
            }) ?? [];
            return <tr key={run.scenario_id + ":" + run.algorithm}><td>{run.scenario_id}</td>
              <td>{algorithmLabels[run.algorithm] ?? run.algorithm}</td><td>{run.total_visits_count}</td><td>{run.waiting_minutes}</td><td>{run.finish_time ?? "—"}</td>
              <td>{endAtClosing.map(place => place.name + " · " + place.closing_time).join(", ") || "—"}</td></tr>;
          })}</tbody>
        </table></div>}
    </section>
    <section className="card settings"><h2>Пример преимущества глобальной оптимизации</h2>
      {example ? <><p>Сценарий {example.local.scenario_id}. {example.reason}</p>
        <p>B · {runIds(example.local) || "Нет остановок"} · {example.local.total_visits_count} виз. · финиш {example.local.finish_time ?? "—"}</p>
        <p>C · {runIds(example.global) || "Нет остановок"} · {example.global.total_visits_count} виз. · финиш {example.global.finish_time ?? "—"}</p></>
        : <p>Среди опубликованных пар B и C пока нет подтверждённого примера преимущества C.</p>}
    </section>
  </div>;
}
