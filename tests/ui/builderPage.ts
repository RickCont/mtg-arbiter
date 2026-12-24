// Quello che serve ai test del Builder: aprirlo, trovarne i comandi, controllarne l'impaginazione.
import type { Page } from "playwright-core";
import { afterAll, afterEach, beforeAll, expect } from "vitest";
import { localBoardRepository } from "../../src/adapters/storage/localBoardRepository.ts";
import type { BoardState } from "../../src/domain/board.ts";
import { openApp } from "../browser.ts";

export const PHONE = { width: 844, height: 390 };

/** L'app con una partita finta al posto del motore. */
export const FAKE_SIMULATION = "tests/ui/ports.html";

/** Avvia l'app per i test di un file. Dà la funzione che apre il Builder in una pagina nuova, su un board già salvato se serve. */
export function useBuilder(path = "") {
  let app: Awaited<ReturnType<typeof openApp>>;
  const pageErrors: string[] = [];
  beforeAll(async () => { app = await openApp(); });
  afterEach(() => expect(pageErrors).toEqual([]));
  afterAll(() => app?.close());

  return async function openBuilder(viewport = PHONE, board?: BoardState, prepare?: (page: Page) => Promise<unknown>): Promise<Page> {
    // La UI di phase.rs parla la lingua del browser: i test ne cercano i pulsanti in inglese, su qualunque computer.
    const context = await app.browser.newContext({ viewport, hasTouch: true, isMobile: true, locale: "en-US" });
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    page.on("pageerror", (error) => pageErrors.push(String(error)));
    if (board) {
      const save = (key: string, value: string) => page.addInitScript(([k, v]) => { localStorage[k!] ??= v; }, [key, value]);
      localBoardRepository({ getItem: () => null, setItem: save }).save(board);
    }
    await prepare?.(page);
    await page.goto(app.url + path);
    await page.locator("aside input[type=search]:enabled").or(page.getByText("Elenco delle carte non disponibile")).waitFor();
    return page;
  };
}

export const tabs = (page: Page) => page.getByRole("navigation", { name: "Giocatori" }).getByRole("button");
export const selected = (page: Page) => page.locator('nav [aria-current="true"] strong').textContent();
export const press = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).tap();
export const searchField = (page: Page) => page.getByRole("combobox", { name: "Cerca una carta" });
export const waiting = (page: Page) => page.getByRole("list", { name: "Carte in attesa" });

/** Una zona del giocatore selezionato. */
export function zone(page: Page, name: string) {
  const region = page.getByRole("region", { name });
  return {
    count: () => region.locator("h2 span").textContent(),
    cards: () => region.locator(".card").evaluateAll((cards) => cards.map((card) => card.getAttribute("aria-label"))),
    card: (label: string | RegExp) => region.getByRole("button", { name: label }).first(),
    /** Tocca la zona nel suo titolo, dove non ci sono mai carte. */
    tap: () => region.locator(".target").tap({ position: { x: 30, y: 10 } }),
    target: region.locator(".target"),
  };
}

/** Tutto ciò che è fuori posto nella pagina: tagliato, sovrapposto, coperto, fuori schermo o troppo piccolo. */
export const layoutProblems = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const problems: string[] = [];
    const name = (e: Element) => `<${e.tagName.toLowerCase()} ${e.className || e.getAttribute("aria-label") || ""}> ${(e.textContent ?? "").slice(0, 30)}`;
    const { scrollWidth, scrollHeight } = document.documentElement;
    if (scrollWidth > innerWidth || scrollHeight > innerHeight) problems.push(`la pagina scorre: ${scrollWidth}x${scrollHeight}`);

    const scrolls = (e: Element) => getComputedStyle(e).overflowY === "auto";
    const visible = [...(document.querySelector("dialog[open]") ?? document.body).querySelectorAll<HTMLElement>("*")].filter((e) => e.checkVisibility());
    for (const e of visible) {
      if (e.clientWidth === 0 || e.matches("input")) continue; // gli elementi in linea non hanno un riquadro proprio, e il testo di un campo scorre
      if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).textOverflow !== "ellipsis") problems.push(`tagliato in larghezza: ${name(e)}`);
      if (e.scrollHeight > e.clientHeight + 2 && !scrolls(e)) problems.push(`tagliato in altezza: ${name(e)}`);
      if (scrolls(e) && e.scrollHeight > e.clientHeight + 2 && e.clientHeight < 40) problems.push(`lista troppo bassa per scorrere: ${name(e)}`);
    }

    /** Sta in una lista che scorre, ed è fuori dalla parte visibile: si raggiunge scorrendo. */
    const scrolledOut = (e: Element, box: DOMRect) => {
      let list = e.parentElement;
      while (list && !scrolls(list)) list = list.parentElement;
      const area = list?.getBoundingClientRect();
      return area !== undefined && (box.top < area.top - 1 || box.bottom > area.bottom + 1);
    };
    const all = visible.filter((e) => e.matches("button, select, input, [role=option]")).map((e) => ({ e, box: e.getBoundingClientRect() }));
    for (const { e, box } of all) if (box.width < 40 || box.height < 40) problems.push(`più piccolo di 40px: ${name(e)}`);
    const controls = all.filter(({ e, box }) => !scrolledOut(e, box));
    const awaiting = document.querySelector("[data-awaiting=true]") !== null;
    for (const { e, box } of controls) {
      if (box.left < 0 || box.top < 0 || box.right > innerWidth || box.bottom > innerHeight) problems.push(`fuori schermo: ${name(e)}`);
      // Il pulsante di una zona sta sotto le sue carte e si tocca dal titolo. Se c'è una carta da mettere, si tocca ovunque.
      const target = e.matches(".target");
      const inZone = e.matches(".card");
      const hit = target ? document.elementFromPoint(box.x + 30, box.y + 10) : document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
      const expected = inZone && awaiting ? e.closest("section")!.querySelector(".target")! : e;
      if (!expected.contains(hit)) problems.push(`coperto: ${name(e)}`);
    }
    controls.forEach(({ e, box: a }, i) => {
      for (const { e: other, box: b } of controls.slice(i + 1)) {
        if (e.matches(".target") && e.parentElement!.contains(other)) continue;
        // I pulsanti affiancati di uno stesso numero condividono il bordo, largo 1px.
        const width = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const height = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (width > 1 && height > 1) problems.push(`sovrapposti: ${name(e)} e ${name(other)}`);
      }
    });
    return problems;
  });
