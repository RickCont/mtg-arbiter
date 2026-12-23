import { type BoardState, seatName } from "../domain/board.ts";
import { PHASE_NAMES } from "./labels.ts";

/** Lo spazio della simulazione: dalla Milestone 3 lo occupa la UI di phase.rs. */
export function Simulator({ board, onExit }: { board: BoardState; onExit: () => void }) {
  return (
    <section className="simulator" aria-label="Simulazione">
      <button type="button" onClick={onExit}>Torna al Builder</button>
      <p>
        {board.players.length} giocatori, turno di {seatName(board.activePlayer)}, {PHASE_NAMES[board.phase]}.
      </p>
      <p className="hint">Qui si giocherà il board in phase.rs, dalla Milestone 3.</p>
    </section>
  );
}
