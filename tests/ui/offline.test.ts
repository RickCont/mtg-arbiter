// Alla prima apertura l'app si scarica tutta sul dispositivo, e fino ad allora resta coperta (copia finta qui).
import type { Page } from "playwright-core";
import { expect, test } from "vitest";
import type { OfflineState } from "../../src/ports/OfflineCopy.ts";
import { FAKE_SIMULATION, layoutProblems, press, useBuilder } from "./builderPage.ts";

const openBuilder = useBuilder(FAKE_SIMULATION);
const tell = (page: Page, state: OfflineState) => page.evaluate((state) => window.control.offline(state), state);

test("alla prima apertura copre l'app con una barra che cresce fino alla fine del download", async () => {
  const page = await openBuilder();
  const dialog = page.getByRole("dialog", { name: "Preparo l'app" });
  const bar = dialog.getByRole("progressbar", { name: "Download dell'app" });
  await expect(dialog.count()).resolves.toBe(0); // finché non lo sa, niente

  await tell(page, { stage: "downloading", fraction: 0.427, first: true });
  await expect(bar.getAttribute("aria-valuenow")).resolves.toBe("42");
  await expect(dialog.textContent()).resolves.toContain("42%");
  expect(await layoutProblems(page)).toEqual([]);
  // L'app sotto non si usa: il riquadro è modale.
  await expect(page.getByRole("button", { name: "Avvia simulazione" }).tap({ timeout: 500 })).rejects.toThrow();
  await expect(page.locator(".builder").evaluate((element) => element.matches(":modal *") || document.querySelector("dialog:modal") !== null)).resolves.toBe(true);

  await tell(page, { stage: "downloading", fraction: 0.9, first: true });
  await expect.poll(() => bar.locator("div").evaluate((fill) => fill.style.width)).toBe("90%");

  await tell(page, { stage: "ready" });
  await expect(dialog.count()).resolves.toBe(0);
});

test("se il primo download si interrompe lo dice, e si riprova", async () => {
  const page = await openBuilder();
  await tell(page, { stage: "failed", first: true });
  const dialog = page.getByRole("dialog", { name: "Download interrotto" });
  await expect(dialog.getByRole("alert").textContent()).resolves.toContain("npm run phone");
  expect(await layoutProblems(page)).toEqual([]);
  await press(page, "Riprova");
  await expect(page.evaluate(() => window.control.retries)).resolves.toBe(1);
});

test("un aggiornamento si scarica senza fermare l'app, e senza dirlo", async () => {
  const page = await openBuilder();
  await tell(page, { stage: "downloading", fraction: 0.3, first: false });
  await tell(page, { stage: "failed", first: false });
  await expect(page.getByRole("dialog").count()).resolves.toBe(0);
  await expect(page.locator("aside footer").textContent()).resolves.toMatch(/^Simulatore aggiornato al \d{2}\/\d{2}\/\d{4}$/);
});
