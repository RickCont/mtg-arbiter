// L'app servita da Vite e Google Chrome, per i test che hanno bisogno di un browser vero.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";
import { createServer } from "vite";

export async function openApp() {
  // Una cache per ogni server: riscrivere quella comune bloccherebbe un npm run dev aperto nel frattempo.
  const cacheDir = mkdtempSync(path.join(tmpdir(), "mtg-arbiter-"));
  const server = await createServer({ cacheDir, server: { host: "127.0.0.1", port: 0 }, logLevel: "error" });
  await server.listen();
  // Una fotocamera finta, che mostra un'immagine di prova, e il permesso di usarla già dato.
  const browser = await chromium.launch({ channel: "chrome", args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });
  return {
    browser,
    url: server.resolvedUrls!.local[0]!,
    async close() {
      await browser.close();
      await server.close();
      rmSync(cacheDir, { recursive: true, force: true });
    },
  };
}
