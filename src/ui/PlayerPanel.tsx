import { useState } from "react";
import {
  type BoardState, commanderDamage, commanderName, commanderTax, LETHAL_COMMANDER_DAMAGE, seatName, setCommanderDamage, updateCommander, updatePlayer,
} from "../domain/board.ts";
import { HeartIcon } from "./icons.tsx";
import { Popup } from "./Popup.tsx";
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
  const [open, setOpen] = useState(false);
  const { life, infiniteMana, commanders } = board.players[seat]!;
  const received = commanderDamage(board, seat);
  const opponents = [...new Set(received.map(({ owner }) => owner))];

  return (
    <div className="player">
      <Stepper label="Punti vita" value={life} steps={[1, 5]} lethal={life <= 0} format={(value) => <><HeartIcon /> {value}</>}
        onChange={(value) => onChange(updatePlayer(board, seat, { life: value }))} />

      {/* Per non dover mettere le terre. Se una carta deve interagire con il mana speso o con le terre, meglio spegnerlo. */}
      <button type="button" className="mana" aria-pressed={infiniteMana} aria-label="Mana infinito"
        onClick={() => onChange(updatePlayer(board, seat, { infiniteMana: !infiniteMana }))}>
        <b aria-hidden="true">∞</b>
        <span className="caption" aria-hidden="true">mana</span>
      </button>

      <button type="button" className="commander" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <span className="stat">
          <b>{commanders.map((commander) => signed(commanderTax(commander))).join(" ")}</b> tassa
        </span>
        <span className="caption">danni da comandante</span>
        {opponents.map((owner) => {
          // Di due comandanti dello stesso avversario conta quello che ha inflitto più danni.
          const damage = Math.max(...received.filter((from) => from.owner === owner).map((from) => from.damage));
          return (
            <span key={owner} className="stat">
              <b className={isLethal(damage) ? "lethal" : undefined}>{damage}</b> {seatName(owner)}
            </span>
          );
        })}
        <span className="more" aria-hidden="true">›</span>
      </button>

      {open && (
        <Popup title={`Tassa e danni da comandante di ${seatName(seat)}`} onClose={() => setOpen(false)}>
          <div className="commander-sheet">
            {commanders.map((commander, index) => {
              const name = commanderName(board, { owner: seat, index });
              return (
                <div key={index} className="field">
                  <span>Tassa{name && <small>{name}</small>}</span>
                  <Stepper label={name ? `Tassa di ${name}` : "Tassa del comandante"} value={commanderTax(commander)} steps={[2]} min={0} format={signed}
                    onChange={(tax) => onChange(updateCommander(board, { owner: seat, index }, { casts: tax / 2 }))} />
                </div>
              );
            })}
            {received.map(({ owner, index, damage }) => {
              const name = commanderName(board, { owner, index });
              return (
                <div key={`${owner}-${index}`} className="field">
                  <span>Danni da {seatName(owner)}{name && <small>{name}</small>}</span>
                  <Stepper label={`Danni da ${seatName(owner)}${name ? `, ${name}` : ""}`} value={damage} steps={[1, 5]} min={0} lethal={isLethal(damage)}
                    onChange={(value) => onChange(setCommanderDamage(board, { owner, index }, seat, value))} />
                </div>
              );
            })}
          </div>
        </Popup>
      )}
    </div>
  );
}
