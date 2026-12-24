import { type ScenarioLoader, ScenarioError } from "../../ports/ScenarioLoader.ts";
import { preparePreferences, saveGame } from "./handoff.ts";
import { planScenario, type ScenarioPlan } from "./scenarioPlan.ts";
import type { WorkerAnswer } from "./scenarioWorker.ts";
import { saveGameCards } from "./simulator/gameCards.ts";

/** Costruisce la partita nel motore di phase.rs e la lascia dove la sua UI la troverà. */
export const phaseScenarioLoader: ScenarioLoader = {
  async load(board, signal) {
    const answer = await askWorker(planScenario(board), signal);
    if ("problems" in answer) throw new ScenarioError(answer.problems);
    if ("failure" in answer) throw new Error(answer.failure);
    const id = Date.now().toString(36); // crypto.randomUUID manca sulle pagine aperte dal telefono senza https
    // La UI di phase.rs leggerà solo i dati delle carte di questa partita, invece di tutti.
    await Promise.all([saveGame(id, JSON.parse(answer.state)), saveGameCards(answer.cards)]);
    signal?.throwIfAborted();
    preparePreferences(localStorage);
    return { id, players: board.players.length };
  },
};

/** Il worker si chiude comunque vada: aperto, terrebbe occupata la memoria del motore. */
async function askWorker(plan: ScenarioPlan, signal: AbortSignal | undefined): Promise<WorkerAnswer> {
  signal?.throwIfAborted();
  const worker = new Worker(new URL("./scenarioWorker.ts", import.meta.url), { type: "module" });
  try {
    return await new Promise((resolve, reject) => {
      worker.onmessage = ({ data }: MessageEvent<WorkerAnswer>) => resolve(data);
      worker.onerror = ({ message }) => reject(new Error(message || "Il motore di phase.rs non si è avviato."));
      signal?.addEventListener("abort", () => reject(signal.reason));
      worker.postMessage(plan);
    });
  } finally {
    worker.terminate();
  }
}
