// Web Worker che costruisce una partita nel motore. Sta in un worker perché occupa il processore per
// qualche secondo, e perché chiuderlo è l'unico modo di liberare la memoria del motore.
import { ScenarioError, type ScenarioProblem } from "../../ports/ScenarioLoader.ts";
import { COMMON, gameCards, type GameCards, SHARDS_DIR } from "./cardShards.ts";
import { buildScenario, type Engine } from "./scenarioBuilder.ts";
import type { ScenarioPlan } from "./scenarioPlan.ts";

export type WorkerAnswer = { state: string; cards: GameCards } | { problems: readonly ScenarioProblem[] } | { failure: string };

// Indirizzo completo: con uno relativo Vite proverebbe a includere nell'app il file della build di phase.rs.
const url = (file: string) => new URL(file, location.origin).href;

/** Un file dei dati delle carte. Il service worker tiene quelli già scaricati, quindi la rete serve solo per le carte nuove. */
async function readShard(name: string): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(url(`/${SHARDS_DIR}/${name}.json`));
  } catch {
    throw new Error("Per le carte mai usate prima serve la rete: phase.rs deve scaricarne le regole.");
  }
  // Nessuna carta conosciuta ha un oracle id che comincia così: il motore rifiuterà quella del board.
  if (response.status === 404 && name !== COMMON) return {};
  if (!response.ok) throw new Error(`I dati delle carte non si scaricano (${response.status}): serve npm run setup:phase.`);
  return response.json();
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
