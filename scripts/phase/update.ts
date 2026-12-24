// Porta phase.rs a una nuova versione, oppure installa quella registrata nel repository.
//
//   npm run update:phase               ultimo commit di phase.rs
//   npm run update:phase -- v0.148.0   commit, tag o ramo preciso
//   npm run setup:phase                versione registrata: su un nuovo computer, o quando cambiano
//                                      i file che entrano nella build (vedi inputs.sh)
//
// La compilazione avviene su GitHub Actions. Finché i test non passano non viene registrato niente:
// in caso di errore resta in uso la versione precedente.
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import version from "../../src/adapters/phase/version.json" with { type: "json" };
import { buildDir, BUILDS, ROOT, type BuildId } from "./build-dir.ts";
import { checkPatches } from "./patches.ts";

const WORKFLOW = "phase-build.yml";
const VERSION_FILE = "src/adapters/phase/version.json";
const VENDOR = path.join(ROOT, "vendor/phase");

const run = (command: string, args: string[], cwd = ROOT): string =>
  execFileSync(command, args, { cwd, encoding: "utf8", stdio: "pipe", maxBuffer: 1 << 26 }).trim();
const git = (...args: string[]) => run("git", args);
const vendor = (...args: string[]) => run("git", args, VENDOR);
const gh = (...args: string[]) => run("gh", args);
const inputsOf = (...ref: string[]) => run("sh", ["scripts/phase/inputs.sh", ...ref]);
const short = (commit: string) => commit.slice(0, 7);

/** Verifica che GitHub abbia gli stessi file della build, altrimenti compilerebbe altro. */
function ensurePublished(branch: string, inputs: string): void {
  try {
    git("fetch", "--quiet", "--no-recurse-submodules", "origin", branch);
  } catch {
    throw new Error(`Il ramo ${branch} non è su GitHub: serve prima git push.`);
  }
  if (inputsOf("FETCH_HEAD") !== inputs) {
    throw new Error("I file della build su GitHub sono diversi da quelli locali: serve prima git push.");
  }
}

interface Job {
  name: string;
  status: string;
  conclusion: string;
}

/** Attende la fine della compilazione, mostrando come avanza. */
async function waitFor(id: string): Promise<void> {
  const shown = new Map<string, string>();
  for (let failures = 0; ; await sleep(20_000)) {
    let view: { status: string; conclusion: string; url: string; jobs: Job[] };
    try {
      view = JSON.parse(gh("run", "view", id, "--json", "status,conclusion,url,jobs"));
      failures = 0;
    } catch (error) {
      if (++failures > 5) throw error; // la rete può mancare per un po'
      continue;
    }
    for (const { name, status, conclusion } of view.jobs) {
      const state = conclusion || status;
      if (shown.get(name) !== state) console.log(`  ${name}: ${STATES[state] ?? state}`);
      shown.set(name, state);
    }
    if (view.status !== "completed") continue;
    if (view.conclusion === "success") return;
    const log = gh("run", "view", id, "--log-failed").split("\n").slice(-20);
    const text = log.map((line) => line.split("\t").at(-1)!.replace(/^\S+Z /, "  ")).join("\n");
    throw new Error(`La compilazione su GitHub non è riuscita: ${view.url}\n${text}`);
  }
}
const STATES: Record<string, string> = {
  queued: "in coda",
  in_progress: "in corso",
  success: "fatto",
  failure: "non riuscito",
  skipped: "saltato",
  cancelled: "annullato",
};

/** Restituisce l'esecuzione di GitHub Actions che ha prodotto la build: già pronta, in corso o nuova. */
async function compile(build: BuildId, artifact: string): Promise<string> {
  const ready = gh("api", `repos/{owner}/{repo}/actions/artifacts?name=${artifact}`, "-q",
    "[.artifacts[] | select(.expired | not)][0].workflow_run.id // empty");
  if (ready) return ready;

  const branch = git("branch", "--show-current");
  ensurePublished(branch, build.inputs);
  const title = `phase.rs ${build.commit}`;
  const head = git("rev-parse", "FETCH_HEAD");
  const runs: { databaseId: number; displayTitle: string; status: string; headSha: string }[] = JSON.parse(
    gh("run", "list", "--workflow", WORKFLOW, "--limit", "20", "--json", "databaseId,displayTitle,status,headSha"));
  const running = runs.find((r) => r.displayTitle === title && r.headSha === head && r.status !== "completed");
  const url = running ? `runs/${running.databaseId}` : gh("workflow", "run", WORKFLOW, "--ref", branch, "-f", `commit=${build.commit}`);
  const id = /runs\/(\d+)/.exec(url)?.[1];
  if (!id) throw new Error(`Compilazione avviata, ma GitHub non ne ha restituito l'indirizzo: ${url}`);
  console.log(`Compilazione su GitHub Actions (25-30 minuti se il commit è nuovo): ${running ? "già in corso" : url}`);
  await waitFor(id);
  return id;
}

/** Porta in .phase/ la build richiesta, se non c'è già, e ne restituisce la cartella. */
async function obtain(build: BuildId): Promise<string> {
  const dir = buildDir(build);
  if (existsSync(dir)) return dir;
  const artifact = `phase-${build.commit}-${build.inputs}`;
  const id = await compile(build, artifact);
  console.log("Scaricamento della build...");
  const partial = `${dir}.partial`;
  rmSync(partial, { recursive: true, force: true });
  gh("run", "download", id, "--name", artifact, "--dir", partial);
  renameSync(partial, dir);
  return dir;
}

/** Registra la versione in un commit che contiene solo l'aggiornamento. Se non riesce, annulla tutto. */
function record(build: BuildId, dir: string): void {
  const { date } = JSON.parse(readFileSync(path.join(dir, "build.json"), "utf8"));
  const versionFile = path.join(ROOT, VERSION_FILE);
  const before = readFileSync(versionFile);
  try {
    vendor("checkout", "--quiet", "--detach", build.commit);
    writeFileSync(versionFile, `${JSON.stringify({ commit: build.commit, date, inputs: build.inputs }, null, 2)}\n`);
    if (!git("status", "--porcelain", "--", "vendor/phase", VERSION_FILE)) return;
    const message = `build: ${build.commit === version.commit ? "rebuild phase.rs" : "update phase.rs to"} ${short(build.commit)}`;
    git("commit", "--quiet", "-m", message, "--", "vendor/phase", VERSION_FILE);
    console.log(`Commit creato: ${message}`);
  } catch (error) {
    writeFileSync(versionFile, before);
    vendor("checkout", "--quiet", "--detach", version.commit);
    throw error;
  }
}

/** Il comando per riprovare con lo stesso commit: senza indicarlo si passerebbe all'ultimo, da compilare da capo. */
let retry = "";

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const setup = args.includes("--setup");
  // Senza --depth, se phase.rs è andato avanti, git ne scarica tutta la storia: più di 1 GB.
  if (!existsSync(path.join(VENDOR, ".git"))) git("submodule", "update", "--init", "--depth", "1", "vendor/phase");
  if (vendor("status", "--porcelain")) {
    throw new Error("vendor/phase contiene modifiche fatte a mano: va riportato allo stato originale.");
  }

  const inputs = inputsOf();
  const commit = setup ? version.commit : gh("api", `repos/phase-rs/phase/commits/${args[0] ?? "main"}`, "-q", ".sha");
  const build = { commit, inputs };
  const previous = buildDir(version);
  if (buildDir(build) === previous && existsSync(previous)) {
    console.log(`phase.rs ${short(commit)} è già in uso.`);
    return;
  }
  console.log(commit === version.commit ? `Installazione di phase.rs ${short(commit)}` : `phase.rs: ${short(version.commit)} → ${short(commit)}`);

  retry = `\nPer riprovare: npm run ${setup ? "setup:phase" : `update:phase -- ${short(commit)}`}`;

  // Con setup:phase, o riprovando, il commit c'è già: richiederlo a GitHub costerebbe mezzo minuto.
  const present = spawnSync("git", ["cat-file", "-e", `${commit}^{commit}`], { cwd: VENDOR }).status === 0;
  if (!present) vendor("fetch", "--quiet", "--depth", "1", "origin", commit);
  checkPatches(VENDOR, commit, path.join(ROOT, "patches"));
  const dir = await obtain(build);

  const tests = spawnSync("npm", ["run", "test:phase"], { cwd: ROOT, stdio: "inherit", env: { ...process.env, PHASE_BUILD: dir } });
  if (tests.status !== 0) throw new Error(`I test non passano con phase.rs ${short(commit)}. La build provata è in ${path.relative(ROOT, dir)}.`);

  record(build, dir);
  // Resta anche la versione precedente, per poter tornare indietro senza riscaricarla.
  for (const name of readdirSync(BUILDS)) {
    const other = path.join(BUILDS, name);
    if (other !== dir && other !== previous) rmSync(other, { recursive: true, force: true });
  }
  console.log(`phase.rs ${short(commit)} è in uso.`);
}

try {
  await main();
} catch (error) {
  const { stderr, message } = error as { stderr?: string; message: string };
  console.error(`\n${stderr?.trim() || message}\n\nResta in uso phase.rs ${short(version.commit)}.${retry}`);
  process.exitCode = 1;
}
