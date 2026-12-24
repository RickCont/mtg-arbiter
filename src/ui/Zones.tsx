import type { HTMLAttributes } from "react";
import { type Card, isCommander, type Player, type Zone } from "../domain/board.ts";
import { CrownIcon, SickIcon, TapIcon } from "./icons.tsx";
import { keepFocus } from "./keepFocus.ts";
import { ZONE_NAMES } from "./labels.ts";

/** Le proprietà che rendono trascinabile il pulsante di una carta (cardDrag.ts). */
export type Draggable = Pick<HTMLAttributes<HTMLButtonElement>, "onPointerDown" | "onClickCapture" | "onContextMenu">;

interface CardProps {
  card: Card;
  commander: boolean;
  drag: Draggable;
  onOpen: (button: Element) => void;
}

function CardButton({ card, commander, drag, onOpen }: CardProps) {
  const { info, tapped, summoningSick, counters } = card;
  const badge = info.loyalty !== undefined ? String(counters) : counters > 0 ? `+${counters}` : "";
  const state = [commander && "comandante", tapped && "TAPpata", summoningSick && "debolezza da evocazione", badge && `segnalini ${badge}`];
  return (
    <button type="button" className="card" data-tapped={tapped} {...drag} aria-label={[info.name, ...state.filter(Boolean)].join(", ")} onClick={(event) => onOpen(event.currentTarget)}>
      {commander && <CrownIcon />}
      <span>{info.name}</span>
      {tapped && <TapIcon />}
      {summoningSick && <SickIcon />}
      {badge && <b>{badge}</b>}
    </button>
  );
}

/** Nell'ordine in cui si vedono, in quattro colonne: Command Zone ed Exile dividono l'ultima. */
const LAYOUT: readonly Zone[] = ["battlefield", "graveyard", "hand", "command", "exile"];

interface Props {
  player: Player;
  /** C'è una carta da mettere: qualunque punto di una zona la riceve, anche sopra le altre carte. */
  awaiting: boolean;
  /** La zona in cui vanno direttamente le carte scelte. */
  destination: Zone | null;
  /** Si sta trascinando una carta, ed è sopra questa zona, o sopra nessuna. */
  dragOver: Zone | null | undefined;
  draggable: (id: number, name: string) => Draggable;
  onZone: (zone: Zone) => void;
  onCard: (id: number, button: Element) => void;
}

export function Zones({ player, awaiting, destination, dragOver, draggable, onZone, onCard }: Props) {
  return (
    <div className="zones" data-awaiting={awaiting} data-dragging={dragOver !== undefined}>
      {LAYOUT.map((zone) => (
        <section key={zone} className={zone} aria-label={ZONE_NAMES[zone]} data-zone={zone} data-over={zone === dragOver}>
          <button type="button" className="target" aria-label={`Metti in ${ZONE_NAMES[zone]}`} aria-pressed={zone === destination}
            onMouseDown={keepFocus} onClick={() => onZone(zone)} />
          <h2>
            {ZONE_NAMES[zone]} <span>{player.zones[zone].length}</span>
          </h2>
          <ul>
            {player.zones[zone].map((card) => (
              <li key={card.id}>
                <CardButton card={card} commander={isCommander(player, card.id)} drag={draggable(card.id, card.info.name)}
                  onOpen={(button) => onCard(card.id, button)} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
