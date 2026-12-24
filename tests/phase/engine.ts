// Il motore di phase.rs in Node, con cui i test costruiscono un board e lo giocano.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { gunzipSync } from "node:zlib";
import { activeBuildDir } from "../../scripts/phase/build-dir.ts";
import { assembleGameCards, type GameCards, SHARDS_DIR, shardFile } from "../../src/adapters/phase/cardShards.ts";
import { buildScenario } from "../../src/adapters/phase/scenarioBuilder.ts";
import { planScenario } from "../../src/adapters/phase/scenarioPlan.ts";
import { repairState } from "../../src/adapters/phase/simulator/stateJson.ts";
import type { BoardState } from "../../src/domain/board.ts";

// Lo stato del motore ha centinaia di campi e non ha tipi pubblicati: qui interessano pochi valori.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Json = any;

export const BUILD = activeBuildDir();
export const SITE = path.join(BUILD, "public/phase");
export const readJson = (file: string): Json => JSON.parse(readFileSync(file, "utf8"));

const engineFile = (name: string) => path.join(SITE, "engine", name);
export const wasm: Json = await import(/* @vite-ignore */ pathToFileURL(engineFile("engine_wasm.js")).href);
wasm.initSync({ module: readFileSync(engineFile("engine_wasm_bg.wasm")) });

/** Tutte le carte di phase.rs, come le caricava l'app prima di dividerle. */
export const loadAllCards = () => wasm.load_card_database(readFileSync(path.join(SITE, "card-data.json")));
loadAllCards();

/** Le carte che l'app darebbe al motore per una partita con queste carte, lette dai file della build. */
export function cardsFor(oracleIds: readonly string[]): GameCards {
  const files = new Map<string, unknown>();
  for (;;) {
    const result = assembleGameCards(oracleIds, files);
    if (!("missing" in result)) return result;
    for (const file of result.missing) {
      const shard = path.join(BUILD, "public", SHARDS_DIR, shardFile(file));
      files.set(file, existsSync(shard) ? JSON.parse(gunzipSync(readFileSync(shard)).toString()) : {}); // come il 404 per il worker
    }
  }
}

export const state = (): Json => JSON.parse(wasm.export_game_state_json()).state;

/**
 * Prepara il board con le sole carte che l'app gli darebbe, e lo riapre come farà la UI di phase.rs, dopo un
 * passaggio per JavaScript. Il motore resta pronto a giocarlo, sempre con quelle carte.
 */
export function play(board: BoardState): Json {
  const plan = planScenario(board);
  wasm.load_card_database(new TextEncoder().encode(cardsFor(plan.cards.map(({ oracleId }) => oracleId)).cards));
  const json = buildScenario(wasm, plan);
  wasm.clear_game_state();
  wasm.restore_game_state(repairState(JSON.stringify(JSON.parse(json))));
  return state();
}

export function submit(seat: number, action: Json): Json {
  const answer = wasm.submit_action(seat, action);
  if (answer.status !== "applied") throw new Error(`${JSON.stringify(action)}: ${JSON.stringify(answer)}`);
  return answer.result;
}

/** Chi ha la priorità passa. */
export const pass = (): Json => submit(state().waiting_for.data.player, { type: "PassPriority" });

/** Le azioni che un giocatore può fare con un certo oggetto. */
export const actionsWith = (seat: number, object_id: number): Json[] =>
  wasm.get_legal_actions_for_viewer_js(seat).actions.filter(({ data }: Json) => data?.object_id === object_id || data?.source_id === object_id);

/** L'oggetto del motore con quel nome, che deve essere uno solo. */
export function objectNamed(name: string): Json {
  const found = Object.values<Json>(state().objects).filter((object) => object.name === name);
  if (found.length !== 1) throw new Error(`${found.length} oggetti si chiamano ${name}`);
  return found[0];
}
