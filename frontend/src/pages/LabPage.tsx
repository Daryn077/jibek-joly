import { useState } from "react";
import { RouteDetails } from "../components/RouteDetails";
import SourceData from "../components/SourceData";
import { ErrorNotice, fieldErrors, Loading } from "../components/Shared";
import { useLocale } from "../i18n";
import { api, ApiError } from "../services/api";
import { toRequest } from "../state";
import { categories, compare, observe, scenarios, type Comparison, type Observation, type Scenario } from "../lab/scenarios";
import type { MapData, RouteRequest } from "../types/api";

type Outcome = {
  status: "passed" | "failed" | "unavailable" | "review";
  elapsed?: number; observed?: Observation; comparisons?: Comparison[]; error?: unknown;
  reason?: "edited" | "consent" | "journal";
};
type Draft = { scenario: Scenario; data: MapData; base: RouteRequest; original: RouteRequest; input: RouteRequest };
const printable = (value: unknown) => value === undefined ? "—" : typeof value === "string" ? value : JSON.stringify(value);
const isUnavailable = (error: unknown) => error instanceof ApiError && (error.status === 0 || error.status === 501 || error.status === 502 || error.status === 503 || error.status === 504);
async function load(scenario: Scenario): Promise<Draft> {
  const data = await (scenario.ticket ? api.getTicketMap() : api.getDefaultMap());
  const base = toRequest(data);
  const original = scenario.alter?.(base) ?? base;
  return { scenario, data, base, original, input: original };
}

export default function LabPage() {
  const { t, name, lang } = useLocale();
  const [selected, setSelected] = useState(1);
  const [draft, setDraft] = useState<Draft>();
  const [busy, setBusy] = useState(false);
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState<unknown>();
  const [outcomes, setOutcomes] = useState<Partial<Record<number, Outcome>>>({});
  const scenario = scenarios.find(item => item.id === selected) ?? scenarios[0];
  const current = draft?.scenario.id === selected ? draft : undefined;
  const outcome = outcomes[selected];
  const changed = current && JSON.stringify(current.input) !== JSON.stringify(current.original);
  const label = (status?: Outcome["status"]) => {
    if (status === "passed") return t("Пройдено", "Өтті", "Passed");
    if (status === "failed") return t("Не пройдено", "Өтпеді", "Failed");
    if (status === "unavailable") return t("Backend недоступен", "Backend қолжетімсіз", "Backend unavailable");
    return t("Не проверено", "Тексерілмеді", "Not verified");
  };
  function select(id: number) { setSelected(id); setError(undefined); }
  function remember(id: number, value: Outcome) { setOutcomes(previous => ({ ...previous, [id]: value })); }
  async function loadSelected() {
    setBusy(true); setError(undefined);
    try { setDraft(await load(scenario)); setOutcomes(previous => ({ ...previous, [selected]: undefined })); }
    catch (err) { setError(err); }
    finally { setBusy(false); }
  }
  async function check(item: Scenario, existing?: Draft, showDraft = false) {
    if (item.skip && !consent) { remember(item.id, { status: "review", reason: "consent" }); return; }
    const started = performance.now();
    try {
      const loaded = existing ?? await load(item);
      if (showDraft && !existing) setDraft(loaded);
      const observed = await observe(item, loaded.input, loaded.base, consent);
      const edited = JSON.stringify(loaded.input) !== JSON.stringify(loaded.original);
      const comparison = edited ? undefined : compare(item.expected, observed);
      const reason = edited ? "edited" : item.journal && (!observed.operation?.input_changes.length || !observed.operation.route_changes.length) ? "journal" : undefined;
      const status = comparison?.some(row => !row.matches) ? "failed" : reason ? "review" : "passed";
      remember(item.id, { status, elapsed: performance.now() - started, observed, comparisons: comparison, reason });
    } catch (err) {
      remember(item.id, { status: isUnavailable(err) ? "unavailable" : "failed", elapsed: performance.now() - started, error: err });
    }
  }
  async function run(all = false) {
    setError(undefined); setBusy(true);
    try {
      if (all) {
        setDraft(undefined); setOutcomes({});
        for (const item of scenarios) await check(item);
      }
      else await check(scenario, current, true);
    } finally { setBusy(false); }
  }
  function patch(change: Partial<RouteRequest>) {
    setDraft(previous => previous ? { ...previous, input: { ...previous.input, ...change } } : previous);
    setOutcomes(previous => ({ ...previous, [selected]: undefined }));
  }
  function reset() {
    if (current) setDraft({ ...current, input: current.original });
    setOutcomes(previous => ({ ...previous, [selected]: undefined }));
    setError(undefined);
    if (scenario.skip) setConsent(false);
  }
  const fields = fieldErrors(outcome?.error);
  for (const violation of outcome?.observed?.violations ?? []) {
    Object.assign(fields, fieldErrors(violation));
  }
  if (scenario.invalid && fields["places.0"] && !fields["places.0.closing_time"]) fields["places.0.closing_time"] = fields["places.0"];
  const elapsed = outcome?.elapsed === undefined ? "—" : (outcome.elapsed / 1000).toLocaleString(lang, { maximumFractionDigits: 3 }) + " " + t("с", "с", "s");
  const expected = compare(scenario.expected, { rejected: [], violations: [] });
  return <div className="stack lab">
    <header className="page-title section-head"><div>
      <h1>{t("Лаборатория маршрутов", "Бағыт зертханасы", "Route lab")}</h1>
      <p>{t("16 сценариев · живые ответы API", "16 сценарий · нақты API жауаптары", "16 scenarios · live API responses")}</p>
    </div><button className="primary" disabled={busy} onClick={() => void run(true)}>{t("Проверить все сценарии", "Барлық сценарийді тексеру", "Run all scenarios")}</button></header>
    <label className="check"><input type="checkbox" checked={consent} disabled={busy} onChange={event => setConsent(event.target.checked)}/>
      {t("Разрешаю продолжить без билета только в проверочной прогулке №11.", "Тек №11 сынақ серуенін билетсіз жалғастыруға келісемін.", "I consent to skipping the ticket in test walk 11 only.")}</label>
    <div className="lab-grid">
      <nav className="panel lab-nav" aria-label={t("Сценарии", "Сценарийлер", "Scenarios")}>
        {(Object.entries(categories) as [Scenario["category"], Scenario["title"]][]).map(([key, title]) =>
          <section key={key}><h2>{t(...title)}</h2><ul>{scenarios.filter(item => item.category === key).map(item =>
            <li key={item.id}><button type="button" disabled={busy} aria-current={item.id === selected ? "true" : undefined} onClick={() => select(item.id)}>
              <span>{String(item.id).padStart(2, "0")}</span><strong>{t(...item.title)}</strong>
              <small className={"status-" + (outcomes[item.id]?.status ?? "review")}>{label(outcomes[item.id]?.status)}</small>
            </button></li>)}</ul></section>)}
      </nav>
      <div className="stack">
        <section className="panel stack">
          <header className="section-head"><h2>{scenario.id}. {t(...scenario.title)}</h2><span className={"status-" + (outcome?.status ?? "review")}>{label(outcome?.status)}</span></header>
          <p>{t(...scenario.task)}</p>
          <div className="actions">
            <button className="secondary" type="button" disabled={busy} onClick={() => void loadSelected()}>{t("Загрузить сценарий", "Сценарийді жүктеу", "Load scenario")}</button>
            <button className="primary" type="button" disabled={busy} onClick={() => void run()}>{t("Запустить проверку", "Тексеруді бастау", "Run check")}</button>
            <button className="secondary" type="button" disabled={busy || !current && !outcome} onClick={reset}>{t("Сбросить", "Қалпына келтіру", "Reset")}</button>
          </div>
          {busy && <Loading/>}<ErrorNotice error={error}/>
          {changed && !outcome && <p className="notice">{t("Данные изменены. Исходный эталон скрыт до сброса.", "Деректер өзгертілді. Бастапқы эталон қалпына келтіргенше жасырылған.", "Inputs changed. The original reference is hidden until reset.")}</p>}
          {current && <fieldset className="stack" disabled={busy}>
            <div className="lab-inputs">
              <label>{t("Время старта", "Басталу уақыты", "Start time")}<input type="time" aria-invalid={!!fields.start_time} value={current.input.start_time}
                onChange={event => patch({ start_time: event.target.value })}/>{fields.start_time && <small className="field-error">{fields.start_time}</small>}</label>
              <label>{t("Бюджет, мин", "Бюджет, мин", "Budget, min")}<input type="number" aria-invalid={!!fields.budget_minutes} value={Number.isNaN(current.input.budget_minutes) ? "" : current.input.budget_minutes}
                onChange={event => patch({ budget_minutes: event.target.valueAsNumber })}/>{fields.budget_minutes && <small className="field-error">{fields.budget_minutes}</small>}</label>
              <label>{t("Интерес", "Қызығушылық", "Interest")}<select value={current.input.interest}
                onChange={event => patch({ interest: event.target.value })}>{current.data.interests.map(item =>
                  <option key={item.id} value={item.id}>{name(item.id, item.label)}</option>)}</select></label>
              {current.input.ticket && <>
                <label>{t("Начало сеанса", "Сеанстың басталуы", "Session starts")}<input type="time" value={current.input.ticket.start_time}
                  onChange={event => current.input.ticket && patch({ ticket: { ...current.input.ticket, start_time: event.target.value } })}/></label>
                <label>{t("Конец сеанса", "Сеанстың соңы", "Session ends")}<input type="time" value={current.input.ticket.end_time}
                  onChange={event => current.input.ticket && patch({ ticket: { ...current.input.ticket, end_time: event.target.value } })}/></label>
              </>}
            </div>
            <details><summary>{t("Площадки и переходы", "Орындар мен өтулер", "Venues and transfers")}</summary>
              <SourceData data={current.data} input={current.input} errors={fields} change={patch} reset={reset}/></details>
          </fieldset>}
        </section>
        <section className="panel stack" aria-live="polite">
          <header className="section-head"><h2>{t("Сравнение с эталоном", "Эталонмен салыстыру", "Reference comparison")}</h2>
            <span>{t("Время проверки", "Тексеру уақыты", "Check time")} · {elapsed}</span></header>
          {outcome?.reason === "edited" && <p className="notice">{t("Входные данные изменены. Для проверки нужен новый эталон.", "Кіріс деректері өзгерді. Жаңа эталон қажет.", "Inputs changed. Verification needs a new reference.")}</p>}
          {outcome?.reason === "consent" && <p className="notice">{t("Подтвердите согласие на пропуск сеанса в проверке №11.", "№11 сынағында сеансты өткізіп жіберуді растаңыз.", "Confirm consent to skip the session in test 11.")}</p>}
          {outcome?.reason === "journal" && <p className="notice">{t("Ответ получен. Запись пересчёта в журнале пока не подтверждена.", "Жауап алынды. Журналдағы жазба әлі расталмады.", "Response received. The recalculation log entry is unverified.")}</p>}
          <ErrorNotice error={outcome?.error}/>
          {!changed && outcome?.reason !== "edited" && <div className="table-scroll" tabIndex={0}><table><thead><tr>
            <th>{t("Поле", "Өріс", "Field")}</th><th>{t("Ожидается", "Күтіледі", "Expected")}</th><th>{t("Ответ Backend", "Backend жауабы", "Backend response")}</th>
          </tr></thead><tbody>{(outcome?.comparisons ?? expected).map(row => <tr key={row.field}>
            <th scope="row">{row.field}</th><td>{printable(row.expected)}</td>
            <td className={outcome?.comparisons && !row.matches ? "field-error" : undefined}>{printable(row.observed)}
              {outcome?.comparisons && !row.matches && <small> · {t("отличается от эталона", "эталоннан өзгеше", "differs from reference")}</small>}</td>
          </tr>)}</tbody></table></div>}
          {outcome?.observed?.violations.map((violation, index) => <ErrorNotice key={index} error={violation}/>)}
          {outcome?.observed?.operation && <div className="changes"><h3>{t("Что изменилось", "Не өзгерді", "What changed")}</h3>
            <ul>{[...outcome.observed.operation.input_changes, ...outcome.observed.operation.route_changes].map((line, index) => <li key={index}>{line}</li>)}</ul></div>}
          {outcome?.observed?.retained && <p className="notice">{t("Сохранён предыдущий корректный маршрут.", "Алдыңғы жарамды бағыт сақталды.", "The previous valid route was retained.")}</p>}
          {outcome?.observed?.result && <RouteDetails result={outcome.observed.result} ticket={current?.input.ticket ?? outcome.observed.trip?.initial_request.ticket}/>}
          {outcome?.observed?.trip?.completed_visits.length ? <p>{t("История", "Тарих", "History")} · {outcome.observed.trip.completed_visits.map(visit => visit.place_id + " " + visit.actual_end_time).join(", ")}</p> : null}
        </section>
      </div>
    </div>
  </div>;
}
