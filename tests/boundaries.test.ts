import { ESLint } from "eslint";
import { expect, test } from "vitest";

const eslint = new ESLint();

async function violations(filePath: string, code: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath });
  return result!.messages.map((m) => m.ruleId ?? m.message).filter((rule) => rule.startsWith("no-restricted"));
}

test.each([
  ["src/domain/board.ts", 'import "react";'],
  ["src/domain/board.ts", 'import "../ports/CardCatalog.ts";'],
  ["src/domain/board.ts", 'import "../adapters/phase/version.ts";'],
  ["src/ports/CardCatalog.ts", 'import "react-dom/client";'],
  ["src/ports/CardCatalog.ts", 'import "../ui/App.tsx";'],
  ["src/ui/App.tsx", 'import "../adapters/phase/version.ts";'],
  ["src/ui/App.tsx", 'export { x } from "../adapters/phase/version.ts";'],
  ["src/ui/App.tsx", 'await import("../adapters/phase/version.ts");'],
  ["src/ui/App.tsx", 'import "../../vendor/phase/client/src/adapter/types";'],
  ["src/ui/deep/Panel.tsx", 'import "@phase/stores/gameStore";'],
  ["src/adapters/storage/board.ts", 'import "@wasm/engine";'],
  ["src/adapters/phase/loader.ts", 'import "../../ui/App.tsx";'],
  ["src/main.tsx", 'import "@phase/stores/gameStore";'],
])("%s non può contenere: %s", async (file, code) => {
  expect(await violations(file, code)).toHaveLength(1);
});

test.each([
  ["src/ports/CardCatalog.ts", 'import "../domain/card.ts";'],
  ["src/ui/App.tsx", 'import "react"; import "../domain/card.ts"; import "../ports/CardCatalog.ts";'],
  ["src/adapters/phase/loader.ts", 'import "@phase/stores/gameStore"; import "../../ports/ScenarioLoader.ts";'],
  ["src/main.tsx", 'import "./adapters/phase/version.ts"; import "./ui/App.tsx";'],
])("%s può contenere: %s", async (file, code) => {
  expect(await violations(file, code)).toEqual([]);
});
