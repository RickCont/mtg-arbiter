import type { BoardState, Player } from "../../domain/board.ts";
import type { BoardRepository } from "../../ports/BoardRepository.ts";

// phase.rs usa lo stesso localStorage: le nostre chiavi non devono iniziare per "phase".
const KEY = "mtg-arbiter:board";
/** Va aumentata quando cambia la forma di BoardState. I board di una versione senza aggiornamento in UPGRADES vengono ignorati. */
const VERSION = 3;

/** Come portare un board salvato alla versione successiva, per numero di versione. */
const UPGRADES: Record<number, (board: BoardState) => BoardState> = {
  // La 3 aggiunge il mana infinito, spento.
  2: (board) => {
    const upgrade = (player: Player): Player => ({ ...player, infiniteMana: false });
    return { ...board, players: board.players.map(upgrade), benched: board.benched.map(upgrade) };
  },
};

export const localBoardRepository = (storage: Pick<Storage, "getItem" | "setItem">): BoardRepository => ({
  load(): BoardState | null {
    try {
      const saved = JSON.parse(storage.getItem(KEY) ?? "null");
      let { version, board } = saved ?? {};
      while (version !== VERSION && UPGRADES[version]) board = UPGRADES[version++]!(board);
      return version === VERSION ? board : null;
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
