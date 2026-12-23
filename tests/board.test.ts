import { describe, expect, test } from "vitest";
import {
  addToPool, type BoardState, canAddCommander, commanderDamage, commanderName, commanderTax, duplicateCard, findCard, moveCard, newBoard, placeCard,
  removeCard, removeFromPool, setCommanderDamage, setPlayerCount, toggleCommander, updateCard, updateCommander, updatePlayer, type Zone, ZONES,
} from "../src/domain/board.ts";
import type { CardInfo } from "../src/domain/card.ts";
import { ISLAND, JACE, KRENKO, THRASIOS, TYMNA } from "./cards.ts";

test("un board nuovo ha 4 giocatori a 40 punti vita, e il turno è di P1 in Main 1", () => {
  const board = newBoard();
  expect(board.players.map((p) => p.life)).toEqual([40, 40, 40, 40]);
  expect(board).toMatchObject({ activePlayer: 0, phase: "main1" });
});

test.each([2, 3, 4, 5, 6])("si può giocare in %i", (count) => {
  const board = setPlayerCount(newBoard(), count);
  expect(board.players).toHaveLength(count);
  for (let seat = 0; seat < count; seat++) expect(commanderDamage(board, seat)).toHaveLength(count - 1);
});

test("chi esce abbassando il numero di giocatori torna com'era rialzandolo", () => {
  const five = updatePlayer(setPlayerCount(newBoard(), 5), 4, { life: 7 });
  const two = setPlayerCount(five, 2);
  expect(two.players).toHaveLength(2);
  expect(setPlayerCount(two, 5)).toEqual(five);
  expect(setPlayerCount(two, 6).players.map((p) => p.life)).toEqual([40, 40, 40, 40, 7, 40]);
});

test("se esce il giocatore attivo, il turno passa a P1", () => {
  const board = { ...setPlayerCount(newBoard(), 5), activePlayer: 4 };
  expect(setPlayerCount(board, 4).activePlayer).toBe(0);
  expect(setPlayerCount({ ...board, activePlayer: 3 }, 4).activePlayer).toBe(3);
});

test("i danni da comandante sono distinti per chi li infligge e per chi li riceve", () => {
  let board = setCommanderDamage(newBoard(), { owner: 1, index: 0 }, 0, 7);
  board = setCommanderDamage(board, { owner: 1, index: 0 }, 2, 21);
  expect(commanderDamage(board, 0)).toEqual([
    { owner: 1, index: 0, damage: 7 },
    { owner: 2, index: 0, damage: 0 },
    { owner: 3, index: 0, damage: 0 },
  ]);
  expect(commanderDamage(board, 2)[1]).toEqual({ owner: 1, index: 0, damage: 21 });
  expect(commanderDamage(board, 3).every(({ damage }) => damage === 0)).toBe(true);
});

test("ogni lancio del comandante aggiunge 2 mana alla tassa", () => {
  const board = updateCommander(newBoard(), { owner: 2, index: 0 }, { casts: 3 });
  expect(board.players.map((p) => commanderTax(p.commanders[0]!))).toEqual([0, 0, 6, 0]);
});

/** Un board nuovo con queste carte. Prendono gli id 1, 2, 3... nell'ordine in cui sono scritte. */
const boardWith = (...cards: [CardInfo, number, Zone][]): BoardState =>
  cards.reduce((board, [info, seat, zone]) => placeCard(board, info, seat, zone), newBoard());

const names = (board: BoardState, seat: number, zone: Zone) => board.players[seat]!.zones[zone].map((card) => card.info.name);
const commanders = (board: BoardState, seat: number) => board.players[seat]!.commanders.map((commander) => commander.card);

describe("carte", () => {
  test("una carta entra stappata, senza debolezza da evocazione, e un planeswalker con la sua fedeltà", () => {
    const board = boardWith([KRENKO, 0, "battlefield"], [JACE, 2, "battlefield"]);
    expect(board.players[0]!.zones.battlefield).toEqual([{ id: 1, info: KRENKO, tapped: false, summoningSick: false, counters: 0 }]);
    expect(board.players[2]!.zones.battlefield).toEqual([{ id: 2, info: JACE, tapped: false, summoningSick: false, counters: 3 }]);
  });

  test("gli id seguono l'ordine di inserimento e non si riusano", () => {
    let board = boardWith([ISLAND, 0, "hand"], [ISLAND, 1, "hand"]);
    board = placeCard(removeCard(board, 2), ISLAND, 3, "exile");
    expect(board.players.flatMap(({ zones }) => ZONES.flatMap((zone) => zones[zone].map((card) => card.id)))).toEqual([1, 3]);
  });

  test("una carta cambia zona e giocatore, e lasciando il Battlefield torna com'era", () => {
    let board = updateCard(boardWith([JACE, 0, "battlefield"], [ISLAND, 0, "battlefield"]), 1, { tapped: true, summoningSick: true, counters: 7 });
    board = moveCard(board, 1, 3, "battlefield");
    expect(findCard(board, 1)).toEqual({ card: { id: 1, info: JACE, tapped: true, summoningSick: true, counters: 7 }, seat: 3, zone: "battlefield" });
    board = moveCard(board, 1, 3, "graveyard");
    expect(findCard(board, 1)).toEqual({ card: { id: 1, info: JACE, tapped: false, summoningSick: false, counters: 3 }, seat: 3, zone: "graveyard" });
    expect(names(board, 0, "battlefield")).toEqual(["Island"]);
  });

  test("duplicare aggiunge una copia uguale, toglierne una lascia l'altra", () => {
    let board = duplicateCard(updateCard(boardWith([ISLAND, 1, "battlefield"]), 1, { tapped: true }), 1);
    expect(board.players[1]!.zones.battlefield.map(({ id, tapped }) => ({ id, tapped }))).toEqual([{ id: 1, tapped: true }, { id: 2, tapped: true }]);
    board = updateCard(board, 2, { tapped: false });
    expect(board.players[1]!.zones.battlefield.map((card) => card.tapped)).toEqual([true, false]);
    expect(removeCard(board, 1).players[1]!.zones.battlefield.map((card) => card.id)).toEqual([2]);
  });

  test("le carte in attesa stanno fuori dalle zone", () => {
    const candidate = (matchedCardId: string) => ({ matchedCardId, confidence: 1 });
    const board = addToPool(addToPool(addToPool(newBoard(), candidate("a")), candidate("b")), candidate("a"));
    expect(removeFromPool(board, 0).pool).toEqual([candidate("b"), candidate("a")]);
    expect(board.players).toEqual(newBoard().players);
  });
});

describe("comandanti", () => {
  test("chi entra nella zona di comando è un comandante, fino a due", () => {
    const board = boardWith([TYMNA, 0, "command"], [THRASIOS, 0, "command"], [KRENKO, 0, "command"]);
    expect(commanders(board, 0)).toEqual([1, 2]);
    expect(names(board, 0, "command")).toHaveLength(3);
    expect(canAddCommander(board.players[0]!)).toBe(false);
    expect(toggleCommander(board, 3)).toEqual(board);
    expect(commanders(toggleCommander(toggleCommander(board, 1), 3), 0)).toEqual([2, 3]);
  });

  test.each(ZONES)("si può segnare una carta in %s, e lo resta cambiando zona", (zone) => {
    let board = boardWith([KRENKO, 1, zone]);
    if (zone !== "command") board = toggleCommander(board, 1);
    expect(commanderName(board, { owner: 1, index: 0 })).toBe("Krenko, Mob Boss");
    for (const next of ZONES) expect(commanders(moveCard(board, 1, 1, next), 1)).toEqual([1]);
  });

  test("tassa e danni scritti prima di scegliere il comandante valgono per lui", () => {
    let board = setCommanderDamage(updateCommander(newBoard(), { owner: 1, index: 0 }, { casts: 2 }), { owner: 1, index: 0 }, 0, 9);
    board = placeCard(board, KRENKO, 1, "command");
    expect(board.players[1]!.commanders).toEqual([{ card: 1, casts: 2, damage: { 0: 9 } }]);
    // Tolta la carta, restano per quella che prenderà il suo posto.
    expect(removeCard(board, 1).players[1]!.commanders).toEqual([{ card: null, casts: 2, damage: { 0: 9 } }]);
  });

  test("due comandanti hanno tassa e danni separati", () => {
    let board = boardWith([TYMNA, 1, "command"], [THRASIOS, 1, "command"]);
    board = setCommanderDamage(board, { owner: 1, index: 0 }, 0, 20);
    board = setCommanderDamage(board, { owner: 1, index: 1 }, 0, 3);
    board = updateCommander(board, { owner: 1, index: 1 }, { casts: 1 });
    expect(commanderDamage(board, 0).slice(0, 2)).toEqual([{ owner: 1, index: 0, damage: 20 }, { owner: 1, index: 1, damage: 3 }]);
    expect(board.players[1]!.commanders.map(commanderTax)).toEqual([0, 2]);
    // Se il primo non è più un comandante, resta il secondo con i suoi valori.
    expect(commanderDamage(toggleCommander(board, 1), 0)[0]).toEqual({ owner: 1, index: 0, damage: 3 });
  });

  test("chi passa a un altro giocatore, o viene tolto, non è più un comandante", () => {
    const board = boardWith([KRENKO, 0, "command"], [TYMNA, 1, "command"]);
    expect(commanders(moveCard(board, 1, 2, "battlefield"), 0)).toEqual([null]);
    expect(commanders(moveCard(board, 1, 2, "battlefield"), 2)).toEqual([null]);
    expect(commanders(moveCard(board, 1, 1, "command"), 1)).toEqual([2, 1]);
    expect(commanders(removeCard(board, 1), 0)).toEqual([null]);
  });

  test("la copia di un comandante non è un comandante", () => {
    expect(commanders(duplicateCard(boardWith([KRENKO, 0, "command"]), 1), 0)).toEqual([1]);
  });
});
