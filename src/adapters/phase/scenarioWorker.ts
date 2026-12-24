// Web Worker che costruisce una partita nel motore. Sta in un worker perché occupa il processore per
// qualche secondo, e perché chiuderlo è l'unico modo di liberare la memoria del motore.
import { ScenarioError, type ScenarioProblem } from "../../ports/ScenarioLoader.ts";
import { COMMON, gameCards, type GameCards, SHARDS_DIR, shardFile } from "./cardShards.ts";
import { buildScenario, type Engine } from "./scenarioBuilder.ts";
import type { ScenarioPlan } from "./scenarioPlan.ts";

export type WorkerAnswer = { state: string; cards: GameCards } | { problems: readonly ScenarioProblem[] } | { failure: string };

// Indirizzo completo: con uno relativo Vite proverebbe a includere nell'app il file della build di phase.rs.
const url = (file: string) => new URL(file, location.origin).href;

/** Il computer che serve l'app non risponde, o non c'è rete. */
const OFFLINE = "Questa carta non è ancora sul telefono, e il computer non risponde. L'app scarica tutte le carte quando la si apre con npm run phone attivo: fino a quando, sotto l'elenco delle carte, dice che funziona anche senza il computer.";

/**
 * Un file dei dati delle carte, compresso. Il service worker li scarica tutti all'installazione dell'app, quindi la rete
 * serve solo se quel download non è finito.
 */
async function readShard(name: string): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(url(`/${SHARDS_DIR}/${shardFile(name)}`));
  } catch {
    throw new Error(OFFLINE);
  }
  // Nessuna carta conosciuta ha un oracle id che comincia così: il motore rifiuterà quella del board.
  if (response.status === 404 && name !== COMMON) return {};
  if (response.status === 404) throw new Error("Mancano i dati delle carte: serve npm run setup:phase.");
  // Con npm run phone fermo, l'indirizzo del tunnel risponde ancora, ma con un errore di Cloudflare (530).
  if (response.status >= 500) throw new Error(OFFLINE);
  if (!response.ok) throw new Error(`I dati delle carte non si scaricano (${response.status}).`);
  return new Response(response.body!.pipeThrough(new DecompressionStream("gzip"))).json();
}

async function startEngine(): Promise<Engine & { load_card_database(bytes: Uint8Array): number }> {
  const engine = await import(/* @vite-ignore */ url("/phase/engine/engine_wasm.js"));
  await engine.default();
  return engine;
}

async function build(plan: ScenarioPlan): Promise<WorkerAnswer> {
  try {
    const [engine, cards] = await Promise.all([startEngine(), gameCards(plan.cards.map(({ oracleId }) => oracleId), readShard)]);
    engine.load_card_database(new TextEncoder().encode(cards.cards));
    return { state: buildScenario(engine, plan), cards };
  } catch (error) {
    if (error instanceof ScenarioError) return { problems: error.problems };
    return { failure: error instanceof Error ? error.message : String(error) };
  }
}

onmessage = async ({ data }: MessageEvent<ScenarioPlan>) => postMessage(await build(data));
