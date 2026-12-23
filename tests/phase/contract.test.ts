// Le parti di phase.rs da cui dipendono la vista a più giocatori e l'indice delle carte. Se un aggiornamento
// ne cambia una, il test fallisce e l'aggiornamento non viene registrato. I comandi con cui si costruisce
// un board li prova scenario.test.ts.
import path from "node:path";
import { describe, expect, test } from "vitest";
import { boardOf } from "./boards.ts";
import { BUILD, type Json, pass, play, readJson, SITE, wasm } from "./engine.ts";

test.each([4, 5])("con %i giocatori il motore dice chi deve agire, e ognuno vede solo la propria mano", (count) => {
  const seats = Array.from({ length: count }, (_, seat) => seat);
  play(boardOf(seats.map((seat) => ["Lightning Bolt", seat, "hand"]), { count }));
  for (const seat of seats) {
    expect(wasm.get_game_state().derived.unique_authorized_submitter).toBe(seat);
    const view = wasm.get_filtered_game_state(seat).state;
    const visible = view.players.map((player: Json) => player.hand.some((id: number) => view.objects[id]?.name === "Lightning Bolt"));
    expect(visible).toEqual(seats.map((other) => other === seat));
    expect(JSON.stringify(wasm.get_legal_actions_for_viewer_js(seat))).toContain("PassPriority");
    pass();
  }
});

describe("file della build", () => {
  test("i dati per l'indice delle carte ci sono", () => {
    const cards = readJson(path.join(SITE, "card-data.json"));
    const { cards: coverage } = readJson(path.join(BUILD, "coverage-data.json"));
    const supported = coverage.filter((c: Json) => c.supported && cards[c.card_name.toLowerCase()]);
    expect(supported.length).toBeGreaterThan(25_000);
    expect(cards["lightning bolt"]).toMatchObject({
      name: "Lightning Bolt",
      scryfall_oracle_id: expect.any(String),
      mana_cost: expect.anything(),
      card_type: expect.anything(),
      legalities: expect.objectContaining({ commander: "legal" }),
    });
  });

  test("gli indici delle immagini puntano a Scryfall", () => {
    const id = readJson(path.join(SITE, "card-data.json"))["lightning bolt"].scryfall_oracle_id;
    expect(JSON.stringify(readJson(path.join(SITE, "scryfall-data.json"))[id])).toContain("cards.scryfall.io");
    expect(JSON.stringify(readJson(path.join(SITE, "scryfall-token-images.json"))).slice(0, 5000)).toContain("cards.scryfall.io");
  });
});
