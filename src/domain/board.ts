import type { CardCandidate, CardInfo } from "./card.ts";

/** Tutto ciò che l'utente prepara nel Builder: il board da simulare e le carte ancora senza una zona. */
export interface BoardState {
  /** In ordine di turno. Il posto di un giocatore è il suo indice in questa lista. */
  readonly players: readonly Player[];
  /** Chi è uscito abbassando il numero di giocatori: rialzandolo torna com'era. */
  readonly benched: readonly Player[];
  /** Posto di chi ha il turno. */
  readonly activePlayer: number;
  readonly phase: Phase;
  /** Le carte in attesa di una zona. Non fanno parte del board da simulare. */
  readonly pool: readonly CardCandidate[];
  /** Id della prossima carta messa sul board. */
  readonly nextCard: number;
}

export interface Player {
  readonly life: number;
  /** In partita ha sempre tutto il mana che vuole, di ogni tipo: per non dover mettere le terre. */
  readonly infiniteMana: boolean;
  /** Uno, oppure due con Partner e simili. */
  readonly commanders: readonly Commander[];
  readonly zones: Readonly<Record<Zone, readonly Card[]>>;
}

export interface Commander {
  /** Id della carta, in qualunque zona del giocatore si trovi. Null se non è ancora stata scelta. */
  readonly card: number | null;
  /** Volte in cui è già stato lanciato dalla zona di comando. */
  readonly casts: number;
  /** Danni da combattimento già inflitti a ogni giocatore, per posto. */
  readonly damage: Readonly<Record<number, number>>;
}

export interface Card {
  /** Progressivo su tutto il board: dice in che ordine sono entrate le carte. */
  readonly id: number;
  readonly info: CardInfo;
  readonly tapped: boolean;
  readonly summoningSick: boolean;
  /** Fedeltà per un planeswalker, segnalini +1/+1 per le altre carte. */
  readonly counters: number;
}

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 6;
export const MAX_COMMANDERS = 2;

/** Con questi danni dallo stesso comandante si perde la partita. */
export const LETHAL_COMMANDER_DAMAGE = 21;

/** Le fasi da cui si può partire. Declare Blockers manca perché richiede attacchi già dichiarati. */
export const PHASES = ["upkeep", "draw", "main1", "declareAttackers", "main2", "end"] as const;
export type Phase = (typeof PHASES)[number];

export const ZONES = ["battlefield", "hand", "graveyard", "exile", "command"] as const;
export type Zone = (typeof ZONES)[number];

export const seatName = (seat: number): string => `P${seat + 1}`;

const NEW_COMMANDER: Commander = { card: null, casts: 0, damage: {} };

const newPlayer = (): Player => ({
  life: 40,
  infiniteMana: false,
  commanders: [NEW_COMMANDER],
  zones: { battlefield: [], hand: [], graveyard: [], exile: [], command: [] },
});

export const newBoard = (): BoardState =>
  setPlayerCount({ players: [], benched: [], activePlayer: 0, phase: "main1", pool: [], nextCard: 1 }, 4);

export function setPlayerCount(board: BoardState, count: number): BoardState {
  const all = [...board.players, ...board.benched];
  while (all.length < count) all.push(newPlayer());
  return {
    ...board,
    players: all.slice(0, count),
    benched: all.slice(count),
    activePlayer: board.activePlayer < count ? board.activePlayer : 0,
  };
}

const changePlayer = (board: BoardState, seat: number, change: (player: Player) => Player): BoardState => ({
  ...board,
  players: board.players.map((player, i) => (i === seat ? change(player) : player)),
});

export const updatePlayer = (board: BoardState, seat: number, change: Partial<Pick<Player, "life" | "infiniteMana">>): BoardState =>
  changePlayer(board, seat, (player) => ({ ...player, ...change }));

// --- Carte ---

const newState = (info: CardInfo) => ({ tapped: false, summoningSick: false, counters: info.loyalty ?? 0 });

/** Dove si trova una carta. Undefined se non è sul board. */
export function findCard(board: BoardState, id: number): { card: Card; seat: number; zone: Zone } | undefined {
  for (const [seat, { zones }] of board.players.entries()) {
    for (const zone of ZONES) {
      const card = zones[zone].find((c) => c.id === id);
      if (card) return { card, seat, zone };
    }
  }
  return undefined;
}

const changeZone = (player: Player, zone: Zone, cards: readonly Card[]): Player => ({ ...player, zones: { ...player.zones, [zone]: cards } });

function insert(board: BoardState, card: Card, seat: number, zone: Zone): BoardState {
  return changePlayer(board, seat, (player) => {
    const next = changeZone(player, zone, [...player.zones[zone], card]);
    // Nella zona di comando si mettono i comandanti: segnarla a mano sarebbe un passaggio in più.
    return zone === "command" ? addCommander(next, card.id) : next;
  });
}

const take = (board: BoardState, { card, seat, zone }: { card: Card; seat: number; zone: Zone }): BoardState =>
  changePlayer(board, seat, (player) => changeZone(player, zone, player.zones[zone].filter((c) => c !== card)));

/** Mette una carta nuova in una zona. */
export const placeCard = (board: BoardState, info: CardInfo, seat: number, zone: Zone): BoardState =>
  insert({ ...board, nextCard: board.nextCard + 1 }, { id: board.nextCard, info, ...newState(info) }, seat, zone);

/** Sposta una carta, anche a un altro giocatore. Fuori dal Battlefield perde TAP e segnalini. */
export function moveCard(board: BoardState, id: number, seat: number, zone: Zone): BoardState {
  const from = findCard(board, id);
  if (!from) return board;
  const card = zone === "battlefield" ? from.card : { ...from.card, ...newState(from.card.info) };
  const taken = take(board, from);
  return insert(seat === from.seat ? taken : changePlayer(taken, from.seat, (player) => dropCommander(player, id)), card, seat, zone);
}

/** Aggiunge un'altra copia della carta, nella stessa zona e nelle stesse condizioni. */
export function duplicateCard(board: BoardState, id: number): BoardState {
  const from = findCard(board, id);
  if (!from) return board;
  return changePlayer({ ...board, nextCard: board.nextCard + 1 }, from.seat, (player) =>
    changeZone(player, from.zone, [...player.zones[from.zone], { ...from.card, id: board.nextCard }]));
}

export function removeCard(board: BoardState, id: number): BoardState {
  const from = findCard(board, id);
  return from ? changePlayer(take(board, from), from.seat, (player) => dropCommander(player, id)) : board;
}

export function updateCard(board: BoardState, id: number, change: Partial<Pick<Card, "tapped" | "summoningSick" | "counters">>): BoardState {
  const from = findCard(board, id);
  if (!from) return board;
  return changePlayer(board, from.seat, (player) =>
    changeZone(player, from.zone, player.zones[from.zone].map((card) => (card.id === id ? { ...card, ...change } : card))));
}

// --- Carte in attesa ---

export const addToPool = (board: BoardState, candidate: CardCandidate): BoardState => ({ ...board, pool: [...board.pool, candidate] });

export const removeFromPool = (board: BoardState, index: number): BoardState => ({ ...board, pool: board.pool.filter((_, i) => i !== index) });

// --- Comandanti ---

/** Un comandante in partita: di chi è, e quale dei suoi. */
export interface CommanderRef {
  readonly owner: number;
  readonly index: number;
}

export const isCommander = (player: Player, card: number): boolean => player.commanders.some((commander) => commander.card === card);

export const canAddCommander = ({ commanders }: Player): boolean =>
  commanders.length < MAX_COMMANDERS || commanders.some((commander) => commander.card === null);

/** Segna la carta come comandante. Se ce ne sono già due non cambia niente. */
function addCommander(player: Player, card: number): Player {
  if (isCommander(player, card) || !canAddCommander(player)) return player;
  const free = player.commanders.findIndex((commander) => commander.card === null);
  const commanders = free < 0
    ? [...player.commanders, { ...NEW_COMMANDER, card }]
    : player.commanders.map((commander, i) => (i === free ? { ...commander, card } : commander));
  return { ...player, commanders };
}

/** La carta non è più un comandante. Del solo comandante rimasto si tengono tassa e danni, per chi prenderà il suo posto. */
function dropCommander(player: Player, card: number): Player {
  if (!isCommander(player, card)) return player;
  const others = player.commanders.filter((commander) => commander.card !== card);
  return { ...player, commanders: others.length > 0 ? others : player.commanders.map((commander) => ({ ...commander, card: null })) };
}

/** Segna o toglie una carta come comandante del giocatore a cui appartiene, in qualunque zona si trovi. */
export function toggleCommander(board: BoardState, id: number): BoardState {
  const from = findCard(board, id);
  if (!from) return board;
  return changePlayer(board, from.seat, (player) => (isCommander(player, id) ? dropCommander(player, id) : addCommander(player, id)));
}

/** Il nome del comandante, se la carta è già stata scelta. */
export function commanderName(board: BoardState, { owner, index }: CommanderRef): string | undefined {
  const id = board.players[owner]!.commanders[index]!.card;
  return id === null ? undefined : findCard(board, id)?.card.info.name;
}

export const updateCommander = (board: BoardState, { owner, index }: CommanderRef, change: Partial<Pick<Commander, "casts" | "damage">>): BoardState =>
  changePlayer(board, owner, (player) => ({
    ...player,
    commanders: player.commanders.map((commander, i) => (i === index ? { ...commander, ...change } : commander)),
  }));

/** Mana in più per rilanciare il comandante. */
export const commanderTax = (commander: Commander): number => 2 * commander.casts;

/** I danni ricevuti da un giocatore, uno per ogni comandante avversario. */
export const commanderDamage = (board: BoardState, seat: number): (CommanderRef & { damage: number })[] =>
  board.players.flatMap(({ commanders }, owner) =>
    owner === seat ? [] : commanders.map((commander, index) => ({ owner, index, damage: commander.damage[seat] ?? 0 })),
  );

export function setCommanderDamage(board: BoardState, from: CommanderRef, seat: number, damage: number): BoardState {
  const commander = board.players[from.owner]!.commanders[from.index]!;
  return updateCommander(board, from, { damage: { ...commander.damage, [seat]: damage } });
}
