// npm run phone:profile: memoria, CPU e GPU dell'app sul telefono, durante una partita con un board di prova.
// Serve un telefono Android collegato con il cavo, con il debug USB, e l'app aperta da npm run phone. Istruzioni e
// significato dei numeri in PROFILING.md. Il board del telefono si salva prima e si rimette alla fine.
// Opzioni, per vedere quanto costa la grafica di phase.rs; le preferenze cambiate tornano com'erano alla fine:
//   --vfx full|reduced|minimal   la qualità degli effetti nelle preferenze di phase.rs (minimal ferma lo sfondo 3D)
//   --reduced-motion             come se il telefono chiedesse meno animazioni (prefers-reduced-motion)
//   --mute                       musica spenta
import { readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import { cardOf, type CardRow } from "../../src/adapters/phase/cardIndex.ts";
import { localBoardRepository } from "../../src/adapters/storage/localBoardRepository.ts";
import { newBoard, placeCard } from "../../src/domain/board.ts";
import { activeBuildDir } from "../phase/build-dir.ts";
import { adb, adbStream, connectBrowser, disconnectBrowser, openAppTab, type Tab } from "./devtools.ts";

const { values: options } = parseArgs({
  options: { vfx: { type: "string" }, "reduced-motion": { type: "boolean" }, mute: { type: "boolean" } },
});
const KEY = "mtg-arbiter:board";
const PREFERENCES = "phase-preferences";
const PLAYERS = 4;
const CARDS = 48;
/** Il kernel conta il tempo di CPU in centesimi di secondo (CLK_TCK). */
const TICKS = 100;
const SAMPLE = 0.5;

/** Il board delle misure in ARCHITECTURE_NOTES.md, sezione 6.7: 48 carte comuni sul Battlefield, 12 per giocatore. */
function testBoard(): string {
  const rows = JSON.parse(readFileSync(path.join(activeBuildDir(), "public/cards.json"), "utf8")) as CardRow[];
  const picks = rows.filter(([, , types]) => /^(Creature|Artifact|Enchantment|Basic Land)/.test(types) && !/Aura|Equipment/.test(types));
  let board = newBoard();
  for (const [i, row] of picks.slice(0, CARDS).entries()) board = placeCard(board, cardOf(row), i % PLAYERS, "battlefield");
  let saved = "";
  localBoardRepository({ getItem: () => null, setItem: (_key, value) => (saved = value) }).save(board);
  return saved;
}

type Process = { pid: string; rss: number; ticks: number; name: string };
type Sample = { at: number; phase: string; gpu: number; processes: Process[] };

/** Ogni mezzo secondo, dal telefono: carico della GPU, e per ogni processo del browser memoria e tempo di CPU. */
function sampler(app: string, samples: Sample[], phase: () => string) {
  const command = [
    "while true; do",
    'echo "@ $(cat /sys/class/kgsl/kgsl-3d0/gpu_busy_percentage 2>/dev/null)";',
    `ps -A -o PID,RSS,NAME | grep "${app}" | while read p r n; do`,
    // utime e stime, dopo il nome del processo tra parentesi
    `echo "$p $r $(sed 's/.*) //' /proc/$p/stat 2>/dev/null | cut -d' ' -f12,13) $n"; done;`,
    `sleep ${SAMPLE}; done`,
  ].join(" ");
  const child = adbStream(command);
  let buffer = "";
  child.stdout!.on("data", (chunk: Buffer) => {
    buffer += chunk;
    const blocks = buffer.split("@ ");
    buffer = blocks.pop()!;
    for (const block of blocks) {
      const [gpu, ...lines] = block.trim().split("\n");
      const processes = lines.flatMap((line) => {
        const [pid, rss, utime, stime, name] = line.trim().split(/\s+/);
        return pid && name ? [{ pid, rss: Number(rss) / 1024, ticks: Number(utime) + Number(stime), name }] : [];
      });
      if (processes.length) samples.push({ at: Date.now(), phase: phase(), gpu: Number.parseInt(gpu ?? "") || 0, processes });
    }
  });
  return () => child.kill();
}

function role(name: string, app: string): string {
  if (name.includes("sandboxed_process")) return "renderer";
  if (name.includes("privileged_process")) return "GPU";
  return name === app ? "browser" : "app installata";
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function until(tab: Tab, expression: string, ms: number, what: string): Promise<void> {
  for (const end = Date.now() + ms; Date.now() < end; await wait(250)) {
    try {
      if (await tab.evaluate<boolean>(expression)) return;
    } catch {
      // la pagina si sta caricando
    }
  }
  throw new Error(`Non arriva: ${what}`);
}

/** La memoria lineare dei moduli WASM e lo heap JavaScript di ogni worker della pagina, iframe compreso. */
async function workers(tab: Tab): Promise<string[]> {
  const sessions: { id: string; url: string }[] = [];
  tab.on("Target.attachedToTarget", (params) => {
    const info = params.targetInfo as { type: string; url: string };
    if (info.type === "worker") sessions.push({ id: params.sessionId as string, url: info.url });
  });
  await tab.send("Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: false, flatten: true });
  await wait(1000);
  const lines = [];
  for (const { id, url } of sessions) {
    const { result } = await tab.send<{ result: { objectId: string } }>("Runtime.evaluate", { expression: "WebAssembly.Memory.prototype" }, id);
    const { objects } = await tab.send<{ objects: { objectId: string } }>("Runtime.queryObjects", { prototypeObjectId: result.objectId }, id);
    const { result: sizes } = await tab.send<{ result: { value: number[] } }>(
      "Runtime.callFunctionOn",
      { objectId: objects.objectId, functionDeclaration: "function () { return this.map((m) => m.buffer.byteLength); }", returnByValue: true },
      id,
    );
    const { usedSize } = await tab.send<{ usedSize: number }>("Runtime.getHeapUsage", {}, id);
    const wasm = sizes.value.map((n) => `${mb(n / 2 ** 20)}`).join(" + ") || "nessuna";
    lines.push(`  ${new URL(url).pathname}: memoria WASM ${wasm}, heap JS ${mb(usedSize / 2 ** 20)}`);
  }
  return lines;
}

const mb = (n: number) => `${Math.round(n)} MB`;

/** Memoria massima per fase: il browser in tutto e il processo più grande, che è il renderer dell'app. */
function peaks(samples: Sample[]): string[] {
  const phases = new Map<string, { total: number; largest: number }>();
  for (const { phase, processes } of samples) {
    const peak = phases.get(phase) ?? { total: 0, largest: 0 };
    peak.total = Math.max(peak.total, processes.reduce((sum, { rss }) => sum + rss, 0));
    peak.largest = Math.max(peak.largest, ...processes.map(({ rss }) => rss));
    phases.set(phase, peak);
  }
  return [...phases].map(([phase, { total, largest }]) => `  ${phase}: processo dell'app ${mb(largest)}, browser in tutto ${mb(total)}`);
}

/** CPU di ogni processo (100% è un core intero) e GPU, in media sui campioni di una fase. */
function load(samples: Sample[], phase: string, app: string): string[] {
  const window = samples.filter((sample) => sample.phase === phase);
  const first = window[0];
  const last = window.at(-1);
  if (!first || !last || last.at === first.at) return [`  ${phase}: troppo pochi campioni`];
  const seconds = (last.at - first.at) / 1000;
  const lines = [];
  for (const end of last.processes) {
    const start = first.processes.find(({ pid }) => pid === end.pid);
    if (!start) continue;
    const cpu = ((end.ticks - start.ticks) / TICKS / seconds) * 100;
    if (cpu >= 0.5) lines.push(`    ${role(end.name, app)} ${end.pid} (${mb(end.rss)}): CPU ${cpu.toFixed(1)}%`);
  }
  const gpu = window.reduce((sum, sample) => sum + sample.gpu, 0) / window.length;
  return [`  ${phase}, ${seconds.toFixed(0)} s: GPU ${gpu.toFixed(1)}%`, ...(lines.length ? lines : ["    nessun processo sopra lo 0,5% di CPU"])];
}

const browser = connectBrowser();
const tab = await openAppTab();
const original = await tab.evaluate<string | null>(`localStorage.getItem(${JSON.stringify(KEY)})`);
const preferences = await tab.evaluate<string | null>(`localStorage.getItem(${JSON.stringify(PREFERENCES)})`);
const backup = path.join(os.tmpdir(), `mtg-arbiter-board-${Date.now()}.json`);
writeFileSync(backup, original ?? "");
console.log(`${browser.name} su ${adb("shell", "getprop ro.product.model").trim()}. Board del telefono salvato in ${backup}.`);

const samples: Sample[] = [];
let phase = "avvio";
const stop = sampler(browser.app, samples, () => phase);
const report: string[] = [];
try {
  await tab.evaluate(`localStorage[${JSON.stringify(KEY)}] = ${JSON.stringify(testBoard())}`);
  if (preferences && (options.vfx || options.mute)) {
    const changed = JSON.parse(preferences) as { state: Record<string, unknown> };
    if (options.vfx) changed.state.vfxQuality = options.vfx;
    if (options.mute) changed.state.musicMuted = true;
    await tab.evaluate(`localStorage[${JSON.stringify(PREFERENCES)}] = ${JSON.stringify(JSON.stringify(changed))}`);
  }
  if (options["reduced-motion"]) {
    await tab.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  }
  report.push(`Opzioni: ${JSON.stringify(options)}`);
  await tab.send("Page.reload");
  await until(tab, `!!document.querySelector("aside input[type=search]:enabled")`, 60_000, "il Builder");
  await wait(3000);
  phase = "Builder fermo";
  await wait(10_000);

  phase = "costruzione";
  const start = Date.now();
  await tab.evaluate(`[...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "Avvia simulazione").click()`);
  await until(tab, `!!document.querySelector("main iframe")`, 120_000, "l'iframe della partita");
  const built = Date.now();
  phase = "tavolo";
  const image = `document.querySelector("main iframe")?.contentDocument?.querySelector('img[src*="cards.scryfall.io"]')`;
  await until(tab, `!!${image}`, 180_000, "il tavolo");
  const ready = Date.now();
  await wait(3000);
  phase = "partita ferma";
  await wait(20_000);
  phase = "fine";

  const heap = await tab.evaluate<number[]>(
    `[window, document.querySelector("main iframe").contentWindow].map((w) => Math.round(w.performance.memory?.usedJSHeapSize / 2 ** 20))`,
  );
  report.push(
    `Costruzione ${((built - start) / 1000).toFixed(1)} s, tavolo pronto dopo ${((ready - built) / 1000).toFixed(1)} s.`,
    "Memoria, al picco:",
    ...peaks(samples.filter((sample) => sample.phase !== "avvio" && sample.phase !== "fine")),
    `Heap JavaScript: pagina ${heap[0]} MB, iframe ${heap[1]} MB. Worker:`,
    ...(await workers(tab)),
    "Carico:",
    ...load(samples, "Builder fermo", browser.app),
    ...load(samples, "partita ferma", browser.app),
  );
} finally {
  stop();
  const key = JSON.stringify(KEY);
  await tab.evaluate(original === null ? `localStorage.removeItem(${key})` : `localStorage[${key}] = ${JSON.stringify(original)}`);
  if (preferences) await tab.evaluate(`localStorage[${JSON.stringify(PREFERENCES)}] = ${JSON.stringify(preferences)}`);
  await tab.send("Emulation.setEmulatedMedia", { features: [] });
  await tab.send("Page.reload");
  tab.close();
  disconnectBrowser();
}
console.log(report.join("\n"));
console.log("Il board e le preferenze di phase.rs sul telefono sono tornati quelli di prima.");
