// I dati delle carte divisi in file, dalla build di phase.rs in uso. Gira a ogni update:phase: se phase.rs cambia
// il modo in cui una carta ne nomina un'altra, lo si scopre prima di adottare la versione nuova.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { expect, test } from "vitest";
import { allShards, type CardGroup, COMMON, type Pack, PACKS, type Shard, SHARDS_DIR, shardFile } from "../../src/adapters/phase/cardShards.ts";
import type { CardRow } from "../../src/adapters/phase/cardIndex.ts";
import { buildScenario } from "../../src/adapters/phase/scenarioBuilder.ts";
import { planScenario } from "../../src/adapters/phase/scenarioPlan.ts";
import { boardOf } from "./boards.ts";
import { BUILD, cardsFor, type Json, loadAllCards, readJson, SITE, submit, wasm } from "./engine.ts";

const rows: CardRow[] = readJson(path.join(BUILD, "public/cards.json"));
const dir = path.join(BUILD, "public", SHARDS_DIR);
const keysOf = (json: string) => Object.keys(JSON.parse(json));
const readShard = (name: string): Json => JSON.parse(gunzipSync(readFileSync(path.join(dir, shardFile(name)))).toString());

test("ogni voce dei file completi sta in un file, una volta sola", () => {
  const groups: CardGroup[] = [readShard(COMMON)];
  const names = readdirSync(dir).filter((file) => file.endsWith(shardFile(""))).map((file) => file.slice(0, -shardFile("").length));
  expect(names.sort()).toEqual([...allShards(), COMMON].sort()); // anche quelli di nessuna carta
  for (const name of names.filter((name) => name !== COMMON)) {
    for (const [oracle, group] of Object.entries(readShard(name) as Shard)) {
      expect(oracle.startsWith(name)).toBe(true);
      groups.push(group);
    }
  }
  const count = (part: "cards" | "images") => groups.reduce((sum, group) => sum + Object.keys(group[part]).length, 0);
  expect(count("cards")).toBe(Object.keys(readJson(path.join(SITE, "card-data.json"))).length);
  expect(count("images")).toBe(Object.keys(readJson(path.join(SITE, "scryfall-data.json"))).length);
});

test("i pacchetti contengono ogni file, uguale a quello da solo", () => {
  const packs: Pack[] = readJson(path.join(dir, PACKS));
  const names = packs.flatMap(({ file, size, shards }) => {
    const bytes = readFileSync(path.join(dir, file));
    expect(bytes.length).toBe(size);
    for (const [name, offset, length] of shards) expect(bytes.subarray(offset, offset + length).equals(readFileSync(path.join(dir, shardFile(name))))).toBe(true);
    return shards.map(([name]) => name);
  });
  expect(names.sort()).toEqual([...allShards(), COMMON].sort());
});

test("ogni carta arriva in partita con tutte quelle che il motore le farebbe portare", () => {
  // Il motore stesso dice quali carte gli servono per una partita (build_ai_card_subset), ma solo se le ha tutte:
  // le carte dell'indice si mettono in partita a gruppi, con tutti i dati, e si confronta con ciò che darebbe l'app.
  loadAllCards();
  const missing = new Set<string>();
  for (let i = 0; i < rows.length; i += 1000) {
    const batch = rows.slice(i, i + 1000);
    wasm.clear_game_state();
    buildScenario(wasm, planScenario(boardOf([])));
    for (const [card_name] of batch) submit(0, { type: "Debug", data: { type: "CreateCard", data: { card_name, owner: 0, zone: "Exile", run_etb: false } } });
    const needed = keysOf(JSON.parse(wasm.build_ai_card_subset()).json);
    const given = new Set(keysOf(cardsFor(batch.map(([, id]) => id)).cards));
    for (const key of needed) if (!given.has(key)) missing.add(key);
  }
  expect([...missing]).toEqual([]);
});

test("una partita riceve poche carte: quelle del board, e quelle che possono portare in gioco", () => {
  const named = (name: string) => rows.find(([row]) => row === name)![1];
  const { cards, images } = cardsFor(["Gisela, the Broken Blade", "Garth One-Eye", "Delver of Secrets", "Sol Ring"].map(named));
  expect(keysOf(cards).sort()).toEqual([
    "black lotus", "braingeyser",
    // Brisela, in cui Gisela si fonde, con la metà che il motore tiene per ciascuna delle due carte; e Bruna, che Gisela nomina.
    "brisela, voice of nightmares", "brisela, voice of nightmares [bce7e45d-b2c5-43aa-91a6-3a3c24f30850]",
    "brisela, voice of nightmares [f3e23d5e-bd88-4e7c-a3fb-db2a8cb05b22]", "bruna, the fading light",
    "delver of secrets", "disenchant", "garth one-eye", "gisela, the broken blade", "insectile aberration", "kozilek, butcher of truth",
    "regrowth", "shivan dragon", "sol ring", "terror", "wastes",
  ]);
  expect(cards.length).toBeLessThan(100_000);
  expect(images.length).toBeLessThan(1_000_000); // quasi tutte di token, che servono a ogni partita
  expect(JSON.parse(images)["sol ring"].faces[0].normal).toMatch(/^https:\/\/cards\.scryfall\.io\//);
});

test("delle carte restano le rulings, e delle legalità solo quella di Commander", () => {
  const { cards } = cardsFor([rows.find(([name]) => name === "Gisela, the Broken Blade")![1]]);
  const gisela: Json = JSON.parse(cards)["gisela, the broken blade"];
  expect(gisela.rulings.length).toBeGreaterThan(0);
  expect(gisela.legalities).toEqual({ commander: "legal" });
  expect(gisela.metadata?.source_printing_ids).toBeUndefined();
  expect(readFileSync(path.join(SITE, "card-data.json"), "utf8")).toContain("source_printing_ids"); // il file completo resta com'è
});
