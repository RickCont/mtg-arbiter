// L'app servita da Vite e Google Chrome, per i test che hanno bisogno di un browser vero.
import { chromium } from "playwright-core";
import { createServer } from "vite";

export async function openApp() {
  const server = await createServer({ server: { host: "127.0.0.1", port: 0 }, logLevel: "error" });
  await server.listen();
  const browser = await chromium.launch({ channel: "chrome" });
  return {
    browser,
    url: server.resolvedUrls!.local[0]!,
    async close() {
      await browser.close();
      await server.close();
    },
  };
}
