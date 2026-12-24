// Il criterio di accettazione della Milestone 3, con tocchi veri su uno schermo da 844x390: il board si
// compone nel Builder, si gioca nella UI di phase.rs e si ritrova intatto. È lo smoke test di npm run update:phase.
import type { Locator, Page } from "playwright-core";
import { expect, test } from "vitest";
import version from "../../src/adapters/phase/version.json";
import { PHONE, press, searchField, tabs, useBuilder, zone } from "../ui/builderPage.ts";
import type { Json } from "./engine.ts";

const openBuilder = useBuilder();

const COMMANDERS = ["Krenko, Mob Boss", "Atraxa, Praetors' Voice", "Talrand, Sky Summoner", "Rhys the Redeemed", "Yuna, Grand Summoner"];
const [P1, P2, P3] = [0, 1, 2];

/** Sceglie un giocatore e una sua zona, e ci mette le carte cercandole per nome. */
async function add(page: Page, seat: number, zoneName: string, ...names: string[]): Promise<void> {
  await tabs(page).nth(seat).tap();
  const { target, tap } = zone(page, zoneName);
  if ((await target.getAttribute("aria-pressed")) !== "true") await tap(); // la zona scelta resta tale cambiando giocatore
  for (const name of names) {
    await searchField(page).fill(name);
    await page.keyboard.press("Enter");
  }
}

/** Tutte le carte sul board, come le mostra il Builder. */
async function cardsOnBoard(page: Page) {
  const board = [];
  for (const tab of await tabs(page).all()) {
    await tab.tap();
    const zones = [];
    for (const name of ["Command Zone", "Battlefield", "Hand"]) zones.push(await zone(page, name).cards());
    board.push(zones);
  }
  return board;
}

/** La partita salvata dalla UI di phase.rs dopo l'ultima azione. */
const savedState = (page: Page): Promise<Json> =>
  page.evaluate(async () => {
    const request = indexedDB.open("phase-game-state");
    await new Promise((resolve) => (request.onsuccess = resolve));
    const read = request.result.transaction("phase-game-state").objectStore("phase-game-state").getAll();
    await new Promise((resolve) => (read.onsuccess = resolve));
    request.result.close();
    const [saved, ...others] = read.result;
    if (others.length > 0) throw new Error("Sono rimaste partite precedenti");
    return saved.state?.state ?? saved.state ?? saved;
  });

/**
 * Tocca, nella partita, un punto dell'elemento che non sia coperto da altri: le carte in mano si sovrappongono.
 * Se non succede niente tocca di nuovo, come farebbe una persona: phase.rs ignora di proposito i tocchi
 * dati a un pulsante mentre la sua scritta sta cambiando.
 */
async function tap(page: Page, target: Locator, happened: () => Promise<boolean>): Promise<void> {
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
  const frame = (await page.locator("iframe").boundingBox())!;
  for (let attempts = 0; attempts < 4; attempts++) {
    await expect.poll(visiblePoint, { timeout: 10_000, message: `Elemento non raggiungibile: ${target}` }).not.toBeNull();
    await page.waitForTimeout(350); // fine delle animazioni
    const point = await visiblePoint();
    if (!point) continue;
    await page.touchscreen.tap(frame.x + point.x, frame.y + point.y);
    if (await expect.poll(happened, { timeout: 4000 }).toBe(true).then(() => true, () => false)) return;
  }
  throw new Error(`Toccarlo non ha effetto: ${target}`);
}

test.each([4, 5])("Milestone 3 con %i giocatori: istantaneo, counter, tutti passano, lo stack si risolve", async (players) => {
  const page = await openBuilder(PHONE);
  const date = new Date(version.date).toLocaleDateString("it-IT", { timeZone: "UTC" });
  expect(await page.locator("aside footer").textContent()).toBe(`Simulatore aggiornato al ${date}`);
  const downloaded: string[] = []; // anche dai worker
  page.on("request", (request) => downloaded.push(new URL(request.url()).pathname));

  await page.getByRole("combobox", { name: "Giocatori" }).selectOption(String(players));
  for (const [seat, name] of COMMANDERS.slice(0, players).entries()) await add(page, seat, "Command Zone", name);
  await add(page, P1, "Battlefield", "Hill Giant", "Mountain");
  await add(page, P1, "Hand", "Lightning Bolt");
  await add(page, P2, "Battlefield", "Grizzly Bears");
  await add(page, P3, "Battlefield", "Island", "Island");
  await add(page, P3, "Hand", "Counterspell");
  const board = await cardsOnBoard(page);
  expect(board).toEqual([
    [[`${COMMANDERS[P1]}, comandante`], ["Hill Giant", "Mountain"], ["Lightning Bolt"]],
    [[`${COMMANDERS[P2]}, comandante`], ["Grizzly Bears"], []],
    [[`${COMMANDERS[P3]}, comandante`], ["Island", "Island"], ["Counterspell"]],
    ...COMMANDERS.slice(3, players).map((name) => [[`${name}, comandante`], [], []]),
  ]);
  await press(page, "Avvia simulazione");

  const phase = page.frameLocator("iframe");
  const rail = page.getByRole("region", { name: "Simulazione" }).getByRole("status");
  /** Tocca a questo posto: lo dicono sia la nostra app sia la UI di phase.rs, che ne mostra la vista. */
  const acting = async (seat: number, timeout = 10_000) => {
    await expect.poll(() => rail.innerText({ timeout }), { timeout }).toMatch(new RegExp(`^Agisce\\s+P${seat + 1}$`));
    const hud = phase.locator("[data-player-hud-anchor] [data-player-hud]").first();
    await expect.poll(() => hud.getAttribute("data-player-hud", { timeout }), { timeout }).toBe(String(seat));
    expect(await hud.innerText()).toContain(`P${seat + 1}`);
  };
  const pending = async () => {
    const { waiting_for, stack } = await savedState(page);
    return { ...waiting_for, stack: stack.length };
  };
  const pass = async () => {
    const before = JSON.stringify(await pending());
    const button = phase.locator("[data-action-button-panel]").getByRole("button", { name: /^(Pass Priority|Resolve|Pass)$/ });
    await tap(page, button, async () => JSON.stringify(await pending()) !== before);
  };
  const cast = async (card: number, target: number) => {
    const { stack } = await pending();
    const drawer = phase.locator('[data-hand-drawer-state="open"]');
    await tap(page, phase.locator("[data-hand-card]"), () => drawer.isVisible());
    await tap(page, drawer.locator(`[data-drawer-card="${card}"]`), async () => { const now = await pending(); return now.stack > stack || /Target/.test(now.type); });
    const chosen = async () => (await pending()).type === "Priority";
    // Il motore sceglie da solo quando il bersaglio possibile è uno.
    if (!(await chosen())) await tap(page, phase.locator(`[data-object-id="${target}"], [data-stack-entry="${target}"]`), chosen);
  };

  await acting(P1, 60_000);
  await phase.locator('img[src*="cards.scryfall.io"]').first().waitFor({ state: "attached" });
  // Regole e immagini arrivano solo per le carte della partita: i file completi sono più di 140 MB.
  expect(downloaded.filter((file) => /^\/phase\/(card|scryfall)-data\.json$/.test(file))).toEqual([]);
  expect(downloaded.filter((file) => file.startsWith("/card-shards/")).length).toBeGreaterThan(players);
  // Per la batteria: niente animazioni senza fine, né lo sfondo 3D; musica spenta ed effetti al minimo (simulator/motion.ts).
  expect(await phase.locator("body").evaluate(() => ({
    reduced: matchMedia("(prefers-reduced-motion: reduce)").matches,
    endless: document.getAnimations().filter((a) => a.playState === "running" && a.effect?.getTiming().iterations === Infinity).length,
    // Lo sfondo 3D rende visibile la sua tela solo quando disegna (ArenaBackground.tsx).
    scenes: [...document.querySelectorAll("canvas")].filter((canvas) => canvas.style.visibility === "visible").length,
    preferences: (({ musicMuted, vfxQuality }) => ({ musicMuted, vfxQuality }))(JSON.parse(localStorage["phase-preferences"]).state),
  }))).toEqual({ reduced: true, endless: 0, scenes: 0, preferences: { musicMuted: true, vfxQuality: "minimal" } });
  const { objects } = await savedState(page);
  const named = (name: string): number => Object.values<Json>(objects).find((object) => object.name === name).id;
  const [bolt, counter, bears] = [named("Lightning Bolt"), named("Counterspell"), named("Grizzly Bears")];

  await cast(bolt, bears);
  await pass();
  await acting(P2);
  await pass();
  await acting(P3);
  await cast(counter, bolt);
  expect((await pending()).stack).toBe(2);

  const seats = [];
  while ((await pending()).stack > 0 && seats.length < 2 * players) {
    const seat = (await pending()).data.player;
    await acting(seat);
    seats.push(seat);
    await pass();
  }
  // Un solo giro, a partire da chi ha lanciato il counter: risolvendosi porta via anche l'istantaneo.
  expect(seats).toEqual(Array.from({ length: players }, (_, i) => (i + 2) % players));
  const after = (await savedState(page)).objects;
  expect([bolt, counter, bears].map((id) => after[id].zone)).toEqual(["Graveyard", "Graveyard", "Battlefield"]);

  await press(page, "Modifica board");
  expect(await cardsOnBoard(page)).toEqual(board);

  // Una variante dello stesso scenario: riparte da capo, con la modifica.
  await tabs(page).nth(P2).tap();
  await press(page, "Punti vita: togli 5");
  await press(page, "Avvia simulazione");
  await acting(P1, 60_000);
  const variant = await savedState(page);
  expect(variant.players.map((player: Json) => player.life)).toEqual([40, 35, ...Array(players - 2).fill(40)]);
  expect(variant.players[P1].hand).toHaveLength(1);
  await page.context().close();
});
