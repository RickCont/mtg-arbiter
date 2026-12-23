import { useEffect, useRef, useState } from "react";
import { seatName } from "../domain/board.ts";
import type { Scenario } from "../ports/ScenarioLoader.ts";
import type { SimulatorView } from "../ports/SimulatorView.ts";

interface Props {
  view: SimulatorView;
  scenario: Scenario;
  onEdit: () => void;
}

/** La partita, con accanto chi deve agire e il ritorno al Builder. Di fianco e non sopra: non coprono mai i comandi del simulatore. */
export function Simulator({ view, scenario, onEdit }: Props) {
  const container = useRef<HTMLDivElement>(null);
  /** Undefined finché la partita si apre, null quando è finita. */
  const [acting, setActing] = useState<number | null>();
  useEffect(() => view.open(container.current!, scenario, { onActing: setActing, onExit: onEdit }), [view, scenario, onEdit]);

  return (
    <section className="simulator" aria-label="Simulazione">
      <aside>
        <p role="status">
          {/* La chiave fa ripartire l'animazione a ogni cambio di giocatore. */}
          {acting === null && <><strong key="end">Fine</strong> partita</>}
          {typeof acting === "number" && <>Agisce <strong key={acting}>{seatName(acting)}</strong></>}
        </p>
        <button type="button" onClick={onEdit}>Modifica board</button>
      </aside>
      <div ref={container} />
    </section>
  );
}
