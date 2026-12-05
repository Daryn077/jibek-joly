import { useEffect, useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { clearDatasetDraft, fetchDataset, readDatasetDraft, saveDatasetDraft } from "../data/datasetDrafts";
import SourceData from "../components/SourceData";
import { RouteDetails } from "../components/RouteDetails";
import OperationChanges from "../components/OperationChanges";
import { ErrorNotice, Field, fieldAttrs, fieldErrors, Loading, type InputErrors } from "../components/Shared";
import { useLocale } from "../i18n";
import { api } from "../services/api";
import { timeIsValid, timeMinutes, toRequest, tripKey } from "../state";
import { routeResultMock } from "../mocks/routeResult.mock";
import type { MapData, RouteRequest, RouteResult, Ticket } from "../types/api";

interface Calculation { result: RouteResult; input: RouteRequest | null; sample?: boolean }
export default function PlannerPage() {
  const { lang, t, name } = useLocale();
  const [data, setData] = useState<MapData>();
  const [input, setInput] = useState<RouteRequest>();
  const [search] = useSearchParams();
  const [kind, setKind] = useState<"default" | "ticket">(search.get("dataset") === "ticket" ? "ticket" : "default");
  const [loadCount, setLoadCount] = useState(0);
  const [busy, setBusy] = useState<"data" | "plan" | "trip">("data");
  const [pending, setPending] = useState(true);
  const [error, setError] = useState<unknown>();
  const [fields, setFields] = useState<InputErrors>({});
  const [last, setLast] = useState<Calculation>();
  const navigate = useNavigate();
  const ticketDraft = data?.ticket ?? { place_id: data?.places[0]?.id ?? "", start_time: "10:40", end_time: "11:00" };

  useEffect(() => {
    let active = true;
    fetchDataset(kind).then(value => {
      if (active) { setData(value); setInput({ ...toRequest(value), ...readDatasetDraft(kind) }); }
    }).catch(err => { if (active) setError(err); }).finally(() => { if (active) setPending(false); });
    return () => { active = false; };
  }, [kind, loadCount]);

  useEffect(() => setFields({}), [lang]);

  function patch(change: Partial<RouteRequest>) {
    if (input) {
      const updated = { ...input, ...change };
      setInput(updated);
      if (change.places || change.transitions) saveDatasetDraft(kind, { places: updated.places, transitions: updated.transitions });
    }
    setFields({});
  }
  function patchTicket(change: Partial<Ticket>) {
    patch({ ticket: { ...(input?.ticket ?? ticketDraft), ...change } });
  }
  function reload() { setPending(true); setBusy("data"); setError(undefined); setLoadCount(count => count + 1); }
  async function plan(event: FormEvent) {
    event.preventDefault();
    if (!input || pending) return;
    const invalid: InputErrors = {};
    const timeError = t("Введите корректное время.", "Дұрыс уақытты енгізіңіз.", "Enter a valid time.");
    if (!timeIsValid(input.start_time)) invalid.start_time = timeError;
    if (!Number.isInteger(input.budget_minutes) || input.budget_minutes < 1 || timeMinutes(input.start_time) + input.budget_minutes > 1440)
      invalid.budget_minutes = t("Введите целое число минут до конца суток.", "Тәулік соңына дейінгі бүтін минут санын енгізіңіз.", "Enter a whole number of minutes within the same day.");
    if (input.ticket) {
      if (!input.ticket.place_id) invalid["ticket.place_id"] = t("Выберите площадку.", "Орынды таңдаңыз.", "Select a venue.");
      if (!timeIsValid(input.ticket.start_time)) invalid["ticket.start_time"] = timeError;
      if (!timeIsValid(input.ticket.end_time) || input.ticket.start_time >= input.ticket.end_time)
        invalid["ticket.end_time"] = t("Укажите время позже начала.", "Басталғаннан кейінгі уақытты енгізіңіз.", "Enter a time after the session starts.");
    }
    input.places.forEach((place, i) => {
      if (!timeIsValid(place.opening_time)) invalid["places." + i + ".opening_time"] = timeError;
      if (!timeIsValid(place.closing_time) || place.opening_time >= place.closing_time)
        invalid["places." + i + ".closing_time"] = t("Закрытие должно быть позже открытия.", "Жабылу уақыты ашылудан кейін болуы керек.", "Closing must be after opening.");
      if (!Number.isInteger(place.visit_duration) || place.visit_duration < 1 || place.visit_duration > 1440)
        invalid["places." + i + ".visit_duration"] = t("От 1 до 1440 минут.", "1–1440 минут аралығы.", "1 to 1440 minutes.");
    });
    input.transitions.forEach((edge, i) => {
      if (!Number.isInteger(edge.duration_minutes) || edge.duration_minutes < 0 || edge.duration_minutes > 1440)
        invalid["transitions." + i + ".duration_minutes"] = t("От 0 до 1440 минут.", "0–1440 минут аралығы.", "0 to 1440 minutes.");
    });
    setFields(invalid);
    setError(undefined);
    if (Object.keys(invalid).length) { document.getElementById(Object.keys(invalid)[0])?.focus(); return; }
    setBusy("plan"); setPending(true);
    try { setLast({ result: await api.planRoute(input), input }); }
    catch (err) { setError(err); setFields(fieldErrors(err)); }
    finally { setPending(false); }
  }
  async function start() {
    if (!last?.input || last.sample || last.result.status !== "ok" || pending || last.input !== input) return;
    setBusy("trip"); setPending(true); setError(undefined);
    try {
      const trip = await api.startTrip(last.input);
      try { localStorage.setItem(tripKey, trip.id); } catch { /* Direct link still opens the walk. */ }
      navigate("/trip/" + encodeURIComponent(trip.id));
    } catch (err) { setError(err); setFields(fieldErrors(err)); }
    finally { setPending(false); }
  }
  const showSample = () => setLast({ input: input ?? null, result: routeResultMock, sample: true });

  return <>
    <header className="page-title hero"><p className="hero-slogan">{t("Великий Шёлковый путь — новое цифровое направление", "Ұлы Жібек жолы — жаңа цифрлық бағыт", "The Great Silk Road — a new digital path")}</p>
      <h1>{t("Планировщик маршрута", "Бағыт жоспарлағышы", "Route planner")}</h1>
      <p>Jasandy Intellektpen Bağyttardy Esepteu jäne Kesteleu Joly · {t("культурный маршрут с учётом расписания", "кестені ескеретін мәдени бағыт", "a cultural route that respects the schedule")}</p></header>
    <form className="planner" onSubmit={plan} noValidate>
      <fieldset className="panel stack" disabled={pending}>
        <h2>{t("Параметры", "Параметрлер", "Parameters")}</h2>
        <Field id="data-set" label={t("Набор данных", "Деректер жиыны", "Dataset")}><select id="data-set" value={kind}
          onChange={event => { setKind(event.target.value as typeof kind); setInput(undefined); setData(undefined); setError(undefined); setFields({}); setBusy("data"); setPending(true); }}>
          <option value="default">{t("Исходный набор", "Бастапқы жиын", "Default dataset")}</option>
          <option value="ticket">{t("Набор с билетом", "Билеті бар жиын", "Ticket dataset")}</option>
        </select></Field>
        {input && data && <>
          <Field id="start_time" label={t("Время старта", "Басталу уақыты", "Start time")} error={fields.start_time}><input {...fieldAttrs("start_time", fields.start_time)}
            value={input.start_time} type="time" onChange={event => patch({ start_time: event.target.value })}/></Field>
          <Field id="budget_minutes" label={t("Бюджет, мин", "Бюджет, мин", "Budget, min")} error={fields.budget_minutes}><input {...fieldAttrs("budget_minutes", fields.budget_minutes)}
            value={Number.isNaN(input.budget_minutes) ? "" : input.budget_minutes} type="number" min="1" max="1440" onChange={event => patch({ budget_minutes: event.target.valueAsNumber })}/></Field>
          <Field id="interest" label={t("Интерес", "Қызығушылық", "Interest")} error={fields.interest}><select {...fieldAttrs("interest", fields.interest)}
            value={input.interest} onChange={event => patch({ interest: event.target.value })}>{data.interests.map(item => <option key={item.id} value={item.id}>{name(item.id, item.label)}</option>)}</select></Field>
          <label className="check"><input {...fieldAttrs("ticket", fields.ticket)} type="checkbox" checked={Boolean(input.ticket)}
            onChange={event => patch({ ticket: event.target.checked ? ticketDraft : null })}/>{t("Есть обязательный билет", "Міндетті билет бар", "I have a required ticket")}</label>
          {fields.ticket && <small className="field-error" id="ticket-error">{fields.ticket}</small>}
          {input.ticket && <>
            <Field id="ticket.place_id" label={t("Площадка билета", "Билет орны", "Ticket venue")} error={fields["ticket.place_id"]}>
              <select {...fieldAttrs("ticket.place_id", fields["ticket.place_id"])} value={input.ticket.place_id} onChange={event => patchTicket({ place_id: event.target.value })}>
                {input.places.map(place => <option key={place.id} value={place.id}>{name(place.id, place.name)}</option>)}</select></Field>
            {(["start_time", "end_time"] as const).map((key, index) => <Field key={key} id={"ticket." + key} error={fields["ticket." + key]}
              label={index === 0 ? t("Начало сеанса", "Сеанстың басталуы", "Session starts") : t("Конец сеанса", "Сеанстың аяқталуы", "Session ends")}>
              <input {...fieldAttrs("ticket." + key, fields["ticket." + key])} type="time" value={input.ticket?.[key] ?? ""} onChange={event => patchTicket({ [key]: event.target.value })}/></Field>)}
          </>}
          <button className="primary" type="submit">{t("Построить маршрут", "Бағыт құру", "Plan route")}</button>
        </>}
      </fieldset>
      <fieldset className="panel stack source" disabled={pending}>
        {input && data ? <SourceData data={data} input={input} errors={fields} change={patch} reset={() => { patch({ places: data.places, transitions: data.transitions }); clearDatasetDraft(kind); }}/> :
          <><h2>{t("Исходные данные", "Бастапқы деректер", "Source data")}</h2>
            {!pending && <button className="secondary" type="button" onClick={reload}>{t("Повторить загрузку", "Қайта жүктеу", "Retry loading")}</button>}</>}
      </fieldset>
      <section className="panel stack result" aria-live="polite">
        <h2>{t("Результат", "Нәтиже", "Result")}</h2>
        {pending && <Loading/>}
        <ErrorNotice error={error}/>
        {!pending && !error && Object.keys(fields).length > 0 && <p className="notice error" role="alert">{t("Проверьте выделенные поля.", "Белгіленген өрістерді тексеріңіз.", "Check the highlighted fields.")}</p>}
        {last && !last.sample && last.input !== input && <p className="notice">{t("Показан предыдущий результат.", "Алдыңғы нәтиже көрсетілген.", "Showing the previous result.")}</p>}
        {last ? <><RouteDetails result={last.result} ticket={last.input?.ticket} sample={last.sample}/>
          {!last.sample && <OperationChanges key={last.result.finish_time + last.result.route_ids.join(",")} stream="planner" result={last.result}/>}
          {!last.sample && last.result.status === "ok" && last.input === input && <button className="primary" type="button" disabled={pending} onClick={() => void start()}>
            {t("Начать прогулку", "Серуенді бастау", "Start walk")}</button>}</> :
          !pending && <p>{t("Задайте параметры и постройте маршрут.", "Параметрлерді орнатып, бағыт құрыңыз.", "Set the parameters and plan a route.")}</p>}
        {!pending && !last &&
          <button className="secondary" type="button" onClick={showSample}>{t("Показать демонстрационный пример", "Демонстрациялық мысалды көрсету", "Show demo example")}</button>}
        {pending && busy === "trip" && <span>{t("Создаём прогулку", "Серуен құрылуда", "Creating walk")}</span>}
      </section>
    </form>
  </>;
}
