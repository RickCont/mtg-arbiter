import { type BoardState, commanderDamage, isCommander, type Phase, type Zone, ZONES } from "../../domain/board.ts";
import { ScenarioError, type ScenarioProblem } from "../../ports/ScenarioLoader.ts";

/** Un comando di debug di phase.rs. */
export interface Step {
  readonly type: string;
  readonly data: Readonly<Record<string, unknown>>;
  /** La carta a cui si applica, con il suo id sul board: quello del motore si conosce solo dopo averla creata. */
  readonly card: number;
}

/** Una carta come deve risultare alla fine. La zona è scritta come nel motore. */
export interface PlannedCard {
  readonly id: number;
  readonly name: string;
  /** Oracle id di Scryfall: dice quali dati delle carte servono alla partita. */
  readonly oracleId: string;
  readonly seat: number;
  readonly zone: string;
  readonly commander: boolean;
}

/** Come arrivare a una fase: SetPhase non ne fa scattare gli effetti iniziali, passare dalla precedente sì. */
export interface Arrival {
  readonly from: string;
  /** Tutti passano fino a questa fase. Se manca, si resta in `from`. */
  readonly to?: string;
  /** Il Draw è già passato: chi ha il turno ha pescato la sua carta, e per alcuni effetti conta. */
  readonly drawn?: true;
}

/** Tutto ciò che serve per ricostruire un board nel motore. */
export interface ScenarioPlan {
  readonly players: number;
  readonly activePlayer: number;
  readonly arrival: Arrival;
  /** In ordine di inserimento: creandole così, il motore assegna timestamp progressivi. */
  readonly cards: readonly PlannedCard[];
  /** I comandi, nell'ordine in cui vanno inviati a partita avviata. */
  readonly steps: readonly Step[];
  /** I punti vita di ogni posto. C'è un comando per impostarli, ma la differenza risulterebbe persa o guadagnata in questo turno. */
  readonly life: readonly number[];
  /** I posti che hanno sempre tutto il mana che vogliono. */
  readonly infiniteMana: readonly number[];
  /** Lanci precedenti dei comandanti e danni che hanno già fatto: il motore non ha comandi per impostarli. */
  readonly casts: readonly { readonly card: number; readonly count: number }[];
  readonly damage: readonly { readonly card: number; readonly player: number; readonly damage: number }[];
}

const ARRIVALS: Record<Phase, Arrival> = {
  upkeep: { from: "Untap", to: "Upkeep" },
  draw: { from: "Upkeep", to: "Draw" },
  main1: { from: "PreCombatMain", drawn: true },
  declareAttackers: { from: "BeginCombat", to: "DeclareAttackers", drawn: true },
  main2: { from: "PostCombatMain", drawn: true },
  end: { from: "PostCombatMain", to: "End", drawn: true },
};

const ENGINE_ZONES: Record<Zone, string> = {
  battlefield: "Battlefield",
  hand: "Hand",
  graveyard: "Graveyard",
  exile: "Exile",
  command: "Command",
};

/** Traduce un board nei comandi che lo ricostruiscono. Fallisce con ScenarioError se manca qualcosa. */
export function planScenario(board: BoardState): ScenarioPlan {
  const { players, activePlayer, phase } = board;
  const casts = players.flatMap(({ commanders }, seat) => commanders.map(({ card, casts }) => ({ card, seat, count: casts }))).filter(({ count }) => count > 0);
  const damage = players
    .flatMap((_, player) => commanderDamage(board, player).map(({ owner, index, damage }) => ({ card: players[owner]!.commanders[index]!.card, seat: owner, player, damage })))
    .filter(({ damage }) => damage > 0);

  const incomplete = new Set([...casts, ...damage].filter(({ card }) => card === null).map(({ seat }) => seat));
  if (incomplete.size > 0) throw new ScenarioError([...incomplete].map(missingCommander));

  const cards = players
    .flatMap((player, seat) => ZONES.flatMap((zone) => player.zones[zone].map((card) => ({ card, seat, zone, commander: isCommander(player, card.id) }))))
    .sort((a, b) => a.card.id - b.card.id);

  const placement = cards.flatMap(({ card, seat, zone, commander }): Step[] => {
    const to_zone = ENGINE_ZONES[zone];
    if (!commander) return [{ type: "CreateCard", card: card.id, data: { card_name: card.info.name, owner: seat, zone: to_zone, run_etb: false } }];
    // I comandanti nascono con la partita, nella zona di comando.
    return zone === "command" ? [] : [{ type: "MoveToZone", card: card.id, data: { to_zone, simulate: false } }];
  });

  const state = cards.filter(({ zone }) => zone === "battlefield").flatMap(({ card: { id, info, tapped, summoningSick, counters } }): Step[] => {
    // Un planeswalker entra già con la fedeltà stampata.
    const [counter_type, delta] = info.loyalty === undefined ? ["P1P1", counters] : ["loyalty", counters - info.loyalty];
    return [
      { type: "SetSummoningSickness", card: id, data: { sick: summoningSick } },
      ...(tapped ? [{ type: "SetTapped", card: id, data: { tapped } }] : []),
      ...(delta !== 0 ? [{ type: "ModifyCounters", card: id, data: { counter_type, delta } }] : []),
    ];
  });

  return {
    players: players.length,
    activePlayer,
    arrival: ARRIVALS[phase],
    cards: cards.map(({ card, seat, zone, commander }) => ({ id: card.id, name: card.info.name, oracleId: card.info.id, seat, zone: ENGINE_ZONES[zone], commander })),
    steps: [...placement, ...state],
    life: players.map(({ life }) => life),
    infiniteMana: players.flatMap(({ infiniteMana }, seat) => (infiniteMana ? [seat] : [])),
    casts: casts.map(({ card, count }) => ({ card: card!, count })),
    damage: damage.map(({ card, player, damage }) => ({ card: card!, player, damage })),
  };
}

const missingCommander = (seat: number): ScenarioProblem => ({
  seat,
  message: "ha tassa o danni di un comandante ancora da scegliere. Tocca la sua carta sul board e segnala come Comandante, oppure azzera quei numeri.",
});
