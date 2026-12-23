// Lo scenario di accettazione della Milestone 3, giocato con tocchi veri nella UI di phase.rs dentro
// un iframe a 844x390. Dalla Milestone 3 lo avvieranno il Builder e SimulatorView, al posto di
// `scenario` e `openSimulator`.
import type { Locator, Page } from "playwright-core";
import { afterAll, beforeAll, expect, test } from "vitest";
import version from "../../src/adapters/phase/version.json";
import { openApp } from "../browser.ts";
import { create, debug, type Json, startGame, wasm } from "./engine.ts";

let app: Awaited<ReturnType<typeof openApp>>;
beforeAll(async () => { app = await openApp(); });
afterAll(() => app?.close());

/** P1 ha un istantaneo, P3 un counter, con il mana necessario; due creature in campo. */
function scenario(players: number) {
  startGame(players);
  const ids = {
    bolt: create("Lightning Bolt", 0, "Hand"),
    counter: create("Counterspell", 2, "Hand"),
    giant: create("Hill Giant", 0, "Battlefield"),
    bears: create("Grizzly Bears", 1, "Battlefield"),
  };
  create("Mountain", 0, "Battlefield");
  create("Island", 2, "Battlefield");
  create("Island", 2, "Battlefield");
  for (const id of [ids.giant, ids.bears]) debug("SetSummoningSickness", { object_id: id, sick: false });
  return { ...ids, json: wasm.export_game_state_json() as string };
}

/** Consegna lo stato alla UI di phase.rs come partita salvata, e la apre in un iframe. */
async function openSimulator(page: Page, players: number, json: string): Promise<void> {
  await page.evaluate(
    async ({ players, json }) => {
      const request = indexedDB.open("phase-game-state");
      request.onupgradeneeded = () => request.result.createObjectStore("phase-game-state");
      await new Promise((resolve) => (request.onsuccess = resolve));
      const transaction = request.result.transaction("phase-game-state", "readwrite");
      transaction.objectStore("phase-game-state").put(JSON.parse(json), "phase-game:prova");
      await new Promise((resolve) => (transaction.oncomplete = resolve));
      request.result.close();
      const preferences = {
        priorityPassingMode: "FullControl",
        dismissedFlowHelpNudge: true,
        dismissedSandboxToolsNudge: true,
        dismissedReportCardNudge: true,
      };
      localStorage.setItem("phase-preferences", JSON.stringify({ state: preferences, version: 43 }));
      const frame = document.createElement("iframe");
      frame.id = "simulator";
      frame.style.cssText = "position:fixed;inset:0;width:100%;height:100%;border:0";
      const game = `/game/prova?mode=local&players=${players}`;
      frame.src = `/phase/index.html?open=${encodeURIComponent(game)}`;
      document.body.append(frame);
    },
    { players, json },
  );
}

/** Lo stato salvato dalla UI dopo l'ultima azione. */
const savedState = (page: Page): Promise<Json> =>
  page.evaluate(async () => {
    const request = indexedDB.open("phase-game-state");
    await new Promise((resolve) => (request.onsuccess = resolve));
    const read = request.result.transaction("phase-game-state").objectStore("phase-game-state").get("phase-game:prova");
    await new Promise((resolve) => (read.onsuccess = resolve));
    request.result.close();
    return read.result.state?.state ?? read.result.state ?? read.result;
  });

/** Tocca un punto dell'elemento che non sia coperto da altri: le carte in mano si sovrappongono. */
async function tap(page: Page, target: Locator): Promise<void> {
  const visiblePoint = () =>
    target.first().evaluate((element) => {
      const box = element.getBoundingClientRect();
      const bottom = Math.min(box.bottom, window.innerHeight);
      for (let y = Math.max(box.top, 0) + 4; y < bottom - 2; y += 3) {
        for (const fraction of [0.5, 0.3, 0.7, 0.15, 0.85]) {
          const x = box.left + box.width * fraction;
          if (element.contains(element.ownerDocument.elementFromPoint(x, y))) return { x, y };
        }
      }
      return null;
    }, undefined, { timeout: 5000 });
  await expect.poll(visiblePoint, { timeout: 10_000, message: `Elemento non raggiungibile: ${target}` }).not.toBeNull();
  await page.waitForTimeout(350); // fine delle animazioni
  const point = (await visiblePoint())!;
  await page.touchscreen.tap(point.x, point.y);
}

test.each([4, 5])("Milestone 3 con %i giocatori: istantaneo, counter, tutti passano, lo stack si risolve", async (players) => {
  const { json, bolt, counter, bears } = scenario(players);
  const context = await app.browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, locale: "en-US" });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(String(error)));

  await page.goto(app.url);
  expect(await page.locator("main").textContent()).toContain(version.commit.slice(0, 7));
  await openSimulator(page, players, json);

  const phase = page.frameLocator("#simulator");
  const acting = (seat: number, timeout = 10_000) =>
    expect.poll(() => phase.locator("[data-player-hud-anchor] [data-player-hud]").first().getAttribute("data-player-hud", { timeout }), { timeout }).toBe(String(seat));
  const pending = async () => {
    const { waiting_for, stack } = await savedState(page);
    return { ...waiting_for, stack: stack.length };
  };
  const pass = async () => {
    const before = await pending();
    // Lo stato salvato precede di poco la UI, che fino ad allora ignora il tocco senza cambiare nulla: si ritocca.
    for (let attempt = 0; ; attempt++) {
      await tap(page, phase.locator("[data-action-button-panel]").getByRole("button", { name: /^(Pass Priority|Resolve|Pass)$/ }));
      try {
        await expect.poll(pending, { timeout: attempt < 2 ? 3_000 : 10_000 }).not.toEqual(before);
        return;
      } catch (error) {
        if (attempt >= 2) throw error;
      }
    }
  };
  const cast = async (card: number, target: number) => {
    await tap(page, phase.locator("[data-hand-card]"));
    await tap(page, phase.locator(`[data-hand-drawer-state="open"] [data-drawer-card="${card}"]`));
    const stack = (await pending()).stack;
    await expect.poll(async () => { const p = await pending(); return p.stack > stack || /Target/.test(p.type); }, { timeout: 10_000 }).toBe(true);
    // Il motore sceglie da solo quando il bersaglio possibile è uno.
    if (/Target/.test((await pending()).type)) await tap(page, phase.locator(`[data-object-id="${target}"], [data-stack-entry="${target}"]`));
    await expect.poll(async () => (await pending()).type, { timeout: 10_000 }).toBe("Priority");
  };

  await acting(0, 60_000);
  await phase.locator('img[src*="cards.scryfall.io"]').first().waitFor({ state: "attached" });

  await cast(bolt, bears);
  await pass();
  await acting(1);
  await pass();
  await acting(2);
  await cast(counter, bolt);
  expect((await pending()).stack).toBe(2);

  const seats = [];
  while ((await pending()).stack > 0 && seats.length < 2 * players) {
    seats.push((await pending()).data.player);
    await pass();
  }
  // Un solo giro, a partire da chi ha lanciato il counter: risolvendosi porta via anche l'istantaneo.
  expect(seats).toEqual(Array.from({ length: players }, (_, i) => (i + 2) % players));
  const { objects } = await savedState(page);
  expect([bolt, counter, bears].map((id) => objects[id].zone)).toEqual(["Graveyard", "Graveyard", "Battlefield"]);
  expect(errors).toEqual([]);
  await context.close();
});
