/** Una carta come la conosce il catalogo. */
export interface CardInfo {
  /** Oracle id di Scryfall: è lo stesso per tutte le ristampe. */
  readonly id: string;
  readonly name: string;
  /** Per esempio "Legendary Creature — Goblin Warrior". */
  readonly types: string;
  /** Per esempio "{2}{R}{R}". Vuoto per le terre. */
  readonly manaCost: string;
  /** Fedeltà stampata, solo per i planeswalker. */
  readonly loyalty?: number;
}

/** Una carta scelta ma non ancora messa in una zona: viene dalla ricerca per nome o da una foto. */
export interface CardCandidate {
  /** Il testo letto dalla foto. */
  readonly rawText?: string;
  readonly matchedCardId: string;
  /** Da 0 a 1. */
  readonly confidence: number;
}
