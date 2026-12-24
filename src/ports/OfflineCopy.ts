/** A che punto è la copia dell'app sul dispositivo, che la fa funzionare senza il computer che la serve. */
export type OfflineState =
  | {
    readonly stage: "downloading";
    /** Da 0 a 1. */
    readonly fraction: number;
    /** Non c'è ancora nessuna copia: finché non finisce, senza il computer l'app non funzionerebbe. Se no è un aggiornamento. */
    readonly first: boolean;
  }
  | { readonly stage: "ready" }
  /** Il download si è interrotto: riprende alla prossima apertura, con il computer raggiungibile. */
  | { readonly stage: "failed"; readonly first: boolean };

export interface OfflineCopy {
  /** Chiama `listener` a ogni cambiamento, il primo appena lo sa. Dà la funzione che smette. */
  watch(listener: (state: OfflineState) => void): () => void;
  /** Riprova il download interrotto. */
  retry(): void;
}
