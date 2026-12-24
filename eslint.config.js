import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import tseslint from "typescript-eslint";

// Confini tra i livelli (sezione 1.1 di PLAN.md): le dipendenze puntano solo verso il dominio.
const FORBIDDEN = {
  phase: ["^@(phase|wasm)/|(^|/)(vendor/phase|\\.phase)/", "Solo src/adapters/phase può importare da phase.rs."],
  react: ["^react(-dom)?(/|$)", "Dominio e porte non dipendono da React."],
  ports: ["^\\.{1,2}/(.*/)?ports(/|$)", "Il dominio non dipende dalle porte."],
  adapters: ["^\\.{1,2}/(.*/)?adapters(/|$)", "Solo src/main.tsx collega gli adapter: qui si usa una porta."],
  ui: ["^\\.{1,2}/(.*/)?ui(/|$)", "Solo src/main.tsx può importare la UI."],
};

const boundary = (files, ...names) => ({
  files,
  rules: {
    "no-restricted-imports": [
      "error",
      { patterns: names.map((name) => ({ regex: FORBIDDEN[name][0], message: FORBIDDEN[name][1] })) },
    ],
    // La regola sopra non vede gli import dinamici.
    "no-restricted-syntax": [
      "error",
      ...names.map((name) => ({
        selector: `ImportExpression[source.value=/${FORBIDDEN[name][0].replaceAll("/", "\\/")}/]`,
        message: FORBIDDEN[name][1],
      })),
    ],
  },
});

export default defineConfig(
  globalIgnores(["dist", ".phase", "vendor", "android"]),
  js.configs.recommended,
  tseslint.configs.recommended,
  { rules: { "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }] } },
  boundary(["src/**"], "phase"),
  boundary(["src/domain/**"], "phase", "react", "ports", "adapters", "ui"),
  boundary(["src/ports/**"], "phase", "react", "adapters", "ui"),
  boundary(["src/ui/**"], "phase", "adapters"),
  boundary(["src/adapters/**"], "phase", "ui"),
  boundary(["src/adapters/phase/**"], "ui"),
  {
    // La configurazione di Vite di phase.rs non ha tipi che valga la pena di ricostruire.
    files: ["src/adapters/phase/simulator/vite.config.mts"],
    rules: { "@typescript-eslint/no-explicit-any": "off" },
  },
  { files: ["src/adapters/phase/simulator/config.js"], languageOptions: { globals: { window: "readonly", location: "readonly", history: "readonly", URLSearchParams: "readonly" } } },
  {
    // Il service worker; __BUILD__ lo sostituisce scripts/pwa/plugin.ts.
    files: ["static/sw.js"],
    languageOptions: { globals: { self: "readonly", caches: "readonly", location: "readonly", fetch: "readonly", URL: "readonly", Response: "readonly", __BUILD__: "readonly" } },
  },
);
