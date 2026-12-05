import type { ReactNode } from "react";
import { useLocale } from "../i18n";
import { ApiError } from "../services/api";

export type InputErrors = Record<string, string>;
export function fieldErrors(error: unknown): InputErrors {
  if (!(error instanceof ApiError)) return {};
  return Object.fromEntries(error.body.fields.map(item => [item.field.replace(/\[(\d+)\]/g, ".$1").replace(/^body\./, "").replace(/^request\./, ""), item.message]));
}

export function Field({ id, label, error, children }: { id: string; label: string; error?: string; children: ReactNode }) {
  return <div className="field"><label htmlFor={id}>{label}</label>{children}
    {error && <small className="field-error" id={id + "-error"}>{error}</small>}
  </div>;
}

export function fieldAttrs(id: string, error?: string) {
  return { id, "aria-invalid": error ? true : undefined, "aria-describedby": error ? id + "-error" : undefined };
}

export function ErrorNotice({ error }: { error: unknown }) {
  const { t } = useLocale();
  if (!error) return null;
  const api = error instanceof ApiError ? error : undefined;
  const message = api?.body.code === "ENGINE_RESULT_INVALID"
    ? t("Сервер отклонил некорректное расписание. Последний подтверждённый результат сохранён.", "Сервер қате кестені қабылдамады. Соңғы расталған нәтиже сақталды.", "The server rejected an invalid schedule. The last confirmed result was retained.")
    : api?.status === 501
      ? t("Расчёт пока недоступен на сервере.", "Серверде есептеу әзірге қолжетімсіз.", "Calculation is not available on the server yet.")
      : api?.status === 422
        ? t("Проверьте выделенные поля.", "Белгіленген өрістерді тексеріңіз.", "Check the highlighted fields.")
        : api?.status === 0
          ? t("Сервер недоступен. Проверьте подключение и повторите запрос.", "Сервер қолжетімсіз. Байланысты тексеріп, қайта көріңіз.", "The server could not be reached. Check your connection and retry.")
          : t("Действие не выполнено.", "Әрекет орындалмады.", "The action could not be completed.");
  const violations = api?.body.details.violations;
  return <div className="notice error" role="alert"><p>{message}</p>
    {(api?.body.message || (error instanceof Error && !api) || Array.isArray(violations)) && <details>
      <summary>{t("Диагностика", "Диагностика", "Diagnostics")}</summary>
      <p>{api?.body.message || (error instanceof Error ? error.message : "")}</p>
      {api?.body.fields.length ? <ul>{api.body.fields.map((item, index) => <li key={index}>{item.field} · {item.message}</li>)}</ul> : null}
      {Array.isArray(violations) && <ul>{violations.map((item, index) => <li key={index}>{String(item)}</li>)}</ul>}
    </details>}
  </div>;
}

export function Loading() {
  const { t } = useLocale();
  return <p className="notice" role="status">{t("Загрузка…", "Жүктелуде…", "Loading…")}</p>;
}
