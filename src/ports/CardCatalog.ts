import type { CardCandidate, CardInfo } from "../domain/card.ts";
import type { TextLine } from "../domain/cardRecognition.ts";

/** Le carte che il motore sa giocare. */
export interface CardCatalog {
  /** Le carte dal nome più simile al testo, la più probabile per prima. Non usa la rete. */
  search(text: string, limit: number): readonly CardInfo[];
  get(id: string): CardInfo | undefined;
  /** Le carte nominate dalle righe lette in una foto, una per riga che è il nome di una carta, dall'alto in basso. */
  recognize(lines: readonly TextLine[]): CardCandidate[];
}
