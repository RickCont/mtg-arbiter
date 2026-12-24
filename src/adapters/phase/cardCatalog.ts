import { cardRecognition } from "../../domain/cardRecognition.ts";
import { cardSearch } from "../../domain/cardSearch.ts";
import type { CardCatalog } from "../../ports/CardCatalog.ts";
import { cardOf, type CardRow } from "./cardIndex.ts";

export function cardCatalog(rows: readonly CardRow[]): CardCatalog {
  const cards = rows.map(cardOf);
  const byId = new Map(cards.map((card) => [card.id, card]));
  return { search: cardSearch(cards), get: (id) => byId.get(id), recognize: cardRecognition(cards) };
}

/** Scarica l'indice una volta sola: da lì in poi la ricerca non usa la rete. */
export async function loadCardCatalog(): Promise<CardCatalog> {
  const response = await fetch("/cards.json");
  if (!response.ok) throw new Error(`Indice delle carte non disponibile: ${response.status}`);
  return cardCatalog(await response.json());
}
