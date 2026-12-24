// Il criterio di accettazione della Milestone 1, nel browser: su un telefono in orizzontale tutto sta
// nello schermo con qualunque numero di giocatori, e ognuno si raggiunge con un solo tocco.
import { describe, expect, test } from "vitest";
import {
  type BoardState, MAX_COMMANDERS, newBoard, placeCard, setCommanderDamage, setPlayerCount, updateCard, updateCommander, updatePlayer, ZONES,
} from "../../src/domain/board.ts";
import { LONG_NAME } from "../cards.ts";
import { layoutProblems, PHONE, press, searchField, selected, tabs, useBuilder, waiting, zone } from "./builderPage.ts";

const openBuilder = useBuilder();

/** Un board con i valori più larghi che possono capitare: è lì che un'interfaccia stretta si rompe. */
function crowdedBoard(count: number): BoardState {
  let board: BoardState = { ...setPlayerCount(newBoard(), count), phase: "declareAttackers", activePlayer: count - 1 };
  const cards = { battlefield: 20, hand: 7, graveyard: 12, exile: 3, command: MAX_COMMANDERS };
  for (let seat = 0; seat < count; seat++) {
    board = updatePlayer(board, seat, { life: 110 + seat, infiniteMana: true });
    for (const zone of ZONES) {
      for (let i = 0; i < cards[zone]; i++) board = placeCard(board, LONG_NAME, seat, zone);
    }
    for (const { id } of board.players[seat]!.zones.battlefield) board = updateCard(board, id, { tapped: true, summoningSick: true, counters: 88 });
    for (let index = 0; index < MAX_COMMANDERS; index++) {
      board = updateCommander(board, { owner: seat, index }, { casts: 6 });
      for (let to = 0; to < count; to++) if (to !== seat) board = setCommanderDamage(board, { owner: seat, index }, to, 20 + seat);
    }
  }
  return board;
}

const SCREENS = [
  PHONE,
  { width: 915, height: 412 },
  { width: 750, height: 340 }, // un iPhone in Safari, tolti la tacca e la barra dell'indirizzo
];

describe.concurrent.each(SCREENS)("schermo $width x $height", (viewport) => {
  test.each([2, 3, 4, 5, 6])("con %i giocatori tutto è visibile, e ognuno è a un tocco", async (count) => {
    for (const board of [setPlayerCount(newBoard(), count), crowdedBoard(count)]) {
      const page = await openBuilder(viewport, board);
      expect(await layoutProblems(page)).toEqual([]);
      expect(await tabs(page).count()).toBe(count);
      for (const seat of [...Array(count).keys()].reverse()) {
        await tabs(page).nth(seat).tap();
        expect(await selected(page)).toBe(`P${seat + 1}`);
        expect(await zone(page, "Battlefield").count()).toBe(String(board.players[seat]!.zones.battlefield.length));
        expect(await layoutProblems(page)).toEqual([]);
      }
      await page.locator(".commander").tap();
      const commanders = board.players[0]!.commanders.length;
      expect(await page.getByRole("dialog").getByRole("group").count()).toBe(count * commanders); // le proprie tasse, e i danni di ogni avversario
      expect(await layoutProblems(page)).toEqual([]);
      await page.context().close();
    }
  });
});

test("In verticale un avviso chiede di ruotare il telefono, senza impedire di usare l'app", async () => {
  const PORTRAIT = { width: PHONE.height, height: PHONE.width };
  const page = await openBuilder(PORTRAIT);
  const notice = page.getByRole("note");
  expect(await notice.innerText()).toContain("Ruota il telefono in orizzontale");
  // Sullo schermo, anche se la pagina in verticale è più larga del telefono e il browser la allarga.
  const box = await notice.evaluate((element) => element.getBoundingClientRect().toJSON());
  expect(box.left >= 0 && box.top >= 0 && box.right <= PORTRAIT.width && box.bottom <= PORTRAIT.height).toBe(true);
  await searchField(page).fill("Island"); // l'app resta utilizzabile
  await page.setViewportSize(PHONE);
  expect(await notice.isVisible()).toBe(false);
  expect(await layoutProblems(page)).toEqual([]);
  await page.setViewportSize(PORTRAIT);
  await notice.getByRole("button", { name: "Ok" }).tap();
  expect(await notice.count()).toBe(0);
  await page.context().close();
});

test.concurrent.each(SCREENS)("ricerca, carte in attesa e riquadri stanno in $width x $height", async (viewport) => {
  const page = await openBuilder(viewport, crowdedBoard(4));
  for (let i = 0; i < 8; i++) {
    await searchField(page).fill("asmoranomardicadaistinaculdacar");
    if (i === 0) expect(await layoutProblems(page)).toEqual([]);
    await searchField(page).press("Enter");
  }
  expect(await layoutProblems(page)).toEqual([]);
  await searchField(page).fill("the");
  expect(await page.locator('[role="option"]').count()).toBe(6);
  expect(await layoutProblems(page)).toEqual([]);
  await searchField(page).fill("");

  await waiting(page).getByRole("button", { pressed: true }).tap(); // la lascia: i tocchi tornano alle carte sul board
  expect(await layoutProblems(page)).toEqual([]);
  for (const name of ["Battlefield", "Hand", "Graveyard", "Exile", "Command Zone"]) {
    await zone(page, name).card(/^Asmor/).tap();
    expect(await layoutProblems(page), name).toEqual([]);
    await press(page, "Chiudi");
  }
  await page.context().close();
});

test("fase, turno, punti vita, mana infinito, tassa e danni si cambiano a tocchi e restano dopo un ricaricamento", async () => {
  const page = await openBuilder();
  await page.getByLabel("Fase").selectOption("End Step");
  await page.getByLabel("Turno di").selectOption("P3");
  await tabs(page).nth(1).tap();
  for (const step of ["togli 5", "togli 5", "togli 1", "aggiungi 1", "togli 1"]) await press(page, `Punti vita: ${step}`);
  await press(page, "Mana infinito");
  await page.locator(".commander").tap();
  await press(page, "Tassa del comandante: aggiungi 2");
  await press(page, "Danni da P4: aggiungi 5");
  await press(page, "Danni da P4: aggiungi 1");
  await press(page, "Danni da P1: aggiungi 1");
  await press(page, "Danni da P1: togli 5"); // non scende sotto zero
  await press(page, "Chiudi");

  const check = async () => {
    expect(await tabs(page).nth(1).getAttribute("aria-label")).toBe("P2: 29 punti vita, 0 permanenti");
    expect(await tabs(page).nth(2).getAttribute("aria-label")).toBe("P3, ha il turno: 40 punti vita, 0 permanenti");
    expect(await page.locator(".commander .stat").allInnerTexts()).toEqual(["+2\ntassa", "0\nP1", "0\nP3", "6\nP4"]);
    expect(await page.getByLabel("Fase").inputValue()).toBe("end");
    expect(await page.getByRole("button", { name: "Mana infinito" }).getAttribute("aria-pressed")).toBe("true");
    await tabs(page).nth(0).tap();
    expect(await page.getByRole("button", { name: "Mana infinito" }).getAttribute("aria-pressed")).toBe("false");
    await tabs(page).nth(1).tap();
  };
  await check();
  await page.reload();
  await tabs(page).nth(1).tap();
  await check();
  await page.context().close();
});

test("il numero di giocatori va da 2 a 6, e chi esce torna com'era", async () => {
  const page = await openBuilder();
  const count = page.getByLabel("Giocatori").and(page.locator("select"));
  expect(await count.locator("option").allTextContents()).toEqual(["2", "3", "4", "5", "6"]);
  await count.selectOption("5");
  await tabs(page).nth(4).tap();
  await press(page, "Punti vita: togli 5");
  await count.selectOption("2");
  expect(await tabs(page).count()).toBe(2);
  expect(await selected(page)).toBe("P2");
  await count.selectOption("6");
  expect(await tabs(page).locator(".counts span:first-child").allInnerTexts()).toEqual([" 40", " 40", " 40", " 40", " 35", " 40"]);
  await page.context().close();
});

test("Declare Blockers non si può scegliere", async () => {
  const page = await openBuilder();
  expect(await page.getByLabel("Fase").locator("option").allTextContents()).toEqual([
    "Upkeep", "Draw", "Main 1", "Declare Attackers", "Main 2", "End Step",
  ]);
  await page.context().close();
});
