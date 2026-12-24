import { useEffect, useState } from "react";
import type { OfflineCopy, OfflineState } from "../ports/OfflineCopy.ts";
import { Popup } from "./Popup.tsx";

/**
 * Alla prima apertura l'app si scarica tutta sul dispositivo, per funzionare poi senza il computer che la serve:
 * fino ad allora resta coperta. Gli aggiornamenti si scaricano senza fermarla, e senza dirlo.
 */
export function FirstDownload({ copy }: { copy: OfflineCopy }) {
  const [state, setState] = useState<OfflineState>();
  useEffect(() => copy.watch(setState), [copy]);
  if (!state || state.stage === "ready" || !state.first) return null;
  if (state.stage === "failed") {
    return (
      <Popup title="Download interrotto">
        <p className="hint" role="alert">Serve la rete, e il computer con npm run phone attivo. Quello che è già arrivato resta.</p>
        <button type="button" className="primary" onClick={() => copy.retry()}>Riprova</button>
      </Popup>
    );
  }
  const percent = Math.floor(state.fraction * 100);
  return (
    <Popup title="Preparo l'app">
      <p className="hint">Scarico sul telefono tutto ciò che serve per giocare anche senza il computer. Succede solo la prima volta.</p>
      <div className="download" role="progressbar" aria-label="Download dell'app" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
        <div style={{ width: `${percent}%` }} />
      </div>
      <p className="download-percent">{percent}%</p>
    </Popup>
  );
}
