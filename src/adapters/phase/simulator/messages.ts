/** Che cosa dice la UI di phase.rs, con postMessage, all'app che la ospita. */
export type SimulatorMessage =
  /** Tocca a questo posto. Null se non deve agire nessuno: la partita è finita. */
  | { type: "phase:acting"; seat: number | null }
  /** L'utente è uscito dalla partita, per esempio dal menu. */
  | { type: "phase:exited" };
