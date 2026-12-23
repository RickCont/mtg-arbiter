import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { checkPatches } from "../scripts/phase/patches.ts";

let root: string, repo: string, patches: string;
const git = (...args: string[]) => execFileSync("git", args, { cwd: repo, encoding: "utf8", stdio: "pipe" });
const write = (file: string, text: string) => writeFileSync(path.join(repo, file), text);

/** Salva come patch una modifica al repository di prova, poi la annulla. */
function patch(name: string, file: string, text: string): void {
  write(file, text);
  writeFileSync(path.join(patches, name), git("diff"));
  git("checkout", "--", ".");
}

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), "patches-test-"));
  repo = path.join(root, "phase");
  patches = path.join(root, "patches");
  mkdirSync(path.join(repo, "client"), { recursive: true });
  mkdirSync(path.join(repo, "crates"));
  mkdirSync(patches);
  write("client/ui.ts", "uno\n");
  write("crates/engine.rs", "uno\n");
  git("init", "--quiet");
  git("add", ".");
  git("-c", "user.name=test", "-c", "user.email=test@example.com", "commit", "--quiet", "-m", "prova");
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

test("accetta patch che si applicano una dopo l'altra, senza toccare i file", () => {
  patch("0001-a.patch", "client/ui.ts", "due\n");
  writeFileSync(path.join(patches, "0002-b.patch"), readFileSync(path.join(patches, "0001-a.patch"), "utf8").replace("+due", "+tre").replace("-uno", "-due"));
  checkPatches(repo, "HEAD", patches);
  expect(git("status", "--porcelain")).toBe("");
  expect(readFileSync(path.join(repo, "client/ui.ts"), "utf8")).toBe("uno\n");
});

test("nomina la patch che non si applica", () => {
  patch("0001-buona.patch", "client/ui.ts", "due\n");
  patch("0002-vecchia.patch", "client/ui.ts", "tre\n");
  expect(() => checkPatches(repo, "HEAD", patches)).toThrow(/0002-vecchia\.patch[^]*client\/ui\.ts/);
});

test("rifiuta una patch che modifica il codice Rust", () => {
  patch("0001-motore.patch", "crates/engine.rs", "due\n");
  expect(() => checkPatches(repo, "HEAD", patches)).toThrow(/0001-motore\.patch[^]*fuori da client\/: crates\/engine\.rs/);
});
