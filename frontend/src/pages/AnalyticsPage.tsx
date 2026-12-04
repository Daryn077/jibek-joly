import SourceData from "../components/SourceData";
import { useEffect, useState } from "react";
import { api, ApiError } from "../services/api";
import { useLocale } from "../i18n";
import { ErrorNotice, fieldErrors, Loading } from "../components/Shared";
import { RouteDetails } from "../components/RouteDetails";
import type { ExperimentResults, ExperimentRun, RouteRequest, RouteResult } from "../types/api";
import { timeIsValid } from "../state";

const datasets = ["map_01", "map_02", "map_03", "map_04"];
const datasetTitles: [string, string, string][] = [
  ["Ожидание открытия", "Ашылуды күту", "Waiting for opening"],
  ["Ровно при закрытии", "Дәл жабылғанда", "Exactly at closing"],
  ["Выбор перед сеансом", "Сеанс алдындағы таңдау", "Choice before the session"],
  ["Недостижимый сеанс", "Үлгеру мүмкін емес сеанс", "Unreachable session"],
];
const letters: Record<string, string> = { id_order: "A", earliest_finish: "B", global_optimization: "C" };
const letter = (algorithm: string) => letters[algorithm] ?? algorithm;
const datasetOf = (run: ExperimentRun) => {
  const id = String(run.scenario_id);
  const match = /^map_?0?([1-4])(?:[_/]|$)/.exec(id);
  return match ? "map_0" + match[1] : id.split("/")[0];
};
function readObject(value: unknown): Record<string, unknown> | null {
  try {
    const parsed = typeof value === "string" ? JSON.parse(value) : value;
    return parsed !== null && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
  } catch { return null; }
}
function getInput(run: ExperimentRun): RouteRequest | null {
  const raw = readObject(run.input_conditions);
  const input = (readObject(raw?.request) ?? raw) as Partial<RouteRequest> | null;
  return input && typeof input.start_time === "string" && typeof input.budget_minutes === "number" &&
    typeof input.start_place_id === "string" && typeof input.interest === "string" && Object.hasOwn(input, "ticket") &&
    (input.ticket === null || Boolean(input.ticket?.place_id)) &&
    Array.isArray(input.places) && Array.isArray(input.transitions) ? input as RouteRequest : null;
}
const show = (value: unknown) => value == null ? "—" : typeof value === "object" ? JSON.stringify(value, null, 2) : String(value);

export default function AnalyticsPage() {
  const { t } = useLocale();
  const [data, setData] = useState<ExperimentResults>();
  const [error, setError] = useState<unknown>();
  const [busy, setBusy] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const [dataset, setDataset] = useState("");
  const [scenarioId, setScenarioId] = useState("");
  const [archive, setArchive] = useState<ExperimentResults>();
  const [source, setSource] = useState<"api" | "archive">("api");
  const displayed = source === "archive" ? archive : data;
  async function openArchive() {
    if (archive) { setSource("archive"); setDataset(""); setScenarioId(""); return; }
    setBusy(true);
    try {
      const loaded = await import("../data/algorithmReport");
      setArchive(loaded.algorithmReport);
      setSource("archive"); setDataset(""); setScenarioId("");
    } catch (err) { setError(err); }
    finally { setBusy(false); }
  }
  useEffect(() => {
    let active = true;
    api.getExperimentResults().then(value => { if (active) setData(value); }).catch(err => {
      if (active) setError(err);
    }).finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [attempt]);
  const algorithms: Record<string, string> = {
    A: t("Последовательный выбор", "Кезекпен таңдау", "Sequential selection"),
    B: t("Выбор по раннему завершению", "Ерте аяқталу бойынша таңдау", "Earliest finish selection"),
    C: t("Глобальная оптимизация", "Жаһандық оңтайландыру", "Global optimization"),
  };
  const all = displayed?.runs ?? [];
  const baseline = all.filter(run => getInput(run)?.ticket === null || readObject(run.input_conditions)?.archived_baseline === true);
  const experimentRuns = all.filter(run => !baseline.includes(run));
  const filtered = experimentRuns.filter(run => !dataset || datasetOf(run) === dataset);
  const scenarioIds = [...new Set(filtered.map(run => String(run.scenario_id)))];
  const selection = scenarioIds.includes(scenarioId) ? scenarioId : scenarioIds[0];
  const selectedRuns = filtered.filter(run => String(run.scenario_id) === selection);
  const summary = Object.keys(algorithms).map(id => {
    const rows = experimentRuns.filter(run => letter(run.algorithm) === id);
    const official = Object.entries(displayed?.summary ?? {}).find(([key]) => letter(key) === id)?.[1];
    const published = readObject(official);
    const decisions = rows.flatMap(run => {
      const expected = readObject(run.expected_result)?.ticket_reachable;
      return typeof expected === "boolean" && typeof run.ticket_reachable === "boolean" ? [expected === run.ticket_reachable] : [];
    });
    const feasible = rows.filter(run => readObject(run.expected_result)?.ticket_reachable === true && typeof run.matches_reference === "boolean");
    const ratio = (values: boolean[]) => values.length ? values.filter(Boolean).length + "/" + values.length : "—";
    return { id, decisions: published?.ticket_reachability_correct ?? (typeof published?.correct_ticket_decisions === "number" && typeof published.runs === "number" ? published.correct_ticket_decisions + "/" + published.runs : published?.correct_ticket_decisions) ?? ratio(decisions),
      optimal: published?.optimal_feasible_count ?? published?.optimal_schedules ?? (typeof published?.optimal_routes === "number" && typeof published.feasible_cases === "number" ? published.optimal_routes + "/" + published.feasible_cases : undefined) ?? ratio(feasible.map(run => run.matches_reference === true)) };
  });
  const example = all.flatMap(b => {
    if (letter(b.algorithm) !== "B") return [];
    const c = all.find(run => run.scenario_id === b.scenario_id && letter(run.algorithm) === "C");
    return c && (c.ticket_reachable === true && b.ticket_reachable === false ||
      c.ticket_reachable === b.ticket_reachable && (c.total_visits_count > b.total_visits_count ||
        c.total_visits_count === b.total_visits_count && Boolean(c.finish_time && b.finish_time && c.finish_time < b.finish_time))) ? [{ b, c }] : [];
  })[0];
  const noData = error instanceof ApiError && error.body.code === "EXPERIMENT_RESULTS_NOT_FOUND";
  const columns = [
    t("Сценарий", "Сценарий", "Scenario"), t("Режим", "Режим", "Mode"), t("Ожидалось", "Күтілген нәтиже", "Expected"),
    t("Получено", "Нақты нәтиже", "Actual"), t("Метрики", "Көрсеткіштер", "Metrics"), t("Расчёт, мс", "Есептеу, мс", "Runtime, ms"),
  ];
  function table(runs: ExperimentRun[]) {
    return <div className="table-scroll" tabIndex={0}><table className="experiments">
      <thead><tr>{columns.map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
      <tbody>{runs.map((run, index) => {
        const id = letter(run.algorithm);
        const request = getInput(run);
        const actual = readObject(run.actual_result);
        const yesNo = (value: boolean | null) => value == null ? "—" : value ? t("да", "иә", "yes") : t("нет", "жоқ", "no");
        const metric = (key: string, value: unknown) => <div><dt>{key}</dt><dd>{show(value)}</dd></div>;
        const archiveVisits: { place_id: string; end_time: string }[] = Array.isArray(actual?.visits) ? actual.visits : [];
        const closing = Array.isArray(actual?.route) && request ? request.places.filter(place =>
          (actual.route as { place_id?: string; visit_end?: string }[]).some(stop => stop?.place_id === place.id && stop.visit_end === place.closing_time) || archiveVisits.some(stop => stop.place_id === place.id && stop.end_time === place.closing_time)) : [];
        const closedIds = run.scenario_id === "exact_closing" && archiveVisits.some(stop => stop.place_id === "C" && stop.end_time === "10:45") ? ["C"] : closing.map(place => place.id);
        return <tr key={String(run.scenario_id) + run.algorithm + index}>
          <th scope="row">{run.scenario_id}<details><summary>{t("Подробности", "Толығырақ", "Details")}</summary>
            <h4>{t("Входные данные", "Бастапқы деректер", "Inputs")}</h4><pre>{show(run.input_conditions)}</pre>
            <h4>{t("Расписание", "Кесте", "Schedule")}</h4><pre>{show(actual?.visits ?? actual?.route ?? run.actual_result)}</pre>

          </details></th>
          <td>{id} · {algorithms[id] ?? run.algorithm}</td><td><pre>{show(run.expected_result)}</pre></td><td><pre>{show(run.actual_result)}</pre></td>
          <td><dl className="row-metrics">
            {metric(t("Визиты", "Сапарлар", "Visits"), run.total_visits_count)}
            {metric(t("Ожидание, мин", "Күту, мин", "Wait, min"), run.waiting_minutes)}
            {metric(t("Финиш", "Аяқталуы", "Finish"), run.finish_time)}
            {metric(t("Билет достижим", "Билетке үлгеру", "Ticket reachable"), yesNo(run.ticket_reachable))}
            {metric(t("Совпадение с эталоном", "Эталонға сәйкестік", "Matches reference"), yesNo(run.matches_reference))}
          </dl>{closedIds.length > 0 && <small>{t("Ровно при закрытии", "Дәл жабылғанда", "Exactly at closing")} · {closedIds.join(", ")}</small>}</td>
          <td>{show(run.runtime_ms)}</td>
        </tr>;
      })}</tbody>
    </table></div>;
  }

  return <div className="stack">
    <header className="page-title"><h1>{t("Эксперименты", "Тәжірибелер", "Experiments")}</h1>
      <p>{t("Программа: 4 набора по 5–7 площадок, 12 сценариев и 36 прогонов A/B/C.", "Бағдарлама: 5–7 орыннан 4 жиын, 12 сценарий және 36 A/B/C сынағы.", "Protocol: 4 datasets of 5–7 venues, 12 scenarios and 36 A/B/C runs.")}</p>
    </header>
    <section className="panel stack"><h2>{t("Режимы сравнения", "Салыстыру режимдері", "Comparison modes")}</h2>
      <ul className="line-list">{Object.entries(algorithms).map(([id, label]) => <li key={id}><strong>{id} · {label}</strong></li>)}</ul>
      <div className="table-scroll" tabIndex={0}><table>
        <thead><tr><th scope="col">{t("Набор данных", "Деректер жиыны", "Dataset")}</th>
          <th scope="col">{t("Опубликовано прогонов", "Жарияланған сынақтар", "Published runs")}</th></tr></thead>
        <tbody>{datasets.map((id, index) => <tr key={id}><th scope="row">{index + 1} · {t(...datasetTitles[index])}</th>
          <td>{displayed ? experimentRuns.filter(run => datasetOf(run) === id).length : "—"}</td></tr>)}</tbody>
      </table></div>
      {busy && <Loading/>}
      {!busy && source === "api" && (noData || !error && !all.length) && <p className="notice">{t("Командный API пока не публикует результаты.", "Командалық API нәтижелерді әзірге жарияламады.", "The team API has not published results yet.")}</p>}
      {source === "api" && !noData && <ErrorNotice error={error}/>}
      {source === "archive" && <p className="notice">{t("Опубликованный отчёт алгоритмиста", "Алгоритмші жариялаған есеп", "Published algorithm report")} · <a href="https://github.com/Daryn077/jibek-joly/blob/cdb83fd/algorithms/algorithms/results/experiments.json">cdb83fd</a></p>}
      <div className="actions"><button className="secondary" type="button" disabled={busy || source === "archive"} onClick={() => void openArchive()}>
        {t("Открыть отчёт алгоритмиста", "Алгоритмші есебін ашу", "Open algorithm report")}</button>
      {!busy && <button className="secondary" onClick={() => { setSource("api"); setBusy(true); setError(undefined); setAttempt(value => value + 1); }}>
        {t("Обновить результаты", "Нәтижелерді жаңарту", "Refresh results")}</button>}</div>
    </section>
    <section className="panel stack"><h2>{t("Базовое сравнение без билета", "Билетсіз негізгі салыстыру", "Baseline comparison without tickets")}</h2>
      {baseline.length ? table(baseline) : <p>{t("Опубликованных базовых прогонов пока нет.", "Негізгі сынақтар әлі жарияланбаған.", "No baseline runs have been published.")}</p>}
    </section>
    {all.length > 0 && <section className="panel stack"><h2>{t("Прогоны по наборам данных", "Деректер жиыны бойынша сынақтар", "Runs by dataset")}</h2>
      <div className="table-scroll" tabIndex={0}><table>
        <thead><tr><th scope="col">{t("Алгоритм", "Алгоритм", "Algorithm")}</th>
          <th scope="col">{t("Верные решения по билету", "Билет бойынша дұрыс шешімдер", "Correct ticket decisions")}</th>
          <th scope="col">{t("Оптимальные выполнимые маршруты", "Орындалатын оңтайлы бағыттар", "Optimal feasible routes")}</th></tr></thead>
        <tbody>{summary.map(row => <tr key={row.id}><th scope="row">{row.id}</th><td>{show(row.decisions)}</td><td>{show(row.optimal)}</td></tr>)}</tbody>
      </table></div>
      <select aria-label={t("Набор данных", "Деректер жиыны", "Dataset")} value={dataset} onChange={event => { setDataset(event.target.value); setScenarioId(""); }}>
        <option value="">{t("Все наборы", "Барлық жиындар", "All datasets")}</option>
        {datasets.map((id, index) => <option key={id} value={id}>{t("Набор", "Жиын", "Dataset")} {index + 1}</option>)}
      </select>
      {selectedRuns.length > 0 ? <>
        <label className="field">{t("Сценарий", "Сценарий", "Scenario")}<select aria-label={t("Сценарий", "Сценарий", "Scenario")} value={selection} onChange={event => setScenarioId(event.target.value)}>
          {scenarioIds.map(id => <option key={id}>{id}</option>)}</select></label>
        <div className="algorithm-grid">{Object.entries(algorithms).map(([id, title]) => {
          const run = selectedRuns.find(value => letter(value.algorithm) === id);
          const actual = readObject(run?.actual_result);
          const nestedTicket = readObject(actual?.ticket);
          return <section key={id} className="comparison"><h3>{id} · {title}</h3>
            <p className="route-order">{Array.isArray(run?.route) ? run.route.join(" → ") || "—" : show(run?.route)}</p>
            {run ? <dl className="metrics">
              <div><dt>{t("Визиты", "Сапарлар", "Visits")}</dt><dd>{run.total_visits_count}</dd></div>
              <div><dt>{t("Финиш", "Аяқталуы", "Finish")}</dt><dd>{show(run.finish_time)}</dd></div>
              <div><dt>{t("Ожидание, мин", "Күту, мин", "Wait, min")}</dt><dd>{run.waiting_minutes}</dd></div>
              <div><dt>{t("Расчёт, мс", "Есептеу, мс", "Runtime, ms")}</dt><dd>{show(run.runtime_ms)}</dd></div>
              <div><dt>{t("Раннее прибытие", "Ең ерте келу", "Earliest arrival")}</dt><dd>{show(run.earliest_ticket_arrival ?? actual?.earliest_ticket_arrival ?? nestedTicket?.earliest_arrival ?? (run.ticket_reachable === false ? nestedTicket?.arrival_time : undefined))}</dd></div>
              <div><dt>{t("Опоздание, мин", "Кешігу, мин", "Late, min")}</dt><dd>{show(run.lateness_minutes)}</dd></div>
              <div><dt>{t("Билет достижим", "Билетке үлгеру", "Ticket reachable")}</dt><dd>{run.ticket_reachable == null ? "—" : run.ticket_reachable ? t("Да", "Иә", "Yes") : t("Нет", "Жоқ", "No")}</dd></div>
              <div><dt>{t("Эталон", "Эталон", "Reference")}</dt><dd>{run.matches_reference == null ? "—" : run.matches_reference ? t("Совпадает", "Сәйкес", "Match") : t("Различается", "Өзгеше", "Different")}</dd></div>
            </dl> : <p>{t("Нет опубликованного прогона.", "Жарияланған сынақ жоқ.", "No published run.")}</p>}
          </section>;
        })}</div>
        {table(selectedRuns)}
        {selectedRuns.filter(run => letter(run.algorithm) === "C").map(run => {
          const input = getInput(run);
          return input ? <Replay key={run.scenario_id} input={input}/> : null;
        })}
      </> : <p>{t("По этому набору результатов пока нет.", "Бұл жиынның нәтижелері әзірге жоқ.", "No results for this dataset yet.")}</p>}
      {example && <section className="stack"><h3>{t("Пример преимущества C над B", "C режимінің B режимінен артықшылығы", "Example of C outperforming B")} · {example.b.scenario_id}</h3>
        <div className="example-compare">{[example.b, example.c].map(run => <div className="comparison" key={run.algorithm}>
          <strong>{letter(run.algorithm)} · {algorithms[letter(run.algorithm)]}</strong>
          <p className="route-order">{Array.isArray(run.route) ? run.route.join(" → ") || "—" : show(run.route)}</p>
          <p>{t("Визиты", "Сапарлар", "Visits")} {run.total_visits_count} · {t("Ожидание, мин", "Күту, мин", "Wait, min")} {run.waiting_minutes} · {t("Финиш", "Аяқталуы", "Finish")} {show(run.finish_time)}</p>
        </div>)}</div>
      </section>}
      {displayed && Object.keys(displayed.summary).length > 0 && <details><summary>{t("Сводка команды и независимый эталон", "Команда қорытындысы және тәуелсіз эталон", "Team summary and independent reference")}</summary><pre>{show(displayed.summary)}</pre></details>}
    </section>}
  </div>;
}

function Replay({ input }: { input: RouteRequest }) {
  const { t } = useLocale();
  const [draft, setDraft] = useState(input);
  const [busy, setBusy] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const [error, setError] = useState<unknown>();
  const [result, setResult] = useState<{ route: RouteResult; ticket: RouteRequest["ticket"] }>();
  const patch = (change: Partial<RouteRequest>) => setDraft(value => ({ ...value, ...change }));
  async function run() {
    if (busy) return;
    const invalid = draft.transitions.some(edge => !Number.isInteger(edge.duration_minutes) || edge.duration_minutes < 0 || edge.duration_minutes > 1440) ||
      !timeIsValid(draft.start_time) || !Number.isInteger(draft.budget_minutes) || draft.budget_minutes < 1 ||
      Boolean(draft.ticket && (!timeIsValid(draft.ticket.start_time) || !timeIsValid(draft.ticket.end_time) || draft.ticket.start_time >= draft.ticket.end_time));
    setInvalid(invalid);
    if (invalid) return;
    setBusy(true); setError(undefined);
    try { setResult({ route: await api.planRoute(draft), ticket: draft.ticket }); }
    catch (err) { setError(err); }
    finally { setBusy(false); }
  }
  return <details className="replay"><summary>{t("Изменить вход и пересчитать C", "Кірісті өзгертіп, C қайта есептеу", "Edit inputs and rerun C")}</summary>
    <fieldset className="stack" disabled={busy}>
      <div className="lab-inputs">
        <label>{t("Время старта", "Басталу уақыты", "Start time")}<input type="time" value={draft.start_time} onChange={e => patch({ start_time: e.target.value })}/></label>
        <label>{t("Бюджет, мин", "Бюджет, мин", "Budget, min")}<input type="number" value={Number.isNaN(draft.budget_minutes) ? "" : draft.budget_minutes}
          onChange={e => patch({ budget_minutes: e.target.valueAsNumber })}/></label>
        {draft.ticket && <>
          <label>{t("Начало сеанса", "Сеанстың басталуы", "Session starts")}<input type="time" value={draft.ticket.start_time}
            onChange={e => draft.ticket && patch({ ticket: { ...draft.ticket, start_time: e.target.value } })}/></label>
          <label>{t("Конец сеанса", "Сеанстың аяқталуы", "Session ends")}<input type="time" value={draft.ticket.end_time}
            onChange={e => draft.ticket && patch({ ticket: { ...draft.ticket, end_time: e.target.value } })}/></label>
        </>}
      </div>
      <SourceData data={{ start_point: { id: input.start_place_id } }} input={draft} errors={fieldErrors(error)} change={patch} reset={() => setDraft(input)}/>
      <button className="secondary" onClick={() => void run()}>{t("Повторить расчёт C", "C есебін қайталау", "Rerun C")}</button>
    </fieldset>
    {invalid && <p className="field-error">{t("Проверьте время, бюджет и минуты переходов.", "Уақытты, бюджетті және өту минуттарын тексеріңіз.", "Check times, budget and transfer minutes.")}</p>}
    {busy && <Loading/>}<ErrorNotice error={error}/>
    {result && <RouteDetails result={result.route} ticket={result.ticket}/>}
  </details>;
}