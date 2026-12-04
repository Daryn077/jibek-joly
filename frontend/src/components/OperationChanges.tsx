import { useEffect, useState } from "react";
import { useLocale } from "../i18n";
import { api } from "../services/api";
import type { OperationEntry, RouteResult } from "../types/api";

export default function OperationChanges({ stream, result }: { stream: string; result: RouteResult }) {
  const { t } = useLocale();
  const [state, setState] = useState<{ result: RouteResult; entry?: OperationEntry; error?: boolean }>();
  useEffect(() => {
    let active = true;
    api.getOperations(stream).then(({ operations }) => {
      if (!active) return;
      const latest = operations.at(-1);
      const matches = latest && latest.result.status === result.status && latest.result.finish_time === result.finish_time &&
          latest.result.remaining_minutes === result.remaining_minutes && latest.result.ticket_status === result.ticket_status &&
          latest.result.route_ids.join("\0") === result.route_ids.join("\0");
      setState({ result, entry: matches ? latest : undefined });
    }).catch(() => { if (active) setState({ result, error: true }); });
    return () => { active = false; };
  }, [stream, result]);
  const current = state?.result === result ? state : undefined;
  const entry = current?.entry;
  return <section className="changes">
    <h3>{t("Что изменилось", "Не өзгерді", "What changed")}</h3>
    {!current && <p>{t("Загружаем журнал…", "Журнал жүктелуде…", "Loading operation log…")}</p>}
    {current?.error && <p>{t("Журнал операций недоступен.", "Операциялар журналы қолжетімсіз.", "The operation log is unavailable.")}</p>}
    {current && !current.error && !entry && <p>{t("В журнале пока нет записи для этого результата.", "Журналда бұл нәтиженің жазбасы жоқ.", "The log has no entry for this result yet.")}</p>}
    {entry && <>
      {entry.notes.length > 0 && <ul>{entry.notes.map((note, index) => <li key={index}>{note}</li>)}</ul>}
      <h4>{t("Входные условия", "Бастапқы шарттар", "Inputs")}</h4>
      {entry.input_changes.length ? <ul>{entry.input_changes.map((item, index) => <li key={index}>{item}</li>)}</ul>
        : <p>{t("Изменения входа не зарегистрированы.", "Кіріс өзгерістері тіркелмеді.", "No input changes were recorded.")}</p>}
      <h4>{t("Расписание и остановки", "Кесте мен аялдамалар", "Schedule and stops")}</h4>
      {entry.route_changes.length ? <ul>{entry.route_changes.map((item, index) => <li key={index}>{item}</li>)}</ul>
        : <p>{t("Изменения маршрута не зарегистрированы.", "Бағыт өзгерістері тіркелмеді.", "No route changes were recorded.")}</p>}
    </>}
  </section>;
}
