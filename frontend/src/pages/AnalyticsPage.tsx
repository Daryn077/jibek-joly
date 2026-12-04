import { useEffect, useState } from "react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api, ApiError } from "../services/api";
import { Empty, ErrorNotice, Heading, Loading } from "../components/Shared";
import { errorMessage } from "../state";
import type { ExperimentResults, ExperimentRun } from "../types/api";

const algorithmLabels: Record<string, string> = {
  A: "A · Алфавитный", id_order: "A · Алфавитный",
  B: "B · Жадный", earliest_finish: "B · Жадный",
  C: "C · Оптимальный", global_optimization: "C · Оптимальный",
};
const algorithmLetter = (name: string) => algorithmLabels[name]?.[0] ?? name;
const display = (value: unknown): string => value == null ? "—" : typeof value === "boolean" ? (value ? "Да" : "Нет")
  : typeof value === "object" ? JSON.stringify(value) : String(value);
function chartRows(runs: ExperimentRun[]) {
  const groups = new Map<string, ExperimentRun[]>();
  runs.forEach(run => {
    const key = algorithmLetter(run.algorithm);
    groups.set(key, [...(groups.get(key) ?? []), run]);
  });
  return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([algorithm, rows]) => ({
    algorithm,
    visits: rows.reduce((sum, run) => sum + run.total_visits_count, 0),
    travel: rows.reduce((sum, run) => sum + run.travel_minutes, 0),
    waiting: rows.reduce((sum, run) => sum + run.waiting_minutes, 0),
  }));
}
export default function AnalyticsPage() {
  const [data, setData] = useState<ExperimentResults>();
  const [error, setError] = useState("");
  const [missing, setMissing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const [scenario, setScenario] = useState("");
  const [algorithm, setAlgorithm] = useState("");
  useEffect(() => {
    let current = true;
    api.getExperimentResults().then(result => {
      if (current) { setData(result); setLoading(false); }
    }).catch(err => {
      if (current) {
        setMissing(err instanceof ApiError && err.body.code === "EXPERIMENT_RESULTS_NOT_FOUND");
        setError(errorMessage(err));
        setLoading(false);
      }
    });
    return () => { current = false; };
  }, [attempt]);
  const scenarios = [...new Set(data?.runs.map(run => String(run.scenario_id)) ?? [])];
  const algorithms = [...new Set(data?.runs.map(run => algorithmLetter(run.algorithm)) ?? [])].sort();
  const displayed = data?.runs.filter(run => (!scenario || scenario === String(run.scenario_id)) && (!algorithm || algorithm === algorithmLetter(run.algorithm))) ?? [];
  const chart = chartRows(displayed);
  return <div className="shell section">
    <Heading category="Эксперимент команды" title="Аналитика маршрутов">Протокол сравнения охватывает 12 сценариев и 36 прогонов.</Heading>
    <div className="algorithm-grid">{[
      ["A", "Алфавитный", "Проверяет площадки по порядку идентификаторов."],
      ["B", "Жадный", "Выбирает следующий визит по самому раннему окончанию."],
      ["C", "Оптимальный", "Сравнивает маршруты по числу визитов, времени финиша и порядку идентификаторов."],
    ].map(([id, title, text]) => <article key={id} className="card algorithm"><span className="stop">{id}</span><h2>{title}</h2><p>{text}</p></article>)}</div>
    {loading && <Loading>Загружаем результаты команды…</Loading>}
    {!loading && missing && <Empty>{error}</Empty>}
    {!loading && error && !missing && <ErrorNotice>{error}</ErrorNotice>}
    {!loading && error && <button className="button secondary editor-actions" onClick={() => { setLoading(true); setError(""); setMissing(false); setAttempt(n => n + 1); }}>Обновить результаты</button>}
    {!loading && data && !data.runs.length && <Empty>Файл получен. В нём пока нет прогонов.</Empty>}
    {data && data.runs.length > 0 && <div className="stack">
      <section className="card settings"><h2>Результаты прогонов</h2>
        <p>{scenarios.length} сценариев · {data.runs.length} прогонов · {data.source_file}</p>
        <div className="fields two analytics-filters">
          <label>Сценарий<select value={scenario} onChange={e => setScenario(e.target.value)}><option value="">Все сценарии</option>{scenarios.map(s => <option key={s}>{s}</option>)}</select></label>
          <label>Алгоритм<select value={algorithm} onChange={e => setAlgorithm(e.target.value)}><option value="">Все алгоритмы</option>{algorithms.map(a => <option key={a} value={a}>{algorithmLabels[a] ?? a}</option>)}</select></label>
        </div>
      </section>
      {displayed.length > 0 ? <>
        <div className="algorithm-grid charts">
          <section className="card settings"><h2>Визиты</h2><ResponsiveContainer width="100%" height={240}><BarChart data={chart}>
            <CartesianGrid strokeDasharray="3 3"/><XAxis dataKey="algorithm"/><YAxis allowDecimals={false}/><Tooltip/><Bar name="Визиты" dataKey="visits" fill="#28705a"/>
          </BarChart></ResponsiveContainer></section>
          <section className="card settings"><h2>Переходы и ожидание, мин</h2><ResponsiveContainer width="100%" height={240}><BarChart data={chart}>
            <CartesianGrid strokeDasharray="3 3"/><XAxis dataKey="algorithm"/><YAxis allowDecimals={false}/><Tooltip/><Legend/>
            <Bar name="Переходы" dataKey="travel" fill="#28705a"/><Bar name="Ожидание" dataKey="waiting" fill="#c5a46d"/>
          </BarChart></ResponsiveContainer></section>
        </div>
        <div className="card table-wrap" tabIndex={0} aria-label="Таблица прогонов"><table>
          <thead><tr>{["Сценарий", "Алгоритм", "Маршрут", "Визиты", "Доп. визиты", "Переходы, мин", "Ожидание, мин", "Финиш", "Запас, мин", "Билет достижим", "Опоздание, мин", "Совпадение с эталоном", "Расчёт, мс", "Условия и результаты"].map(h => <th key={h} scope="col">{h}</th>)}</tr></thead>
          <tbody>{displayed.map((run, index) => <tr key={run.scenario_id + ":" + run.algorithm + ":" + index}>
            <td>{run.scenario_id}</td><td>{algorithmLabels[run.algorithm] ?? run.algorithm}</td><td>{Array.isArray(run.route) ? (run.route.join(" → ") || "—") : display(run.route)}</td>
            <td>{display(run.total_visits_count)}</td><td>{display(run.additional_visits_count)}</td><td>{display(run.travel_minutes)}</td><td>{display(run.waiting_minutes)}</td>
            <td>{display(run.finish_time)}</td><td>{display(run.remaining_minutes)}</td><td>{display(run.ticket_reachable)}</td><td>{display(run.lateness_minutes)}</td>
            <td>{display(run.matches_reference)}</td><td>{display(run.runtime_ms)}</td><td><details><summary>Открыть</summary><p>Условия — {display(run.input_conditions)}</p><p>Ожидалось — {display(run.expected_result)}</p><p>Получено — {display(run.actual_result)}</p></details></td>
          </tr>)}</tbody>
        </table></div>
      </> : <Empty>Для выбранной пары нет прогонов.</Empty>}
      {Object.keys(data.summary).length > 0 && <details className="card settings"><summary>Сводка сервера</summary><pre>{JSON.stringify(data.summary, null, 2)}</pre></details>}
    </div>}
  </div>;
}
