import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import SourceData from "../components/SourceData";
import { ErrorNotice, Loading } from "../components/Shared";
import { clearDatasetDraft, fetchDataset, readDatasetDraft, saveDatasetDraft, type DatasetKind } from "../data/datasetDrafts";
import { useLocale } from "../i18n";
import { toRequest } from "../state";
import type { MapData, RouteRequest } from "../types/api";

export default function VenuesPage() {
  const { t } = useLocale();
  const [kind, setKind] = useState<DatasetKind>("default");
  const [state, setState] = useState<{ data: MapData; input: RouteRequest }>();
  const [error, setError] = useState<unknown>();
  const [busy, setBusy] = useState(true);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    fetchDataset(kind).then(data => {
      if (active) setState({ data, input: { ...toRequest(data), ...readDatasetDraft(kind) } });
    }).catch(err => { if (active) setError(err); }).finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [kind, attempt]);
  function change(patch: Partial<RouteRequest>) {
    if (!state) return;
    const input = { ...state.input, ...patch };
    setState({ data: state.data, input });
    saveDatasetDraft(kind, { places: input.places, transitions: input.transitions });
  }
  return <div className="stack venues-page">
    <header className="page-title"><h1>{t("Площадки", "Орындар", "Venues")}</h1>
      <p>{t("Расписание и направленные переходы для планировщика.", "Жоспарлағышқа арналған кесте және бағытталған өтулер.", "Opening hours and directed transfers for the planner.")}</p></header>
    <div className="section-head">
      <select aria-label={t("Набор данных", "Деректер жиыны", "Dataset")} disabled={busy} value={kind} onChange={event => {
        setKind(event.target.value as DatasetKind); setState(undefined); setError(undefined); setBusy(true);
      }}><option value="default">{t("Исходный набор", "Бастапқы жиын", "Default dataset")}</option>
        <option value="ticket">{t("Набор с билетом", "Билеті бар жиын", "Ticket dataset")}</option></select>
      <Link to={kind === "ticket" ? "/planner?dataset=ticket" : "/planner"}>{t("К планировщику", "Жоспарлағышқа өту", "Open planner")}</Link>
    </div>
    {busy && <Loading/>}<ErrorNotice error={error}/>
    {!busy && !state && <button className="secondary" onClick={() => { setBusy(true); setError(undefined); setAttempt(value => value + 1); }}>
      {t("Повторить загрузку", "Қайта жүктеу", "Retry loading")}</button>}
    {state && <section className="panel stack"><SourceData data={state.data} input={state.input} errors={{}} change={change} reset={() => {
      clearDatasetDraft(kind); setState({ data: state.data, input: toRequest(state.data) });
    }}/></section>}
  </div>;
}
