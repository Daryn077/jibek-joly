import type { MapData, Place, RouteRequest } from "../types/api";
import { useLocale } from "../i18n";
import { fieldAttrs, type InputErrors } from "./Shared";

export default function SourceData({ data, input, errors, change, reset }: {
  data: { start_point: Pick<MapData["start_point"], "id"> }; input: RouteRequest; errors: InputErrors; change: (part: Partial<RouteRequest>) => void; reset: () => void;
}) {
  const { t, name, description } = useLocale();
  const editPlace = (index: number, part: Partial<Place>) =>
    change({ places: input.places.map((place, i) => i === index ? { ...place, ...part } : place) });
  const editEdge = (index: number, value: number) =>
    change({ transitions: input.transitions.map((edge, i) => i === index ? { ...edge, duration_minutes: value } : edge) });
  const headings = [
    t("Площадка", "Орын", "Venue"), t("Интерес", "Қызығушылық", "Interest"),
    t("Открытие", "Ашылуы", "Opens"), t("Закрытие", "Жабылуы", "Closes"),
    t("Визит, мин", "Сапар, мин", "Visit, min"), t("Доступна", "Қолжетімді", "Available"),
  ];
  const transitionByPair = new Map(input.transitions.map((edge, index) => [edge.from_id + ":" + edge.to_id, index]));
  const rows = [data.start_point, ...input.places];
  const transitionErrors = Object.entries(errors).filter(([key]) => key === "transitions" || key.startsWith("transitions."));
  return <>
    <div className="section-head"><h2>{t("Исходные данные", "Бастапқы деректер", "Source data")}</h2>
      <button className="secondary" type="button" onClick={reset}>{t("Сбросить", "Қалпына келтіру", "Reset")}</button></div>
    <div className="table-scroll" tabIndex={0}><table className="venues">
      <thead><tr>{headings.map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
      <tbody>{input.places.map((place, index) => <tr key={place.id}>
        <th scope="row"><details><summary>{place.id} · {name(place.id, place.name)}</summary><p>{description(place.id, place.description)}</p></details></th>
        <td>{place.tags.map(tag => name(tag)).join(", ")}</td>
        {(["opening_time", "closing_time", "visit_duration"] as const).map((field, position) => {
          const key = "places." + index + "." + field;
          const value = place[field];
          return <td key={field}><input {...fieldAttrs(key, errors[key])} aria-label={place.id + " · " + headings[position + 2]}
            type={field === "visit_duration" ? "number" : "time"} min={field === "visit_duration" ? 1 : undefined}
            max={field === "visit_duration" ? 1440 : undefined} value={Number.isNaN(value) ? "" : value}
            onChange={event => editPlace(index, field === "visit_duration" ? { visit_duration: event.target.valueAsNumber } : { [field]: event.target.value })}/>
            {errors[key] && <small className="field-error" id={key + "-error"}>{errors[key]}</small>}</td>;
        })}
        <td><input {...fieldAttrs("places." + index + ".available", errors["places." + index + ".available"])}
          aria-label={place.id + " · " + headings[5]} type="checkbox" checked={place.available}
          onChange={event => editPlace(index, { available: event.target.checked })}/></td>
      </tr>)}</tbody>
    </table></div>
    <h3>{t("Направленные переходы, мин", "Бағытталған өтулер, мин", "Directed transfers, min")}</h3>
    <div className="table-scroll" tabIndex={0}><table className="matrix">
      <thead><tr><th scope="col">{t("Из → в", "Қайдан → қайда", "From → to")}</th>
        {input.places.map(place => <th key={place.id} scope="col">{place.id}</th>)}</tr></thead>
      <tbody>{rows.map(from => <tr key={from.id}><th scope="row">{from.id}</th>
        {input.places.map(to => {
          const index = transitionByPair.get(from.id + ":" + to.id);
          if (index === undefined) return <td key={to.id}>—</td>;
          const edge = input.transitions[index];
          const key = "transitions." + index + ".duration_minutes";
          return <td key={to.id}><input {...fieldAttrs(key, errors[key])} aria-label={from.id + " → " + to.id}
            type="number" min={0} max={1440} value={Number.isNaN(edge.duration_minutes) ? "" : edge.duration_minutes}
            onChange={event => editEdge(index, event.target.valueAsNumber)}/></td>;
        })}</tr>)}</tbody>
    </table></div>
    {transitionErrors.length > 0 && <ul className="field-error">{transitionErrors.map(([key, message]) => {
      const index = Number(key.split(".")[1]);
      const edge = input.transitions[index];
      return <li key={key} id={key + "-error"}>{edge ? edge.from_id + " → " + edge.to_id + " · " : ""}{message}</li>;
    })}</ul>}
  </>;
}
