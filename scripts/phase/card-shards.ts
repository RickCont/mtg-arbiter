// Divide i dati delle carte di una build di phase.rs nei file di <build>/public/card-shards: una partita scarica,
// e tiene in memoria, solo quelli delle sue carte. Vedi src/adapters/phase/cardShards.ts.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { COMMON, SHARDS_DIR, splitCards } from "../../src/adapters/phase/cardShards.ts";
import { BUILDING_CARDS } from "../../src/adapters/phase/scenarioBuilder.ts";
import { ROOT } from "./build-dir.ts";

const SOURCES = [import.meta.filename, path.join(ROOT, "src/adapters/phase/cardShards.ts"), path.join(ROOT, "src/adapters/phase/scenarioBuilder.ts")];
const shardsDir = (build: string) => path.join(build, "public", SHARDS_DIR);
/** Si scrive per ultimo: se c'è, la cartella è completa. */
const commonFile = (dir: string) => path.join(dir, `${COMMON}.json`);

/** Divide i dati se non è ancora stato fatto, o se è cambiato il codice che li divide. */
export function ensureCardShards(build: string): void {
  const done = commonFile(shardsDir(build));
  if (existsSync(done) && SOURCES.every((source) => statSync(source).mtimeMs < statSync(done).mtimeMs)) return;
  // In un processo a parte: leggere i dati di phase.rs occupa più di 1 GB di memoria.
  execFileSync(process.execPath, [import.meta.filename, build], { stdio: "inherit" });
}

if (process.argv[1] === import.meta.filename) {
  const build = process.argv[2]!;
  const read = (file: string) => JSON.parse(readFileSync(path.join(build, "public/phase", file), "utf8"));
  const { shards, common } = splitCards(read("card-data.json"), read("scryfall-data.json"), BUILDING_CARDS);
  // Prima da un'altra parte: chi legge nel frattempo trova la cartella vecchia, o quella nuova completa.
  const dir = shardsDir(build);
  const next = `${dir}.${process.pid}`;
  mkdirSync(next, { recursive: true });
  for (const [prefix, shard] of shards) writeFileSync(path.join(next, `${prefix}.json`), JSON.stringify(shard));
  writeFileSync(commonFile(next), JSON.stringify(common));
  rmSync(dir, { recursive: true, force: true });
  renameSync(next, dir);
}
