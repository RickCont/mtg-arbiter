import { describe, expect, test } from "vitest";
import type { CardInfo } from "../src/domain/card.ts";
import { cardSearch } from "../src/domain/cardSearch.ts";

// Dalla più giocata alla meno giocata, come nell'indice vero: tra le due file ci sono molte altre carte.
const NAMES = [
  "Island", "Sol Ring", "Lightning Bolt", "Counterspell", "Swords to Plowshares", "Path to Exile", "Teferi's Protection", "Rhystic Study", "Krenko, Mob Boss",
  ...Array.from({ length: 1000 }, (_, i) => `Zzz ${i}`),
  "Bolt Bend", "Rhys the Redeemed", "Solemn Simulacrum", "Mystic Remora", "Lim-Dûl's Vault", "Æther Vial", "Juzám Djinn", "Island Sanctuary", "Fire // Ice",
];
const search = cardSearch(NAMES.map((name): CardInfo => ({ id: name, name, types: "", manaCost: "" })));
const find = (text: string, limit = 10) => search(text, limit).map((card) => card.name);

describe("poche lettere bastano", () => {
  test.each([
    ["isl", "Island"],
    ["sol", "Sol Ring"],
    ["bolt", "Lightning Bolt"], // più giocata di Bolt Bend, che però inizia per "bolt"
    ["kren", "Krenko, Mob Boss"],
    ["mob", "Krenko, Mob Boss"],
    ["path ex", "Path to Exile"],
    ["s t p", "Swords to Plowshares"],
    ["solring", "Sol Ring"],
    ["rhys", "Rhystic Study"],
    ["rhys t", "Rhys the Redeemed"], // lo spazio dice che la parola è finita
    ["  SOL   ring ", "Sol Ring"],
    ["spell", "Counterspell"],
  ])("%s → %s", (text, name) => expect(find(text)[0]).toBe(name));
});

describe("accenti, apostrofi e trattini non contano", () => {
  test.each([
    ["teferis", "Teferi's Protection"],
    ["teferi's", "Teferi's Protection"],
    ["teferi’s", "Teferi's Protection"],
    ["lim dul", "Lim-Dûl's Vault"],
    ["aether", "Æther Vial"],
    ["juzam", "Juzám Djinn"],
    ["fire ice", "Fire // Ice"],
  ])("%s → %s", (text, name) => expect(find(text)[0]).toBe(name));
});

describe("gli errori di battitura si perdonano", () => {
  test.each([
    ["kernko", "Krenko, Mob Boss"], // lettere scambiate
    ["lighning bolt", "Lightning Bolt"], // lettera mancante
    ["conterspel", "Counterspell"], // due errori in una parola lunga
    ["rystic", "Rhystic Study"], // non Mystic: la prima lettera si sbaglia di rado
    ["sol rnig", "Sol Ring"],
  ])("%s → %s", (text, name) => expect(find(text)[0]).toBe(name));

  test("ma non aggiungono nomi se quello scritto esiste", () => {
    expect(find("sol")).toEqual(["Sol Ring", "Solemn Simulacrum"]);
    expect(find("island")).toEqual(["Island", "Island Sanctuary"]);
  });
});

test("il nome esatto viene prima di tutto", () => {
  const cards = ["Fire Elemental", "Fire", "Firebolt"].map((name): CardInfo => ({ id: name, name, types: "", manaCost: "" }));
  expect(cardSearch(cards)("fire", 10).map((card) => card.name)).toEqual(["Fire", "Fire Elemental", "Firebolt"]);
});

test("dà al massimo i risultati chiesti, e nessuno se il testo è vuoto o senza senso", () => {
  expect(find("s", 2)).toHaveLength(2);
  for (const text of ["", "   ", "'", "//", "xqzwv"]) expect(find(text)).toEqual([]);
});
