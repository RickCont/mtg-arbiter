// I tocchi nel Builder come li fa un dito: trascinare una carta tenendola premuta, e niente riquadri del browser.
// Il dito è simulato con il protocollo di DevTools, come i tocchi veri di un telefono, che passano da touchmove.
import type { Locator, Page } from "playwright-core";
import { expect, test } from "vitest";
import { addToPool, newBoard, placeCard } from "../../src/domain/board.ts";
import { JACE, KRENKO } from "../cards.ts";
import { selected, tabs, useBuilder, waiting, zone } from "./builderPage.ts";

const openBuilder = useBuilder();

const center = async (target: Locator) => {
  const box = (await target.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + Math.min(box.height / 2, 12) };
};

/** Un dito: si posa su `from`, resta fermo `hold` ms, poi passa per ognuna delle tappe e si alza sull'ultima. */
async function finger(page: Page, from: Locator, stops: { to: Locator; wait?: number }[], hold = 600) {
  const cdp = await page.context().newCDPSession(page);
  let point = await center(from);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
  await page.waitForTimeout(hold);
  for (const { to, wait = 0 } of stops) {
    const end = await center(to);
    for (let step = 1; step <= 8; step++) {
      const next = { x: point.x + ((end.x - point.x) * step) / 8, y: point.y + ((end.y - point.y) * step) / 8 };
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [next] });
    }
    point = end;
    await page.waitForTimeout(wait);
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
}

const P1_KRENKO = placeCard(newBoard(), KRENKO, 0, "battlefield");

test("una carta tenuta premuta si trascina in un'altra zona, che si accende sotto il dito", async () => {
  const page = await openBuilder(undefined, P1_KRENKO);
  const krenko = zone(page, "Battlefield").card(/^Krenko/);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [await center(krenko)] });
  await page.waitForTimeout(600);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [await center(zone(page, "Graveyard").target)] });
  expect(await page.locator(".drag").textContent()).toBe("Krenko, Mob Boss");
  expect(await page.getByRole("region", { name: "Graveyard" }).getAttribute("data-over")).toBe("true");
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });

  expect(await zone(page, "Graveyard").cards()).toEqual(["Krenko, Mob Boss"]);
  expect(await zone(page, "Battlefield").cards()).toEqual([]);
  expect(await page.locator(".drag").count()).toBe(0);
  expect(await page.locator("dialog[open]").count()).toBe(0); // alzare il dito non apre la carta
  await page.context().close();
});

test("tenuta sopra un altro giocatore, la carta passa alle sue zone", async () => {
  const page = await openBuilder(undefined, P1_KRENKO);
  await finger(page, zone(page, "Battlefield").card(/^Krenko/), [{ to: tabs(page).nth(1), wait: 800 }, { to: zone(page, "Hand").target }]);
  expect(await selected(page)).toBe("P2");
  expect(await zone(page, "Hand").cards()).toEqual(["Krenko, Mob Boss"]);
  await tabs(page).nth(0).tap();
  expect(await zone(page, "Battlefield").cards()).toEqual([]);
  await page.context().close();
});

test("un tocco breve apre ancora la carta, e un dito che si muove subito non la prende", async () => {
  const page = await openBuilder(undefined, P1_KRENKO);
  await finger(page, zone(page, "Battlefield").card(/^Krenko/), [{ to: zone(page, "Graveyard").target }], 0);
  expect(await zone(page, "Battlefield").cards()).toEqual(["Krenko, Mob Boss"]);
  expect(await page.locator(".drag").count()).toBe(0);

  await zone(page, "Battlefield").card(/^Krenko/).tap();
  expect(await page.getByRole("dialog").isVisible()).toBe(true);
  await page.context().close();
});

test("anche le carte in attesa si trascinano nella loro zona", async () => {
  const page = await openBuilder(undefined, addToPool(newBoard(), { matchedCardId: JACE.id, confidence: 1 }));
  await finger(page, waiting(page).getByRole("button", { name: "Jace Beleren", exact: true }), [{ to: zone(page, "Command Zone").target }]);
  expect(await zone(page, "Command Zone").cards()).toEqual(["Jace Beleren, comandante, segnalini 3"]);
  expect(await waiting(page).getByRole("listitem").count()).toBe(0);
  await page.context().close();
});

test("toccare una zona non mostra il riquadro azzurro del browser", async () => {
  const page = await openBuilder();
  expect(await page.locator(".zones .target").first().evaluate((target) => getComputedStyle(target).getPropertyValue("-webkit-tap-highlight-color"))).toBe("rgba(0, 0, 0, 0)");
  await page.context().close();
});
