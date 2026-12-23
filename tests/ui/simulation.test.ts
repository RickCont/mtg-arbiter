// Avvio della simulazione e ritorno al Builder, con una partita finta: qui conta ciò che fa l'app
// attorno alla partita. Quella vera la gioca tests/phase/smoke.test.ts.
import type { Page } from "playwright-core";
import { expect, test } from "vitest";
import { newBoard, placeCard, toggleCommander } from "../../src/domain/board.ts";
import { ISLAND, KRENKO, LONG_NAME } from "../cards.ts";
import { FAKE_SIMULATION, layoutProblems, PHONE, press, selected, tabs, useBuilder, zone } from "./builderPage.ts";

const openBuilder = useBuilder(FAKE_SIMULATION);

const simulation = (page: Page) => page.getByRole("region", { name: "Simulazione" });
const acting = (page: Page) => simulation(page).getByRole("status").innerText().then((text) => text.replace(/\s+/g, " "));
const dialog = (page: Page, name: string) => page.getByRole("dialog", { name });
/** Da qui la costruzione della partita resta in sospeso, finché non si chiama la funzione restituita. */
const holdLoading = async (page: Page) => {
  await page.evaluate(() => { window.control.gate = new Promise((resolve) => Object.assign(window, { release: resolve })); });
  return () => page.evaluate(() => (window as unknown as { release(): void }).release());
};

test("si avvia, si vede sempre chi agisce e si torna al Builder com'era", async () => {
  const page = await openBuilder(PHONE, { ...placeCard(newBoard(), KRENKO, 2, "battlefield"), activePlayer: 1 });
  await tabs(page).nth(2).tap();
  await press(page, "Punti vita: togli 1");
  const release = await holdLoading(page);

  await page.getByRole("button", { name: "Avvia simulazione" }).dblclick(); // un tocco di troppo non annulla
  expect(await dialog(page, "Avvio della simulazione").isVisible()).toBe(true);
  expect(await layoutProblems(page)).toEqual([]);
  await page.keyboard.press("Escape");
  expect(await dialog(page, "Avvio della simulazione").isVisible()).toBe(true);
  await release();
  await simulation(page).waitFor();
  expect(await page.locator(".builder").isVisible()).toBe(false);

  await expect.poll(() => acting(page)).toBe("Agisce P2");
  expect(await layoutProblems(page)).toEqual([]);
  await press(page, "Passa");
  await expect.poll(() => acting(page)).toBe("Agisce P3");
  for (let i = 0; i < 3; i++) await press(page, "Passa");
  await expect.poll(() => acting(page)).toBe("Agisce P2");
  await press(page, "Concludi");
  await expect.poll(() => acting(page)).toBe("Fine partita");
  expect(await layoutProblems(page)).toEqual([]);

  await press(page, "Modifica board");
  expect(await simulation(page).count()).toBe(0);
  expect(await selected(page)).toBe("P3");
  expect(await tabs(page).nth(2).getAttribute("aria-label")).toBe("P3: 39 punti vita, 1 permanenti");
  expect(await zone(page, "Battlefield").cards()).toEqual(["Krenko, Mob Boss"]);

  // Si può cambiare qualcosa e ripartire: la partita è quella nuova.
  await page.getByLabel("Turno di").selectOption("P4");
  await press(page, "Avvia simulazione");
  await expect.poll(() => acting(page)).toBe("Agisce P4");
  await press(page, "Esci dalla partita"); // con i comandi del simulatore
  expect(await selected(page)).toBe("P3");
  await page.context().close();
});

test("l'avvio si può annullare, e la partita non si apre dopo", async () => {
  const page = await openBuilder();
  const release = await holdLoading(page);
  await press(page, "Avvia simulazione");
  await press(page, "Annulla");
  expect(await page.getByRole("dialog").count()).toBe(0);
  await release();
  await page.waitForTimeout(200);
  expect(await simulation(page).count()).toBe(0);
  await press(page, "Punti vita: togli 5");
  expect(await tabs(page).first().getAttribute("aria-label")).toContain("35 punti vita");
  await page.context().close();
});

test("se il board va corretto dice quali carte, e dopo la correzione parte", async () => {
  let board = placeCard(newBoard(), KRENKO, 0, "command");
  for (const seat of [1, 3]) board = toggleCommander(placeCard(board, ISLAND, seat, "battlefield"), seat === 1 ? 2 : 3);
  const page = await openBuilder(PHONE, board);
  await press(page, "Avvia simulazione");
  const error = dialog(page, "Il board va corretto");
  expect(await error.getByRole("listitem").allInnerTexts()).toEqual([
    "Island (P2, Battlefield) non può fare da comandante: serve una creatura leggendaria.",
    "Island (P4, Battlefield) non può fare da comandante: serve una creatura leggendaria.",
  ]);
  expect(await layoutProblems(page)).toEqual([]);
  await press(page, "Chiudi");
  expect(await page.locator(".builder").isVisible()).toBe(true);

  for (const seat of [1, 3]) {
    await tabs(page).nth(seat).tap();
    await zone(page, "Battlefield").card(/^Island/).tap();
    await press(page, "Comandante");
    await press(page, "Chiudi");
  }
  await press(page, "Avvia simulazione");
  await expect.poll(() => acting(page)).toBe("Agisce P1");
  await page.context().close();
});

test("anche con molti errori il riquadro sta nello schermo più piccolo", async () => {
  let board = newBoard();
  for (let seat = 0; seat < 4; seat++) {
    for (let i = 0; i < 2; i++) board = toggleCommander(placeCard(board, { ...LONG_NAME, types: "Creature" }, seat, "battlefield"), board.nextCard);
  }
  const page = await openBuilder({ width: 750, height: 340 }, board);
  await press(page, "Avvia simulazione");
  expect(await dialog(page, "Il board va corretto").getByRole("listitem").count()).toBe(8);
  expect(await layoutProblems(page)).toEqual([]);
  await page.context().close();
});

test("se il motore si blocca lo dice, e si può riprovare", async () => {
  const page = await openBuilder();
  await page.evaluate(() => { window.control.failure = "unreachable executed"; });
  await press(page, "Avvia simulazione");
  expect(await dialog(page, "La simulazione non è partita").getByRole("alert").innerText()).toContain("unreachable executed");
  await press(page, "Chiudi");
  await page.evaluate(() => { delete window.control.failure; });
  await press(page, "Avvia simulazione");
  await expect.poll(() => acting(page)).toBe("Agisce P1");
  await page.context().close();
});
