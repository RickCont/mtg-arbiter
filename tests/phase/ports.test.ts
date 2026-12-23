// I contratti delle porte della simulazione. Valgono per l'adapter di phase.rs e per la partita finta che
// lo sostituisce nei test della UI: finché passano entrambi, quei test dicono il vero.
import type { Page } from "playwright-core";
import { describe, expect, test } from "vitest";
import { newBoard, placeCard, toggleCommander } from "../../src/domain/board.ts";
import { ISLAND, KRENKO } from "../cards.ts";
import { FAKE_SIMULATION, useBuilder } from "../ui/builderPage.ts";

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
});
