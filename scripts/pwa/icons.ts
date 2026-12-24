// Disegna le icone della PWA in static/ da un unico SVG, con Google Chrome. Uso: node scripts/pwa/icons.ts
// Le icone generate sono nel repository: si rieseguono solo cambiando il disegno.
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";

const STATIC = path.resolve(import.meta.dirname, "../../static");
const BACKGROUND = "#0a0f1b"; // gli stessi colori dell'app, in src/ui/style.css
const CARDS = ["#6ee7b7", "#7dd3fc", "#f59e0b"];

/**
 * Tre carte a ventaglio; su quella davanti, le righe di uno stack. Il disegno resta nel cerchio centrale
 * largo l'80% del lato, l'unica parte che le icone "maskable" sono sicure di mostrare sotto ogni maschera.
 */
export function iconSvg(shape: "rounded" | "square", guide = false): string {
  // Prima le due dietro, inclinate ai lati; poi quella davanti, dritta.
  const cards = [[CARDS[0], -16], [CARDS[1], 16], [CARDS[2], 0]].map(([color, angle]) =>
    `<rect x="166" y="126" width="180" height="250" rx="18" fill="${color}" stroke="${BACKGROUND}" stroke-width="10" transform="rotate(${angle} 256 430)"/>`);
  const stack = [0, 1, 2].map((i) =>
    `<rect x="${196 + i * 14}" y="${166 + i * 46}" width="${120 - i * 28}" height="26" rx="13" fill="${BACKGROUND}" opacity="0.8"/>`);
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">`,
    shape === "rounded" ? `<rect width="512" height="512" rx="112" fill="${BACKGROUND}"/>` : `<rect width="512" height="512" fill="${BACKGROUND}"/>`,
    `<g transform="translate(0 8)">`, ...cards, ...stack, `</g>`,
    guide ? `<circle cx="256" cy="256" r="204.8" fill="none" stroke="red" stroke-width="2"/>` : "",
    `</svg>`,
  ].join("");
}

if (process.argv[1] === import.meta.filename) {
  const preview = process.argv[2]; // un file .png: disegna l'icona col cerchio sicuro, per controllarla
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const page = await browser.newPage();
    const render = async (svg: string, size: number, file: string) => {
      await page.setViewportSize({ width: size, height: size });
      await page.setContent(`<style>*{margin:0}</style><img width="${size}" height="${size}" src="data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}">`);
      await page.locator("img").evaluate((img: HTMLImageElement) => img.decode());
      writeFileSync(file, await page.screenshot({ omitBackground: true }));
    };
    if (preview) {
      await render(iconSvg("square", true), 512, preview);
    } else {
      mkdirSync(path.join(STATIC, "icons"), { recursive: true });
      writeFileSync(path.join(STATIC, "favicon.svg"), iconSvg("rounded"));
      await render(iconSvg("rounded"), 192, path.join(STATIC, "icons/icon-192.png"));
      await render(iconSvg("rounded"), 512, path.join(STATIC, "icons/icon-512.png"));
      await render(iconSvg("square"), 512, path.join(STATIC, "icons/maskable-512.png"));
      await render(iconSvg("square"), 180, path.join(STATIC, "icons/apple-touch-icon.png"));
    }
  } finally {
    await browser.close();
  }
}
