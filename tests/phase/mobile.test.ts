// Milestone 4: la UI di phase.rs si usa col pollice su un telefono in orizzontale, con 4 e 5 giocatori, senza ritocchi.
// Si tocca come farebbe un dito, in un punto: il tap di Playwright prima fa scorrere l'elemento in vista, anche dentro
// i contenitori che non scorrono, e qui sposterebbe il tavolo di phase.rs (le carte in mano sporgono dal fondo).
import type { Page } from "playwright-core";
import { expect, test } from "vitest";
import { boardOf, type Placed } from "./boards.ts";
import { press, useBuilder } from "../ui/builderPage.ts";

const openBuilder = useBuilder();

const COMMANDERS = ["Krenko, Mob Boss", "Atraxa, Praetors' Voice", "Talrand, Sky Summoner", "Rhys the Redeemed", "Yuna, Grand Summoner"];
/** Un tavolo a metà partita: i difetti di impaginazione si vedono quando le carte non ci stanno tutte. */
const BATTLEFIELDS = [
  ["Sol Ring", "Mountain", "Mountain", "Mountain", "Goblin Guide", "Hill Giant", "Arcane Signet", "Command Tower"],
  ["Forest", "Plains", "Swamp", "Island", "Birds of Paradise", "Serra Angel", "Smothering Tithe", "Sol Ring", "Llanowar Elves"],
  ["Island", "Island", "Island", "Rhystic Study", "Jace, the Mind Sculptor", "Grizzly Bears"],
  ["Forest", "Plains", "Llanowar Elves", "Elvish Mystic", "Grizzly Bears", "Serra Angel"],
  ["Plains", "Island", "Forest", "Shivan Dragon", "Arcane Signet"],
];
const HAND = ["Lightning Bolt", "Beast Within", "Dark Ritual", "Counterspell", "Brainstorm"];

/** Perché questi comandi della pagina di phase.rs non si toccano bene col dito: fuori schermo, piccoli, coperti o spostati. */
function problems(elements: Element[]): string[] {
  const found: string[] = [];
  const name = (e: Element) => `<${e.tagName.toLowerCase()}> ${(e.getAttribute("aria-label") ?? e.textContent ?? "").trim().slice(0, 30)}`;
  for (const e of elements.filter((e) => e.checkVisibility())) {
    const box = e.getBoundingClientRect();
    if (box.left < 0 || box.top < 0 || box.right > innerWidth || box.bottom > innerHeight) found.push(`fuori schermo: ${name(e)}`);
    if (box.height < 32 || box.width < 32) found.push(`troppo piccolo (${Math.round(box.width)}x${Math.round(box.height)}): ${name(e)}`);
    if (!e.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2))) found.push(`coperto: ${name(e)}`);
  }
  // Scorre solo ciò che ha una barra di scorrimento: il resto l'ha spostato il browser per mostrare l'elemento col focus.
  for (const e of document.querySelectorAll("*")) {
    const { overflowY } = getComputedStyle(e);
    if (e.scrollTop > 0 && overflowY !== "auto" && overflowY !== "scroll") found.push(`scorso di ${e.scrollTop}px: ${name(e)}`);
  }
  return found;
}

/** Tocca una carta della mano dove non la coprono le altre, né i pulsanti sopra di lei. */
async function tapHandCard(page: Page): Promise<void> {
  const point = await page.frameLocator("iframe").locator("[data-hand-card]").evaluateAll((cards) => {
    for (const card of cards) {
      const box = card.getBoundingClientRect();
      for (const [x, y] of [[0.5, 0.3], [0.3, 0.3], [0.7, 0.3], [0.5, 0.6]] as const) {
        const point = { x: box.left + box.width * x, y: box.top + box.height * y };
        if (card.contains(document.elementFromPoint(point.x, point.y))) return point;
      }
    }
    return null;
  });
  expect(point, "Nessuna carta della mano si può toccare").not.toBeNull();
  const frame = (await page.locator("iframe").boundingBox())!;
  await page.touchscreen.tap(frame.x + point!.x, frame.y + point!.y);
}

test.each([
  [844, 390, 4],
  [915, 412, 5],
  [750, 340, 5],
])("Su uno schermo da %ix%i con %i giocatori i comandi della partita restano a portata di dito", async (width, height, players) => {
  const cards: Placed[] = [
    ...COMMANDERS.slice(0, players).map((name, seat): Placed => [name, seat, "command", { commander: true }]),
    ...BATTLEFIELDS.slice(0, players).flatMap((names, seat) => names.map((name): Placed => [name, seat, "battlefield"])),
    ...HAND.map((name): Placed => [name, 0, "hand"]),
  ];
  const page = await openBuilder({ width, height }, boardOf(cards, { count: players }));
  await press(page, "Avvia simulazione");
  const rail = page.getByRole("region", { name: "Simulazione" }).getByRole("status");
  await expect.poll(() => rail.innerText(), { timeout: 60_000 }).toMatch(/^Agisce\s+P1$/);
  const phase = page.frameLocator("iframe");
  await phase.locator("[data-hand-card]").first().waitFor();
  await page.waitForTimeout(1000); // fine delle animazioni

  // I pulsanti per passare la priorità, risolvere lo stack e finire il turno, in basso a destra.
  expect(await phase.locator("[data-action-button-panel] button").evaluateAll(problems)).toEqual([]);

  // La mano a tutto schermo: si apre toccando una carta e si chiude dal pulsante in alto.
  await tapHandCard(page);
  const drawer = phase.locator('[data-hand-drawer-state="open"]');
  await drawer.waitFor();
  await page.waitForTimeout(1000);
  const close = drawer.getByRole("button", { name: "Close", exact: true });
  expect(await close.evaluateAll(problems)).toEqual([]);
  expect((await drawer.boundingBox())!.y).toBe(0);
  await close.tap();
  await drawer.waitFor({ state: "detached" });
  await page.context().close();
});
