// Il Builder dice se l'app funziona già senza il computer che la serve, dalla copia sul dispositivo (finta qui).
import type { Page } from "playwright-core";
import { expect, test } from "vitest";
import type { OfflineState } from "../../src/ports/OfflineCopy.ts";
import { FAKE_SIMULATION, layoutProblems, useBuilder } from "./builderPage.ts";

const openBuilder = useBuilder(FAKE_SIMULATION);
const tell = (page: Page, state: OfflineState) => page.evaluate((state) => window.control.offline(state), state);

test("dice a che punto è il download, quando è finito e quando si è interrotto, senza rovinare l'impaginazione", async () => {
  const page = await openBuilder();
  const note = page.locator("footer").getByRole("status");
  await expect(note.count()).resolves.toBe(0); // finché non lo sa, niente

  await tell(page, { stage: "downloading", fraction: 0.427 });
  await expect(note.textContent()).resolves.toBe("Scarico l'app sul telefono, per usarla senza il computer: 42%");
  expect(await layoutProblems(page)).toEqual([]);

  await tell(page, { stage: "failed" });
  await expect(note.textContent()).resolves.toBe("Download interrotto: riprende alla prossima apertura, con il computer acceso");
  expect(await layoutProblems(page)).toEqual([]);

  await tell(page, { stage: "ready" });
  await expect(note.textContent()).resolves.toBe("Funziona anche senza il computer");
});
