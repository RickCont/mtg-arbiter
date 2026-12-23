// Le parti di phase.rs da cui dipende l'app (sezione 9 di ARCHITECTURE_NOTES.md): se un aggiornamento
// ne cambia una, il test fallisce e l'aggiornamento non viene registrato.
import path from "node:path";
import { describe, expect, test } from "vitest";
import { BUILD, commanderOf, create, debug, editState, initialize, type Json, readJson, SITE, startGame, state, submit, wasm } from "./engine.ts";

const pass = (seat: number) => submit(seat, { type: "PassPriority" });
/** Fa passare chi ha la priorità finché il motore non arriva a una situazione diversa. */
function passUntil(done: (state: Json) => boolean): void {
  for (let i = 0; i < 20 && !done(state()); i++) pass(state().waiting_for.data.player);
}

describe("avvio", () => {
  test.each([2, 3, 4, 5, 6])("Commander con %i giocatori: 40 punti vita, niente mulligan, mani vuote", (players) => {
    startGame(players);
    const { waiting_for, players: seats } = state();
    expect(waiting_for).toMatchObject({ type: "Priority", data: { player: 0 } });
    expect(seats.map((p: Json) => [p.life, p.hand.length])).toEqual(Array(players).fill([40, 0]));
  });

  test("la priorità iniziale va al giocatore attivo, anche se non è P1", () => {
    startGame(5, { active: 4 });
    expect(state()).toMatchObject({ active_player: 4, waiting_for: { type: "Priority", data: { player: 4 } } });
  });

  test.each([
    [0, "Player deck:"],
    [1, "AI opponent deck:"],
    [2, "AI player 2 deck:"],
    [4, "AI player 4 deck:"],
  ])("un comandante non valido al posto %i viene rifiutato con il prefisso %s", (seat, prefix) => {
    const commanders = Array(5).fill(["Krenko, Mob Boss"]);
    commanders[seat] = ["Grizzly Bears"];
    const answer = initialize(5, commanders);
    expect(answer.error).toBe(true);
    expect(answer.reasons.join("\n")).toContain(prefix);
  });
});

describe("comandi di debug", () => {
  test("creano carte in ogni zona e ne impostano lo stato", () => {
    startGame(4);
    for (const zone of ["Hand", "Battlefield", "Graveyard", "Exile"]) {
      const id = create("Hill Giant", 2, zone);
      expect(state().objects[id]).toMatchObject({ name: "Hill Giant", owner: 2, zone });
    }
    const giant = create("Hill Giant", 1, "Battlefield");
    expect(state().objects[giant].summoning_sick).toBe(true);
    debug("SetSummoningSickness", { object_id: giant, sick: false });
    debug("SetTapped", { object_id: giant, tapped: true });
    debug("ModifyCounters", { object_id: giant, counter_type: "P1P1", delta: 2 });
    debug("SetController", { object_id: giant, controller: 3 });
    const aura = create("Pacifism", 0, "Battlefield");
    debug("Attach", { object_id: aura, target: { type: "Object", data: giant } });
    debug("SetLife", { player_id: 3, life: 12 });
    const { objects, players } = state();
    expect(objects[giant]).toMatchObject({ tapped: true, controller: 3, owner: 1, attachments: [aura] });
    expect(objects[giant].summoning_sick).toBeFalsy(); // i valori false non vengono esportati
    expect(JSON.stringify(objects[giant].counters)).toMatch(/P1P1\D*2/);
    expect(players[3].life).toBe(12);
  });

  test("la fedeltà si imposta come differenza, e una carta si può trasformare", () => {
    startGame(4);
    const jace = create("Jace Beleren", 0, "Battlefield");
    const loyalty = state().objects[jace].loyalty;
    debug("ModifyCounters", { object_id: jace, counter_type: "loyalty", delta: 2 });
    expect(state().objects[jace].loyalty).toBe(loyalty + 2);
    const delver = create("Delver of Secrets", 0, "Battlefield");
    debug("SetFaceState", { object_id: delver, transformed: true });
    expect(state().objects[delver]).toMatchObject({ name: "Insectile Aberration", transformed: true });
  });

  test("una carta sconosciuta viene rifiutata", () => {
    startGame(4);
    expect(() => create("Carta Inesistente", 0, "Hand")).toThrow();
  });
});

describe("fasi", () => {
  test("da Untap, passando, gli effetti di Upkeep sono in pila e le carte restano TAPpate", () => {
    startGame(4, { phase: "Untap" });
    create("Phyrexian Arena", 0, "Battlefield");
    const land = create("Swamp", 0, "Battlefield");
    debug("SetTapped", { object_id: land, tapped: true });
    passUntil((s) => s.phase === "Upkeep");
    expect(state().stack).toHaveLength(1);
    expect(state().objects[land].tapped).toBe(true);
  });

  test("da BeginCombat, passando, il motore chiede gli attaccanti e accetta un difensore diverso per ciascuno", () => {
    startGame(4, { phase: "BeginCombat" });
    const attackers = [1, 2, 3].map(() => create("Hill Giant", 0, "Battlefield"));
    for (const id of attackers) debug("SetSummoningSickness", { object_id: id, sick: false });
    passUntil((s) => s.waiting_for.type === "DeclareAttackers");
    const attacks = attackers.map((id, i) => [id, { type: "Player", data: i + 1 }]);
    submit(0, { type: "DeclareAttackers", data: { attacks, bands: [] } });
    expect(state().combat.attackers.map((a: Json) => a.defending_player)).toEqual([1, 2, 3]);
  });
});

describe("chi deve agire", () => {
  test.each([4, 5])("con %i giocatori la priorità passa da ogni posto, che vede solo la propria mano", (players) => {
    startGame(players);
    for (let seat = 0; seat < players; seat++) create("Lightning Bolt", seat, "Hand");
    for (let seat = 0; seat < players; seat++) {
      expect(wasm.get_game_state().derived.unique_authorized_submitter).toBe(seat);
      const view = wasm.get_filtered_game_state(seat).state;
      const visible = view.players.map((p: Json) => p.hand.some((id: number) => view.objects[id]?.name === "Lightning Bolt"));
      expect(visible).toEqual(Array.from({ length: players }, (_, i) => i === seat));
      expect(JSON.stringify(wasm.get_legal_actions_for_viewer_js(seat))).toContain("PassPriority");
      pass(seat);
    }
  });
});

describe("comandante", () => {
  test("la tassa si imposta nello stato esportato", () => {
    startGame(4);
    const krenko = commanderOf(0);
    editState((s) => (s.commander_cast_count = { [krenko]: 2 }));
    debug("SetInfiniteMana", { player_id: 0, enabled: true });
    const cost = wasm.get_legal_actions_for_viewer_js(0).spellCosts[krenko];
    expect(cost.generic).toBe(state().objects[krenko].mana_cost.generic + 4);
  });

  test.each([
    [20, false],
    [21, true],
  ])("con %i danni da comandante il giocatore è eliminato: %s", (damage, eliminated) => {
    startGame(4);
    const commander = commanderOf(1);
    editState((s) => (s.commander_damage = [{ player: 2, commander, damage }]));
    debug("RunStateBasedActions");
    expect(state().players[2].is_eliminated).toBe(eliminated);
  });

  test("può partire dal cimitero, rifiutando di riportarlo nella zona di comando", () => {
    startGame(4);
    const commander = commanderOf(1);
    debug("MoveToZone", { object_id: commander, to_zone: "Graveyard", simulate: false });
    debug("RunStateBasedActions");
    submit(1, { type: "DecideOptionalEffect", data: { accept: false } });
    expect(state().objects[commander].zone).toBe("Graveyard");
    expect(state().waiting_for).toMatchObject({ type: "Priority", data: { player: 0 } });
  });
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
