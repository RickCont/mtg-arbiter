// PhaseScenarioLoader sul motore vero: ogni board deve arrivare in partita com'era nel Builder, oppure
// essere rifiutato dicendo che cosa correggere. È anche il contract test dei comandi di debug di phase.rs.
import { describe, expect, test } from "vitest";
import { type BoardState, newBoard, placeCard, setCommanderDamage, updateCommander, updatePlayer } from "../../src/domain/board.ts";
import { ScenarioError, type ScenarioProblem } from "../../src/ports/ScenarioLoader.ts";
import { KRENKO as krenko } from "../cards.ts";
import { boardOf, type Placed } from "./boards.ts";
import { actionsWith, type Json, objectNamed, pass, play, state, submit, wasm } from "./engine.ts";

function problemsOf(board: BoardState): readonly ScenarioProblem[] {
  try {
    play(board);
  } catch (error) {
    if (error instanceof ScenarioError) return error.problems;
    throw error;
  }
  throw new Error("Il board è stato accettato");
}

const priorityOf = (player: number) => ({ type: "Priority", data: { player } });
const mana = (seat: number) => submit(0, { type: "Debug", data: { type: "SetInfiniteMana", data: { player_id: seat, enabled: true } } });
const cast = (seat: number, name: string, target: string) => {
  submit(seat, actionsWith(seat, objectNamed(name).id)[0]);
  if (state().waiting_for.type !== "Priority") submit(seat, { type: "ChooseTarget", data: { target: { Object: objectNamed(target).id } } });
};
const handSizes = (): number[] => state().players.map((player: Json) => player.hand.length);

describe("il board arriva in partita com'era", () => {
  test.each([2, 3, 4, 5, 6])("con %i giocatori, e il turno all'ultimo", (count) => {
    const life = Object.fromEntries(Array.from({ length: count }, (_, seat) => [seat, 40 - seat]));
    const { players, waiting_for, active_player, phase, stack } = play(boardOf([], { count, life, activePlayer: count - 1 }));
    expect(players.map((player: Json) => player.life)).toEqual(Object.values(life));
    expect({ waiting_for, active_player, phase, stack }).toEqual({ waiting_for: priorityOf(count - 1), active_player: count - 1, phase: "PreCombatMain", stack: [] });
    expect(handSizes()).toEqual(Array(count).fill(0));
    for (const { library } of players) expect(library.length).toBeGreaterThan(50); // nessuno perde perché finisce le carte
    expect(state().command_zone).toEqual([]); // via i comandanti provvisori
  });

  test("ogni carta ha la sua zona, il suo proprietario e il suo stato", () => {
    const { objects } = play(boardOf([
      ["Hill Giant", 0, "battlefield"],
      ["Grizzly Bears", 1, "battlefield", { tapped: true, summoningSick: true, counters: 2 }],
      ["Jace Beleren", 2, "battlefield", { counters: 5 }],
      ["Garruk Wildspeaker", 2, "battlefield", { counters: 1 }],
      ["Island", 3, "battlefield", { tapped: true }],
      ["Lightning Bolt", 0, "hand"],
      ["Sol Ring", 1, "graveyard"],
      ["Counterspell", 2, "exile"],
      ["Walking Ballista", 3, "battlefield", { counters: 1 }],
    ]));
    const seen = Object.values<Json>(objects).filter(({ name }) => name !== "Wastes").sort((a, b) => a.id - b.id)
      .map(({ name, owner, controller, zone, tapped, summoning_sick, counters, loyalty }) => [name, owner, controller, zone, tapped, Boolean(summoning_sick), counters, loyalty ?? null]);
    expect(seen).toEqual([
      ["Hill Giant", 0, 0, "Battlefield", false, false, {}, null],
      ["Grizzly Bears", 1, 1, "Battlefield", true, true, { P1P1: 2 }, null],
      ["Jace Beleren", 2, 2, "Battlefield", false, false, { loyalty: 5 }, 5],
      ["Garruk Wildspeaker", 2, 2, "Battlefield", false, false, { loyalty: 1 }, 1],
      ["Island", 3, 3, "Battlefield", true, false, {}, null],
      ["Lightning Bolt", 0, 0, "Hand", false, false, {}, null],
      ["Sol Ring", 1, 1, "Graveyard", false, false, {}, null],
      ["Counterspell", 2, 2, "Exile", false, false, {}, null],
      ["Walking Ballista", 3, 3, "Battlefield", false, false, { P1P1: 1 }, null],
    ]);
  });

  test("i timestamp seguono l'ordine di inserimento, comandanti compresi", () => {
    const names = ["Hill Giant", "Krenko, Mob Boss", "Grizzly Bears", "Sol Ring"];
    const { objects } = play(boardOf([
      [names[0]!, 1, "battlefield"], [names[1]!, 0, "battlefield", { commander: true }], [names[2]!, 0, "battlefield"], [names[3]!, 2, "battlefield"],
    ]));
    const permanents = Object.values<Json>(objects).filter(({ zone }) => zone === "Battlefield").sort((a, b) => a.timestamp - b.timestamp);
    expect(permanents.map(({ name }) => name)).toEqual(names);
    expect(new Set(permanents.map(({ timestamp }) => timestamp)).size).toBe(names.length);
  });

  test("le carte entrano senza effetti di ingresso", () => {
    const { stack, objects } = play(boardOf([["Mulldrifter", 0, "battlefield"], ["Rakdos Carnarium", 0, "battlefield"], ["Soul Warden", 1, "battlefield"]]));
    expect(stack).toEqual([]);
    expect(handSizes()).toEqual([0, 0, 0, 0]);
    expect(Object.values<Json>(objects).filter(({ zone, tapped }) => zone === "Battlefield" && !tapped)).toHaveLength(3);
  });

  test("le carte con un oggetto ancora da stabilire, che JavaScript rovinerebbe", () => {
    const { players } = play(boardOf([["Yuna, Grand Summoner", 1, "battlefield", { commander: true }], ["Champions of Tyr", 0, "battlefield"], ["March Toward Perfection", 2, "hand"]]));
    expect(players[2].hand).toEqual([objectNamed("March Toward Perfection").id]);
    expect(["Yuna, Grand Summoner", "Champions of Tyr"].map((name) => objectNamed(name).zone)).toEqual(["Battlefield", "Battlefield"]);
  });

  test("un effetto che scatta perché manca qualcosa si vede in partita, non prima", () => {
    // Un comandante nel cimitero fa rispondere a una domanda, e rispondere fa scattare l'effetto.
    const cards: Placed[] = [["Slipstream Serpent", 0, "battlefield"], ["Omnath, Locus of Mana", 2, "graveyard", { commander: true }], ["Hill Giant", 0, "battlefield"]];
    expect(play(boardOf(cards)).stack).toEqual([]);
    expect(objectNamed("Slipstream Serpent").zone).toBe("Battlefield");
    pass();
    expect(state().stack.map(({ source_id }: Json) => source_id)).toEqual([objectNamed("Slipstream Serpent").id]);
    expect(problemsOf(boardOf(cards, { phase: "declareAttackers" }))).toEqual([{ card: 1, message: expect.stringContaining("Main 1") }]);
  });

  test("una stanza ha aperta la porta che le dà il nome", () => {
    play(boardOf([["Unholy Annex", 0, "battlefield"]]));
    expect(objectNamed("Unholy Annex").zone).toBe("Battlefield");
  });

  test("una battaglia è protetta dal primo avversario", () => {
    const { waiting_for } = play(boardOf([["Invasion of Zendikar", 3, "battlefield"]], { activePlayer: 1 }));
    expect(waiting_for).toEqual(priorityOf(1));
    expect(objectNamed("Invasion of Zendikar").chosen_attributes).toEqual([{ type: "Player", value: 0 }]);
  });

  test("preparare il board non conta come successo in questo turno", () => {
    const thisTurn = () => { const { players, ...rest } = state(); return [rest, ...players].map((record) => Object.entries(record).filter(([name]) => name.includes("_this_turn"))); };
    play(newBoard());
    const untouched = thisTurn();
    play(boardOf([
      ["Hill Giant", 0, "battlefield", { counters: 2 }], ["Jace Beleren", 1, "battlefield", { counters: 1 }], ["Omnath, Locus of Mana", 1, "graveyard", { commander: true }],
      ["Rakdos, Lord of Riots", 0, "hand"], ["Mulldrifter", 0, "hand"],
    ], { life: { 1: 7, 2: 60 } }));
    expect(thisTurn()).toEqual(untouched);
    mana(0);
    const castable = ["Rakdos, Lord of Riots", "Mulldrifter"].filter((name) => actionsWith(0, objectNamed(name).id).length > 0);
    expect(castable).toEqual(["Mulldrifter"]); // Rakdos chiede che un avversario abbia perso punti vita in questo turno
  });

  test.each([["main1", 0], ["upkeep", 1]] as const)("in %s chi ha il turno, con una Narset avversaria, può ancora pescare %i carte", (phase, cards) => {
    play(boardOf([["Narset, Parter of Veils", 1, "battlefield"], ["Opt", 0, "hand"]], { phase }));
    mana(0);
    submit(0, actionsWith(0, objectNamed("Opt").id)[0]);
    while (state().stack.length > 0) pass();
    while (state().waiting_for.type !== "Priority") submit(0, wasm.get_legal_actions_for_viewer_js(0).actions[0]); // profetizza 1
    expect(handSizes()[0]).toBe(cards);
  });

  test("ogni avvio mescola e tira i dadi a modo suo", () => {
    const [first, second] = [play(newBoard()), play(newBoard())].map(({ rng_seed }) => rng_seed);
    expect(first).not.toBe(second);
  });

  test("si è a metà partita, e gli strumenti Sandbox di phase.rs funzionano da ogni posto", () => {
    const { turn_number, players } = play(boardOf([], { activePlayer: 1 }));
    expect(turn_number).toBeGreaterThan(4);
    expect(players.map((player: Json) => player.turns_taken)).toEqual([5, 5, 4, 4]);
    submit(3, { type: "Debug", data: { type: "SetLife", data: { player_id: 2, life: 11 } } });
    expect(state().players[2].life).toBe(11);
  });

  test("chi è già morto resta fuori, con le sue carte, e gli altri giocano", () => {
    // Extractor Demon e Blood Tyrant reagirebbero alla sua uscita: ma è già avvenuta.
    const { players, waiting_for, stack } = play(boardOf([["Hill Giant", 1, "battlefield"], ["Extractor Demon", 0, "battlefield"], ["Blood Tyrant", 2, "battlefield"]], { life: { 1: 0 } }));
    expect(players.map((player: Json) => Boolean(player.is_eliminated))).toEqual([false, true, false, false]);
    expect([waiting_for, stack]).toEqual([priorityOf(0), []]);
    pass();
    expect(state().waiting_for).toEqual(priorityOf(2));
  });
});

describe("mana infinito", () => {
  const withMana = (board: BoardState, ...seats: number[]) => seats.reduce((next, seat) => updatePlayer(next, seat, { infiniteMana: true }), board);
  const pool = (seat: number): Json[] => state().players[seat].mana_pool.mana;

  test("chi lo ha lancia senza terre, e la riserva non si svuota cambiando fase", () => {
    play(withMana(boardOf([["Lightning Bolt", 0, "hand"], ["Hill Giant", 1, "battlefield"]]), 0));
    expect(pool(0).length).toBeGreaterThan(0);
    expect(pool(1)).toEqual([]);
    cast(0, "Lightning Bolt", "Hill Giant");
    for (let i = 0; i < 4; i++) pass();
    expect(objectNamed("Hill Giant").zone).toBe("Graveyard");
    while (state().phase === "PreCombatMain") pass();
    expect(pool(0).length).toBeGreaterThan(0);
  });

  test("anche da una fase a cui si arriva passando, e senza toccare chi è già fuori", () => {
    play(withMana(boardOf([["Hill Giant", 2, "battlefield"]], { phase: "upkeep", life: { 1: 0 } }), 0, 1));
    expect(state().phase).toBe("Upkeep");
    expect(pool(0).length).toBeGreaterThan(0);
    expect(pool(1)).toEqual([]);
  });
});

describe("comandanti", () => {
  const KRENKO = "Krenko, Mob Boss";

  test("stanno nella zona scelta, anche se il motore vorrebbe riportarli in quella di comando", () => {
    play(boardOf([
      [KRENKO, 0, "command"], ["Omnath, Locus of Mana", 1, "graveyard", { commander: true }], ["Talrand, Sky Summoner", 2, "exile", { commander: true }],
      ["Sheoldred, Whispering One", 3, "hand", { commander: true }],
    ]));
    submit(0, { type: "Debug", data: { type: "RunStateBasedActions" } }); // non lo chiede di nuovo
    expect(state().waiting_for).toEqual(priorityOf(0));
    const commanders = [KRENKO, "Omnath, Locus of Mana", "Talrand, Sky Summoner", "Sheoldred, Whispering One"].map(objectNamed);
    expect(commanders.map(({ zone, is_commander }) => [zone, is_commander])).toEqual([["Command", true], ["Graveyard", true], ["Exile", true], ["Hand", true]]);
  });

  test("due con Partner, con la tassa di uno solo", () => {
    let board = boardOf([["Thrasios, Triton Hero", 0, "command"], ["Tymna the Weaver", 0, "command"]]);
    board = updateCommander(board, { owner: 0, index: 1 }, { casts: 2 });
    play(board);
    mana(0);
    const { spellCosts } = wasm.get_legal_actions_for_viewer_js(0);
    expect(spellCosts[objectNamed("Thrasios, Triton Hero").id].generic).toBe(0);
    expect(spellCosts[objectNamed("Tymna the Weaver").id].generic).toBe(1 + 4);
  });

  test("danno al mazzo la loro identità di colore; senza un comandante non ce n'è una", () => {
    const tower: Placed[] = [["Command Tower", 0, "battlefield"], ["Lightning Bolt", 0, "hand"], ["Ponder", 0, "hand"]];
    const castable = () => ["Lightning Bolt", "Ponder"].filter((name) => actionsWith(0, objectNamed(name).id).length > 0);
    play(boardOf([...tower, [KRENKO, 0, "graveyard", { commander: true }]]));
    expect(castable()).toEqual(["Lightning Bolt"]);
    play(boardOf(tower));
    expect(castable()).toEqual([]);
  });

  test.each([[20, false], [21, true]])("%i danni da comandante: il giocatore è eliminato? %s", (damage, eliminated) => {
    const board = setCommanderDamage(boardOf([[KRENKO, 1, "battlefield", { commander: true }]]), { owner: 1, index: 0 }, 2, damage);
    expect(Boolean(play(board).players[2].is_eliminated)).toBe(eliminated);
    expect(state().commander_damage).toContainEqual({ player: 2, commander: objectNamed(KRENKO).id, damage });
  });
});

describe("la fase scelta è appena cominciata", () => {
  const waiting = () => { const { phase, active_player, waiting_for, stack } = state(); return { phase, active_player, waiting: waiting_for.type, player: waiting_for.data.player, stack: stack.length }; };

  test("Upkeep: gli effetti iniziali sono in pila, e niente si STAPpa", () => {
    const { objects } = play(boardOf([["Phyrexian Arena", 2, "battlefield"], ["Swamp", 2, "battlefield", { tapped: true }]], { phase: "upkeep", activePlayer: 2 }));
    expect(waiting()).toEqual({ phase: "Upkeep", active_player: 2, waiting: "Priority", player: 2, stack: 1 });
    expect(Object.values<Json>(objects).find(({ name }) => name === "Swamp").tapped).toBe(true);
  });

  test.each([2, 4])("Draw, con %i giocatori: chi pesca ha già la mano scelta, e gli effetti della pescata sono in pila", (count) => {
    play(boardOf([["Underworld Dreams", 1, "battlefield"], ["Lightning Bolt", 0, "hand"]], { phase: "draw", count }));
    expect(waiting()).toEqual({ phase: "Draw", active_player: 0, waiting: "Priority", player: 0, stack: 1 });
    expect(handSizes()).toEqual([1, ...Array(count - 1).fill(0)]);
  });

  test.each([["main1", "PreCombatMain"], ["main2", "PostCombatMain"]] as const)("%s: la pila è vuota", (phase, expected) => {
    play(boardOf([["Phyrexian Arena", 0, "battlefield"]], { phase }));
    expect(waiting()).toEqual({ phase: expected, active_player: 0, waiting: "Priority", player: 0, stack: 0 });
  });

  test("Declare Attackers: il motore chiede gli attaccanti, e ognuno può andare contro un avversario diverso", () => {
    play(boardOf([
      ["Hill Giant", 1, "battlefield"], ["Grizzly Bears", 1, "battlefield"], ["Serra Angel", 1, "battlefield"],
      ["Craw Wurm", 1, "battlefield", { summoningSick: true }], ["Gray Ogre", 1, "battlefield", { tapped: true }],
    ], { phase: "declareAttackers", activePlayer: 1 }));
    expect(waiting()).toEqual({ phase: "DeclareAttackers", active_player: 1, waiting: "DeclareAttackers", player: 1, stack: 0 });
    const attackers = ["Hill Giant", "Grizzly Bears", "Serra Angel"].map((name) => objectNamed(name).id);
    expect(Object.keys(state().waiting_for.data.valid_attack_targets_by_attacker).map(Number)).toEqual(attackers);
    submit(1, { type: "DeclareAttackers", data: { attacks: attackers.map((id, i) => [id, { type: "Player", data: [0, 2, 3][i] }]), bands: [] } });
    expect(state().combat.attackers.map((attacker: Json) => attacker.defending_player)).toEqual([0, 2, 3]);
  });

  test("End Step: gli effetti iniziali sono in pila", () => {
    play(boardOf([["Pestilence", 3, "battlefield"]], { phase: "end" })); // si sacrifica se non ci sono creature
    expect(waiting()).toEqual({ phase: "End", active_player: 0, waiting: "Priority", player: 0, stack: 1 });
  });
});

describe("un board da correggere viene rifiutato", () => {
  test("le carte che le regole toglierebbero subito, tutte insieme", () => {
    const problems = problemsOf(boardOf([
      ["Hill Giant", 0, "battlefield"], ["Walking Ballista", 0, "battlefield"], ["Pacifism", 1, "battlefield"], ["Lightning Bolt", 2, "battlefield"],
      ["Dakkon, Shadow Slayer", 3, "battlefield"], ["Goblin Piker", 3, "battlefield"], ["Elesh Norn, Grand Cenobite", 3, "battlefield"], ["Grizzly Bears", 0, "battlefield"],
    ]));
    expect(problems.map(({ card }) => card)).toEqual([2, 3, 4, 5, 8]); // l'ultima muore per il −2/−2 di Elesh Norn
    expect(problems[0]!.message).toContain("costituzione 0");
    expect(problems[1]!.message).toContain("Aura");
    expect(problems[2]!.message).toContain("istantanei");
    expect(problems[3]!.message).toContain("fedeltà 0");
  });

  test("due copie della stessa leggenda", () => {
    const [problem, ...others] = problemsOf(boardOf([["Jace Beleren", 2, "battlefield"], ["Hill Giant", 0, "battlefield"], ["Jace Beleren", 2, "battlefield"]]));
    expect(others).toEqual([]);
    expect(problem).toMatchObject({ seat: 2, message: expect.stringContaining("Jace Beleren") });
  });

  test.each([
    [0, "Grizzly Bears", "creatura leggendaria"],
    [1, "Jace Beleren", "creatura leggendaria"],
    [2, "Golos, Tireless Pilgrim", "non è ammessa"],
    [5, "Grizzly Bears", "creatura leggendaria"],
  ])("il comandante non valido del posto %i: %s", (seat, name, reason) => {
    const board = boardOf([["Krenko, Mob Boss", (seat + 1) % 6, "command"], [name, seat, "battlefield", { commander: true }]], { count: 6 });
    expect(problemsOf(board)).toEqual([{ card: 2, message: expect.stringContaining(reason) }]);
  });

  test("due comandanti che non possono stare insieme", () => {
    const board = boardOf([["Krenko, Mob Boss", 3, "command"], ["Omnath, Locus of Mana", 3, "command"]]);
    expect(problemsOf(board)).toEqual([{ seat: 3, message: expect.stringContaining("Partner") }]);
  });

  test("Declare Attackers senza creature che possano attaccare", () => {
    const cards: Placed[] = [["Hill Giant", 1, "battlefield", { summoningSick: true }], ["Hill Giant", 0, "battlefield"]];
    expect(problemsOf(boardOf(cards, { phase: "declareAttackers", activePlayer: 1 }))).toEqual([{ seat: 1, message: expect.stringContaining("Declare Attackers") }]);
  });

  test("una fase che il board fa saltare", () => {
    expect(problemsOf(boardOf([["Necropotence", 2, "battlefield"]], { phase: "draw", activePlayer: 2 }))).toEqual([{ seat: 2, message: expect.any(String) }]);
  });

  test("chi muore mentre altri effetti reagiscono non confonde le carte", () => {
    const board = boardOf([["Skyshroud War Beast", 2, "battlefield"], ["Nefarious Imp", 2, "battlefield"]], { life: { 1: 0 } });
    expect(problemsOf(board)).toEqual([{ card: 1, message: expect.stringContaining("costituzione 0") }]);
  });

  test("la partita è già finita, oppure lo è per chi ha il turno", () => {
    expect(problemsOf(boardOf([], { count: 3, life: { 0: 0, 1: 0 } }))).toEqual([{ message: expect.stringContaining("solo P3") }]);
    expect(problemsOf(boardOf([], { count: 2, life: { 0: 0, 1: 0 } }))).toEqual([{ message: expect.stringContaining("nessuno") }]);
    expect(problemsOf(boardOf([], { life: { 0: 0, 1: -3, 3: 0 } }))).toEqual([{ message: expect.stringContaining("solo P3") }]);
    expect(problemsOf(boardOf([], { life: { 1: 0 }, activePlayer: 1 }))).toEqual([{ seat: 1, message: expect.any(String) }]);
  });

  test("le carte che il motore non conosce", () => {
    const board = placeCard(placeCard(newBoard(), { ...krenko, name: "Carta Inesistente" }, 0, "battlefield"), krenko, 1, "hand");
    expect(problemsOf(board)).toEqual([{ card: 1, message: expect.stringContaining("phase.rs") }]);
  });

  test("dopo un rifiuto si riprova senza conseguenze", () => {
    problemsOf(boardOf([["Pacifism", 1, "battlefield"]]));
    expect(play(boardOf([["Hill Giant", 1, "battlefield"]])).waiting_for).toEqual(priorityOf(0));
  });
});

test("nessuno viene saltato, neanche se un altro giocatore usa Resolve All", () => {
  play(boardOf([["Lightning Bolt", 0, "hand"], ["Mountain", 0, "battlefield"], ["Hill Giant", 0, "battlefield"]]));
  cast(0, "Lightning Bolt", "Hill Giant");
  submit(0, { type: "SetAutoPass", data: { mode: { type: "UntilStackEmpty" } } });
  expect(state().waiting_for).toEqual(priorityOf(1)); // che non ha niente con cui rispondere
});

test("lo scenario della Milestone 3 si gioca fino in fondo nel motore", () => {
  play(boardOf([
    ["Lightning Bolt", 0, "hand"], ["Mountain", 0, "battlefield"], ["Hill Giant", 0, "battlefield"], ["Grizzly Bears", 1, "battlefield"],
    ["Counterspell", 2, "hand"], ["Island", 2, "battlefield"], ["Island", 2, "battlefield"],
  ]));
  cast(0, "Lightning Bolt", "Grizzly Bears");
  pass();
  pass();
  cast(2, "Counterspell", "Lightning Bolt");
  expect(state().stack).toHaveLength(2);
  for (let i = 0; i < 4; i++) pass();
  expect(state().stack).toEqual([]);
  expect(["Lightning Bolt", "Counterspell", "Grizzly Bears"].map((name) => objectNamed(name).zone)).toEqual(["Graveyard", "Graveyard", "Battlefield"]);
});
