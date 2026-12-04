import { useState, type FormEvent } from "react";
import type { MapData, Place } from "../types/api";
import { ErrorNotice } from "./Shared";

export function AddTrainingPlace({ map, add }: { map: MapData; add: (place: Place) => void }) {
  const [error, setError] = useState("");
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const id = String(data.get("id")).trim().toUpperCase();
    const name = String(data.get("name")).trim();
    const closing = String(data.get("closing"));
    const opens = String(data.get("opens"));
    if (!/^[A-Z][A-Z0-9_]{0,11}$/.test(id) || id === map.start_point.id || map.places.some(p => p.id === id)) {
      setError("ID площадки должен быть уникальным: латинская буква и до 11 букв, цифр или знаков подчёркивания.");
      const idField = form.elements.namedItem("id");
      if (idField instanceof HTMLElement) idField.focus();
      return;
    }
    if (!name || opens >= closing) { setError(!name ? "Введите название площадки." : "Закрытие должно быть позже открытия."); return; }
    let slot = 0;
    const pointAt = (index: number) => ({ x: 720 + Math.floor(index / 3) * 160, y: 90 + index % 3 * 140 });
    while (map.places.some(p => Math.hypot(p.x - pointAt(slot).x, p.y - pointAt(slot).y) < 100)) slot += 1;
    const { x, y } = pointAt(slot);
    add({ id, name, description: String(data.get("description")).trim(), tags: [String(data.get("interest"))],
      opening_time: opens, closing_time: closing, visit_duration: Number(data.get("duration")), available: true, x, y });
    setError("");
    form.reset();
  }
  return <details className="card settings editor-actions"><summary>Добавить учебную площадку</summary>
    <form onSubmit={submit}><fieldset>
      <div className="fields two"><label>ID площадки<input name="id" required maxLength={12} placeholder="E"/></label>
        <label>Название площадки<input name="name" required maxLength={120}/></label></div>
      <div className="fields two"><label>Интерес<select name="interest">{map.interests.map(i => <option key={i.id} value={i.id}>{i.label}</option>)}</select></label>
        <label>Описание<input name="description" maxLength={500}/></label></div>
      <div className="fields two"><label>Открытие<input name="opens" type="time" required defaultValue="10:00"/></label>
        <label>Закрытие<input name="closing" type="time" required defaultValue="12:00"/></label></div>
      <label>Визит, мин<input type="number" name="duration" required min="1" max="1440" step="1" defaultValue="20"/></label>
      <button className="button secondary" type="submit">Добавить площадку</button>
    </fieldset></form>
    {error && <ErrorNotice>{error}</ErrorNotice>}
  </details>;
}
