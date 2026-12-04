import { useEffect, useState } from "react";
import { CircleCheck, CircleX, Loader2 } from "lucide-react";
import { api, ApiError } from "../../services/api";

type State =
  | { kind: "loading" }
  | { kind: "ok"; version: string }
  | { kind: "error"; message: string };

/** Индикатор связи с backend: вызывает GET /api/v1/health. */
export default function HealthBadge() {
  const [state, setState] = useState<State>({ kind: "loading" });

  useEffect(() => {
    let cancelled = false;
    api
      .health()
      .then((h) => !cancelled && setState({ kind: "ok", version: h.version }))
      .catch((e: unknown) =>
        !cancelled &&
        setState({ kind: "error", message: e instanceof ApiError ? e.message : String(e) }),
      );
    return () => {
      cancelled = true;
    };
  }, []);

  if (state.kind === "loading")
    return (
      <span className="flex items-center gap-1 text-xs text-white/80">
        <Loader2 size={14} className="animate-spin" /> backend…
      </span>
    );
  if (state.kind === "ok")
    return (
      <span className="flex items-center gap-1 text-xs text-white" title="GET /api/v1/health">
        <CircleCheck size={14} className="text-gold" /> API v{state.version}
      </span>
    );
  return (
    <span className="flex items-center gap-1 text-xs text-red-200" title={state.message}>
      <CircleX size={14} /> API недоступен
    </span>
  );
}
