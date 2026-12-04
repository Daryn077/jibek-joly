import { useEffect, useState } from "react";
import { api, ApiError } from "../services/api";
import { useLocale } from "../i18n";
import { ErrorNotice, Loading } from "../components/Shared";
import { RouteDetails } from "../components/RouteDetails";
import type { ExperimentResults, ExperimentRun, RouteRequest, RouteResult } from "../types/api";
import { timeIsValid } from "../state";

const datasets = ["map_01", "map_02", "map_03", "map_04"];
const letters: Record<string, string> = { id_order: "A", earliest_finish: "B", global_optimization: "C" };
const letter = (algorithm: string) => letters[algorithm] ?? algorithm;
const datasetOf = (run: ExperimentRun) => String(run.scenario_id).split("/")[0];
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
  const all = data?.runs ?? [];
  const baseline = all.filter(run => getInput(run)?.ticket === null);
  const experimentRuns = all.filter(run => !baseline.includes(run));
  const summary = Object.keys(algorithms).map(id => {
    const rows = experimentRuns.filter(run => letter(run.algorithm) === id);
    const official = Object.entries(data?.summary ?? {}).find(([key]) => letter(key) === id)?.[1];
    const published = readObject(official);
    const decisions = rows.flatMap(run => {
      const expected = readObject(run.expected_result)?.ticket_reachable;
      return typeof expected === "boolean" && typeof run.ticket_reachable === "boolean" ? [expected === run.ticket_reachable] : [];
    });
    const feasible = rows.filter(run => readObject(run.expected_result)?.ticket_reachable === true && typeof run.matches_reference === "boolean");
    const ratio = (values: boolean[]) => values.length ? values.filter(Boolean).length + "/" + values.length : "—";
    return { id, decisions: published?.ticket_reachability_correct ?? published?.correct_ticket_decisions ?? ratio(decisions),
      optimal: published?.optimal_feasible_count ?? published?.optimal_schedules ?? ratio(feasible.map(run => run.matches_reference === true)) };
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
        const closing = Array.isArray(actual?.route) && request ? request.places.filter(place =>
          (actual.route as { place_id?: string; visit_end?: string }[]).some(stop => stop?.place_id === place.id && stop.visit_end === place.closing_time)) : [];
        return <tr key={String(run.scenario_id) + run.algorithm + index}>
          <th scope="row">{run.scenario_id}<details><summary>{t("Подробности", "Толығырақ", "Details")}</summary>
            <h4>{t("Входные данные", "Бастапқы деректер", "Inputs")}</h4><pre>{show(run.input_conditions)}</pre>
            <h4>{t("Расписание", "Кесте", "Schedule")}</h4><pre>{show(actual?.route ?? run.actual_result)}</pre>
            {request && id === "C" && <Replay input={request}/>}
          </details></th>
          <td>{id} · {algorithms[id] ?? run.algorithm}</td><td><pre>{show(run.expected_result)}</pre></td><td><pre>{show(run.actual_result)}</pre></td>
          <td><dl className="row-metrics">
            {metric(t("Визиты", "Сапарлар", "Visits"), run.total_visits_count)}
            {metric(t("Ожидание, мин", "Күту, мин", "Wait, min"), run.waiting_minutes)}
            {metric(t("Финиш", "Аяқталуы", "Finish"), run.finish_time)}
            {metric(t("Билет достижим", "Билетке үлгеру", "Ticket reachable"), yesNo(run.ticket_reachable))}
            {metric(t("Совпадение с эталоном", "Эталонға сәйкестік", "Matches reference"), yesNo(run.matches_reference))}
          </dl>{closing.length > 0 && <small>{t("Ровно при закрытии", "Дәл жабылғанда", "Exactly at closing")} · {closing.map(p => p.id).join(", ")}</small>}</td>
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
        <tbody>{datasets.map((id, index) => <tr key={id}><th scope="row">{index + 1}</th>
          <td>{data ? experimentRuns.filter(run => datasetOf(run) === id).length : "—"}</td></tr>)}</tbody>
      </table></div>
      {busy && <Loading/>}
      {!busy && (noData || !error && !all.length) && <p className="notice">{t("Команда ещё не опубликовала результаты.", "Команда нәтижелерді әлі жарияламады.", "The team has not published any results yet.")}</p>}
      {!noData && <ErrorNotice error={error}/>}
      {!busy && <button className="secondary" onClick={() => { setBusy(true); setError(undefined); setAttempt(value => value + 1); }}>
        {t("Обновить результаты", "Нәтижелерді жаңарту", "Refresh results")}</button>}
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
      <select aria-label={t("Набор данных", "Деректер жиыны", "Dataset")} value={dataset} onChange={event => setDataset(event.target.value)}>
        <option value="">{t("Все наборы", "Барлық жиындар", "All datasets")}</option>
        {datasets.map((id, index) => <option key={id} value={id}>{t("Набор", "Жиын", "Dataset")} {index + 1}</option>)}
      </select>
      {experimentRuns.some(run => !dataset || datasetOf(run) === dataset) ? table(experimentRuns.filter(run => !dataset || datasetOf(run) === dataset)) :
        <p>{t("По этому набору результатов пока нет.", "Бұл жиынның нәтижелері әзірге жоқ.", "No results for this dataset yet.")}</p>}
      {example && <p>{t("Пример преимущества C над B", "C режимінің B режимінен артықшылығы", "Example of C outperforming B")} · {example.b.scenario_id} · B {example.b.total_visits_count} / {example.b.finish_time} · C {example.c.total_visits_count} / {example.c.finish_time}</p>}
      {data && Object.keys(data.summary).length > 0 && <details><summary>{t("Сводка команды и независимый эталон", "Команда қорытындысы және тәуелсіз эталон", "Team summary and independent reference")}</summary><pre>{show(data.summary)}</pre></details>}
    </section>}
  </div>;
}

function Replay({ input }: { input: RouteRequest }) {
  const { t } = useLocale();
  const [edge, setEdge] = useState(0);
  const [duration, setDuration] = useState(input.transitions[0]?.duration_minutes ?? 0);
  const [session, setSession] = useState(input.ticket);
  const [busy, setBusy] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const [error, setError] = useState<unknown>();
  const [result, setResult] = useState<{ route: RouteResult; ticket: RouteRequest["ticket"] }>();
  async function run() {
    if (busy) return;
    setInvalid(false);
    if (input.transitions.length > 0 && (!Number.isInteger(duration) || duration < 0 || duration > 1440) ||
      session && (!timeIsValid(session.start_time) || !timeIsValid(session.end_time) || session.start_time >= session.end_time)) {
      setInvalid(true); return;
    }
    setBusy(true); setError(undefined);
    try {
      const route = await api.planRoute({ ...input, ticket: session,
        transitions: input.transitions.map((value, index) => index === edge ? { ...value, duration_minutes: duration } : value) });
      setResult({ route, ticket: session });
    } catch (err) { setError(err); }
    finally { setBusy(false); }
  }
  return <div className="stack">
    {input.transitions.length > 0 && <><label>{t("Переход", "Өту", "Transfer")} <select value={edge} disabled={busy} onChange={e => {
      const index = Number(e.target.value); setEdge(index); setDuration(input.transitions[index].duration_minutes);
    }}>{input.transitions.map(value => <option key={value.from_id + ":" + value.to_id} value={input.transitions.indexOf(value)}>{value.from_id} → {value.to_id}</option>)}</select></label>
      <label>{t("Минуты", "Минут", "Minutes")} <input disabled={busy} type="number" value={Number.isNaN(duration) ? "" : duration} min="0" max="1440" onChange={e => setDuration(e.target.valueAsNumber)}/></label></>}
    {session && <><label>{t("Начало сеанса", "Сеанстың басталуы", "Session starts")} <input disabled={busy} type="time" value={session.start_time} onChange={e => setSession({ ...session, start_time: e.target.value })}/></label>
      <label>{t("Конец сеанса", "Сеанстың аяқталуы", "Session ends")} <input disabled={busy} type="time" value={session.end_time} onChange={e => setSession({ ...session, end_time: e.target.value })}/></label></>}
    <button className="secondary" disabled={busy} onClick={() => void run()}>{t("Повторить расчёт C", "C есебін қайталау", "Rerun C")}</button>
    {invalid && <p className="field-error">{t("Проверьте минуты перехода и время сеанса.", "Өту минуттары мен сеанс уақытын тексеріңіз.", "Check transfer minutes and session times.")}</p>}
    {busy && <Loading/>}<ErrorNotice error={error}/>
    {result && <RouteDetails result={result.route} ticket={result.ticket}/>}
  </div>;
}
