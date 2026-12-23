import type { BoardState } from "../domain/board.ts";

/** Una partita pronta da giocare nel simulatore. */
export interface Scenario {
  readonly id: string;
  readonly players: number;
}

/** Che cosa impedisce di simulare un board, detto a chi lo sta preparando. */
export interface ScenarioProblem {
  readonly message: string;
  /** Il giocatore da correggere, se è uno solo. */
  readonly seat?: number;
  /** Id della carta da correggere, se è una sola. */
  readonly card?: number;
}

/** Il board va corretto: contiene qualcosa che il motore, o le regole, non accettano. */
export class ScenarioError extends Error {
  readonly problems: readonly ScenarioProblem[];

  constructor(problems: readonly ScenarioProblem[]) {
    super(problems.map(({ message }) => message).join("\n"));
    this.name = "ScenarioError";
    this.problems = problems;
  }
}

/** Costruisce la partita descritta da un board. */
export interface ScenarioLoader {
  /** Ogni chiamata prepara una partita nuova. Fallisce con ScenarioError se il board va corretto. Può durare qualche secondo: `signal` la interrompe. */
  load(board: BoardState, signal?: AbortSignal): Promise<Scenario>;
}
