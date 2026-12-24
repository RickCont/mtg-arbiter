import { describe, expect, test } from "vitest";
import type { CardInfo } from "../src/domain/card.ts";
import { cardRecognition, SURE, type TextLine } from "../src/domain/cardRecognition.ts";

// Dalla più giocata alla meno giocata, come nell'indice vero. Accanto alle carte fotografate, quelle con cui si
// confondono: nomi simili, parole delle regole, pezzi di frasi.
const NAMES = [
  "Sol Ring", "Island", "Swamp", "Plains", "Counterspell", "Juggernaut", "Krenko, Mob Boss", "Flash", "Vigilance",
  "Gargoyle Sentinel", "Gargoyle Castle", "Scuttling Doom Engine", "Rogue's Gloves", "Windreaver", "Divine Verdict", "Sigil of Sleep",
  "Topple", "Topple the Statue", "The End", "Reparations", "Counterpoint", "Creature Guy", "Summon: Ixion",
  "Lim-Dûl's Vault", "Æther Vial",
];
const recognize = cardRecognition(NAMES.map((name): CardInfo => ({ id: name, name, types: "", manaCost: "" })));

/** Una riga letta, alta 20 pixel: per default nello stesso punto, perché qui conta solo il testo. */
const line = (text: string, confidence = 0.95, x = 0, y = 0, width = 12 * text.length): TextLine =>
  ({ text, confidence, box: { x, y, width, height: 20 } });
const names = (...lines: TextLine[]) => recognize(lines).map(({ matchedCardId }) => matchedCardId);
const only = (text: string, confidence?: number) => {
  const found = recognize([line(text, confidence)]);
  expect(found).toHaveLength(1);
  return { name: found[0]!.matchedCardId, confidence: found[0]!.confidence };
};

describe("il nome in cima alla carta", () => {
  test("letto bene, vale quanto ne è sicuro chi l'ha letto", () => {
    expect(recognize([line("Gargoyle Sentinel", 0.93)])).toEqual([
      { rawText: "Gargoyle Sentinel", matchedCardId: "Gargoyle Sentinel", confidence: 0.93 },
    ]);
  });

  test.each([
    ["Gargoyle Sentlnel", "Gargoyle Sentinel"], // i al posto di l
    ["Scutling Doom Ensine", "Scuttling Doom Engine"], // una lettera persa, una sbagliata
    ["Roque's Gloves", "Rogue's Gloves"],
    ["luggernaut", "Juggernaut"],
  ])("con qualche errore: %s → %s", (text, name) => {
    const found = only(text);
    expect(found.name).toBe(name);
    expect(found.confidence).toBeGreaterThanOrEqual(SURE);
    expect(found.confidence).toBeLessThan(0.95);
  });

  test.each([
    ["Krenko. Mob Boss", "Krenko, Mob Boss"],
    ["Lim-Dul's Vault", "Lim-Dûl's Vault"],
    ["Aether Vial", "Æther Vial"],
    ["Sigilof Sleep", "Sigil of Sleep"],
  ])("punteggiatura, accenti e spazi non contano: %s → %s", (text, name) => {
    expect(only(text)).toEqual({ name, confidence: 0.95 });
  });

  test.each([
    ["Juggernaut 4", "Juggernaut"],
    ["Counterspell UU", "Counterspell"],
    ["(Windreaver", "Windreaver"],
    ["Sol Ring 1", "Sol Ring"],
  ])("con il costo di mana o il bordo della carta: %s → %s", (text, name) => {
    expect(only(text)).toEqual({ name, confidence: expect.any(Number) });
    expect(only(text).confidence).toBeGreaterThanOrEqual(SURE);
  });

  test("tra due nomi simili vince quello letto meglio", () => {
    expect(names(line("Gargoyle Castle"))).toEqual(["Gargoyle Castle"]);
    expect(names(line("Gargoyle Sentinal"))).toEqual(["Gargoyle Sentinel"]);
  });

  test("tra due nomi ugualmente simili vince la carta più giocata", () => {
    const cards = ["Ember Hauler", "Amber Hauler"].map((name): CardInfo => ({ id: name, name, types: "", manaCost: "" }));
    expect(cardRecognition(cards)([line("Imber Hauler")])[0]?.matchedCardId).toBe("Ember Hauler");
    expect(cardRecognition(cards.toReversed())([line("Imber Hauler")])[0]?.matchedCardId).toBe("Amber Hauler");
  });
});

describe("un nome coperto da un'altra carta, come in un ventaglio in mano", () => {
  test("se ne vede più di metà: è incerto", () => {
    const found = only("Divine Ve");
    expect(found.name).toBe("Divine Verdict");
    expect(found.confidence).toBeLessThan(SURE);
  });

  test("una parola sola non basta: Creature non è Creature Guy", () => {
    expect(names(line("Creature"))).toEqual([]);
  });

  test("nei nomi corti una lettera in meno fa un'altra parola", () => {
    expect(names(line("The En"))).toEqual([]);
    expect(names(line("The End"))).toEqual(["The End"]);
  });
});

describe("il resto della carta non è un nome", () => {
  test.each([
    "Juggernaut attacks each combat if able.",
    "Put a +1/+1 counter on it.",
    "Summon Wall", // la riga del tipo delle creature fino al 1997
    "Summon Minion",
    "preparation", // in Reparations, ma la parola continua
  ])("%s", (text) => expect(names(line(text))).toEqual([]));

  test("una parola delle regole da sola è incerta, anche se è il nome di una carta", () => {
    expect(only("Vigilance").confidence).toBeLessThan(SURE);
    expect(only("Flash").confidence).toBeLessThan(SURE);
  });

  test("una riga che comincia in minuscolo è il pezzo di una frase: incerta", () => {
    const found = only("topple t");
    expect(found.name).toBe("Topple");
    expect(found.confidence).toBeLessThan(SURE);
  });

  test("le righe lette male non contano", () => {
    expect(names(line("Juggernaut", 0.4))).toEqual([]);
    expect(names(line("Ju"))).toEqual([]);
  });

  test("Summon: Ixion si riconosce, letto per intero", () => {
    expect(names(line("Summon: Ixion"))).toEqual(["Summon: Ixion"]);
  });
});

describe("le terre base", () => {
  test("il nome in cima si riconosce", () => {
    expect(only("Swamp")).toEqual({ name: "Swamp", confidence: 0.95 });
  });

  test("il tipo nella riga del tipo, letto a parte, no", () => {
    const type = line("Basic Land —", 0.95, 100, 500);
    expect(names(type, line("Swamp", 0.95, 100 + type.box.width + 10, 502))).toEqual([]);
    // Un'altra terra, sotto, conta.
    expect(names(type, line("Swamp", 0.95, 100, 800))).toEqual(["Swamp"]);
  });
});

describe("più carte nella stessa foto", () => {
  test("due copie sono due righe, dall'alto in basso e da sinistra a destra", () => {
    const found = recognize([
      line("Juggernaut", 0.9, 600, 100),
      line("Gargoyle Sentinel", 0.9, 300, 100),
      line("Gargoyle Sentinel", 0.9, 0, 100),
      line("Island", 0.9, 0, 400),
      line("Sol Ring", 0.9, 0, 40),
    ]);
    expect(found.map(({ matchedCardId }) => matchedCardId))
      .toEqual(["Sol Ring", "Gargoyle Sentinel", "Gargoyle Sentinel", "Juggernaut", "Island"]);
  });

  test("la stessa riga letta due volte è una carta sola: resta la lettura migliore", () => {
    const found = recognize([line("Gargoyle Sentinel", 0.8, 0, 100), line("Gargoyle Sentinel", 0.95, 5, 102)]);
    expect(found).toEqual([{ rawText: "Gargoyle Sentinel", matchedCardId: "Gargoyle Sentinel", confidence: 0.95 }]);
  });

  test("un posto, una carta: due letture diverse della stessa riga non fanno due carte", () => {
    expect(names(line("Gargoyle Castle", 0.8, 0, 100), line("Gargoyle Sentinel", 0.95, 5, 102))).toEqual(["Gargoyle Sentinel"]);
  });

  test("un pezzo di una riga letta intera altrove non è una carta", () => {
    // Un riquadro della foto finisce a metà della riga: "Topple" è la fine di una frase, non un titolo.
    const whole = line("Tap to topple", 0.9, 100, 100, 260);
    expect(names(whole, line("Topple", 0.95, 240, 100, 120))).toEqual([]);
    expect(names(whole, line("Topple", 0.95, 240, 400, 120))).toEqual(["Topple"]);
  });

  test("due titoli vicini letti anche come una riga sola restano due carte", () => {
    const both = line("Sol Ring Gargoyle Castle", 0.9, 0, 100, 500);
    expect(names(both, line("Sol Ring", 0.95, 0, 100, 150), line("Gargoyle Castle", 0.95, 200, 100, 300)))
      .toEqual(["Sol Ring", "Gargoyle Castle"]);
  });

  test("nessuna riga, nessuna carta", () => {
    expect(recognize([])).toEqual([]);
  });
});
