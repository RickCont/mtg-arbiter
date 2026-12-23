import { expect, test } from "vitest";
import { cardCatalog } from "../src/adapters/phase/cardCatalog.ts";
import { buildCardIndex, cardOf, type PhaseCard } from "../src/adapters/phase/cardIndex.ts";

const NO_COST = { type: "NoCost" } as const;
const cost = (generic: number, ...shards: string[]) => ({ type: "Cost", generic, shards }) as const;

function phaseCard(name: string, change: Partial<PhaseCard> = {}): PhaseCard {
  return { name, scryfall_oracle_id: `id di ${name}`, mana_cost: NO_COST, card_type: { supertypes: [], core_types: ["Artifact"], subtypes: [] }, printings: [], ...change };
}

const index = (cards: Record<string, PhaseCard>, unsupported: string[] = []) =>
  buildCardIndex(cards, { cards: Object.values(cards).map(({ name }) => ({ card_name: name, supported: !unsupported.includes(name) })) });

test("tiene solo le carte che il motore sa giocare, dalla più ristampata", () => {
  const rows = index({
    "rara": phaseCard("Rara", { printings: ["A"] }),
    "diffusa": phaseCard("Diffusa", { printings: ["A", "B", "C"] }),
    "altra rara": phaseCard("Altra Rara", { printings: ["B"] }),
    "non supportata": phaseCard("Non Supportata", { printings: ["A", "B", "C", "D"] }),
  }, ["Non Supportata"]);
  expect(rows.map(([name]) => name)).toEqual(["Diffusa", "Altra Rara", "Rara"]);
});

test("lascia fuori le carte di altri formati e ciò che non è una carta", () => {
  const withTypes = (name: string, ...core_types: string[]) => phaseCard(name, { card_type: { supertypes: [], core_types, subtypes: [] } });
  const rows = index({
    "un piano": withTypes("Un Piano", "Plane"),
    "un complotto": withTypes("Un Complotto", "Conspiracy"),
    "un grado": withTypes("Un Grado"),
    "una terra": withTypes("Una Terra", "Artifact", "Land"),
    "un tipo nuovo": withTypes("Un Tipo Nuovo", "Novità"),
  });
  expect(rows.map(([name]) => name)).toEqual(["Un Tipo Nuovo", "Una Terra"]);
});

test("di una carta con più facce tiene solo quella principale", () => {
  const rows = index({
    "fronte": phaseCard("Fronte", { layout: "transform", face_index: 0 }),
    "retro": phaseCard("Retro", { layout: "transform", face_index: 1 }),
    "fronte [1234]": phaseCard("Fronte", { scryfall_oracle_id: "1234" }),
  });
  expect(rows.map(([name, id]) => [name, id])).toEqual([["Fronte", "id di Fronte"]]);
});

test.each([
  [NO_COST, ""],
  [cost(0), "{0}"],
  [cost(2, "Red", "Red"), "{2}{R}{R}"],
  [cost(0, "Blue"), "{U}"],
  [cost(0, "X", "Black"), "{X}{B}"],
  [cost(3, "X", "X", "Colorless"), "{X}{X}{3}{C}"],
  [cost(1, "GreenWhite", "TwoBlue"), "{1}{G/W}{2/U}"],
  [cost(0, "PhyrexianRed", "Snow"), "{R/P}{S}"],
  [cost(0, "Sconosciuto"), "{Sconosciuto}"],
])("il costo %j si scrive %s", (mana_cost, text) => {
  expect(index({ carta: phaseCard("Carta", { mana_cost }) })[0]![3]).toBe(text);
});

test("la riga dei tipi è quella stampata, e solo i planeswalker hanno la fedeltà", () => {
  const [ring, jace] = index({
    "anello": phaseCard("Anello", { printings: ["A"], loyalty: null }),
    "jace": phaseCard("Jace", { card_type: { supertypes: ["Legendary"], core_types: ["Planeswalker"], subtypes: ["Jace"] }, loyalty: "3" }),
  }).map(cardOf);
  expect(ring).toEqual({ id: "id di Anello", name: "Anello", types: "Artifact", manaCost: "" });
  expect(jace).toEqual({ id: "id di Jace", name: "Jace", types: "Legendary Planeswalker — Jace", manaCost: "", loyalty: 3 });
});

test("il catalogo trova una carta per nome e per id", () => {
  const catalog = cardCatalog(index({ "sol ring": phaseCard("Sol Ring") }));
  expect(catalog.search("sol", 5)).toEqual([catalog.get("id di Sol Ring")]);
  expect(catalog.get("altro")).toBeUndefined();
});
