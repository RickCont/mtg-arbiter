import type { TextLine } from "../domain/cardRecognition.ts";

/**
 * La fotocamera dell'app nativa, che sta fuori dalla pagina: mostra l'anteprima, scatta o prende una foto dalla
 * galleria, e la legge. La foto non passa dalla pagina.
 */
export interface CardCamera {
  /** Le righe di testo della foto, in qualunque ordine, o undefined se si chiude senza una foto. */
  scan(): Promise<readonly TextLine[] | undefined>;
}
