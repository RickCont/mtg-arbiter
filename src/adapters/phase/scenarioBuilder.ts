import { seatName } from "../../domain/board.ts";
import { ScenarioError, type ScenarioProblem } from "../../ports/ScenarioLoader.ts";
import type { PlannedCard, ScenarioPlan } from "./scenarioPlan.ts";
import { repairState } from "./simulator/stateJson.ts";

/** Le funzioni del motore WASM di phase.rs che servono per costruire una partita. */
export interface Engine {
  getFormatRegistry(): { format: string; default_config: object }[];
  initialize_game(decks: object, seed: number, format: object, match: null, players: number, first: number): { error?: boolean; reasons?: string[] };
  /** Se il motore si blocca, la risposta è una stringa. */
  submit_action(seat: number, action: object): string | { status: "applied" } | { status: "rejected"; rejection: { message: string } };
  get_legal_actions_for_viewer_js(seat: number): { actions: { type: string; data?: object }[] };
  export_game_state_json(): string;
  import_game_state(json: string): void;
  clear_game_state(): void;
}

/** Dello stato di phase.rs, che ha circa 130 campi, solo quelli letti o scritti qui. */
interface EngineState {
  phase: string;
  turn_number: number;
  next_object_id: number;
  waiting_for: { type: string; data: { player: number; winner?: number | null; legend_name?: string } };
  players: {
    hand: number[];
    life: number;
    turns_taken: number;
    has_drawn_this_turn: boolean;
    cards_drawn_this_turn: number;
    is_eliminated?: boolean;
  }[];
  objects: Record<string, EngineObject>;
  commander_cast_count: Record<number, number>;
  commander_damage: { player: number; commander: number; damage: number }[];
  debug_permitted: number[];
  stack: unknown[];
  stack_trigger_firings?: Record<string, unknown>;
}

interface EngineObject {
  name: string;
  owner: number;
  zone: string;
  is_commander?: boolean;
  card_types: { core_types: string[]; subtypes: string[] };
  room_unlocks?: { left_unlocked: boolean };
}

const DECK_SIZE = 100;
/** Terra base incolore: è legale con qualunque comandante, quindi riempie il mazzo di tutti. */
const FILLER = "Wastes";
/** Il formato pretende un comandante a testa: chi non l'ha scelto parte con questo, tolto subito dopo. */
const PLACEHOLDER = "Kozilek, Butcher of Truth";
/** Le carte che ogni partita usa mentre si costruisce, oltre a quelle del board. */
export const BUILDING_CARDS = [FILLER, PLACEHOLDER];
/** Si parte dal quinto turno di ciascuno: nei primi il motore applica regole che un board già sviluppato non si aspetta. */
const ROUND = 5;
/** Più risposte di così vuol dire che il motore gira a vuoto. */
const MAX_ANSWERS = 100;
/** Le attese a cui non si risponde: il board è a posto, oppure va corretto. */
const SETTLED = new Set(["Priority", "GameOver", "ChooseLegend"]);

/**
 * Avvia una partita, esegue il piano e restituisce lo stato da consegnare alla UI di phase.rs.
 * Fallisce con ScenarioError se il board va corretto, con un altro errore se phase.rs non si comporta come previsto.
 */
export function buildScenario(engine: Engine, plan: ScenarioPlan): string {
  const { activePlayer, arrival, cards } = plan;
  const seats = Array.from({ length: plan.players }, (_, seat) => seat);

  const read = (): EngineState => JSON.parse(engine.export_game_state_json()).state;
  /** Riscrive lo stato, e lo fa rileggere al motore. */
  const edit = (change: (state: EngineState) => void): void => {
    const saved: { state: EngineState } = JSON.parse(engine.export_game_state_json());
    change(saved.state);
    engine.clear_game_state();
    engine.import_game_state(repairState(JSON.stringify(saved)));
  };
  /** Invia un'azione. Se il motore la rifiuta, ne restituisce il motivo. */
  const attempt = (seat: number, type: string, data?: object): string | undefined => {
    const answer = engine.submit_action(seat, { type, data });
    if (typeof answer === "string") return answer;
    return answer.status === "rejected" ? answer.rejection.message : undefined;
  };
  const submit = (seat: number, type: string, data?: object): void => {
    const refusal = attempt(seat, type, data);
    if (refusal !== undefined) throw new Error(`phase.rs rifiuta ${type} ${JSON.stringify(data)}: ${refusal}`);
  };
  const debug = (type: string, data?: object) => submit(0, "Debug", { type, data });
  const returnToLibrary = (object_id: number) => debug("MoveToZone", { object_id, to_zone: "Library", simulate: false });

  startGame(engine, plan);
  debug("SetPhase", { phase: "PreCombatMain", active_player: activePlayer }); // salta il mulligan
  const start = read();
  start.players.flatMap(({ hand }) => hand).forEach(returnToLibrary);
  // Senza, chi non ha risposte utili verrebbe saltato quando un altro giocatore usa "Resolve All".
  for (const seat of seats) submit(seat, "SetPriorityPassingMode", { mode: "FullControl" });

  /** L'oggetto del motore che corrisponde a ogni carta del board. */
  const ids = new Map<number, number>();
  for (const [id, { name, owner, is_commander }] of Object.entries(start.objects)) {
    if (!is_commander) continue;
    const card = cards.find((c) => c.commander && c.seat === owner && c.name === name);
    if (card) ids.set(card.id, Number(id));
    else debug("RemoveObject", { object_id: Number(id) });
  }

  const refused: ScenarioProblem[] = [];
  let next = start.next_object_id;
  for (const { type, data, card } of plan.steps) {
    if (type === "CreateCard") {
      const refusal = attempt(0, "Debug", { type, data });
      if (refusal === undefined) ids.set(card, next++);
      else refused.push({ card, message: `non viene accettata da phase.rs: ${refusal}` });
    } else if (ids.has(card)) {
      debug(type, { ...data, object_id: ids.get(card) });
    }
  }
  if (refused.length > 0) throw new ScenarioError(refused);

  // Il resto del board si scrive nello stato: non c'è un comando, oppure lascerebbe tracce.
  edit((state) => {
    if (state.next_object_id !== next) throw new Error(`phase.rs ha assegnato gli id in modo imprevisto: il prossimo è ${state.next_object_id} invece di ${next}`);
    state.turn_number = (ROUND - 1) * plan.players + activePlayer + 1;
    state.players.forEach((player, seat) => {
      player.life = plan.life[seat]!;
      player.turns_taken = seat <= activePlayer ? ROUND : ROUND - 1;
    });
    state.commander_cast_count = Object.fromEntries(plan.casts.map(({ card, count }) => [ids.get(card), count]));
    state.commander_damage = plan.damage.map(({ card, player, damage }) => ({ player, commander: ids.get(card)!, damage }));
    state.debug_permitted = seats; // gli strumenti Sandbox di phase.rs funzionano da ogni posto, non solo da P1
    // Le stanze di Duskmourn nascono con le porte chiuse: si apre quella che dà il nome alla carta.
    for (const { room_unlocks } of Object.values(state.objects)) if (room_unlocks) room_unlocks.left_unlocked = true;
  });

  // Una partita vera non si ferma mai in una situazione che le regole cambierebbero: si applicano, e il board deve restare com'è.
  debug("RunStateBasedActions");
  let current = read();
  for (let answers = 0; !SETTLED.has(current.waiting_for.type); answers++) {
    const { type, data: { player } } = current.waiting_for;
    if (answers > MAX_ANSWERS) throw new Error(`phase.rs ripete la stessa domanda: ${type}`);
    // Un comandante resta nel cimitero o in esilio, se è lì che è stato messo. Il resto riguarda chi protegge una battaglia,
    // per cui va bene il primo avversario, e gli effetti che scattano, che tra poco si tolgono.
    const answer = type === "CommanderZoneChoice" ? { type: "DecideOptionalEffect", data: { accept: false } } : engine.get_legal_actions_for_viewer_js(player).actions[0];
    if (!answer) throw new Error(`phase.rs aspetta una scelta imprevista: ${type}`);
    submit(player, answer.type, answer.data);
    current = read();
  }
  refuse(findProblems(current, plan, ids));

  // Per le carte il board c'era già: via gli effetti scattati fin qui, e i registri di ciò che è successo in questo turno.
  edit((state) => {
    state.stack = [];
    state.stack_trigger_firings = {};
    forgetThisTurn(state, start);
    state.players.forEach((player, seat) => forgetThisTurn(player, start.players[seat]!));
    if (arrival.drawn) Object.assign(state.players[activePlayer]!, { has_drawn_this_turn: true, cards_drawn_this_turn: 1 });
  });

  // Il mana infinito per ultimo, così non lo vede niente di ciò che prepara il board. Il motore lo tiene nello stato
  // esportato e, per chi lo ha, non svuota la riserva a fine step. Chi è già fuori dalla partita non può riceverlo.
  const eliminated = read().players.map(({ is_eliminated }) => Boolean(is_eliminated));
  for (const player_id of plan.infiniteMana) if (!eliminated[player_id]) debug("SetInfiniteMana", { player_id, enabled: true });

  debug("SetPhase", { phase: arrival.from, active_player: activePlayer });
  if (arrival.to) {
    current = read();
    for (let answers = 0; current.phase === arrival.from && current.waiting_for.type === "Priority"; answers++) {
      if (answers > MAX_ANSWERS) throw new Error(`phase.rs non esce da ${arrival.from}`);
      submit(current.waiting_for.data.player, "PassPriority");
      current = read();
    }
    refuse(misplaced(current, plan, ids).map(({ id }) => ({
      card: id,
      message: "non arriverebbe alla fase scelta, perché un effetto la sposta prima: parti da Main 1 per vederlo succedere.",
    })));
    if (current.phase !== arrival.to) refuse([skippedPhase(plan)]);
    // Entrando in Draw si pesca, ma la mano è già quella voluta.
    const chosen = new Set(ids.values());
    current.players[activePlayer]!.hand.filter((id) => !chosen.has(id)).forEach(returnToLibrary);
  }
  return engine.export_game_state_json();
}

/** Riporta a inizio partita i registri di ciò che è successo nel turno. */
function forgetThisTurn<T extends object>(record: T, start: T): void {
  for (const name of Object.keys(record) as (keyof T & string)[]) if (name.includes("_this_turn")) record[name] = start[name];
}

function refuse(problems: readonly ScenarioProblem[]): void {
  if (problems.length > 0) throw new ScenarioError(problems);
}

function startGame(engine: Engine, { players, cards }: ScenarioPlan): void {
  const [player, opponent, ...ai_decks] = Array.from({ length: players }, (_, seat) => {
    const chosen = cards.filter((card) => card.commander && card.seat === seat).map(({ name }) => name);
    const commander = chosen.length > 0 ? chosen : [PLACEHOLDER];
    return { main_deck: Array(DECK_SIZE - commander.length).fill(FILLER), commander };
  });
  const format = engine.getFormatRegistry().find(({ format }) => format === "Commander")!.default_config;
  const seed = Math.floor(Math.random() * 2 ** 32);
  const { error, reasons = [] } = engine.initialize_game({ player, opponent, ai_decks }, seed, format, null, players, 0);
  if (error) throw new ScenarioError(reasons.map((reason) => refusedDeck(reason, cards)));
}

/** Traduce un rifiuto come "AI player 2 deck: Not Commander legal: ...", che riguarda P3. */
function refusedDeck(reason: string, cards: readonly PlannedCard[]): ScenarioProblem {
  const [, who, number, detail] = /^(Player|AI opponent|AI player (\d+)) deck: (.*)$/s.exec(reason) ?? [];
  if (who === undefined) return { message: `phase.rs non accetta i comandanti: ${reason}` };
  const seat = number ? Number(number) : who === "Player" ? 0 : 1;
  const named = cards.filter((card) => card.commander && card.seat === seat && detail!.includes(card.name));
  const message =
    /must be legendary creatures/.test(detail!) ? "non può fare da comandante: serve una creatura leggendaria, o una carta che lo permetta."
    : /Not Commander legal/.test(detail!) ? "non è ammessa in Commander, quindi non può fare da comandante."
    : /Invalid partner pairing/.test(detail!) ? "ha due comandanti che non possono stare insieme: servono Partner o abilità simili."
    : `ha comandanti che phase.rs non accetta: ${detail}`;
  return named.length === 1 ? { card: named[0]!.id, message } : { seat, message };
}

/** Le carte che non sono nella zona scelta. Quelle di chi è già fuori dalla partita non contano. */
const misplaced = ({ objects, players }: EngineState, { cards }: ScenarioPlan, ids: ReadonlyMap<number, number>): PlannedCard[] =>
  cards.filter(({ id, seat, zone }) => objects[ids.get(id)!]?.zone !== zone && !players[seat]!.is_eliminated);

/** Che cosa, del board richiesto, le regole non lasciano com'è. */
function findProblems(state: EngineState, plan: ScenarioPlan, ids: ReadonlyMap<number, number>): ScenarioProblem[] {
  const { type, data } = state.waiting_for;
  if (type === "GameOver") {
    const left = data.winner == null ? "non resta in gioco nessuno" : `resta in gioco solo ${seatName(data.winner)}`;
    return [{ message: `Con questi punti vita e danni da comandante la partita è già finita: ${left}.` }];
  }
  if (type === "ChooseLegend") {
    return [{ seat: data.player, message: `controlla più copie di ${data.legend_name}: per la regola delle leggende ne resterebbe solo una.` }];
  }
  const { activePlayer } = plan;
  const problems: ScenarioProblem[] = misplaced(state, plan, ids).map(({ id }) => ({ card: id, message: whyRemoved(state.objects[ids.get(id)!]) }));
  if (state.players[activePlayer]!.is_eliminated) problems.push({ seat: activePlayer, message: "ha il turno, ma con questi punti vita e danni è già fuori dalla partita." });
  return problems;
}

function whyRemoved(object: EngineObject | undefined): string {
  const { core_types = [], subtypes = [] } = object?.card_types ?? {};
  if (core_types.some((type) => type === "Instant" || type === "Sorcery")) return "non può stare sul Battlefield: istantanei e stregonerie si mettono in mano e si lanciano nella simulazione.";
  if (subtypes.includes("Aura")) return "è un'Aura, e il Builder non può ancora assegnarla a qualcosa: mettila in mano e lanciala nella simulazione.";
  if (core_types.includes("Creature")) return "morirebbe subito, perché ha costituzione 0 o meno: aggiungi segnalini +1/+1, o togli le carte che la indeboliscono.";
  if (core_types.includes("Planeswalker")) return "andrebbe subito nel cimitero, perché ha fedeltà 0: aggiungi dei segnalini.";
  return "lascerebbe subito il Battlefield, per le regole del gioco.";
}

function skippedPhase({ activePlayer, arrival }: ScenarioPlan): ScenarioProblem {
  return {
    seat: activePlayer,
    message: arrival.to === "DeclareAttackers"
      ? "non ha creature che possano attaccare: la fase Declare Attackers verrebbe saltata."
      : "con questo board salta la fase scelta: parti da un'altra.",
  };
}
