import { useRef } from "react";
import {
  type BoardState, commanderDamage, commanderTax, LETHAL_COMMANDER_DAMAGE, seatName, setCommanderDamage, updateCommander, updatePlayer,
} from "../domain/board.ts";
import { HeartIcon } from "./icons.tsx";
import { Stepper } from "./Stepper.tsx";

interface Props {
  board: BoardState;
  seat: number;
  onChange: (board: BoardState) => void;
}

const signed = (value: number) => `+${value}`;
const isLethal = (damage: number) => damage >= LETHAL_COMMANDER_DAMAGE;

/** Punti vita del giocatore, più un riassunto di tassa e danni da comandante che si modificano in un riquadro. */
export function PlayerPanel({ board, seat, onChange }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { life, commanders } = board.players[seat]!;
  const received = commanderDamage(board, seat);

  return (
    <div className="player">
      <Stepper label="Punti vita" value={life} steps={[1, 5]} lethal={life <= 0} format={(value) => <><HeartIcon /> {value}</>}
        onChange={(value) => onChange(updatePlayer(board, seat, { life: value }))} />

      <button type="button" className="commander" aria-haspopup="dialog" onClick={() => dialog.current!.showModal()}>
        {commanders.map((commander, index) => (
          <span key={index} className="stat">
            <b>{signed(commanderTax(commander))}</b> tassa
          </span>
        ))}
        <span className="caption">danni da comandante</span>
        {received.map(({ owner, index, damage }) => (
          <span key={`${owner}-${index}`} className="stat">
            <b className={isLethal(damage) ? "lethal" : undefined}>{damage}</b> {seatName(owner)}
          </span>
        ))}
        <span className="more" aria-hidden="true">›</span>
      </button>

      <dialog ref={dialog} aria-labelledby="commander-title" onClick={(event) => event.target === dialog.current && dialog.current.close()}>
        <div className="sheet">
          <h2 id="commander-title">Tassa e danni da comandante di {seatName(seat)}</h2>
          <button type="button" className="close" aria-label="Chiudi" onClick={() => dialog.current!.close()}>✕</button>
          {commanders.map((commander, index) => (
            <div key={index} className="field">
              <span>Tassa</span>
              <Stepper label="Tassa del comandante" value={commanderTax(commander)} steps={[2]} min={0} format={signed}
                onChange={(tax) => onChange(updateCommander(board, { owner: seat, index }, { casts: tax / 2 }))} />
            </div>
          ))}
          {received.map(({ owner, index, damage }) => (
            <div key={`${owner}-${index}`} className="field">
              <span>Danni da {seatName(owner)}</span>
              <Stepper label={`Danni da ${seatName(owner)}`} value={damage} steps={[1, 5]} min={0} lethal={isLethal(damage)}
                onChange={(value) => onChange(setCommanderDamage(board, { owner, index }, seat, value))} />
            </div>
          ))}
        </div>
      </dialog>
    </div>
  );
}
