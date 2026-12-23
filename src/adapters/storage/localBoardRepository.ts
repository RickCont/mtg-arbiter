import type { BoardState } from "../../domain/board.ts";
import type { BoardRepository } from "../../ports/BoardRepository.ts";

// phase.rs usa lo stesso localStorage: le nostre chiavi non devono iniziare per "phase".
const KEY = "mtg-arbiter:board";
/** Va aumentata quando cambia la forma di BoardState: i board salvati prima vengono ignorati. */
const VERSION = 2;

export const localBoardRepository = (storage: Pick<Storage, "getItem" | "setItem">): BoardRepository => ({
  load(): BoardState | null {
    try {
      const saved = JSON.parse(storage.getItem(KEY) ?? "null");
      return saved?.version === VERSION ? saved.board : null;
    } catch {
      return null;
    }
  },
  save(board) {
    try {
      storage.setItem(KEY, JSON.stringify({ version: VERSION, board }));
    } catch (error) {
      // Spazio esaurito: si perde il salvataggio, non il board che si sta preparando.
      console.warn("Board non salvato", error);
    }
  },
});
