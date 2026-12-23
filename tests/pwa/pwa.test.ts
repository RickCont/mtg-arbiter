// Milestone 4: la build dell'app è una PWA che si installa e che, dopo una partita e una foto, riparte anche senza rete.
// Prova la build vera, servita da vite preview: npm run dev non registra il service worker.
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { type BrowserContext, chromium, type Page } from "playwright-core";
import { build, preview, type PreviewServer } from "vite";
import { afterAll, beforeAll, expect, test } from "vitest";
import { tablePhoto } from "../phase/table.ts";
import { PHONE, press } from "../ui/builderPage.ts";

let folder: string;
let server: PreviewServer;
let context: BrowserContext;

beforeAll(async () => {
  folder = mkdtempSync(path.join(tmpdir(), "mtg-arbiter-pwa-"));
  const outDir = path.join(folder, "dist");
  // Vitest imposta NODE_ENV=test, e così la build non sarebbe di produzione: niente service worker.
  const environment = process.env.NODE_ENV;
  process.env.NODE_ENV = "production";
  try {
    await build({ build: { outDir, emptyOutDir: true }, logLevel: "error" });
  } finally {
    process.env.NODE_ENV = environment;
  }
  server = await preview({ build: { outDir }, preview: { host: "127.0.0.1", port: 0 }, logLevel: "error" });
  // Un profilo vero: in una finestra in incognito, come i contesti normali di Playwright, Chrome non installa app.
  context = await chromium.launchPersistentContext(path.join(folder, "profile"), {
    channel: "chrome", viewport: PHONE, hasTouch: true, isMobile: true, locale: "en-US",
  });
});

afterAll(async () => {
  await context?.close();
  await server?.close();
  if (folder) rmSync(folder, { recursive: true, force: true });
});

const ready = (page: Page) => page.locator("aside input[type=search]:enabled").or(page.getByText("Elenco delle carte non disponibile")).waitFor();

/** Dall'avvio della simulazione al primo giocatore che agisce, nella UI di phase.rs. */
async function play(page: Page): Promise<void> {
  await press(page, "Avvia simulazione");
  const rail = page.getByRole("region", { name: "Simulazione" }).getByRole("status");
  await expect.poll(() => rail.innerText(), { timeout: 60_000 }).toMatch(/^Agisce\s+P1$/);
  await page.frameLocator("iframe").locator("[data-hand-card], [data-player-hud]").first().waitFor({ timeout: 30_000 });
  await press(page, "Modifica board");
}

/** Le carte trovate in una foto, dopo averla letta con il lettore vero. */
async function read(page: Page, photo: Buffer): Promise<string[]> {
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Da una foto" }).tap();
  await (await chooser).setFiles({ name: "tavolo.jpg", mimeType: "image/jpeg", buffer: photo });
  const found = page.getByRole("list", { name: "Carte trovate nella foto" });
  await found.waitFor({ timeout: 60_000 });
  const names = await found.getByRole("button").locator("span").allTextContents();
  await press(page, "Chiudi");
  return names;
}

test("Si installa come app a tutto schermo e in orizzontale, e dopo una partita e una foto gioca e legge foto anche senza rete o senza server", async () => {
  const page = context.pages()[0] ?? (await context.newPage());
  page.setDefaultTimeout(10_000);
  const url = server.resolvedUrls!.local[0]!;
  await page.goto(url);
  await ready(page);

  const cdp = await context.newCDPSession(page);
  expect((await cdp.send("Page.getInstallabilityErrors")).installabilityErrors).toEqual([]);
  const { data, errors } = await cdp.send("Page.getAppManifest");
  expect(errors).toEqual([]);
  expect(JSON.parse(data!)).toMatchObject({ display: "standalone", orientation: "landscape", start_url: "/" });

  // Il service worker si attiva alla prima visita e da quella dopo controlla la pagina.
  expect(await page.evaluate(() => navigator.serviceWorker.ready.then(({ active }) => active?.state))).toBe("activated");
  await page.reload();
  await ready(page);
  expect(await page.evaluate(() => navigator.serviceWorker.controller?.scriptURL)).toBe(`${url}sw.js`);
  await play(page); // scarica la build di phase.rs, che il service worker tiene
  const photo = await tablePhoto(page, [{ name: "Sol Ring", type: "Artifact", rules: ["{T}: Add {C}{C}."], x: 2016, y: 1512, angle: 0 }]);
  expect(await read(page, photo)).toEqual(["Sol Ring"]); // e il lettore delle foto

  // Senza server: è come essere senza rete, per la pagina e per il service worker.
  await server.close();
  await expect(fetch(url)).rejects.toThrow();
  await page.reload();
  await ready(page);
  await expect(page.getByText("Elenco delle carte non disponibile").isVisible()).resolves.toBe(false);
  await play(page);
  expect(await read(page, photo)).toEqual(["Sol Ring"]);

  // Con npm run phone fermo e il telefono in rete, l'indirizzo del tunnel risponde ancora: con una pagina d'errore.
  const cloudflare = createServer((_, response) => response.writeHead(530, { "content-type": "text/html" }).end("<h1>Error 1033</h1>"));
  await new Promise<void>((resolve) => cloudflare.listen(Number(new URL(url).port), "127.0.0.1", resolve));
  try {
    await page.reload();
    await ready(page);
    await play(page);
  } finally {
    cloudflare.close();
    cloudflare.closeAllConnections();
  }
});
