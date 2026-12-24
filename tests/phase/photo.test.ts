// Le carte da una foto, con il lettore vero (PaddleOCR nel browser) e il catalogo vero. La foto è un tavolo disegnato
// dal test, grande come quelle dei telefoni: niente foto altrui nel repository. Come va con foto vere, scattate da
// altri, lo racconta ARCHITECTURE_NOTES.md.
import type { Page } from "playwright-core";
import { expect, test } from "vitest";
import { press, useBuilder, waiting } from "../ui/builderPage.ts";
import { type TableCard, tablePhoto } from "./table.ts";

const openBuilder = useBuilder();

/** Davanti le carte di chi fotografa, storte come capita; dall'altra parte del tavolo una carta capovolta. */
const TABLE: readonly TableCard[] = [
  { name: "Sol Ring", type: "Artifact", rules: ["{T}: Add {C}{C}."], x: 700, y: 900, angle: -4 },
  { name: "Sol Ring", type: "Artifact", rules: ["{T}: Add {C}{C}."], x: 1150, y: 920, angle: 3 },
  // Il nome anche nelle regole: è sempre una carta sola.
  { name: "Lightning Bolt", type: "Instant", rules: ["Lightning Bolt deals 3 damage", "to any target."], x: 1600, y: 900, angle: 0 },
  // E nel tipo delle terre base.
  { name: "Island", type: "Basic Land — Island", rules: [], x: 2050, y: 920, angle: -2 },
  {
    name: "Krenko, Mob Boss", type: "Legendary Creature — Goblin Warrior",
    rules: ["{T}: Create X 1/1 red Goblin creature", "tokens, where X is the number of", "Goblins you control."], x: 3000, y: 600, angle: 180,
  },
  { name: "Counterspell", type: "Instant", rules: ["Counter target spell."], x: 1000, y: 2200, angle: 7 },
  // Vigilance è anche il nome di una carta: da sola su una riga è incerta.
  { name: "Serra Angel", type: "Creature — Angel", rules: ["Flying", "Vigilance"], x: 1500, y: 2250, angle: -6 },
];

async function photograph(page: Page, file: { name: string; mimeType: string; buffer: Buffer }) {
  await page.getByRole("button", { name: "Da una foto" }).tap();
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Dalla galleria" }).tap();
  await (await chooser).setFiles(file);
}

test("trova le carte di un tavolo, anche storte e capovolte, e non le parole delle regole", async () => {
  const page = await openBuilder();
  page.setDefaultTimeout(60_000); // la prima foto scarica il lettore
  await photograph(page, { name: "tavolo.jpg", mimeType: "image/jpeg", buffer: await tablePhoto(page, TABLE) });
  const found = page.getByRole("list", { name: "Carte trovate nella foto" }).getByRole("button");
  await found.first().waitFor();
  const cards = await found.evaluateAll((buttons) => buttons.map((button) => ({
    name: button.querySelector("span")!.textContent!,
    chosen: button.ariaPressed === "true",
  })));
  expect(cards.filter(({ chosen }) => chosen).map(({ name }) => name).sort()).toEqual([
    "Counterspell", "Island", "Krenko, Mob Boss", "Lightning Bolt", "Serra Angel", "Sol Ring", "Sol Ring",
  ]);
  expect(cards.filter(({ chosen }) => !chosen)).toEqual([{ name: "Vigilance ?", chosen: false }]);

  await press(page, "Metti 7 carte nel pool");
  expect(await waiting(page).locator("button:first-child").count()).toBe(7);
  await page.context().close();
});

test("un file che non è una foto lo dice", async () => {
  const page = await openBuilder();
  page.setDefaultTimeout(60_000);
  await photograph(page, { name: "tavolo.jpg", mimeType: "image/jpeg", buffer: Buffer.from("non sono una foto") });
  expect(await page.getByRole("dialog", { name: "La foto non si è letta" }).getByRole("alert").innerText())
    .toBe("Questo file non si apre come foto.");
  await page.context().close();
});
