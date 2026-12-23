// I contratti delle porte della simulazione e del lettore delle foto. Valgono per gli adapter veri (phase.rs,
// PaddleOCR) e per quelli finti che li sostituiscono nei test della UI: finché passano entrambi, quei test dicono il vero.
import type { Page } from "playwright-core";
import { describe, expect, test } from "vitest";
import { newBoard, placeCard, toggleCommander } from "../../src/domain/board.ts";
import type { ReadingProgress } from "../../src/ports/PhotoReader.ts";
import { ISLAND, KRENKO } from "../cards.ts";
import { FAKE_SIMULATION, useBuilder } from "../ui/builderPage.ts";
import { tablePhoto } from "./table.ts";

const openBuilder = useBuilder(FAKE_SIMULATION);
const board = { ...placeCard(newBoard(), KRENKO, 0, "command"), activePlayer: 2 };

/** Come si esce dalla partita con i comandi di ogni simulatore. */
const LEAVE = {
  finti: (page: Page) => page.getByRole("button", { name: "Esci dalla partita" }).tap(),
  phase: async (page: Page) => {
    const phase = page.frameLocator("#partita iframe");
    await phase.getByRole("button", { name: /menu/i }).first().tap();
    await phase.getByRole("button", { name: "Main Menu" }).tap();
  },
};

describe.each(["finti", "phase"] as const)("adapter %s", (name) => {
  test("ScenarioLoader prepara ogni volta una partita nuova", async () => {
    const page = await openBuilder();
    const [first, second] = await page.evaluate(async ({ name, board }) => {
      const { loader } = window.ports[name];
      return [await loader.load(board), await loader.load(board)];
    }, { name, board });
    expect([first!.players, second!.players]).toEqual([4, 4]);
    expect(second!.id).not.toBe(first!.id);
    await page.context().close();
  });

  test("ScenarioLoader rifiuta un board da correggere, dicendo quale carta", async () => {
    const page = await openBuilder();
    const wrong = toggleCommander(placeCard(board, ISLAND, 1, "battlefield"), 2);
    const error = await page.evaluate(
      ({ name, board }) => window.ports[name].loader.load(board).then(() => null, ({ name, problems }) => ({ name, problems })),
      { name, board: wrong },
    );
    expect(error).toEqual({ name: "ScenarioError", problems: [{ card: 2, message: expect.stringContaining("comandante") }] });
    await page.context().close();
  });

  test("ScenarioLoader si interrompe subito, prima o durante", async () => {
    const page = await openBuilder();
    const outcomes = await page.evaluate(async ({ name, board }) => {
      const interrupted = (before: boolean) => {
        const controller = new AbortController();
        if (before) controller.abort();
        const loading = window.ports[name].loader.load(board, controller.signal);
        const late = new Promise((resolve) => setTimeout(resolve, 1000, "ancora in corso"));
        controller.abort();
        return Promise.race([loading.then(() => "partita pronta", (error) => error.name), late]);
      };
      return [await interrupted(true), await interrupted(false)];
    }, { name, board });
    expect(outcomes).toEqual(["AbortError", "AbortError"]);
    await page.context().close();
  });

  test("SimulatorView dice chi agisce e quando si esce, e una volta chiusa sparisce e tace", async () => {
    const page = await openBuilder();
    page.setDefaultTimeout(30_000);
    /** Apre la partita in un riquadro a tutto schermo e restituisce ciò che la vista ha detto finora. */
    const open = (closeAtOnce: boolean) => page.evaluate(async ({ name, board, closeAtOnce }) => {
      const { loader, simulator } = window.ports[name];
      const container = Object.assign(document.createElement("div"), { id: "partita" });
      container.style.cssText = "position: fixed; inset: 0; background: white";
      document.body.append(container);
      const events: unknown[] = [];
      const close = simulator.open(container, await loader.load(board), { onActing: (seat) => events.push(seat), onExit: () => events.push("uscita") });
      Object.assign(window, { events, closeGame: () => { close(); const left = container.childElementCount; container.remove(); return left; } });
      return closeAtOnce ? (window as unknown as Opened).closeGame() : undefined;
    }, { name, board, closeAtOnce });
    interface Opened { events: unknown[]; closeGame(): number }
    const events = () => page.evaluate(() => (window as unknown as Opened).events);

    expect(await open(true)).toBe(0);
    await page.waitForTimeout(500);
    expect(await events()).toEqual([]);

    await open(false);
    await expect.poll(events, { timeout: 60_000 }).toEqual([2]);
    await LEAVE[name](page);
    await expect.poll(events).toEqual([2, "uscita"]);
    expect(await page.evaluate(() => (window as unknown as Opened).closeGame())).toBe(0);
    await page.context().close();
  });

  /** Una foto con una carta, nel browser. Il lettore finto vi legge la riga del nome, dov'è scritta. */
  async function photo(page: Page) {
    const photo = await tablePhoto(page, [{ name: "Sol Ring", type: "Artifact", rules: ["{T}: Add {C}{C}."], x: 2016, y: 1512, angle: 0 }]);
    await page.evaluate((photo) => {
      window.control.lines = [{ text: "Sol Ring", confidence: 0.98, box: { x: 1868, y: 1290, width: 118, height: 32 } }];
      const bytes = Uint8Array.from(atob(photo), (char) => char.charCodeAt(0));
      Object.assign(window, { photo: new Blob([bytes], { type: "image/jpeg" }) });
    }, photo.toString("base64"));
  }
  interface WithPhoto { photo: Blob }

  test("PhotoReader dà le righe lette e dove stanno nella foto, e dice a che punto è", async () => {
    const page = await openBuilder();
    page.setDefaultTimeout(60_000);
    await photo(page);
    const { lines, progress } = await page.evaluate(async (name) => {
      const progress: ReadingProgress[] = [];
      const lines = await window.ports[name].reader.read((window as unknown as WithPhoto).photo, { onProgress: (now) => progress.push(now) });
      return { lines, progress };
    }, name);
    const title = lines.find(({ text }) => text === "Sol Ring");
    expect(title?.confidence).toBeGreaterThan(0.9);
    expect(title?.confidence).toBeLessThanOrEqual(1);
    // Il nome è scritto in alto a sinistra nella carta, che sta al centro della foto: intorno al punto (1925, 1306).
    const { x, y, width, height } = title!.box;
    expect(x < 1925 && 1925 < x + width && y < 1306 && 1306 < y + height).toBe(true);
    expect([width < 200, height < 60]).toEqual([true, true]);
    expect(progress.length).toBeGreaterThan(0);
    expect(progress.every(({ fraction }) => fraction >= 0 && fraction <= 1)).toBe(true);
    const reading = progress.filter(({ stage }) => stage === "reading").map(({ fraction }) => fraction);
    expect(reading).toEqual(reading.toSorted((a, b) => a - b));
    await page.context().close();
  });

  test("PhotoReader si interrompe subito, prima o durante", async () => {
    const page = await openBuilder();
    page.setDefaultTimeout(60_000);
    await photo(page);
    const outcomes = await page.evaluate(async (name) => {
      const interrupted = (before: boolean) => {
        const controller = new AbortController();
        if (before) controller.abort();
        const reading = window.ports[name].reader.read((window as unknown as WithPhoto).photo, { signal: controller.signal });
        const late = new Promise((resolve) => setTimeout(resolve, 1000, "ancora in corso"));
        controller.abort();
        return Promise.race([reading.then(() => "foto letta", (error) => error.name), late]);
      };
      return [await interrupted(true), await interrupted(false)];
    }, name);
    expect(outcomes).toEqual(["AbortError", "AbortError"]);
    await page.context().close();
  });
});
