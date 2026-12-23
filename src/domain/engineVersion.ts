/** Il motore in uso: serve a sapere con quale versione è stato provato uno scenario. */
export interface EngineVersion {
  /** Commit completo del motore. */
  readonly commit: string;
  /** Data del commit, AAAA-MM-GG. */
  readonly date: string;
}
