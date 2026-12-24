import { useEffect, useMemo, useRef, useState } from "react";
import { addToPool, type BoardState, findCard, moveCard, placeCard, removeFromPool, seatName, type Zone } from "../domain/board.ts";
import type { CardCandidate, CardInfo } from "../domain/card.ts";
import type { EngineVersion } from "../domain/engineVersion.ts";
import type { CardCatalog } from "../ports/CardCatalog.ts";
import type { OfflineCopy } from "../ports/OfflineCopy.ts";
import type { PhotoReader } from "../ports/PhotoReader.ts";
import { CardPool } from "./CardPool.tsx";
import { CardPopup } from "./CardPopup.tsx";
import { CardSearch } from "./CardSearch.tsx";
import { OfflineNote } from "./OfflineNote.tsx";
import { type DragSource, useCardDrag } from "./cardDrag.ts";
import { PhotoScan } from "./PhotoScan.tsx";
import { ZONE_NAMES } from "./labels.ts";
import { PlayerPanel } from "./PlayerPanel.tsx";
import { PlayerTabs } from "./PlayerTabs.tsx";
import { TopBar } from "./TopBar.tsx";
import { Zones } from "./Zones.tsx";

const RESULTS = 6;

interface Props {
  board: BoardState;
  /** Undefined finché non è pronto. */
  catalog: CardCatalog | undefined;
  catalogFailed: boolean;
  reader: PhotoReader;
  engineVersion: EngineVersion;
  offline?: OfflineCopy;
  hidden: boolean;
  onChange: (board: BoardState) => void;
  onStart: () => void;
}

/**
 * Prepara il board, un giocatore alla volta: 4-5 insieme avrebbero comandi troppo piccoli da toccare.
 * La carta in sospeso (spostata, trovata o in attesa) va nella zona che si tocca. Se non ce n'è una,
 * la zona toccata riceve direttamente le carte scelte da lì in poi, anche quelle di una foto.
 * Una carta tenuta premuta, sul board o in attesa, si trascina fino alla sua zona.
 */
export function Builder({ board, catalog, catalogFailed, reader, engineVersion, offline, hidden, onChange, onStart }: Props) {
  const [selected, setSelected] = useState(0);
  const [search, setSearch] = useState({ text: "", highlighted: 0 });
  /** Quale carta in attesa va nella prossima zona toccata. Null se l'utente l'ha lasciata, per usare le carte sul board. */
  const [held, setHeld] = useState<number | null>(0);
  const [moving, setMoving] = useState<number | null>(null);
  const [destination, setDestination] = useState<Zone | null>(null);
  const [opened, setOpened] = useState<{ id: number; button: Element } | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const seat = Math.min(selected, board.players.length - 1);
  const results = useMemo(() => catalog?.search(search.text, RESULTS) ?? [], [catalog, search.text]);
  const found = results[search.highlighted];
  const waiting = held === null || board.pool[held] ? held : 0;
  const waitingCard = waiting === null ? undefined : board.pool[waiting];
  const waitingInfo = waitingCard && catalog?.get(waitingCard.matchedCardId);
  const movingCard = moving === null ? undefined : findCard(board, moving)?.card;
  const { dragging, draggable } = useCardDrag({ onDrop: drop, onSeat: setSelected });

  // Dopo aver toccato una zona si può scrivere subito la carta successiva, senza tornare sul campo.
  useEffect(() => {
    if (hidden) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const elsewhere = !(event.target as Element).closest("input, dialog");
      if (elsewhere && /^[\p{L}\d]$/u.test(event.key) && !event.ctrlKey && !event.metaKey && !event.altKey) input.current?.focus();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [hidden]);

  function setText(text: string) {
    setSearch({ text, highlighted: 0 });
    setMoving(null);
  }

  function pick(card: CardInfo) {
    if (destination) {
      onChange(placeCard(board, card, seat, destination));
    } else {
      onChange(addToPool(board, { matchedCardId: card.id, confidence: 1 }));
      if (!waitingCard) setHeld(board.pool.length);
    }
    setText("");
  }

  /** Le carte riconosciute in una foto vanno nella zona scelta, se c'è, altrimenti in attesa come quelle cercate. */
  function addFound(cards: CardCandidate[]) {
    const known = (candidate: CardCandidate) => (destination ? catalog?.get(candidate.matchedCardId) : undefined);
    const waitingNow = cards.filter((candidate) => !known(candidate));
    const placed = cards.reduce((next, candidate) => {
      const info = known(candidate);
      return info ? placeCard(next, info, seat, destination!) : next;
    }, board);
    onChange(waitingNow.reduce(addToPool, placed));
    if (waitingNow.length > 0 && !waitingCard) setHeld(board.pool.length);
  }

  function drop(source: DragSource, zone: Zone) {
    setMoving(null);
    if (source.kind === "board") {
      const from = findCard(board, source.id);
      if (from && (from.seat !== seat || from.zone !== zone)) onChange(moveCard(board, source.id, seat, zone));
      return;
    }
    const info = catalog?.get(board.pool[source.index]!.matchedCardId);
    if (!info) return;
    onChange(placeCard(removeFromPool(board, source.index), info, seat, zone));
    if (waiting !== null && source.index < waiting) setHeld(waiting - 1);
  }

  function poolDraggable(index: number, name: string) {
    return catalog?.get(board.pool[index]!.matchedCardId) ? draggable({ kind: "pool", index }, name) : undefined;
  }

  function hold(index: number) {
    setHeld(index === waiting ? null : index);
    setMoving(null);
  }

  function discard(index: number) {
    onChange(removeFromPool(board, index));
    if (waiting !== null && index < waiting) setHeld(waiting - 1);
  }

  function tapZone(zone: Zone) {
    if (movingCard) {
      onChange(moveCard(board, movingCard.id, seat, zone));
      setMoving(null);
    } else if (found) {
      onChange(placeCard(board, found, seat, zone));
      setText("");
    } else if (waitingInfo) {
      onChange(placeCard(removeFromPool(board, waiting!), waitingInfo, seat, zone));
    } else {
      setDestination(zone === destination ? null : zone);
    }
  }

  function hint(): string {
    if (catalogFailed) return "Elenco delle carte non disponibile: serve npm run setup:phase.";
    if (movingCard) return `Tocca la zona dove spostare ${movingCard.info.name}, anche di un altro giocatore.`;
    if (found) return "Invio per sceglierla, oppure tocca subito la sua zona.";
    if (search.text.trim() && catalog) return "Nessuna carta con questo nome.";
    if (waitingInfo) return `Tocca la zona dove mettere ${waitingInfo.name}.`;
    if (waitingCard && catalog) return "phase.rs non conosce questa carta: toglila con ✕.";
    if (board.pool.length > 0) return "Tocca una carta in attesa, poi la sua zona.";
    if (destination) return `Le carte che scegli vanno in ${ZONE_NAMES[destination]} di ${seatName(seat)}. Tocca di nuovo la zona per smettere.`;
    return "Scrivi 3-4 lettere, poi tocca la zona dove mettere la carta. Se tocchi prima la zona, ci vanno tutte le carte che scegli.";
  }

  return (
    <div className="builder" hidden={hidden}>
      <TopBar board={board} onChange={onChange} onStart={onStart} />
      <aside>
        <CardSearch ref={input} disabled={!catalog} text={search.text} results={results} highlighted={search.highlighted}
          onText={setText} onHighlight={(highlighted) => setSearch({ ...search, highlighted })} onPick={pick} />
        <PhotoScan reader={reader} catalog={catalog} destination={destination ? `${ZONE_NAMES[destination]} di ${seatName(seat)}` : undefined}
          onFound={addFound} />
        {results.length === 0 && (
          <CardPool candidates={board.pool} catalog={catalog} held={waiting} draggable={poolDraggable} onHold={hold} onRemove={discard} />
        )}
        <p className="hint" role="status">{hint()}</p>
        {movingCard && <button type="button" onClick={() => setMoving(null)}>Annulla</button>}
        <footer>
          {offline && <OfflineNote copy={offline} />}
          phase.rs {engineVersion.commit.slice(0, 7)} del {new Date(engineVersion.date).toLocaleDateString("it-IT", { timeZone: "UTC" })}
        </footer>
      </aside>
      <section className="board" aria-label="Board">
        <PlayerTabs board={board} selected={seat} onSelect={setSelected} />
        <PlayerPanel board={board} seat={seat} onChange={onChange} />
        <Zones player={board.players[seat]!} awaiting={Boolean(movingCard ?? found ?? waitingInfo)} destination={destination}
          dragOver={dragging ? dragging.over : undefined} draggable={(id, name) => draggable({ kind: "board", id }, name)}
          onZone={tapZone} onCard={(id, button) => setOpened({ id, button })} />
      </section>
      {dragging && <div className="drag" style={{ left: dragging.x, top: dragging.y }} aria-hidden="true">{dragging.name}</div>}
      {opened && (
        <CardPopup board={board} id={opened.id} anchor={opened.button} onChange={onChange} onMove={() => setMoving(opened.id)} onClose={() => setOpened(null)} />
      )}
    </div>
  );
}
