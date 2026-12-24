import { useEffect, useState } from "react";
import type { OfflineCopy, OfflineState } from "../ports/OfflineCopy.ts";

/** Se l'app funziona già senza il computer che la serve: chi gioca fuori casa deve saperlo prima di uscire. */
export function OfflineNote({ copy }: { copy: OfflineCopy }) {
  const [state, setState] = useState<OfflineState>();
  useEffect(() => copy.watch(setState), [copy]);
  if (!state) return null;
  return (
    <p className="offline" role="status" data-stage={state.stage}>
      {state.stage === "ready" && "Funziona anche senza il computer"}
      {state.stage === "downloading" && `Scarico l'app sul telefono, per usarla senza il computer: ${Math.floor(state.fraction * 100)}%`}
      {state.stage === "failed" && "Download interrotto: riprende alla prossima apertura, con il computer acceso"}
    </p>
  );
}
