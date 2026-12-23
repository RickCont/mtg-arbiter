import type { BoardState } from "../domain/board.ts";

/** Conserva il board tra una visita e l'altra. */
export interface BoardRepository {
  /** L'ultimo board salvato, o null se non c'è o non è più leggibile. */
  load(): BoardState | null;
  save(board: BoardState): void;
}
