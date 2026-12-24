// I dati delle carte di phase.rs divisi in parti, per scaricare e tenere in memoria solo le carte di una partita.
// scripts/phase/card-shards.ts li divide; il worker che costruisce la partita ricompone quelle che servono.
import { repairState } from "./simulator/stateJson.ts";

/** Una carta con tutte le sue facce, le sue immagini, e le carte che può portare in partita. */
export interface CardGroup {
  /** Oracle id delle carte che i suoi effetti nominano: un meld, una carta evocata o copiata per nome, uno spellbook. */
  readonly deps: readonly string[];
  /** Le voci di card-data.json, con le loro chiavi. */
  readonly cards: Readonly<Record<string, unknown>>;
  /** Le voci di scryfall-data.json, con le loro chiavi: oracle id, nome e nome della prima faccia. */
  readonly images: Readonly<Record<string, unknown>>;
}

/** Un file: i gruppi delle carte il cui oracle id comincia allo stesso modo. Se nessuna carta ne ha uno così, il file manca. */
export type Shard = Readonly<Record<string, CardGroup>>;

/** Quante cifre dell'oracle id scelgono il file: 4096 file, di circa 33 KB l'uno, 6 KB compressi. */
const PREFIX = 3;
export const shardOf = (oracleId: string): string => oracleId.slice(0, PREFIX);
/** I nomi di tutti i file possibili, anche quelli di nessuna carta: così ogni file che si chiede esiste. */
export const allShards = (): string[] => Array.from({ length: 16 ** PREFIX }, (_, i) => i.toString(16).padStart(PREFIX, "0"));
/** I file, dentro la cartella pubblica della build. Il gruppo comune serve a ogni partita. */
export const SHARDS_DIR = "card-shards";
export const COMMON = "common";
/**
 * Il file con quel nome: JSON compresso con gzip, e compresso resta anche nella cache del telefono. Non .gz: i server,
 * Vite compreso, lo darebbero come JSON con Content-Encoding gzip, e il browser lo decomprimerebbe da solo.
 */
export const shardFile = (name: string): string => `${name}.jsonz`;

/**
 * I file messi uno dopo l'altro in pochi pacchetti, per scaricarli tutti all'installazione dell'app con 16 richieste
 * invece di 4096. PACKS li elenca.
 */
export interface Pack {
  readonly file: string;
  readonly size: number;
  /** Nome di ogni file, posizione e lunghezza nel pacchetto. */
  readonly shards: readonly (readonly [name: string, offset: number, length: number])[];
}
export const PACKS = "packs.json";

/** I dati delle carte di una partita, nella forma dei file completi di phase.rs. */
export interface GameCards {
  /** card-data.json ridotto alle carte della partita. */
  readonly cards: string;
  /** scryfall-data.json ridotto alle carte della partita. */
  readonly images: string;
}

// --- Divisione ---

interface CardEntry {
  scryfall_oracle_id?: string;
  legalities?: Record<string, string>;
  metadata?: Record<string, unknown>;
}

interface ImageEntry {
  oracle_id: string;
}

/** I campi delle voci in cui i dati di phase.rs scrivono il nome di un'altra carta. */
const NAMING_FIELDS = new Set(["name", "result", "options", "spellbook"]);

/**
 * Di una voce di card-data.json si tolgono le parti che in una partita Commander non servono: le legalità degli
 * altri formati e le ristampe di Scryfall, che usa solo uno strumento di phase.rs. Le rulings restano: la UI le
 * mostra nell'anteprima della carta.
 */
function slim(entry: CardEntry): CardEntry {
  const { legalities, metadata, ...rest } = entry;
  const commander = legalities?.commander;
  const slimmed: CardEntry = { ...rest, legalities: commander ? { commander } : {} };
  if (metadata) {
    slimmed.metadata = { ...metadata };
    delete slimmed.metadata.source_printing_ids;
  }
  return slimmed;
}

/** Gli oracle id delle altre carte nominate da una voce. Il suo nome non conta: è la carta stessa. */
function namedCards(entry: object, own: string, oracleOf: ReadonlyMap<string, string>, out: Set<string>): void {
  const visit = (value: unknown, field: string): void => {
    if (typeof value === "string") {
      const named = NAMING_FIELDS.has(field) ? oracleOf.get(value.toLowerCase()) : undefined;
      if (named && named !== own) out.add(named);
    } else if (Array.isArray(value)) {
      for (const item of value) visit(item, field);
    } else if (value && typeof value === "object") {
      // Una quantità come X ha un nome, ma non è una carta (ce n'è una che si chiama X).
      if ((value as { type?: unknown }).type === "Variable") return;
      for (const [key, item] of Object.entries(value)) visit(item, key);
    }
  };
  for (const [key, value] of Object.entries(entry)) if (key !== "name") visit(value, key);
}

/**
 * Divide i dati delle carte in file. Il gruppo comune contiene le carte di `always`, che servono a costruire ogni
 * partita, e le immagini che non appartengono a nessuna carta del motore, come quelle dei token.
 */
export function splitCards(
  cardData: Record<string, CardEntry>,
  scryfall: Record<string, ImageEntry>,
  always: readonly string[],
): { shards: Map<string, Shard>; common: CardGroup } {
  const oracleOf = new Map<string, string>();
  const groups = new Map<string, { deps: Set<string>; cards: Record<string, unknown>; images: Record<string, unknown> }>();
  const groupOf = (oracle: string) => {
    let group = groups.get(oracle);
    if (!group) groups.set(oracle, (group = { deps: new Set(), cards: {}, images: {} }));
    return group;
  };
  for (const [key, entry] of Object.entries(cardData)) {
    if (!entry.scryfall_oracle_id) throw new Error(`card-data.json: ${key} non ha un oracle id`);
    oracleOf.set(key, entry.scryfall_oracle_id);
  }
  for (const [key, entry] of Object.entries(cardData)) {
    const oracle = entry.scryfall_oracle_id!;
    const group = groupOf(oracle);
    group.cards[key] = slim(entry);
    namedCards(entry, oracle, oracleOf, group.deps);
  }

  const common = { deps: new Set<string>(), cards: {}, images: {} as Record<string, unknown> };
  for (const [key, entry] of Object.entries(scryfall)) {
    (groups.get(entry.oracle_id) ?? common).images[key] = entry;
  }
  for (const name of always) {
    const oracle = oracleOf.get(name.toLowerCase());
    if (!oracle) throw new Error(`card-data.json non contiene ${name}`);
    common.deps.add(oracle);
  }

  const shards = new Map<string, Record<string, CardGroup>>();
  for (const [oracle, { deps, cards, images }] of groups) {
    const prefix = shardOf(oracle);
    if (!shards.has(prefix)) shards.set(prefix, {});
    shards.get(prefix)![oracle] = { deps: [...deps].sort(), cards, images };
  }
  return { shards, common: { ...common, deps: [...common.deps].sort() } };
}

// --- Ricomposizione ---

/**
 * Ricompone le carte che servono a una partita con queste carte, comprese quelle che possono portare in gioco,
 * dai file già letti. Se ne servono altri, dice quali: chi li legge, poi richiama.
 */
export function assembleGameCards(oracleIds: Iterable<string>, files: ReadonlyMap<string, unknown>): GameCards | { missing: string[] } {
  const common = files.get(COMMON) as CardGroup | undefined;
  if (!common) return { missing: [COMMON] };
  const cards: Record<string, unknown> = { ...common.cards };
  const images: Record<string, unknown> = { ...common.images };
  const missing = new Set<string>();
  const seen = new Set<string>();
  const pending = [...oracleIds, ...common.deps];
  for (let oracle = pending.pop(); oracle !== undefined; oracle = pending.pop()) {
    if (seen.has(oracle)) continue;
    seen.add(oracle);
    const shard = files.get(shardOf(oracle)) as Shard | undefined;
    if (!shard) {
      missing.add(shardOf(oracle));
      continue;
    }
    // Una carta che phase.rs non conosce, per esempio da un board salvato con una sua versione precedente:
    // il motore la rifiuterà, e il Builder dirà quale correggere.
    const group = shard[oracle];
    if (!group) continue;
    Object.assign(cards, group.cards);
    Object.assign(images, group.images);
    pending.push(...group.deps);
  }
  if (missing.size > 0) return { missing: [...missing] };
  // Anche nei dati delle carte c'è il numero che JSON.parse rovina.
  return { cards: repairState(JSON.stringify(cards)), images: JSON.stringify(images) };
}

/** Come assembleGameCards, leggendo i file che servono con `read`: quelli di ogni giro tutti insieme. */
export async function gameCards(oracleIds: readonly string[], read: (file: string) => Promise<unknown>): Promise<GameCards> {
  const files = new Map<string, unknown>();
  for (;;) {
    const result = assembleGameCards(oracleIds, files);
    if (!("missing" in result)) return result;
    await Promise.all(result.missing.map(async (file) => files.set(file, await read(file))));
  }
}
