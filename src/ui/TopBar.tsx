import type { ReactNode } from "react";
import { type BoardState, MAX_PLAYERS, MIN_PLAYERS, type Phase, PHASES, seatName, setPlayerCount } from "../domain/board.ts";
import { PHASE_NAMES } from "./labels.ts";

const PLAYER_COUNTS = Array.from({ length: MAX_PLAYERS - MIN_PLAYERS + 1 }, (_, i) => MIN_PLAYERS + i);

function Choice(props: { label: string; value: string | number; onChange: (value: string) => void; children: ReactNode }) {
  return (
    <label>
      {props.label}
      <select value={props.value} onChange={(event) => props.onChange(event.target.value)}>
        {props.children}
      </select>
    </label>
  );
}

interface Props {
  board: BoardState;
  onChange: (board: BoardState) => void;
  onStart: () => void;
  /** Altri comandi, accanto ad Avvia simulazione. */
  children?: ReactNode;
}

export function TopBar({ board, onChange, onStart, children }: Props) {
  return (
    <header className="top-bar">
      <Choice label="Turno di" value={board.activePlayer} onChange={(seat) => onChange({ ...board, activePlayer: Number(seat) })}>
        {board.players.map((_, seat) => (
          <option key={seat} value={seat}>{seatName(seat)}</option>
        ))}
      </Choice>
      <Choice label="Fase" value={board.phase} onChange={(phase) => onChange({ ...board, phase: phase as Phase })}>
        {PHASES.map((phase) => (
          <option key={phase} value={phase}>{PHASE_NAMES[phase]}</option>
        ))}
      </Choice>
      <Choice label="Giocatori" value={board.players.length} onChange={(count) => onChange(setPlayerCount(board, Number(count)))}>
        {PLAYER_COUNTS.map((count) => (
          <option key={count}>{count}</option>
        ))}
      </Choice>
      <div className="actions">
        {children}
        <button type="button" className="primary" onClick={onStart}>Avvia simulazione</button>
      </div>
    </header>
  );
}
