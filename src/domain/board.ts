/** Il board che l'utente prepara: tutto ciò che serve per avviare una simulazione. */
export interface BoardState {
  /** In ordine di turno. Il posto di un giocatore è il suo indice in questa lista. */
  readonly players: readonly Player[];
  /** Chi è uscito abbassando il numero di giocatori: rialzandolo torna com'era. */
  readonly benched: readonly Player[];
  /** Posto di chi ha il turno. */
  readonly activePlayer: number;
  readonly phase: Phase;
}

export interface Player {
  readonly life: number;
  /** Uno, oppure due con Partner e simili. */
  readonly commanders: readonly Commander[];
  readonly zones: Readonly<Record<Zone, readonly Card[]>>;
}

export interface Commander {
  /** Volte in cui è già stato lanciato dalla zona di comando. */
  readonly casts: number;
  /** Danni da combattimento già inflitti a ogni giocatore, per posto. */
  readonly damage: Readonly<Record<number, number>>;
}

export interface Card {
  readonly name: string;
}

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 6;

/** Con questi danni dallo stesso comandante si perde la partita. */
export const LETHAL_COMMANDER_DAMAGE = 21;

/** Le fasi da cui si può partire. Declare Blockers manca perché richiede attacchi già dichiarati. */
export const PHASES = ["upkeep", "draw", "main1", "declareAttackers", "main2", "end"] as const;
export type Phase = (typeof PHASES)[number];

export const ZONES = ["battlefield", "hand", "graveyard", "exile", "command"] as const;
export type Zone = (typeof ZONES)[number];

export const seatName = (seat: number): string => `P${seat + 1}`;

const newPlayer = (): Player => ({
  life: 40,
  commanders: [{ casts: 0, damage: {} }],
  zones: { battlefield: [], hand: [], graveyard: [], exile: [], command: [] },
});

export const newBoard = (): BoardState =>
  setPlayerCount({ players: [], benched: [], activePlayer: 0, phase: "main1" }, 4);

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

export const updatePlayer = (board: BoardState, seat: number, change: Partial<Player>): BoardState => ({
  ...board,
  players: board.players.map((player, i) => (i === seat ? { ...player, ...change } : player)),
});

/** Un comandante in partita: di chi è, e quale dei suoi. */
export interface CommanderRef {
  readonly owner: number;
  readonly index: number;
}

export function updateCommander(board: BoardState, { owner, index }: CommanderRef, change: Partial<Commander>): BoardState {
  const commanders = board.players[owner]!.commanders.map((commander, i) =>
    i === index ? { ...commander, ...change } : commander,
  );
  return updatePlayer(board, owner, { commanders });
}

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
