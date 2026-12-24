import type { CardCandidate } from "../domain/card.ts";
import type { CardCatalog } from "../ports/CardCatalog.ts";
import type { Draggable } from "./Zones.tsx";

const nameOf = (candidate: CardCandidate, catalog: CardCatalog | undefined): string =>
  catalog ? (catalog.get(candidate.matchedCardId)?.name ?? candidate.rawText ?? "Carta sconosciuta") : "…";

interface Props {
  candidates: readonly CardCandidate[];
  catalog: CardCatalog | undefined;
  /** La carta che andrà nella prossima zona toccata. */
  held: number | null;
  /** Undefined per le carte che il catalogo non conosce: non hanno una zona dove andare. */
  draggable: (index: number, name: string) => Draggable | undefined;
  onHold: (index: number) => void;
  onRemove: (index: number) => void;
}

/** Le carte in attesa di una zona, da qualunque parte arrivino. */
export function CardPool({ candidates, catalog, held, draggable, onHold, onRemove }: Props) {
  return (
    <ul className="pool" aria-label="Carte in attesa">
      {candidates.map((candidate, i) => {
        const name = nameOf(candidate, catalog);
        return (
          <li key={i}>
            <button type="button" aria-pressed={i === held} {...draggable(i, name)} onClick={() => onHold(i)}>{name}</button>
            <button type="button" aria-label={`Togli ${name}`} onClick={() => onRemove(i)}>✕</button>
          </li>
        );
      })}
    </ul>
  );
}
