// Genera l'indice delle carte dell'app dai dati di una build di phase.rs: <build>/public/cards.json.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { buildCardIndex } from "../../src/adapters/phase/cardIndex.ts";
import { ROOT } from "./build-dir.ts";

const SOURCES = [import.meta.filename, path.join(ROOT, "src/adapters/phase/cardIndex.ts")];
const indexFile = (build: string) => path.join(build, "public/cards.json");

/** Genera l'indice se manca, o se è cambiato il codice che lo genera. */
export function ensureCardIndex(build: string): void {
  const file = indexFile(build);
  if (existsSync(file) && SOURCES.every((source) => statSync(source).mtimeMs < statSync(file).mtimeMs)) return;
  // In un processo a parte: leggere i dati di phase.rs occupa quasi 1 GB di memoria.
  execFileSync(process.execPath, [import.meta.filename, build], { stdio: "inherit" });
}

if (process.argv[1] === import.meta.filename) {
  const build = process.argv[2]!;
  const read = (file: string) => JSON.parse(readFileSync(path.join(build, file), "utf8"));
  const index = buildCardIndex(read("public/phase/card-data.json"), read("coverage-data.json"));
  const file = indexFile(build);
  // Prima da un'altra parte: chi lo legge nel frattempo non ne trova uno a metà.
  writeFileSync(`${file}.${process.pid}`, JSON.stringify(index));
  renameSync(`${file}.${process.pid}`, file);
}
