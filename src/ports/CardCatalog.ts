import type { CardInfo } from "../domain/card.ts";

/** Le carte che il motore sa giocare. */
export interface CardCatalog {
  /** Le carte dal nome più simile al testo, la più probabile per prima. Non usa la rete. */
  search(text: string, limit: number): readonly CardInfo[];
  get(id: string): CardInfo | undefined;
}
