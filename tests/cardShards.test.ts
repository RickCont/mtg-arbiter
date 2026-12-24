import { expect, test } from "vitest";
import { packShards } from "../scripts/phase/card-shards.ts";
import { allShards, assembleGameCards, type CardGroup, COMMON, gameCards, type Shard, shardOf, splitCards } from "../src/adapters/phase/cardShards.ts";

// Oracle id finti, ma con le prime tre cifre che scelgono il file.
const MELD = "aaa00000-0000-0000-0000-000000000001";
const PARTNER = "aaa00000-0000-0000-0000-000000000002";
const RESULT = "bbb00000-0000-0000-0000-000000000003";
const WASTES = "ccc00000-0000-0000-0000-000000000004";
const PLAIN = "ddd00000-0000-0000-0000-000000000005";

const cardData = {
  "gisela": {
    name: "Gisela", scryfall_oracle_id: MELD, rulings: [{ text: "resta" }],
    legalities: { commander: "legal", modern: "legal" }, metadata: { source_printing_ids: ["p1"], spellbook: [] },
    // Come nei dati veri: la compagna si nomina nella condizione, e la carta risultante nel meld.
    triggers: [{ condition: { name: "Bruna" }, effect: { type: "Meld", partner: "Bruna", result: "Brisela" }, count: { type: "Variable", name: "X" } }],
  },
  "bruna": { name: "Bruna", scryfall_oracle_id: PARTNER, legalities: { modern: "legal" } },
  "brisela": { name: "Brisela", scryfall_oracle_id: RESULT },
  "brisela [aaa00000-0000-0000-0000-000000000001]": { name: "Brisela", scryfall_oracle_id: MELD, face_index: 1 },
  "x": { name: "X", scryfall_oracle_id: PLAIN },
  "wastes": { name: "Wastes", scryfall_oracle_id: WASTES, abilities: [{ name: "Wastes" }] },
};
const scryfall = {
  [MELD]: { oracle_id: MELD },
  "gisela": { oracle_id: MELD },
  "token:spirit": { oracle_id: "eee00000-0000-0000-0000-000000000006" },
};
const { shards, common } = splitCards(cardData, scryfall, ["Wastes"]);
const files = new Map<string, unknown>([["common", common], ...shards]);

test("ogni carta sta nel file delle prime cifre del suo oracle id, con tutte le sue facce e le sue immagini", () => {
  expect([...shards.keys()].sort()).toEqual(["aaa", "bbb", "ccc", "ddd"]);
  const gisela = shards.get("aaa")![MELD]!;
  expect(Object.keys(gisela.cards)).toEqual(["gisela", "brisela [aaa00000-0000-0000-0000-000000000001]"]);
  expect(Object.keys(gisela.images)).toEqual([MELD, "gisela"]);
});

test("una carta porta con sé quelle che nomina, non le quantità come X né sé stessa", () => {
  expect(shards.get("aaa")![MELD]!.deps).toEqual([PARTNER, RESULT]);
  expect(shards.get("ccc")![WASTES]!.deps).toEqual([]);
});

test("delle carte si tolgono le legalità degli altri formati e le ristampe, non le rulings", () => {
  const gisela = shards.get("aaa")![MELD]!.cards["gisela"] as Record<string, unknown>;
  expect(gisela).toMatchObject({ rulings: [{ text: "resta" }], legalities: { commander: "legal" }, metadata: { spellbook: [] } });
  expect(gisela.metadata).not.toHaveProperty("source_printing_ids");
  expect((shards.get("aaa")![PARTNER]!.cards["bruna"] as Record<string, unknown>).legalities).toEqual({});
});

test("il gruppo comune ha le carte di ogni partita e le immagini che non sono di nessuna carta", () => {
  expect(common).toEqual<CardGroup>({ deps: [WASTES], cards: {}, images: { "token:spirit": scryfall["token:spirit"] } });
  expect(() => splitCards(cardData, scryfall, ["Inesistente"])).toThrow("Inesistente");
});

test("la partita riceve le carte del board, quelle che nominano e quelle comuni; a giri, se mancano file", () => {
  expect(assembleGameCards([MELD], new Map())).toEqual({ missing: ["common"] });
  expect(assembleGameCards([MELD], new Map([["common", common]]))).toEqual({ missing: ["ccc", "aaa"] });
  const result = assembleGameCards([MELD], files);
  if ("missing" in result) expect.fail(`mancano ${result.missing}`);
  expect(Object.keys(JSON.parse(result.cards)).sort()).toEqual(["brisela", "brisela [aaa00000-0000-0000-0000-000000000001]", "bruna", "gisela", "wastes"]);
  expect(Object.keys(JSON.parse(result.images)).sort()).toEqual([MELD, "gisela", "token:spirit"]);
});

test("una carta che phase.rs non conosce non ferma niente: il motore la rifiuterà", () => {
  const result = assembleGameCards(["fff00000-0000-0000-0000-000000000000"], new Map([...files, ["fff", {}]]));
  expect(Object.keys(JSON.parse((result as { cards: string }).cards))).toEqual(["wastes"]);
});

test("il numero che JSON.parse rovina torna com'era", () => {
  const big: Shard = JSON.parse(`{"${PLAIN}": {"deps": [], "cards": {"x": {"id": 18446744073709551615}}, "images": {}}}`);
  const result = assembleGameCards([PLAIN], new Map([...files, ["ddd", big]]));
  expect((result as { cards: string }).cards).toContain("18446744073709551615");
});

test("legge i file che servono, ognuno una volta", async () => {
  const read: string[] = [];
  const result = await gameCards([MELD, PARTNER], async (file) => { read.push(file); return files.get(file); });
  expect(Object.keys(JSON.parse(result.cards))).toHaveLength(5);
  expect(read.sort()).toEqual(["aaa", "bbb", "ccc", "common"]);
});

test("i pacchetti mettono insieme i file con la stessa prima lettera, e dicono dove sta ciascuno", () => {
  const bytes = (text: string) => new TextEncoder().encode(text);
  const { packs, contents } = packShards(new Map([["c01", bytes("uno")], ["0ff", bytes("due")], [COMMON, bytes("comune")], ["000", bytes("tre")]]));
  expect(packs).toEqual([
    { file: "pack-0.bin", size: 6, shards: [["000", 0, 3], ["0ff", 3, 3]] },
    { file: "pack-c.bin", size: 9, shards: [["c01", 0, 3], [COMMON, 3, 6]] },
  ]);
  expect(contents.get("pack-c.bin")!.toString()).toBe("unocomune");
});

test("ogni file possibile ha un nome, anche quelli di nessuna carta", () => {
  const names = allShards();
  expect(names).toHaveLength(4096);
  expect([names[0], names[4095]]).toEqual(["000", "fff"]);
  expect(names.includes(shardOf(MELD))).toBe(true);
});
