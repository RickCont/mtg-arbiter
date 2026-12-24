import { useState } from "react";
import { RotateIcon } from "./icons.tsx";

/**
 * Su un telefono in verticale l'app sta stretta: lo dice senza impedire di usarla, e sparisce girando il telefono
 * (lo decide il CSS). Chiuso, non torna fino al prossimo avvio. L'app installata parte già in orizzontale.
 */
export function RotateNotice() {
  const [closed, setClosed] = useState(false);
  if (closed) return null;
  return (
    <div className="rotate-notice" role="note">
      <RotateIcon />
      <p>Ruota il telefono in orizzontale</p>
      <button type="button" onClick={() => setClosed(true)}>Ok</button>
    </div>
  );
}
