import { ExperimentHighlights } from "../components/ExperimentHighlights";
import { useEffect, useState } from "react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { teamApi, ApiError } from "../services/api";
import { Empty, ErrorNotice, Heading, Loading } from "../components/Shared";
import { errorMessage } from "../state";
import { AlgorithmComparison, algorithmLabels, algorithmLetter } from "../components/AlgorithmComparison";
import { ScenarioReplay, scenarioRequest } from "../components/ScenarioReplay";
import type { ExperimentResults, ExperimentRun } from "../types/api";

const display = (value: unknown): string => value == null ? "—" : typeof value === "boolean" ? (value ? "Да" : "Нет")
  : typeof value === "object" ? JSON.stringify(value) : String(value);
const testMaps = ["map_01", "map_02", "map_03", "map_04"];
const scenarioMap = (run: ExperimentRun) => String(run.scenario_id).split("/")[0];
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
  const [map, setMap] = useState("");
  const [scenario, setScenario] = useState("");
  const [algorithm, setAlgorithm] = useState("");
  useEffect(() => {
    let current = true;
    teamApi.getExperimentResults().then(result => {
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
  const mapRuns = data?.runs.filter(run => !map || scenarioMap(run) === map) ?? [];
  const allScenarios = new Set(data?.runs.map(run => String(run.scenario_id)) ?? []);
  const scenarios = [...new Set(mapRuns.map(run => String(run.scenario_id)))];
  const algorithms = [...new Set(data?.runs.map(run => algorithmLetter(run.algorithm)) ?? [])].sort();
  const displayed = mapRuns.filter(run => (!scenario || scenario === String(run.scenario_id)) && (!algorithm || algorithm === algorithmLetter(run.algorithm)));
  const chart = chartRows(displayed);
  const [runIndex, setRunIndex] = useState<number>();
  const selectedRun = runIndex == null ? undefined : data?.runs[runIndex];
  const replay = selectedRun ? scenarioRequest(selectedRun.input_conditions) : null;
  return <div className="shell section">
    <Heading category="Эксперимент команды" title="Аналитика маршрутов">Четыре тестовые карты по 5–7 площадок. По три варианта условий и три алгоритма на карту — 12 сценариев и 36 прогонов.</Heading>
    <div className="algorithm-grid">{[
      ["A", "Последовательный выбор", "Посещает доступные площадки в порядке их ID."],
      ["B", "Локальная оптимизация", "Выбирает визит с самым ранним окончанием. При равенстве используется ID."],
      ["C", "Глобальная оптимизация", "Анализирует весь маршрут с учётом расписания, бюджета и билета."],
    ].map(([id, title, text]) => <article key={id} className="card algorithm"><span className="stop">{id}</span><h2>{title}</h2><p>{text}</p></article>)}</div>
    <details className="card settings scenario-notes"><summary>Условия эксперимента</summary><p>Карты проверяют ожидание открытия, визит до закрытия, выбор перед сеансом и недостижимый билет.</p><ol><li>Исходные условия.</li><li>Один направленный переход длиннее на 5 минут.</li><li>Начало и конец сеанса на 5 минут раньше.</li></ol><p>Перед дополнительным визитом A и B проверяют, можно ли после него успеть на сеанс напрямую.</p></details>
    <section aria-label="Тестовые карты">
      <div className="test-maps">{testMaps.map((id, index) => {
        const runs = data?.runs.filter(run => scenarioMap(run) === id) ?? [];
        const published = new Set(runs.map(run => String(run.scenario_id))).size;
        return <article key={id} className="card"><h3>Карта {index + 1}</h3>
          <p>{runs.length ? published + " сценария · " + runs.length + " прогонов опубликовано" : "Ожидает результатов команды"}</p>
        </article>;
      })}</div>
    </section>
    {loading && <Loading>Загружаем результаты команды…</Loading>}
    {!loading && missing && <Empty>{error}</Empty>}
    {!loading && error && !missing && <ErrorNotice>{error}</ErrorNotice>}
    {!loading && error && <button className="button secondary editor-actions" onClick={() => { setLoading(true); setError(""); setMissing(false); setAttempt(n => n + 1); }}>Обновить результаты</button>}
    {!loading && data && !data.runs.length && <Empty>Файл получен. В нём пока нет прогонов.</Empty>}
    {!loading && <ExperimentHighlights runs={data?.runs ?? []}/>}
    {data && data.runs.length > 0 && <div className="stack editor-actions">
      <div className="experiment-kpis">
        <div className="card"><strong>{allScenarios.size}</strong><span>Сценариев</span></div>
        <div className="card"><strong>{data.runs.length}</strong><span>Прогонов команды</span></div>
        <div className="card"><strong>{data.runs.filter(r => r.matches_reference === true).length}/{data.runs.filter(r => typeof r.matches_reference === "boolean").length || "—"}</strong><span>Совпадения с эталоном</span></div>
        <div className="card"><strong>{display(data.runs.every(r => Number.isFinite(r.runtime_ms)) ? (data.runs.reduce((total, r) => total + r.runtime_ms, 0) / data.runs.length).toFixed(2) : null)}</strong><span>Среднее время расчёта, мс</span></div>
      </div>
      <section className="card settings"><h2>Результаты прогонов</h2>
        <p>{allScenarios.size} сценариев · {data.runs.length} прогонов · {data.source_file}</p>
        <div className="fields two analytics-filters">
          <label>Тестовая карта<select value={map} onChange={e => { setMap(e.target.value); setScenario(""); setRunIndex(undefined); }}><option value="">Все карты</option>{testMaps.filter(id => data.runs.some(run => scenarioMap(run) === id)).map(id => <option value={id} key={id}>Карта {testMaps.indexOf(id) + 1}</option>)}</select></label>
          <label>Сценарий<select value={scenario} onChange={e => setScenario(e.target.value)}><option value="">Все сценарии</option>{scenarios.map(s => <option key={s}>{s}</option>)}</select></label>
          <label>Алгоритм<select value={algorithm} onChange={e => setAlgorithm(e.target.value)}><option value="">Все алгоритмы</option>{algorithms.map(a => <option key={a} value={a}>{algorithmLabels[a] ?? a}</option>)}</select></label>
        </div>
      </section>
      {displayed.length > 0 ? <>
        <AlgorithmComparison runs={displayed} summary={map || scenario || algorithm ? {} : data.summary}/>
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
            <td>{display(run.matches_reference)}</td><td>{display(run.runtime_ms)}</td><td><a className="text-link" href="#run-details" onClick={event => { event.preventDefault(); setRunIndex(data.runs.indexOf(run)); requestAnimationFrame(() => document.getElementById("run-details")?.scrollIntoView({ block: "start", behavior: "smooth" })); }}>Открыть</a></td>
          </tr>)}</tbody>
        </table></div>
      </> : <Empty>Для выбранной пары нет прогонов.</Empty>}
      {selectedRun && <section className="card settings run-detail" id="run-details"><h2>Сценарий {selectedRun.scenario_id} · {algorithmLabels[selectedRun.algorithm] ?? selectedRun.algorithm}</h2><details><summary>Входные данные</summary><pre>{JSON.stringify(selectedRun.input_conditions, null, 2)}</pre></details><details><summary>Ожидаемый результат</summary><pre>{JSON.stringify(selectedRun.expected_result, null, 2)}</pre></details><details open><summary>Фактический результат и расписание</summary><pre>{JSON.stringify(selectedRun.actual_result, null, 2)}</pre></details><p>Совпадение с эталоном — {display(selectedRun.matches_reference)}</p>{!replay && <p>Для пересчёта необходим полный RouteRequest в поле input_conditions.</p>}</section>}
      {replay && <ScenarioReplay key={runIndex} request={replay}/>}
      {Object.keys(data.summary).length > 0 && <details className="card settings team-metrics" open><summary>Командная сводка — достижимость и оптимальные расписания</summary><dl>{Object.entries(data.summary).map(([key, value]) => <div key={key}><dt>{algorithmLabels[key] ?? key}</dt><dd>{value && typeof value === "object" ? <pre>{JSON.stringify(value, null, 2)}</pre> : display(value)}</dd></div>)}</dl></details>}
    </div>}
  </div>;
}
