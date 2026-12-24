import type { TextLine } from "../domain/cardRecognition.ts";

/** A che punto è la lettura di una foto: prima si prepara il lettore, poi si legge. */
export interface ReadingProgress {
  readonly stage: "preparing" | "reading";
  /** Da 0 a 1, dentro la fase. */
  readonly fraction: number;
}

/** Legge il testo stampato in una foto, sul dispositivo: la foto non va da nessuna parte. */
export interface PhotoReader {
  /** Tutte le righe di testo della foto, in qualunque ordine. Dura qualche secondo: `signal` la interrompe. */
  read(photo: Blob, options?: { signal?: AbortSignal; onProgress?: (progress: ReadingProgress) => void }): Promise<readonly TextLine[]>;
}
