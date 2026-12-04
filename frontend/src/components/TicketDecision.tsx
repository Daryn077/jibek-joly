import { useState } from "react";
import { Ticket } from "lucide-react";
import type { RouteResult } from "../types/api";

export function TicketDecision({ result, busy, onConfirm }: {
  result: RouteResult; busy: boolean; onConfirm: () => void;
}) {
  const [confirm, setConfirm] = useState(false);
  return <section className="decision ticket-decision" aria-label="Решение по билету">
    <h3><Ticket size={18}/> Обязательный сеанс недостижим</h3>
    {result.lateness_minutes > 0 && <p>Опоздание — {result.lateness_minutes} мин{result.earliest_ticket_arrival ? ". Самое раннее прибытие — " + result.earliest_ticket_arrival : ""}.</p>}
    {confirm ? <div className="stack">
      <p>Пропустить обязательный сеанс и пересчитать маршрут?</p>
      <div className="actions">
        <button className="button primary" type="button" disabled={busy} onClick={onConfirm}>Подтвердить и продолжить</button>
        <button className="button secondary" type="button" disabled={busy} onClick={() => setConfirm(false)}>Отмена</button>
      </div>
    </div> : <button className="button secondary" type="button" disabled={busy} onClick={() => setConfirm(true)}>Продолжить без билета</button>}
  </section>;
}
