// Board descritti in poche righe, con le carte vere del catalogo.
import { readFileSync } from "node:fs";
import path from "node:path";
import { activeBuildDir } from "../../scripts/phase/build-dir.ts";
import { cardOf, type CardRow } from "../../src/adapters/phase/cardIndex.ts";
import { type BoardState, type Card, newBoard, placeCard, type Player, setPlayerCount, toggleCommander, updateCard, updatePlayer, type Zone } from "../../src/domain/board.ts";

const rows: CardRow[] = JSON.parse(readFileSync(path.join(activeBuildDir(), "public/cards.json"), "utf8"));
const byName = new Map(rows.map((row) => [row[0], row]));

export function cardNamed(name: string) {
  const row = byName.get(name);
  if (!row) throw new Error(`Carta non trovata nel catalogo: ${name}`);
  return cardOf(row);
}

export type Placed = [name: string, seat: number, zone: Zone, state?: Partial<Pick<Card, "tapped" | "summoningSick" | "counters">> & { commander?: true }];

/** Le carte prendono gli id da 1, nell'ordine in cui sono scritte. */
export function boardOf(cards: Placed[], { count = 4, life = {}, ...rest }: Partial<Pick<BoardState, "activePlayer" | "phase">> & { count?: number; life?: Record<number, Player["life"]> } = {}): BoardState {
  let board: BoardState = { ...setPlayerCount(newBoard(), count), ...rest };
  for (const [name, seat, zone, { commander, ...state } = {}] of cards) {
    const id = board.nextCard;
    board = updateCard(placeCard(board, cardNamed(name), seat, zone), id, state);
    if (commander) board = toggleCommander(board, id);
  }
  for (const [seat, points] of Object.entries(life)) board = updatePlayer(board, Number(seat), { life: points });
  return board;
}
