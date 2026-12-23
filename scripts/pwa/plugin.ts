// La PWA: manifest, icone e service worker. Stanno in static/ perché la cartella public di Vite è la build di phase.rs:
// questo plugin li serve con npm run dev e li aggiunge alla build, alla radice del sito.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { Plugin } from "vite";

const STATIC = path.resolve(import.meta.dirname, "../../static");
const TYPES: Record<string, string> = { ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml", ".png": "image/png" };

/** I file di static/ tranne il service worker, con il percorso a cui si servono: manifest.webmanifest, icons/icon-192.png... */
const staticFiles = (): string[] =>
  readdirSync(STATIC, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name !== "sw.js" && !entry.name.startsWith("."))
    .map((entry) => path.relative(STATIC, path.join(entry.parentPath, entry.name)).split(path.sep).join("/"));

/** I file più grandi (i modelli dell'OCR) il service worker non li scarica subito, ma solo quando servono. */
const PRECACHE_LIMIT = 1_000_000;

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
      const files = ["/"];
      for (const [name, output] of Object.entries(bundle).sort(([a], [b]) => a.localeCompare(b))) {
        const content = output.type === "chunk" ? output.code : output.source;
        hash.update(name).update(content);
        if (name !== "index.html" && !name.endsWith(".map") && content.length < PRECACHE_LIMIT) files.push(`/${name}`);
      }
      for (const file of staticFiles()) {
        const source = readFileSync(path.join(STATIC, file));
        hash.update(file).update(source);
        files.push(`/${file}`);
        this.emitFile({ type: "asset", fileName: file, source });
      }
      const build = { app: hash.digest("hex").slice(0, 12), phase: phaseBuild, files };
      const worker = readFileSync(path.join(STATIC, "sw.js"), "utf8");
      const placeholder = "const BUILD = __BUILD__;";
      if (!worker.includes(placeholder)) throw new Error(`static/sw.js non contiene più ${placeholder}`);
      this.emitFile({ type: "asset", fileName: "sw.js", source: worker.replace(placeholder, `const BUILD = ${JSON.stringify(build)};`) });
    },
  };
}
