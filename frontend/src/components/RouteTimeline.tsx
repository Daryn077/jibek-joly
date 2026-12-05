import type { CSSProperties } from "react";
import type { RouteResult, Ticket } from "../types/api";
import { useLocale } from "../i18n";

const toMinutes = (value: string) => {
  const [hours, minutes] = value.split(":").map(Number);
  return hours * 60 + minutes;
};
const toClock = (value: number) =>
  String(Math.floor(value / 60)).padStart(2, "0") + ":" + String(value % 60).padStart(2, "0");

type Kind = "travel" | "wait" | "visit" | "ticket" | "slack";
interface Segment { kind: Kind; from: number; to: number; label: string; title: string }

/** Линия времени маршрута: переходы, ожидание, визиты, сеанс билета, запас и дедлайн. Только отображение данных RouteResult. */
export function RouteTimeline({ result, ticket }: { result: RouteResult; ticket?: Ticket | null }) {
  const { t, name } = useLocale();
  if (!result.route.length) return null;
  const minutes = t("мин", "мин", "min");
  const first = result.route[0];
  const start = toMinutes(first.arrival_time) - first.travel_minutes;
  const deadline = toMinutes(result.deadline);
  const finish = toMinutes(result.finish_time);
  const ticketWindow = ticket && ["planned", "attended", "unreachable"].includes(result.ticket_status)
    ? { from: toMinutes(ticket.start_time), to: toMinutes(ticket.end_time) } : null;
  const end = Math.max(deadline, finish, ticketWindow?.to ?? 0);
  const span = Math.max(end - start, 1);
  const left = (value: number) => ((value - start) / span) * 100 + "%";
  const width = (from: number, to: number) => (Math.max(to - from, 0) / span) * 100 + "%";

  const segments: Segment[] = [];
  for (const stop of result.route) {
    const arrival = toMinutes(stop.arrival_time);
    const visitStart = toMinutes(stop.visit_start);
    const visitEnd = toMinutes(stop.visit_end);
    const place = name(stop.place_id, stop.place_name);
    if (stop.travel_minutes > 0) segments.push({ kind: "travel", from: arrival - stop.travel_minutes, to: arrival, label: "",
      title: t("Переход", "Өту", "Transfer") + " → " + place + ": " + stop.travel_minutes + " " + minutes });
    if (stop.waiting_minutes > 0) segments.push({ kind: "wait", from: arrival, to: visitStart, label: "",
      title: t("Ожидание", "Күту", "Wait") + " · " + place + ": " + stop.waiting_minutes + " " + minutes });
    segments.push({ kind: stop.is_ticket ? "ticket" : "visit", from: visitStart, to: visitEnd, label: stop.place_id,
      title: place + " · " + stop.visit_start + "–" + stop.visit_end });
  }
  if (finish < deadline) segments.push({ kind: "slack", from: finish, to: deadline, label: "",
    title: t("Запас", "Уақыт қоры", "Time left") + ": " + (deadline - finish) + " " + minutes });

  const step = span > 240 ? 60 : span > 120 ? 30 : 15;
  const ticks: number[] = [];
  for (let value = Math.ceil(start / step) * step; value <= end; value += step) ticks.push(value);

  const legend: [Kind, string][] = [
    ["travel", t("Переход", "Өту", "Transfer")], ["wait", t("Ожидание", "Күту", "Wait")],
    ["visit", t("Визит", "Сапар", "Visit")], ["ticket", t("Сеанс по билету", "Билет сеансы", "Ticket session")],
    ["slack", t("Запас", "Уақыт қоры", "Time left")],
  ];
  return <figure className="timeline" aria-label={t("Шкала маршрута", "Бағыт шкаласы", "Route timeline")}>
    <div className="timeline-track">
      {ticketWindow && <span className="timeline-ticket-window" style={{ left: left(ticketWindow.from), width: width(ticketWindow.from, ticketWindow.to) }}
        title={t("Окно сеанса", "Сеанс уақыты", "Session window") + " " + ticket?.start_time + "–" + ticket?.end_time}/>}
      {segments.map((segment, index) => <span key={index} className={"timeline-seg seg-" + segment.kind} title={segment.title}
        style={{ left: left(segment.from), width: width(segment.from, segment.to), animationDelay: index * 70 + "ms" } as CSSProperties}>
        {segment.label && <b>{segment.label}</b>}
      </span>)}
      <span className="timeline-deadline" style={{ left: left(deadline) }}>
        <em>{t("Дедлайн", "Шекті уақыт", "Deadline")} {result.deadline}</em></span>
    </div>
    <div className="timeline-axis">{ticks.map(value => <span key={value} style={{ left: left(value) }}>{toClock(value)}</span>)}</div>
    <figcaption className="timeline-legend">{legend.filter(([kind]) => kind !== "ticket" || segments.some(s => s.kind === "ticket"))
      .map(([kind, label]) => <span key={kind}><i className={"seg-" + kind}/>{label}</span>)}</figcaption>
  </figure>;
}
