import { type BoardState, findCard, seatName } from "../domain/board.ts";
import { ScenarioError, type ScenarioProblem } from "../ports/ScenarioLoader.ts";
import { ZONE_NAMES } from "./labels.ts";
import { Popup } from "./Popup.tsx";

/** L'attesa mentre il motore costruisce la partita. */
export function Starting({ onCancel }: { onCancel: () => void }) {
  return (
    <Popup title="Avvio della simulazione">
      <p className="hint" role="status">Preparo la partita nel motore di phase.rs: ci vuole qualche secondo.</p>
      <progress aria-label="Avvio in corso" />
      <button type="button" onClick={onCancel}>Annulla</button>
    </Popup>
  );
}

/** Perché la simulazione non è partita. Chiudendo si resta nel Builder, a correggere il board. */
export function StartError({ board, error, onClose }: { board: BoardState; error: unknown; onClose: () => void }) {
  if (!(error instanceof ScenarioError)) {
    return (
      <Popup title="La simulazione non è partita" onClose={onClose}>
        <p className="hint" role="alert">{error instanceof Error ? error.message : String(error)}</p>
      </Popup>
    );
  }
  return (
    <Popup title="Il board va corretto" onClose={onClose}>
      <ul className="problems" role="alert">
        {error.problems.map((problem, i) => <li key={i}><Subject board={board} problem={problem} /> {problem.message}</li>)}
      </ul>
    </Popup>
  );
}

/** La carta, con il suo posto sul board, oppure il giocatore. */
function Subject({ board, problem: { card, seat } }: { board: BoardState; problem: ScenarioProblem }) {
  const found = card === undefined ? undefined : findCard(board, card);
  if (found) return <><strong>{found.card.info.name}</strong> ({seatName(found.seat)}, {ZONE_NAMES[found.zone]})</>;
  return seat === undefined ? null : <strong>{seatName(seat)}</strong>;
}
