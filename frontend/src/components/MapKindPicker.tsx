import type { MapKind } from "../state";
export function MapKindPicker({ kind, change, disabled }: { kind: MapKind; change: (kind: MapKind) => void; disabled?: boolean }) {
  return <label>Набор данных<select value={kind} disabled={disabled} onChange={event => change(event.target.value as MapKind)}>
    <option value="default">Культурный квартал</option><option value="ticket">Квартал с сеансом 10:40</option>
  </select></label>;
}
