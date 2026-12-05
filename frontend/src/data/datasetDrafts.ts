import type { MapData, RouteRequest } from "../types/api";
import { api } from "../services/api";

export type DatasetKind = "default" | "ticket";
type Draft = Pick<RouteRequest, "places" | "transitions">;
const keys = { default: "jibek-dataset-default", ticket: "jibek-dataset-ticket" };
export const fetchDataset = (kind: DatasetKind): Promise<MapData> => kind === "ticket" ? api.getTicketMap() : api.getDefaultMap();
export function readDatasetDraft(kind: DatasetKind): Draft | undefined {
  try {
    const draft = JSON.parse(localStorage.getItem(keys[kind]) ?? "null") as Draft | null;
    if (draft && Array.isArray(draft.places) && Array.isArray(draft.transitions)) return draft;
  } catch { /* A storage or parsing error falls back to the API dataset. */ }
  return undefined;
}
export function saveDatasetDraft(kind: DatasetKind, draft: Draft) {
  try { localStorage.setItem(keys[kind], JSON.stringify(draft)); } catch { /* Changes remain in the current form. */ }
}
export function clearDatasetDraft(kind: DatasetKind) {
  try { localStorage.removeItem(keys[kind]); } catch { /* The current form is still restored. */ }
}
