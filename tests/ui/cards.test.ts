// La Milestone 2 nel browser: cercare le carte, metterle nelle zone e cambiarne lo stato.
import type { Page } from "playwright-core";
import { expect, test } from "vitest";
import { newBoard, placeCard } from "../../src/domain/board.ts";
import { ISLAND, JACE, KRENKO, THRASIOS, TYMNA } from "../cards.ts";
import { PHONE, press, searchField, tabs, useBuilder, waiting, zone } from "./builderPage.ts";

const openBuilder = useBuilder();

const options = (page: Page) => page.getByRole("listbox", { name: "Carte trovate" }).getByRole("option");
const results = (page: Page) => options(page).locator("span:first-child").allTextContents();
const hint = (page: Page) => page.locator(".hint").textContent();
const player = (page: Page, seat: number) => tabs(page).nth(seat - 1).tap();

/** Scrive come si farebbe a mano, un tasto alla volta e senza toccare prima il campo. */
const type = (page: Page, text: string) => page.keyboard.type(text);

/** Le carte in attesa, con un asterisco su quella che andrà nella prossima zona toccata. */
const waitingCards = (page: Page) =>
  waiting(page).locator("button:first-child").evaluateAll((cards) => cards.map((card) => `${card.textContent}${card.ariaPressed === "true" ? "*" : ""}`));

test("la ricerca è immediata e non usa la rete", async () => {
  const page = await openBuilder();
  const requests: string[] = [];
  page.on("request", (request) => requests.push(request.url()));
  await type(page, "sol r");
  expect((await results(page))[0]).toBe("Sol Ring");
  await searchField(page).fill("krenko");
  const found = await results(page);
  expect(found.slice(0, 2)).toContain("Krenko, Mob Boss");
  expect(await options(page).filter({ hasText: "Krenko, Mob Boss" }).innerText()).toMatch(/2\s*R\s*R\s*Legendary Creature — Goblin Warrior/);

  await page.keyboard.press("ArrowDown");
  expect(await page.locator('[role="option"][aria-selected="true"] span').first().textContent()).toBe(found[1]);
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowUp"); // dalla prima si va all'ultima
  await page.keyboard.press("Enter");
  expect(await waitingCards(page)).toEqual([`${found.at(-1)}*`]);

  await type(page, "xqzwv");
  expect(await results(page)).toEqual([]);
  expect(await hint(page)).toBe("Nessuna carta con questo nome.");
  await page.keyboard.press("Escape");
  expect(await searchField(page).inputValue()).toBe("");
  expect(requests).toEqual([]);
  await page.context().close();
});

test("le carte scelte aspettano in fila, e ogni zona toccata prende la prima", async () => {
  const page = await openBuilder();
  for (const text of ["krenko mob", "sol ring", "counterspell", "island"]) {
    await type(page, text);
    await page.keyboard.press("Enter");
  }
  expect(await waitingCards(page)).toEqual(["Krenko, Mob Boss*", "Sol Ring", "Counterspell", "Island"]);
  expect(await hint(page)).toBe("Tocca la zona dove mettere Krenko, Mob Boss.");
  await zone(page, "Command Zone").tap();
  expect(await waitingCards(page)).toEqual(["Sol Ring*", "Counterspell", "Island"]);
  await waiting(page).getByRole("button", { name: "Counterspell", exact: true }).tap();
  await press(page, "Togli Sol Ring");
  expect(await waitingCards(page)).toEqual(["Counterspell*", "Island"]);
  await player(page, 3); // un altro giocatore: prima la sua scheda, poi la zona
  await zone(page, "Hand").tap();
  expect(await waitingCards(page)).toEqual(["Island*"]);
  await zone(page, "Battlefield").tap();
  expect(await waitingCards(page)).toEqual([]);

  expect(await zone(page, "Hand").cards()).toEqual(["Counterspell"]);
  expect(await zone(page, "Battlefield").cards()).toEqual(["Island"]);
  await player(page, 1);
  expect(await zone(page, "Command Zone").cards()).toEqual(["Krenko, Mob Boss, comandante"]);
  await page.context().close();
});

test("una carta trovata va subito nella zona toccata, e il cursore resta nella ricerca", async () => {
  const page = await openBuilder();
  await searchField(page).tap();
  await type(page, "island");
  await zone(page, "Battlefield").tap();
  await type(page, "island"); // senza tornare sul campo
  await player(page, 2);
  expect(await searchField(page).evaluate((field) => field === document.activeElement)).toBe(true);
  await zone(page, "Battlefield").tap();
  expect(await searchField(page).inputValue()).toBe("");
  expect(await tabs(page).locator(".counts span:last-child").allInnerTexts()).toEqual([" 1", " 1", " 0", " 0"]);

  // Anche da un menu: le lettere non devono cambiare fase per sbaglio.
  await page.getByLabel("Fase").focus();
  await type(page, "drannith");
  expect(await page.getByLabel("Fase").inputValue()).toBe("main1");
  expect((await results(page))[0]).toContain("Drannith");

  await searchField(page).fill("sol ring");
  await options(page).first().tap(); // toccarla equivale a Invio
  expect(await waitingCards(page)).toEqual(["Sol Ring*"]);
  await page.context().close();
});

test("se si tocca prima la zona, le carte scelte ci vanno direttamente", async () => {
  const page = await openBuilder();
  await zone(page, "Hand").tap();
  expect(await zone(page, "Hand").target.getAttribute("aria-pressed")).toBe("true");
  await type(page, "island\nisland\n");
  await player(page, 4);
  expect(await hint(page)).toContain("vanno in Hand di P4");
  await type(page, "counterspell\n");
  expect(await zone(page, "Hand").cards()).toEqual(["Counterspell"]);
  await player(page, 1);
  expect(await zone(page, "Hand").cards()).toEqual(["Island", "Island"]);
  expect(await waitingCards(page)).toEqual([]);

  await zone(page, "Hand").tap();
  await type(page, "island\n");
  expect(await waitingCards(page)).toEqual(["Island*"]);
  await page.context().close();
});

test("con una carta in attesa le carte sul board non rubano il tocco, e si può lasciarla per usarle", async () => {
  let board = newBoard();
  for (let i = 0; i < 24; i++) board = placeCard(board, ISLAND, 0, "battlefield");
  const page = await openBuilder(PHONE, board);
  await type(page, "sol ring\n");
  const { x, y, width, height } = (await zone(page, "Battlefield").card("Island").boundingBox())!;
  await page.touchscreen.tap(x + width / 2, y + height / 2);
  expect(await zone(page, "Battlefield").count()).toBe("25");

  await type(page, "counterspell\n");
  await waiting(page).getByRole("button", { name: "Counterspell", exact: true }).tap();
  expect(await waitingCards(page)).toEqual(["Counterspell"]);
  expect(await hint(page)).toBe("Tocca una carta in attesa, poi la sua zona.");
  await page.touchscreen.tap(x + width / 2, y + height / 2);
  expect(await page.getByRole("dialog", { name: "Island" }).isVisible()).toBe(true);
  await page.context().close();
});

test("il riquadro di una carta la TAPpa, le dà debolezza e segnalini, e tutto resta dopo un ricaricamento", async () => {
  const page = await openBuilder(PHONE, placeCard(placeCard(newBoard(), KRENKO, 0, "battlefield"), JACE, 0, "battlefield"));
  const field = zone(page, "Battlefield");
  expect(await field.cards()).toEqual(["Krenko, Mob Boss", "Jace Beleren, segnalini 3"]);

  await field.card(/^Krenko/).tap();
  await press(page, "TAPpata");
  await press(page, "Debolezza da evocazione");
  for (const step of ["aggiungi 5", "togli 1", "togli 1"]) await press(page, `Segnalini +1/+1: ${step}`);
  await press(page, "Chiudi");
  await field.card(/^Jace/).tap();
  await press(page, "Fedeltà: togli 5"); // senza fedeltà non resterebbe sul Battlefield
  expect(await page.getByRole("group", { name: "Fedeltà" }).locator("output").innerText()).toBe("1");
  for (let i = 0; i < 3; i++) await press(page, "Fedeltà: aggiungi 1");
  await press(page, "Chiudi");
  const cards = ["Krenko, Mob Boss, TAPpata, debolezza da evocazione, segnalini +3", "Jace Beleren, segnalini 4"];
  expect(await field.cards()).toEqual(cards);
  await page.reload();
  await field.card(/^Krenko/).waitFor();
  expect(await field.cards()).toEqual(cards);

  await field.card(/^Krenko/).tap();
  await press(page, "TAPpata");
  await press(page, "Debolezza da evocazione");
  await page.keyboard.press("Escape");
  expect((await field.cards())[0]).toBe("Krenko, Mob Boss, segnalini +3");
  await page.context().close();
});

test("dal riquadro una carta si sposta anche a un altro giocatore, si duplica e si toglie", async () => {
  const page = await openBuilder(PHONE, placeCard(newBoard(), JACE, 0, "battlefield"));
  await zone(page, "Battlefield").card(/^Jace/).tap();
  await press(page, "Duplica");
  await press(page, "Duplica");
  await press(page, "Rimuovi");
  expect(await zone(page, "Battlefield").count()).toBe("2");

  await zone(page, "Battlefield").card(/^Jace/).tap();
  await press(page, "Sposta");
  expect(await hint(page)).toBe("Tocca la zona dove spostare Jace Beleren, anche di un altro giocatore.");
  await player(page, 2);
  await zone(page, "Graveyard").tap();
  expect(await zone(page, "Graveyard").cards()).toEqual(["Jace Beleren, segnalini 3"]);

  await zone(page, "Graveyard").card(/^Jace/).tap();
  expect(await page.getByRole("dialog").getByRole("button").allTextContents()).toEqual(["✕", "Comandante", "Sposta", "Duplica", "Rimuovi"]); // TAP e segnalini solo sul Battlefield
  await press(page, "Sposta");
  await press(page, "Annulla");
  await zone(page, "Hand").tap(); // non la sposta più: sceglie la zona per le prossime carte
  expect(await zone(page, "Hand").target.getAttribute("aria-pressed")).toBe("true");
  expect(await zone(page, "Graveyard").count()).toBe("1");

  await zone(page, "Graveyard").card(/^Jace/).tap();
  await press(page, "Sposta");
  await type(page, "island"); // anche cercare un'altra carta annulla lo spostamento
  await zone(page, "Exile").tap();
  expect(await zone(page, "Exile").cards()).toEqual(["Island"]);
  expect(await zone(page, "Graveyard").count()).toBe("1");
  await page.context().close();
});

test("si segnano fino a due comandanti, in qualunque zona, ognuno con la sua tassa e i suoi danni", async () => {
  let board = placeCard(placeCard(newBoard(), TYMNA, 0, "command"), THRASIOS, 0, "graveyard");
  board = placeCard(board, KRENKO, 0, "battlefield");
  const page = await openBuilder(PHONE, board);
  await zone(page, "Graveyard").card(/^Thrasios/).tap();
  await press(page, "Comandante");
  await press(page, "Chiudi");
  expect(await zone(page, "Graveyard").cards()).toEqual(["Thrasios, Triton Hero, comandante"]);

  await zone(page, "Battlefield").card(/^Krenko/).tap();
  expect(await page.getByRole("button", { name: "Comandante: ce ne sono già due" }).isDisabled()).toBe(true);
  await press(page, "Chiudi");

  await page.locator(".commander").tap();
  await press(page, "Tassa di Thrasios, Triton Hero: aggiungi 2");
  await press(page, "Chiudi");
  await player(page, 2);
  await page.locator(".commander").tap();
  await press(page, "Danni da P1, Tymna the Weaver: aggiungi 5");
  await press(page, "Danni da P1, Thrasios, Triton Hero: aggiungi 1");
  await press(page, "Chiudi");
  expect(await page.locator(".commander .stat").allInnerTexts()).toEqual(["+0\ntassa", "5\nP1", "0\nP3", "0\nP4"]); // conta il più alto dei due
  await player(page, 1);
  expect(await page.locator(".commander .stat").first().innerText()).toBe("+0 +2\ntassa");
  await page.context().close();
});

test("senza l'elenco delle carte lo dice, e il resto del Builder si usa", async () => {
  const page = await openBuilder(PHONE, undefined, (page) => page.route("**/cards.json", (route) => route.fulfill({ status: 404 })));
  expect(await searchField(page).isDisabled()).toBe(true);
  expect(await hint(page)).toBe("Elenco delle carte non disponibile: serve npm run setup:phase.");
  await press(page, "Punti vita: togli 5");
  expect(await tabs(page).first().getAttribute("aria-label")).toContain("35 punti vita");
  await page.context().close();
});

test("criterio di accettazione: 4 giocatori e 12 carte con poche decine di tasti e tocchi", async () => {
  const page = await openBuilder();
  let keys = 0;
  let taps = 0;
  const write = async (text: string) => { keys += text.length; await type(page, text); };
  const tap = async (target: { tap(): Promise<void> }) => { taps++; await target.tap(); };
  const seat = (n: number) => tap(tabs(page).nth(n - 1));

  // I comandanti, un giocatore dopo l'altro.
  await tap(zone(page, "Command Zone"));
  await write("krenko\n");
  await seat(2); await write("atra\n");
  await seat(3); await write("talr\n");
  await seat(4); await write("rhys t\n"); // "rhys" da solo trova Rhystic Study, molto più giocata
  // Il resto. Le carte sul Battlefield con Invio, quelle in mano toccando la zona.
  await tap(zone(page, "Battlefield")); await write("llan\n");
  await seat(3); await write("isl\nisl\ncoun"); await tap(zone(page, "Hand"));
  await seat(2); await write("griz\n");
  await seat(1); await write("moun\nsol\nbolt"); await tap(zone(page, "Hand"));

  const board = [];
  for (const n of [1, 2, 3, 4]) {
    await player(page, n);
    board.push([await zone(page, "Command Zone").cards(), await zone(page, "Battlefield").cards(), await zone(page, "Hand").cards()]);
  }
  expect(board).toEqual([
    [["Krenko, Mob Boss, comandante"], ["Mountain", "Sol Ring"], ["Lightning Bolt"]],
    [["Atraxa, Praetors' Voice, comandante"], ["Grizzly Bears"], []],
    [["Talrand, Sky Summoner, comandante"], ["Island", "Island"], ["Counterspell"]],
    [["Rhys the Redeemed, comandante"], ["Llanowar Elves"], []],
  ]);
  expect({ keys, taps }).toEqual({ keys: 59, taps: 10 });
  await page.context().close();
});
