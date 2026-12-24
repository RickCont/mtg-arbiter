import type { ReactNode } from "react";
import {
  type BoardState, canAddCommander, type Card, duplicateCard, findCard, isCommander, removeCard, toggleCommander, updateCard,
} from "../domain/board.ts";
import { Popup } from "./Popup.tsx";
import { Stepper } from "./Stepper.tsx";

function Toggle({ on, disabled, onClick, children }: { on: boolean; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className="toggle" aria-pressed={on} disabled={disabled} onClick={onClick}>
      {children}
    </button>
  );
}

interface Props {
  board: BoardState;
  id: number;
  anchor: Element;
  onChange: (board: BoardState) => void;
  onMove: () => void;
  onClose: () => void;
}

/** I controlli di una carta sul board. */
export function CardPopup({ board, id, anchor, onChange, onMove, onClose }: Props) {
  const found = findCard(board, id);
  if (!found) return null;
  const { card, seat, zone } = found;
  const player = board.players[seat]!;
  const commander = isCommander(player, id);
  const change = (values: Partial<Pick<Card, "tapped" | "summoningSick" | "counters">>) => onChange(updateCard(board, id, values));
  // Un planeswalker senza fedeltà va nel cimitero.
  const [counters, min] = card.info.loyalty === undefined ? ["Segnalini +1/+1", 0] as const : ["Fedeltà", 1] as const;

  return (
    <Popup title={card.info.name} anchor={anchor} onClose={onClose}>
      {zone === "battlefield" && (
        <>
          <div className="row">
            <Toggle on={card.tapped} onClick={() => change({ tapped: !card.tapped })}>TAPpata</Toggle>
            <Toggle on={card.summoningSick} onClick={() => change({ summoningSick: !card.summoningSick })}>Debolezza da evocazione</Toggle>
          </div>
          <div className="field">
            <span>{counters}</span>
            <Stepper label={counters} value={card.counters} steps={[1, 5]} min={min} onChange={(value) => change({ counters: value })} />
          </div>
        </>
      )}
      <Toggle on={commander} disabled={!commander && !canAddCommander(player)} onClick={() => onChange(toggleCommander(board, id))}>
        {commander || canAddCommander(player) ? "Comandante" : "Comandante: ce ne sono già due"}
      </Toggle>
      <div className="row">
        <button type="button" onClick={() => { onMove(); onClose(); }}>Sposta</button>
        <button type="button" onClick={() => onChange(duplicateCard(board, id))}>Duplica</button>
        <button type="button" onClick={() => { onChange(removeCard(board, id)); onClose(); }}>Rimuovi</button>
      </div>
    </Popup>
  );
}
