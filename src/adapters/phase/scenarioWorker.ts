// Web Worker che costruisce una partita nel motore. Sta in un worker perché occupa il processore per
// qualche secondo, e perché chiuderlo è l'unico modo di liberare la memoria del motore.
import { ScenarioError, type ScenarioProblem } from "../../ports/ScenarioLoader.ts";
import { buildScenario, type Engine } from "./scenarioBuilder.ts";
import type { ScenarioPlan } from "./scenarioPlan.ts";

export type WorkerAnswer = { state: string } | { problems: readonly ScenarioProblem[] } | { failure: string };

// Indirizzo completo: con uno relativo Vite proverebbe a includere nell'app il file della build di phase.rs.
const file = (name: string) => new URL(`/phase/${name}`, location.origin).href;

async function loadEngine(): Promise<Engine> {
  const [engine, cards] = await Promise.all([
    import(/* @vite-ignore */ file("engine/engine_wasm.js")).then(async (module) => { await module.default(); return module; }),
    fetch(file("card-data.json")).then((response) => response.arrayBuffer()),
  ]);
  engine.load_card_database(new Uint8Array(cards));
  return engine;
}

async function build(plan: ScenarioPlan): Promise<WorkerAnswer> {
  try {
    return { state: buildScenario(await loadEngine(), plan) };
  } catch (error) {
    if (error instanceof ScenarioError) return { problems: error.problems };
    return { failure: error instanceof Error ? error.message : String(error) };
  }
}

onmessage = async ({ data }: MessageEvent<ScenarioPlan>) => postMessage(await build(data));
