import { type BoardState, seatName } from "../domain/board.ts";
import { CardIcon, HeartIcon } from "./icons.tsx";
import { keepFocus } from "./keepFocus.ts";

interface Props {
  board: BoardState;
  selected: number;
  onSelect: (seat: number) => void;
}

/** Tutti i giocatori, sempre visibili: un tocco porta alle zone di uno di loro, e così una carta trascinata e tenuta sopra. */
export function PlayerTabs({ board, selected, onSelect }: Props) {
  return (
    <nav className="tabs" aria-label="Giocatori">
      {board.players.map(({ life, zones }, seat) => {
        const active = seat === board.activePlayer;
        const permanents = zones.battlefield.length;
        return (
          <button
            key={seat}
            type="button"
            data-seat={seat}
            aria-current={seat === selected}
            aria-label={`${seatName(seat)}${active ? ", ha il turno" : ""}: ${life} punti vita, ${permanents} permanenti`}
            onMouseDown={keepFocus}
            onClick={() => onSelect(seat)}
          >
            <span>
              <strong>{seatName(seat)}</strong>
              {active && <em>turno</em>}
            </span>
            <span className="counts">
              <span><HeartIcon /> {life}</span>
              <span><CardIcon /> {permanents}</span>
            </span>
          </button>
        );
      })}
    </nav>
  );
}
