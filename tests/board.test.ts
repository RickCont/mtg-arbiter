import { expect, test } from "vitest";
import { commanderDamage, commanderTax, newBoard, setCommanderDamage, setPlayerCount, updateCommander, updatePlayer } from "../src/domain/board.ts";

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
