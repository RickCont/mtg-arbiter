// Il criterio di accettazione della Milestone 1, nel browser: su un telefono in orizzontale tutto sta
// nello schermo con qualunque numero di giocatori, e ognuno si raggiunge con un solo tocco.
import type { Page } from "playwright-core";
import { afterAll, afterEach, beforeAll, describe, expect, test } from "vitest";
import { type BoardState, type Card, newBoard, type Player, setCommanderDamage, setPlayerCount } from "../../src/domain/board.ts";
import { openApp } from "../browser.ts";

let app: Awaited<ReturnType<typeof openApp>>;
beforeAll(async () => { app = await openApp(); });
afterAll(() => app?.close());

const pageErrors: string[] = [];
afterEach(() => expect(pageErrors).toEqual([]));

async function openBuilder(viewport = { width: 844, height: 390 }, board?: BoardState): Promise<Page> {
  const context = await app.browser.newContext({ viewport, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  page.on("pageerror", (error) => pageErrors.push(String(error)));
  await page.goto(app.url);
  if (board) {
    await page.evaluate((saved) => localStorage.setItem("mtg-arbiter:board", saved), JSON.stringify({ version: 1, board }));
    await page.reload();
  }
  await tabs(page).first().waitFor();
  return page;
}

const tabs = (page: Page) => page.getByRole("navigation", { name: "Giocatori" }).getByRole("button");
const selected = (page: Page) => page.locator('nav [aria-current="true"] strong').textContent();
const zoneCount = (page: Page, zone: string) => page.getByRole("region", { name: zone }).locator("h2 span").textContent();

/** Un board con i valori più larghi che possono capitare: è lì che un'interfaccia stretta si rompe. */
function crowdedBoard(count: number): BoardState {
  const cards = (n: number): Card[] => Array.from({ length: n }, () => ({ name: "Asmoranomardicadaistinaculdacar" }));
  let board = setPlayerCount(newBoard(), count);
  for (let from = 0; from < count; from++) {
    for (let to = 0; to < count; to++) if (from !== to) board = setCommanderDamage(board, { owner: from, index: 0 }, to, 20 + from);
  }
  const players = board.players.map((player, seat): Player => ({
    ...player,
    life: 110 + seat,
    commanders: player.commanders.map((commander) => ({ ...commander, casts: 6 })),
    zones: { battlefield: cards(20 + seat), hand: cards(7), graveyard: cards(12), exile: cards(3), command: cards(1) },
  }));
  return { ...board, players, phase: "declareAttackers", activePlayer: count - 1 };
}

/** Tutto ciò che è fuori posto nella pagina: tagliato, sovrapposto, coperto, fuori schermo o troppo piccolo. */
const layoutProblems = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const problems: string[] = [];
    const name = (e: Element) => `<${e.tagName.toLowerCase()} ${e.className || e.getAttribute("aria-label") || ""}> ${(e.textContent ?? "").slice(0, 30)}`;
    const { scrollWidth, scrollHeight } = document.documentElement;
    if (scrollWidth > innerWidth || scrollHeight > innerHeight) problems.push(`la pagina scorre: ${scrollWidth}x${scrollHeight}`);

    const visible = [...(document.querySelector("dialog[open]") ?? document.body).querySelectorAll<HTMLElement>("*")].filter((e) => e.checkVisibility());
    for (const e of visible) {
      if (e.clientWidth === 0) continue; // gli elementi in linea non hanno un riquadro proprio
      if (e.scrollWidth > e.clientWidth + 1) problems.push(`tagliato in larghezza: ${name(e)}`);
      if (e.scrollHeight > e.clientHeight + 2 && getComputedStyle(e).overflowY !== "auto") problems.push(`tagliato in altezza: ${name(e)}`);
    }

    const controls = visible.filter((e) => e.matches("button, select, input")).map((e) => ({ e, box: e.getBoundingClientRect() }));
    for (const { e, box } of controls) {
      if (box.width < 40 || box.height < 40) problems.push(`più piccolo di 40px: ${name(e)}`);
      if (box.left < 0 || box.top < 0 || box.right > innerWidth || box.bottom > innerHeight) problems.push(`fuori schermo: ${name(e)}`);
      if (!e.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2))) problems.push(`coperto: ${name(e)}`);
    }
    controls.forEach(({ e, box: a }, i) => {
      for (const { e: other, box: b } of controls.slice(i + 1)) {
        // I pulsanti affiancati di uno stesso numero condividono il bordo, largo 1px.
        const width = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const height = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (width > 1 && height > 1) problems.push(`sovrapposti: ${name(e)} e ${name(other)}`);
      }
    });
    return problems;
  });

describe.concurrent.each([
  { width: 844, height: 390 },
  { width: 915, height: 412 },
  { width: 750, height: 340 }, // un iPhone in Safari, tolti la tacca e la barra dell'indirizzo
])("schermo $width x $height", (viewport) => {
  test.each([2, 3, 4, 5, 6])("con %i giocatori tutto è visibile, e ognuno è a un tocco", async (count) => {
    for (const board of [setPlayerCount(newBoard(), count), crowdedBoard(count)]) {
      const page = await openBuilder(viewport, board);
      expect(await layoutProblems(page)).toEqual([]);
      expect(await tabs(page).count()).toBe(count);
      for (const seat of [...Array(count).keys()].reverse()) {
        await tabs(page).nth(seat).tap();
        expect(await selected(page)).toBe(`P${seat + 1}`);
        expect(await zoneCount(page, "Battlefield")).toBe(String(board.players[seat]!.zones.battlefield.length));
        expect(await layoutProblems(page)).toEqual([]);
      }
      await page.locator(".commander").tap();
      expect(await page.getByRole("dialog").getByRole("group").count()).toBe(count); // la tassa, più un avversario per riga
      expect(await layoutProblems(page)).toEqual([]);
      await page.context().close();
    }
  });
});

test("fase, turno, punti vita, tassa e danni si cambiano a tocchi e restano dopo un ricaricamento", async () => {
  const page = await openBuilder();
  const press = (name: string) => page.getByRole("button", { name, exact: true }).tap();
  await page.getByLabel("Fase").selectOption("End Step");
  await page.getByLabel("Turno di").selectOption("P3");
  await tabs(page).nth(1).tap();
  for (const step of ["togli 5", "togli 5", "togli 1", "aggiungi 1", "togli 1"]) await press(`Punti vita: ${step}`);
  await page.locator(".commander").tap();
  await press("Tassa del comandante: aggiungi 2");
  await press("Danni da P4: aggiungi 5");
  await press("Danni da P4: aggiungi 1");
  await press("Danni da P1: aggiungi 1");
  await press("Danni da P1: togli 5"); // non scende sotto zero
  await press("Chiudi");

  const check = async () => {
    expect(await tabs(page).nth(1).getAttribute("aria-label")).toBe("P2: 29 punti vita, 0 permanenti");
    expect(await tabs(page).nth(2).getAttribute("aria-label")).toBe("P3, ha il turno: 40 punti vita, 0 permanenti");
    expect(await page.locator(".commander .stat").allInnerTexts()).toEqual(["+2\ntassa", "0\nP1", "0\nP3", "6\nP4"]);
    expect(await page.getByLabel("Fase").inputValue()).toBe("end");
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
  await page.getByRole("button", { name: "Punti vita: togli 5" }).tap();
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

test("si va alla simulazione e si torna al Builder com'era", async () => {
  const page = await openBuilder();
  await tabs(page).nth(2).tap();
  await page.getByRole("button", { name: "Punti vita: togli 1" }).tap();
  await page.getByRole("button", { name: "Avvia simulazione" }).tap();
  expect(await page.locator(".builder").isVisible()).toBe(false);
  expect(await page.getByRole("region", { name: "Simulazione" }).textContent()).toContain("4 giocatori, turno di P1, Main 1.");
  expect(await layoutProblems(page)).toEqual([]);
  await page.getByRole("button", { name: "Torna al Builder" }).tap();
  expect(await selected(page)).toBe("P3");
  expect(await tabs(page).nth(2).getAttribute("aria-label")).toContain("39 punti vita");
  await page.context().close();
});
