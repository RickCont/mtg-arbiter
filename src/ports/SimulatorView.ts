import type { Scenario } from "./ScenarioLoader.ts";

export interface SimulatorEvents {
  /** Tocca a un altro giocatore. Null se non deve agire nessuno: la partita è finita. */
  onActing(seat: number | null): void;
  /** L'utente è uscito dalla partita usando i comandi del simulatore. */
  onExit(): void;
}

/** Mostra una partita e la fa giocare, con la vista di chi deve agire. */
export interface SimulatorView {
  /** Apre la partita dentro `container`. Restituisce la funzione che la chiude. */
  open(container: HTMLElement, scenario: Scenario, events: SimulatorEvents): () => void;
}
