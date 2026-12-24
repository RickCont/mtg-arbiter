import { expect, test } from "vitest";
import { planScenario } from "../src/adapters/phase/scenarioPlan.ts";
import {
  addToPool, type BoardState, moveCard, newBoard, PHASES, placeCard, setCommanderDamage, setPlayerCount, toggleCommander, updateCard, updateCommander,
  updatePlayer,
} from "../src/domain/board.ts";
import { ScenarioError } from "../src/ports/ScenarioLoader.ts";
import { ISLAND, JACE, KRENKO, THRASIOS, TYMNA } from "./cards.ts";

/** I comandi che riguardano una carta, senza ripeterne l'id. */
const stepsOf = (board: BoardState, card: number) =>
  planScenario(board).steps.filter((step) => step.card === card).map(({ type, data }) => [type, data]);

test("un board vuoto non richiede comandi", () => {
  const board = updatePlayer(setPlayerCount(newBoard(), 3), 1, { life: 7 });
  expect(planScenario(board)).toEqual({
    players: 3,
    activePlayer: 0,
    arrival: { from: "PreCombatMain", drawn: true },
    cards: [],
    steps: [],
    life: [40, 7, 40],
    infiniteMana: [],
    casts: [],
    damage: [],
  });
});

test("le carte si creano in ordine di inserimento, qualunque sia il giocatore o la zona, e senza effetti di ingresso", () => {
  let board = placeCard(newBoard(), ISLAND, 2, "battlefield");
  board = placeCard(board, KRENKO, 0, "hand");
  board = placeCard(board, JACE, 1, "graveyard");
  board = placeCard(board, ISLAND, 0, "exile");
  board = moveCard(board, 1, 3, "battlefield"); // spostarla non la fa diventare l'ultima
  const { cards, steps } = planScenario(board);
  expect(steps.filter(({ type }) => type === "CreateCard")).toEqual([
    { type: "CreateCard", card: 1, data: { card_name: "Island", owner: 3, zone: "Battlefield", run_etb: false } },
    { type: "CreateCard", card: 2, data: { card_name: "Krenko, Mob Boss", owner: 0, zone: "Hand", run_etb: false } },
    { type: "CreateCard", card: 3, data: { card_name: "Jace Beleren", owner: 1, zone: "Graveyard", run_etb: false } },
    { type: "CreateCard", card: 4, data: { card_name: "Island", owner: 0, zone: "Exile", run_etb: false } },
  ]);
  expect(cards[2]).toEqual({ id: 3, name: "Jace Beleren", oracleId: JACE.id, seat: 1, zone: "Graveyard", commander: false });
});

test("prima si creano tutte le carte, poi se ne imposta lo stato", () => {
  let board = placeCard(newBoard(), KRENKO, 0, "battlefield");
  board = placeCard(board, ISLAND, 0, "battlefield");
  const types = planScenario(updateCard(board, 1, { tapped: true })).steps.map(({ type }) => type);
  expect(types).toEqual(["CreateCard", "CreateCard", "SetSummoningSickness", "SetTapped", "SetSummoningSickness"]);
});

test("sul Battlefield si impostano debolezza, TAP e segnalini", () => {
  const board = placeCard(newBoard(), KRENKO, 0, "battlefield");
  expect(stepsOf(board, 1).slice(1)).toEqual([["SetSummoningSickness", { sick: false }]]); // il motore la dà a tutte
  expect(stepsOf(updateCard(board, 1, { tapped: true, summoningSick: true, counters: 3 }), 1).slice(1)).toEqual([
    ["SetSummoningSickness", { sick: true }],
    ["SetTapped", { tapped: true }],
    ["ModifyCounters", { counter_type: "P1P1", delta: 3 }],
  ]);
});

test("la fedeltà è la differenza da quella stampata", () => {
  const board = placeCard(newBoard(), JACE, 0, "battlefield"); // fedeltà 3
  const loyalty = (counters: number) => stepsOf(updateCard(board, 1, { counters }), 1).filter(([type]) => type === "ModifyCounters");
  expect(loyalty(3)).toEqual([]);
  expect(loyalty(5)).toEqual([["ModifyCounters", { counter_type: "loyalty", delta: 2 }]]);
  expect(loyalty(1)).toEqual([["ModifyCounters", { counter_type: "loyalty", delta: -2 }]]);
});

test("i comandanti non si creano: nascono nella zona di comando, da cui si spostano", () => {
  let board = placeCard(newBoard(), THRASIOS, 1, "command");
  board = toggleCommander(placeCard(board, TYMNA, 1, "graveyard"), 2);
  expect(planScenario(board).cards.map(({ name, commander }) => [name, commander])).toEqual([["Thrasios, Triton Hero", true], ["Tymna the Weaver", true]]);
  expect(stepsOf(board, 1)).toEqual([]);
  expect(stepsOf(board, 2)).toEqual([["MoveToZone", { to_zone: "Graveyard", simulate: false }]]);
});

test("lanci e danni di ogni comandante, solo quelli diversi da zero", () => {
  let board = placeCard(newBoard(), THRASIOS, 1, "command");
  board = placeCard(board, TYMNA, 1, "command");
  board = updateCommander(board, { owner: 1, index: 1 }, { casts: 2 });
  board = setCommanderDamage(board, { owner: 1, index: 0 }, 3, 11);
  board = setCommanderDamage(board, { owner: 1, index: 0 }, 2, 0);
  expect(planScenario(board)).toMatchObject({ casts: [{ card: 2, count: 2 }], damage: [{ card: 1, player: 3, damage: 11 }] });
  // P4 esce dalla partita: i suoi danni restano nel Builder, ma non si simulano.
  expect(planScenario(setPlayerCount(board, 3)).damage).toEqual([]);
});

test("tassa o danni senza un comandante sono un errore, uno per giocatore", () => {
  let board = updateCommander(newBoard(), { owner: 2, index: 0 }, { casts: 1 });
  board = setCommanderDamage(board, { owner: 2, index: 0 }, 0, 4);
  board = setCommanderDamage(board, { owner: 3, index: 0 }, 1, 9);
  let error: unknown;
  try { planScenario(board); } catch (e) { error = e; }
  expect(error).toBeInstanceOf(ScenarioError);
  expect((error as ScenarioError).problems.map(({ seat }) => seat)).toEqual([2, 3]);
});

test("ogni fase ha un punto di partenza, e il turno è di chi lo ha nel Builder", () => {
  const arrival = (phase: BoardState["phase"]) => planScenario({ ...newBoard(), phase, activePlayer: 2 });
  expect(PHASES.map((phase) => arrival(phase).arrival)).toEqual([
    { from: "Untap", to: "Upkeep" },
    { from: "Upkeep", to: "Draw" },
    { from: "PreCombatMain", drawn: true },
    { from: "BeginCombat", to: "DeclareAttackers", drawn: true },
    { from: "PostCombatMain", drawn: true },
    { from: "PostCombatMain", to: "End", drawn: true },
  ]);
  expect(arrival("end").activePlayer).toBe(2);
});

test("il mana infinito, solo per chi lo ha", () => {
  let board = updatePlayer(setPlayerCount(newBoard(), 5), 1, { infiniteMana: true });
  board = updatePlayer(board, 4, { infiniteMana: true });
  expect(planScenario(board).infiniteMana).toEqual([1, 4]);
  expect(planScenario(setPlayerCount(board, 3)).infiniteMana).toEqual([1]); // P5 è in panchina
});

test("le carte in attesa e i giocatori in panchina non fanno parte del board da simulare", () => {
  let board = placeCard(newBoard(), KRENKO, 3, "battlefield");
  board = addToPool(setPlayerCount(board, 2), { matchedCardId: ISLAND.id, confidence: 1 });
  expect(planScenario(board)).toMatchObject({ players: 2, cards: [] });
});
