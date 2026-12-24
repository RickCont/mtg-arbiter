// La PWA: manifest, icone e service worker. Stanno in static/ perché la cartella public di Vite è la build di phase.rs:
// questo plugin li serve con npm run dev e li aggiunge alla build, alla radice del sito.
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import type { Plugin } from "vite";
import { type Pack, PACKS, SHARDS_DIR } from "../../src/adapters/phase/cardShards.ts";

const STATIC = path.resolve(import.meta.dirname, "../../static");
const TYPES: Record<string, string> = { ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml", ".png": "image/png" };

/** I file di static/ tranne il service worker, con il percorso a cui si servono: manifest.webmanifest, icons/icon-192.png... */
const staticFiles = (): string[] =>
  readdirSync(STATIC, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name !== "sw.js" && !entry.name.startsWith("."))
    .map((entry) => path.relative(STATIC, path.join(entry.parentPath, entry.name)).split(path.sep).join("/"));

/**
 * I file della build di phase.rs che servono senza il computer, con il percorso a cui si servono e la dimensione:
 * la sua UI e il motore, gli effetti sonori. Restano fuori i dati completi delle carte, che l'app sostituisce con
 * card-shards, il draft, che l'app non usa, e la musica, spenta all'inizio e da 41 MB.
 */
const UNUSED = /^phase\/(card-data\.json|scryfall-data\.json|assets\/draft_wasm)|^audio\/music\//;

/** I file di una cartella della build, o il file stesso, se `under` è un file. */
function filesOf(dir: string, under: string): [string, number][] {
  const start = path.join(dir, under);
  if (!existsSync(start)) return [];
  const found = statSync(start).isFile() ? [start] : readdirSync(start, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && !entry.name.startsWith("."))
    .map((entry) => path.join(entry.parentPath, entry.name));
  return found
    .map((file) => [path.relative(dir, file).split(path.sep).join("/"), statSync(file).size] as [string, number])
    .filter(([file]) => !UNUSED.test(file))
    .sort(([a], [b]) => a.localeCompare(b));
}

/** Quello che il service worker scarica della build di phase.rs: i file, e i dati delle carte con la loro impronta. */
function phaseOffline(build: string) {
  const site = path.join(build, "public");
  const phase = [...filesOf(site, "phase"), ...filesOf(site, "audio"), ...filesOf(site, "logo.webp")];
  const cards = filesOf(site, "cards.json");
  const packsFile = path.join(site, SHARDS_DIR, PACKS);
  const packs: Pack[] = existsSync(packsFile) ? JSON.parse(readFileSync(packsFile, "utf8")) : [];
  if (packs.length > 0) cards.push([`${SHARDS_DIR}/${PACKS}`, statSync(packsFile).size]);
  // card-shards e cards.json li prepara l'app, non la build di phase.rs: possono cambiare senza che cambi lei.
  const hash = createHash("sha256");
  for (const [file] of cards) hash.update(readFileSync(path.join(site, file)));
  return { phase, cards, packs: packs.reduce((sum, { size }) => sum + size, 0), cardsHash: hash.digest("hex").slice(0, 12) };
}

const served = (files: [string, number][]) => files.map(([file, size]) => [`/${file}`, size] as const);

/** `phaseBuild` è la cartella della build di phase.rs. Se manca, il service worker non ne scarica niente. */
export function pwa({ phaseBuild }: { phaseBuild: string }): Plugin {
  return {
    name: "arbiter:pwa",
    enforce: "post", // dopo che Vite ha scritto index.html: entra anche lui nell'impronta della build
    transformIndexHtml: () => [
      { tag: "link", attrs: { rel: "manifest", href: "/manifest.webmanifest" }, injectTo: "head" },
      { tag: "link", attrs: { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" }, injectTo: "head" },
      { tag: "link", attrs: { rel: "apple-touch-icon", href: "/icons/apple-touch-icon.png" }, injectTo: "head" },
    ],
    configureServer(server) {
      const files = new Set(staticFiles());
      server.middlewares.use((request, response, next) => {
        const file = request.url?.split("?")[0]?.slice(1);
        if (!file || !files.has(file)) return next();
        response.setHeader("Content-Type", TYPES[path.extname(file)] ?? "application/octet-stream");
        response.end(readFileSync(path.join(STATIC, file)));
      });
    },
    generateBundle(_options, bundle) {
      const hash = createHash("sha256");
      const files: (readonly [string, number])[] = [];
      for (const [name, output] of Object.entries(bundle).sort(([a], [b]) => a.localeCompare(b))) {
        const content = output.type === "chunk" ? output.code : output.source;
        hash.update(name).update(content);
        // index.html si tiene come "/", la pagina che si apre.
        if (!name.endsWith(".map")) files.push([name === "index.html" ? "/" : `/${name}`, Buffer.byteLength(content)]);
      }
      for (const file of staticFiles()) {
        const source = readFileSync(path.join(STATIC, file));
        hash.update(file).update(source);
        files.push([`/${file}`, source.length]);
        this.emitFile({ type: "asset", fileName: file, source });
      }
      const phase = phaseOffline(phaseBuild);
      const build = {
        app: hash.digest("hex").slice(0, 12),
        phase: path.basename(phaseBuild),
        cards: phase.cardsHash,
        files,
        phaseFiles: served(phase.phase),
        cardFiles: served(phase.cards),
        /** Quanto pesano, per dire a che punto è il download: i file più i pacchetti delle carte. */
        size: [...files, ...phase.phase, ...phase.cards].reduce((sum, [, size]) => sum + size, phase.packs),
      };
      const worker = readFileSync(path.join(STATIC, "sw.js"), "utf8");
      const placeholder = "const BUILD = __BUILD__;";
      if (!worker.includes(placeholder)) throw new Error(`static/sw.js non contiene più ${placeholder}`);
      this.emitFile({ type: "asset", fileName: "sw.js", source: worker.replace(placeholder, `const BUILD = ${JSON.stringify(build)};`) });
    },
  };
}
