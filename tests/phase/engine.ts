// Il motore di phase.rs in Node, più le poche operazioni che servono ai test per costruire un board.
// Dalla Milestone 3 il board lo costruirà PhaseScenarioLoader.
import { readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { activeBuildDir } from "../../scripts/phase/build-dir.ts";

// Lo stato del motore ha centinaia di campi e non ha tipi pubblicati: qui interessano pochi valori.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Json = any;

export const BUILD = activeBuildDir();
export const SITE = path.join(BUILD, "public/phase");
export const readJson = (file: string): Json => JSON.parse(readFileSync(file, "utf8"));

const engineFile = (name: string) => path.join(SITE, "engine", name);
export const wasm: Json = await import(/* @vite-ignore */ pathToFileURL(engineFile("engine_wasm.js")).href);
wasm.initSync({ module: readFileSync(engineFile("engine_wasm_bg.wasm")) });
wasm.load_card_database(readFileSync(path.join(SITE, "card-data.json")));

export const state = (): Json => JSON.parse(wasm.export_game_state_json()).state;

export function submit(seat: number, action: Json): Json {
  const answer = wasm.submit_action(seat, action);
  if (answer.status !== "applied") throw new Error(`${JSON.stringify(action)}: ${JSON.stringify(answer)}`);
  return answer.result;
}

export const debug = (type: string, data?: Json): Json => submit(0, { type: "Debug", data: { type, data } });

const COMMANDERS = [
  ["Krenko, Mob Boss"],
  ["Omnath, Locus of Mana"],
  ["Talrand, Sky Summoner"],
  ["Sheoldred, Whispering One"],
  ["Kozilek, Butcher of Truth"],
  ["Thrasios, Triton Hero", "Tymna the Weaver"],
];

/** Avvia una partita Commander e ne restituisce la risposta, anche se è un rifiuto. */
export function initialize(players: number, commanders = COMMANDERS): Json {
  const [player, opponent, ...others] = commanders.slice(0, players).map((commander) => ({
    main_deck: Array(100 - commander.length).fill("Wastes"),
    commander,
  }));
  const format = wasm.getFormatRegistry().find((f: Json) => f.format === "Commander").default_config;
  return wasm.initialize_game({ player, opponent, ai_decks: others }, 7, format, null, players, 0);
}

/** Partita pronta per costruire il board: niente mulligan, mani vuote, ogni posto passa a mano. */
export function startGame(players: number, { active = 0, phase = "PreCombatMain" } = {}): void {
  const answer = initialize(players);
  if (answer.error) throw new Error(JSON.stringify(answer));
  debug("SetPhase", { phase, active_player: active });
  for (const player of state().players) {
    for (const id of player.hand) debug("MoveToZone", { object_id: id, to_zone: "Library", simulate: false });
  }
  for (let seat = 0; seat < players; seat++) {
    submit(seat, { type: "SetPriorityPassingMode", data: { mode: "FullControl" } });
  }
}

/** Crea una carta e ne restituisce l'id. */
export function create(card: string, owner: number, zone: string): number {
  const id = state().next_object_id;
  debug("CreateCard", { card_name: card, owner, zone, run_etb: false });
  return id;
}

export const commanderOf = (seat: number): number =>
  Object.values<Json>(state().objects).find((o) => o.is_commander && o.owner === seat).id;

/** Modifica lo stato esportato e lo fa rileggere al motore, per i campi che non hanno un comando. */
export function editState(edit: (state: Json) => void): void {
  const saved = JSON.parse(wasm.export_game_state_json());
  edit(saved.state);
  wasm.clear_game_state();
  wasm.import_game_state(JSON.stringify(saved));
}
