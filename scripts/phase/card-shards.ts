// Divide i dati delle carte di una build di phase.rs nei file di <build>/public/card-shards: una partita scarica,
// e tiene in memoria, solo quelli delle sue carte. Vedi src/adapters/phase/cardShards.ts.
// Gli stessi file, messi insieme in 16 pacchetti, sono ciò che il service worker scarica all'installazione dell'app.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { allShards, COMMON, type Pack, PACKS, SHARDS_DIR, shardFile, splitCards } from "../../src/adapters/phase/cardShards.ts";
import { BUILDING_CARDS } from "../../src/adapters/phase/scenarioBuilder.ts";
import { ROOT } from "./build-dir.ts";

const SOURCES = [import.meta.filename, path.join(ROOT, "src/adapters/phase/cardShards.ts"), path.join(ROOT, "src/adapters/phase/scenarioBuilder.ts")];
const shardsDir = (build: string) => path.join(build, "public", SHARDS_DIR);
/** Si scrive per ultimo: se c'è, la cartella è completa. */
const packsFile = (dir: string) => path.join(dir, PACKS);

/** Divide i dati se non è ancora stato fatto, o se è cambiato il codice che li divide. */
export function ensureCardShards(build: string): void {
  const done = packsFile(shardsDir(build));
  if (existsSync(done) && SOURCES.every((source) => statSync(source).mtimeMs < statSync(done).mtimeMs)) return;
  // In un processo a parte: leggere i dati di phase.rs occupa più di 1 GB di memoria.
  execFileSync(process.execPath, [import.meta.filename, build], { stdio: "inherit" });
}

/** Mette i file in pacchetti, uno per ogni prima lettera del nome, nell'ordine dei nomi. */
export function packShards(files: ReadonlyMap<string, Uint8Array>): { packs: Pack[]; contents: Map<string, Buffer> } {
  const groups = new Map<string, string[]>();
  for (const name of [...files.keys()].sort()) {
    const key = name[0]!;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(name);
  }
  const packs: Pack[] = [];
  const contents = new Map<string, Buffer>();
  for (const [key, names] of groups) {
    const shards: [string, number, number][] = [];
    let offset = 0;
    for (const name of names) {
      const length = files.get(name)!.length;
      shards.push([name, offset, length]);
      offset += length;
    }
    const file = `pack-${key}.bin`;
    packs.push({ file, size: offset, shards });
    contents.set(file, Buffer.concat(names.map((name) => files.get(name)!)));
  }
  return { packs, contents };
}

if (process.argv[1] === import.meta.filename) {
  const build = process.argv[2]!;
  const read = (file: string) => JSON.parse(readFileSync(path.join(build, "public/phase", file), "utf8"));
  const { shards, common } = splitCards(read("card-data.json"), read("scryfall-data.json"), BUILDING_CARDS);
  const files = new Map<string, Buffer>();
  const compress = (value: unknown) => gzipSync(JSON.stringify(value), { level: 9 });
  for (const name of new Set([...allShards(), ...shards.keys()])) files.set(name, compress(shards.get(name) ?? {}));
  files.set(COMMON, compress(common));
  const { packs, contents } = packShards(files);

  // Prima da un'altra parte: chi legge nel frattempo trova la cartella vecchia, o quella nuova completa.
  const dir = shardsDir(build);
  const next = `${dir}.${process.pid}`;
  mkdirSync(next, { recursive: true });
  for (const [name, bytes] of files) writeFileSync(path.join(next, shardFile(name)), bytes);
  for (const [file, bytes] of contents) writeFileSync(path.join(next, file), bytes);
  writeFileSync(packsFile(next), JSON.stringify(packs));
  rmSync(dir, { recursive: true, force: true });
  renameSync(next, dir);
}
