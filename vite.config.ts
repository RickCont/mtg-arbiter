import { existsSync } from "node:fs";
import path from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";
import { activeBuildDir } from "./scripts/phase/build-dir.ts";
import { ensureCardIndex } from "./scripts/phase/card-index.ts";
import { ensureCardShards } from "./scripts/phase/card-shards.ts";
import { pwa } from "./scripts/pwa/plugin.ts";

// La build di phase.rs contiene public/phase (la sua UI, il motore e i dati) e public/audio:
// Vite le serve così come sono, all'indirizzo /phase/ e /audio/.
const phase = activeBuildDir();
if (existsSync(phase)) {
  ensureCardIndex(phase);
  ensureCardShards(phase);
} else console.warn("Manca la build di phase.rs: eseguire npm run setup:phase.");

export default defineConfig({
  plugins: [react(), pwa({ phaseBuild: path.basename(phase) })],
  publicDir: path.join(phase, "public"),
  // Le usa solo il worker che legge le foto, che Vite all'avvio non guarda: le scoprirebbe alla prima foto,
  // e ricaricherebbe la pagina per prepararle.
  optimizeDeps: { include: ["paddleocr", "onnxruntime-web/wasm"] },
  test: {
    projects: [
      { extends: true, test: { name: "unit", include: ["tests/*.test.ts"] } },
      { extends: true, test: { name: "ui", include: ["tests/ui/*.test.ts"], testTimeout: 30_000, hookTimeout: 30_000 } },
      {
        extends: true,
        test: {
          // Contract test e smoke test: caricano il motore vero, quindi uno alla volta.
          name: "phase",
          include: ["tests/phase/*.test.ts"],
          fileParallelism: false,
          testTimeout: 120_000,
          hookTimeout: 120_000,
        },
      },
      {
        extends: true,
        // La build dell'app, servita com'è: lenta, e con un server suo.
        test: { name: "pwa", include: ["tests/pwa/*.test.ts"], testTimeout: 180_000, hookTimeout: 120_000 },
      },
    ],
  },
});
