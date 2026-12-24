// Prende il posto di `@wasm/engine` nella build della UI di phase.rs: stato e azioni legali letti
// dalla UI sono sempre quelli di chi deve agire, invece che del posto 0. Le partite che la UI rilegge,
// all'apertura e con l'Undo, tornano al motore senza i numeri rovinati da JavaScript.
import * as engine from "@wasm/engine-upstream";
import { serveGameCards } from "./gameCards";
import { repairState } from "./stateJson";
export * from "@wasm/engine-upstream";
export { default } from "@wasm/engine-upstream";

// Il worker del motore carica questo modulo prima di chiedere le regole delle carte: riceverà solo quelle della partita.
serveGameCards(globalThis);

type State = { derived?: { unique_authorized_submitter?: number } } | null;

/** Chi deve agire secondo il motore; posto 0 quando non c'è nessuno (partita finita). */
const actingSeat = (state: State): number => state?.derived?.unique_authorized_submitter ?? 0;

export function get_game_state(): ReturnType<typeof engine.get_game_state> {
  const state = engine.get_game_state();
  const seat = actingSeat(state);
  return seat === 0 ? state : engine.get_filtered_game_state(seat);
}

export function get_legal_actions_for_viewer_js(
  _viewer: number,
): ReturnType<typeof engine.get_legal_actions_for_viewer_js> {
  return engine.get_legal_actions_for_viewer_js(actingSeat(engine.get_game_state()));
}

export const restore_game_state: typeof engine.restore_game_state = (json) => engine.restore_game_state(repairState(json));
export const import_game_state: typeof engine.import_game_state = (json) => engine.import_game_state(repairState(json));
export const undo_to_checkpoint: typeof engine.undo_to_checkpoint = (json, scope) => engine.undo_to_checkpoint(repairState(json), scope);
export const eligible_local_checkpoints: typeof engine.eligible_local_checkpoints = (checkpoints: string[]) =>
  engine.eligible_local_checkpoints(checkpoints.map(repairState));
