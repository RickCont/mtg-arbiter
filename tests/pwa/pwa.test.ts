// Milestone 4: la build dell'app è una PWA che si installa e che, appena installata, funziona senza il computer che la
// serve: gioca con carte mai usate e legge foto. Prova la build vera, servita da vite preview: npm run dev non registra
// il service worker.
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { type BrowserContext, chromium, type Page } from "playwright-core";
import { build, preview, type PreviewServer } from "vite";
import { afterAll, beforeAll, expect, test } from "vitest";
import { localBoardRepository } from "../../src/adapters/storage/localBoardRepository.ts";
import { boardOf } from "../phase/boards.ts";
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
  await page.getByRole("button", { name: "Da una foto" }).tap();
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Dalla galleria" }).tap();
  await (await chooser).setFiles({ name: "tavolo.jpg", mimeType: "image/jpeg", buffer: photo });
  const found = page.getByRole("list", { name: "Carte trovate nella foto" });
  await found.waitFor({ timeout: 60_000 });
  const names = await found.getByRole("button").locator("span").allTextContents();
  await press(page, "Chiudi");
  return names;
}

// Carte che nessuna partita ha mai usato prima, su questo profilo: Gisela porta con sé Bruna e Brisela.
const BOARD = boardOf([
  ["Krenko, Mob Boss", 0, "command", { commander: true }],
  ["Atraxa, Praetors' Voice", 1, "command", { commander: true }],
  ["Sol Ring", 0, "battlefield"],
  ["Gisela, the Broken Blade", 1, "battlefield"],
], { count: 2 });

test("Si installa come app a tutto schermo e in orizzontale e, appena installata, gioca e legge foto senza il computer", async () => {
  const page = context.pages()[0] ?? (await context.newPage());
  page.setDefaultTimeout(10_000);
  const url = server.resolvedUrls!.local[0]!;
  const save = (key: string, value: string) => page.addInitScript(([k, v]) => { localStorage[k!] ??= v; }, [key, value]);
  localBoardRepository({ getItem: () => null, setItem: save }).save(BOARD);
  await page.goto(url);
  await ready(page);

  const cdp = await context.newCDPSession(page);
  expect((await cdp.send("Page.getInstallabilityErrors")).installabilityErrors).toEqual([]);
  const { data, errors } = await cdp.send("Page.getAppManifest");
  expect(errors).toEqual([]);
  expect(JSON.parse(data!)).toMatchObject({ display: "standalone", orientation: "landscape", start_url: "/" });

  // Alla prima visita il service worker scarica tutto, e solo allora si attiva: fino ad allora l'app resta coperta.
  const download = page.getByRole("dialog", { name: "Preparo l'app" });
  await download.waitFor();
  await download.waitFor({ state: "detached", timeout: 120_000 });
  expect(await page.evaluate(() => navigator.serviceWorker.ready.then(({ active }) => active?.state))).toBe("activated");
  const cached: Record<string, string[]> = await page.evaluate(async () => Object.fromEntries(await Promise.all((await caches.keys()).map(async (name) =>
    [name.split("-")[0], (await (await caches.open(name)).keys()).map((request) => new URL(request.url).pathname)] as const))));
  expect(cached.cards!.filter((file) => file.endsWith(".jsonz"))).toHaveLength(4097); // tutti i file delle carte
  expect(cached.phase).toContain("/phase/engine/engine_wasm_bg.wasm");
  expect(cached.app!.some((file) => file.endsWith(".onnx"))).toBe(true); // il lettore delle foto
  expect(cached.phase!.filter((file) => /card-data\.json|scryfall-data\.json|draft_wasm|\/music\//.test(file))).toEqual([]);

  // Senza server: è come essere senza rete, per la pagina e per il service worker.
  await server.close();
  await expect(fetch(url)).rejects.toThrow();
  await page.reload();
  await ready(page);
  expect(await page.evaluate(() => navigator.serviceWorker.controller?.scriptURL)).toBe(`${url}sw.js`);
  await expect(page.getByText("Elenco delle carte non disponibile").isVisible()).resolves.toBe(false);
  await play(page);
  const photo = await tablePhoto(page, [{ name: "Sol Ring", type: "Artifact", rules: ["{T}: Add {C}{C}."], x: 2016, y: 1512, angle: 0 }]);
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
