// L'indice delle carte dell'app, ricavato dai dati di phase.rs. Lo genera scripts/phase/card-index.ts.
import type { CardInfo } from "../../domain/card.ts";

/** Una riga dell'indice: nome, id, tipi, costo e, per i planeswalker, fedeltà. Senza nomi dei campi pesa la metà. */
export type CardRow = [name: string, id: string, types: string, manaCost: string, loyalty?: number];

export const cardOf = ([name, id, types, manaCost, loyalty]: CardRow): CardInfo =>
  loyalty === undefined ? { id, name, types, manaCost } : { id, name, types, manaCost, loyalty };

/** I campi che ci servono di una voce di card-data.json. */
export interface PhaseCard {
  name: string;
  scryfall_oracle_id: string;
  mana_cost: { type: "NoCost" } | { type: "Cost"; generic: number; shards: string[] };
  card_type: { supertypes: string[]; core_types: string[]; subtypes: string[] };
  loyalty?: string | null;
  layout?: string;
  face_index?: number;
  printings?: string[];
}

/** coverage-data.json: quali carte il motore sa giocare. */
export interface PhaseCoverage {
  cards: { card_name: string; supported: boolean }[];
}

const SYMBOLS: Record<string, string> = {
  White: "W", Blue: "U", Black: "B", Red: "R", Green: "G", Colorless: "C", Snow: "S", Two: "2", Phyrexian: "P",
};

/** "Red" diventa {R}, "GreenWhite" {G/W}, "PhyrexianRed" {R/P}. Un simbolo sconosciuto resta com'è. */
function symbol(shard: string): string {
  const parts = shard.split(/(?=[A-Z])/);
  if (!parts.every((part) => part in SYMBOLS)) return `{${shard}}`;
  const letters = parts.map((part) => SYMBOLS[part]!);
  if (letters[0] === "P") letters.push(letters.shift()!);
  return `{${letters.join("/")}}`;
}

function manaCost(cost: PhaseCard["mana_cost"]): string {
  if (cost.type === "NoCost") return "";
  const variable = cost.shards.filter((shard) => shard === "X").map(symbol);
  const others = cost.shards.filter((shard) => shard !== "X").map(symbol);
  const generic = cost.generic > 0 || cost.shards.length === 0 ? [`{${cost.generic}}`] : [];
  return [...variable, ...generic, ...others].join("");
}

function typeLine({ supertypes, core_types, subtypes }: PhaseCard["card_type"]): string {
  const main = [...supertypes, ...core_types].join(" ");
  return subtypes.length > 0 ? `${main} — ${subtypes.join(" ")}` : main;
}

/** Tipi di carte che in una partita Commander non esistono. */
const OTHER_FORMATS = new Set(["Plane", "Phenomenon", "Scheme", "Conspiracy", "Vanguard", "Dungeon"]);

/** Le carte che il motore sa giocare, dalla più ristampata: è il miglior indizio disponibile di quanto sono giocate. */
export function buildCardIndex(cards: Record<string, PhaseCard>, coverage: PhaseCoverage): CardRow[] {
  const supported = new Set(coverage.cards.filter((card) => card.supported).map((card) => card.card_name.toLowerCase()));
  return Object.entries(cards)
    // La chiave è il nome in minuscolo, più un id tra parentesi quadre per le facce omonime di altre carte.
    .filter(([key, card]) => supported.has(key) && !key.endsWith("]") && !(card.face_index! > 0))
    .map(([, card]) => card)
    // Restano fuori anche le voci senza tipi: gradi, avatar e fogli di adesivi.
    .filter((card) => card.card_type.core_types.some((type) => !OTHER_FORMATS.has(type)))
    .sort((a, b) => (b.printings?.length ?? 0) - (a.printings?.length ?? 0) || (a.name < b.name ? -1 : 1))
    .map((card): CardRow => {
      const row: CardRow = [card.name, card.scryfall_oracle_id, typeLine(card.card_type), manaCost(card.mana_cost)];
      if (card.card_type.core_types.includes("Planeswalker")) row.push(Number(card.loyalty) || 0);
      return row;
    });
}
