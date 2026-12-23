// Prende il posto di `@wasm/engine` nella build della UI di phase.rs: stato e azioni legali letti
// dalla UI sono sempre quelli di chi deve agire, invece che del posto 0.
import * as engine from "@wasm/engine-upstream";
export * from "@wasm/engine-upstream";
export { default } from "@wasm/engine-upstream";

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
