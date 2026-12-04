import { useEffect, useState } from "react";
import { api } from "../services/api";
import { errorMessage, readEdits, type MapKind } from "../state";
import type { MapData } from "../types/api";

export function useMap(kind: MapKind) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{ key: string; map?: MapData; original?: MapData; error?: string }>();
  const key = kind + ":" + attempt;
  useEffect(() => {
    let current = true;
    const request = kind === "ticket" ? api.getTicketMap() : api.getDefaultMap();
    request.then(original => {
      if (current) setState({ key, original, map: { ...original, ...readEdits(kind) } });
    }).catch(error => { if (current) setState({ key, error: errorMessage(error) }); });
    return () => { current = false; };
  }, [kind, key]);
  return { ...(state?.key === key ? state : undefined), loading: state?.key !== key, retry: () => setAttempt(n => n + 1) };
}
