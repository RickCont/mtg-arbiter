// L'indice delle carte generato dalla build di phase.rs in uso. Gira a ogni update:phase: se cambiano i
// dati da cui nasce, lo si scopre prima di adottare la versione nuova.
import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "vitest";
import { activeBuildDir } from "../../scripts/phase/build-dir.ts";
import { cardCatalog } from "../../src/adapters/phase/cardCatalog.ts";
import type { CardRow } from "../../src/adapters/phase/cardIndex.ts";

const rows: CardRow[] = JSON.parse(readFileSync(path.join(activeBuildDir(), "public/cards.json"), "utf8"));
const catalog = cardCatalog(rows);
const first = (text: string) => catalog.search(text, 1)[0];

test("contiene quasi tutte le carte di Magic, ognuna una volta", () => {
  expect(rows.length).toBeGreaterThan(25_000);
  expect(new Set(rows.map(([name]) => name)).size).toBe(rows.length);
  expect(new Set(rows.map(([, id]) => id)).size).toBe(rows.length);
  for (const [name, id, types] of rows) if (!name || !/^[0-9a-f-]{36}$/.test(id) || !types) expect.fail(`riga incompleta: ${name} ${id} ${types}`);
});

test("i dati di ogni carta sono quelli stampati", () => {
  const { id, ...krenko } = first("Krenko, Mob Boss")!;
  expect(krenko).toEqual({ name: "Krenko, Mob Boss", types: "Legendary Creature — Goblin Warrior", manaCost: "{2}{R}{R}" });
  expect(catalog.get(id)?.name).toBe("Krenko, Mob Boss");
  expect(first("Jace Beleren")).toMatchObject({ types: "Legendary Planeswalker — Jace", manaCost: "{1}{U}{U}", loyalty: 3 });
  expect(first("Island")).toMatchObject({ types: "Basic Land — Island", manaCost: "" });
  expect(first("Kitchen Finks")).toMatchObject({ manaCost: "{1}{G/W}{G/W}" });
});

test.each([
  ["sol", "Sol Ring"], ["bolt", "Lightning Bolt"], ["coun", "Counterspell"], ["swor", "Swords to Plowshares"], ["path", "Path to Exile"],
  ["cycl", "Cyclonic Rift"], ["krenko", "Krenko, Mob Boss"], ["atra", "Atraxa, Praetors' Voice"], ["thassas", "Thassa's Oracle"],
  ["isl", "Island"], ["moun", "Mountain"], ["griz", "Grizzly Bears"], ["llan", "Llanowar Elves"], ["comm", "Command Tower"],
  ["kernko", "Krenko, Mob Boss"], ["conterspell", "Counterspell"], ["rystic", "Rhystic Study"],
])("tra tutte, \"%s\" trova per prima %s", (text, name) => {
  expect(first(text)?.name).toBe(name);
});
