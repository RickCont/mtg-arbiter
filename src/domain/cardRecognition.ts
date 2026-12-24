// Riconoscere le carte dalle righe di testo lette in una foto. Chi legge sbaglia, perde o aggiunge qualche lettera,
// e legge anche regole, tipi e nomi degli illustratori: conta solo una riga che sia il nome di una carta e poco
// altro, come il titolo in cima a ogni carta. Ogni riga così è una carta: due copie sono due righe.
import type { CardCandidate, CardInfo } from "./card.ts";

/** Una riga di testo letta in una foto. */
export interface TextLine {
  readonly text: string;
  /** Da 0 a 1: quanto chi l'ha letta ne è sicuro. */
  readonly confidence: number;
  /** Dove sta nella foto, in pixel. */
  readonly box: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
}

/** Solo lettere e cifre minuscole, senza spazi, che chi legge perde e aggiunge spesso: "Lim-Dûl's Vault" diventa "limdulsvault". */
const compact = (text: string): string =>
  text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/æ/g, "ae").replace(/[^a-z0-9]/g, "");

/** Le parole di almeno due lettere o cifre: una lettera sola, accanto a un nome, è di solito un simbolo letto male. */
const words = (text: string): number => text.split(/\s+/).filter((word) => compact(word).length >= 2).length;

/**
 * Parole delle regole che sono anche nomi di carte, come Flash o Vigilance: da sole su una riga sono quasi sempre
 * un'abilità scritta nel riquadro di testo, quindi valgono poco. Le terre base invece si fotografano spesso.
 */
const RULES_WORDS = new Set(("flash flying lifelink deathtouch vigilance trample haste reach defender menace fear shroud hexproof " +
  "indestructible equip regenerate regeneration exile sacrifice counter destroy return draw discard scry flashback kicker cycling " +
  "morph convoke delve prowess ward protection banding rampage flanking shadow phasing intimidate infect wither persist undying " +
  "evolve extort cipher bloodthirst unearth cascade exalted annihilator rebound transform fuse bestow outlast dash exploit renown " +
  "awaken ingest crew embalm eternalize afflict ascend explore enrage raid revolt fabricate improvise partner monarch surveil " +
  "jumpstart riot spectacle adapt amass proliferate mentor escape mutate companion foretell learn ninjutsu channel splice entwine " +
  "buyback echo fading vanishing suspend storm affinity imprint epic sunburst modular graft dredge haunt replicate forecast recover " +
  "ripple clash champion changeling hideaway prowl evoke conspire retrace chroma devour emerge investigate support skulk meld " +
  "madness overload scavenge battalion bloodrush unleash tribute heroic constellation strive formidable bolster manifest megamorph " +
  "rally surge converge cohort escalate delirium treasure food clue blood toxic corrupted backup bargain craft discover celebration " +
  "disguise cloak suspect plot saddle offspring gift impending harmonize creature instant sorcery artifact enchantment land " +
  "planeswalker legendary token tribal battle kindred basic snow world aura equipment vehicle saga mana life damage power toughness " +
  "upkeep combat attack block turn hand library graveyard battlefield stack opponent player control owner spell ability copy tap untap")
  .split(" "));

/** Il tipo di una terra base sta anche nella sua riga del tipo, "Basic Land — Swamp", che si legge a volte in due pezzi. */
const BASIC_LANDS = new Set(["plains", "island", "swamp", "mountain", "forest", "wastes"]);

/** Quante lettere sbagliate si accettano in un nome lungo `length`: nessuna nei nomi corti, che si confondono facilmente. */
const allowedErrors = (length: number): number =>
  length <= 4 ? 0 : length <= 7 ? 1 : length <= 10 ? 2 : length <= 13 ? 3 : length <= 16 ? 4 : 5;
/** Lettere in più prima del nome: un simbolo, o il bordo della carta, letti come una lettera. */
const JUNK_BEFORE = 1;
/**
 * E dopo: il costo di mana accanto al nome, letto come cifre o come lettere dei colori. Altre lettere sarebbero una
 * parola, e la riga una frase delle regole che comincia con il nome della carta: "Juggernaut attacks each turn".
 */
const JUNK_AFTER = 3;
const MANA = /^[0-9wubrgcxs]*$/;
/** Il nome coperto da un'altra carta, come in un ventaglio di carte in mano: se ne vede almeno una parola e l'inizio della seguente. */
const MIN_VISIBLE = 7;
/** Sotto, chi legge ha di solito letto altro, o niente. */
const MIN_LINE_CONFIDENCE = 0.5;
/**
 * Da questa fiducia in su una carta trovata è quasi sempre quella giusta: nelle foto di prova, tutte. Sotto ci sono
 * nomi coperti, letti a metà o con molti errori, e parole delle regole: da controllare.
 */
export const SURE = 0.75;

interface Name {
  readonly card: CardInfo;
  readonly key: string;
  /** Posizione nel catalogo: prima le carte più giocate. */
  readonly order: number;
  readonly grams: number;
  /** Dove finisce la prima parola nel nome compatto. */
  readonly firstWord: number;
}

interface Match {
  readonly name: Name;
  readonly errors: number;
  /** Lettere della riga fuori dal nome. */
  readonly junk: number;
  /** La parte del nome che si vede: meno di 1 se è coperto. */
  readonly visible: number;
}

function trigrams(text: string): Set<string> {
  const grams = new Set<string>();
  for (let i = 0; i + 3 <= text.length; i++) grams.add(text.slice(i, i + 3));
  return grams;
}

/** Il nome dentro la riga, con qualche lettera in più prima e dopo: gli errori nel tratto che corrisponde, e le lettere fuori. */
function within(name: string, line: string): { errors: number; before: number; after: number } {
  let previous = new Array<number>(line.length + 1).fill(0);
  let starts = Array.from({ length: line.length + 1 }, (_, j) => j);
  for (let i = 1; i <= name.length; i++) {
    const current = [i];
    const currentStarts = [0];
    for (let j = 1; j <= line.length; j++) {
      let best = previous[j - 1]! + (name[i - 1] === line[j - 1] ? 0 : 1);
      let start = starts[j - 1]!;
      if (previous[j]! + 1 < best) [best, start] = [previous[j]! + 1, starts[j]!];
      if (current[j - 1]! + 1 < best) [best, start] = [current[j - 1]! + 1, currentStarts[j - 1]!];
      current.push(best);
      currentStarts.push(start);
    }
    previous = current;
    starts = currentStarts;
  }
  let best = { errors: Infinity, before: 0, after: 0 };
  for (let end = 0; end <= line.length; end++) {
    const found = { errors: previous[end]!, before: starts[end]!, after: line.length - end };
    if (found.errors < best.errors || (found.errors === best.errors && found.before + found.after < best.before + best.after)) best = found;
  }
  return best;
}

/** La riga come inizio del nome, con il resto coperto: gli errori, e quanta parte del nome si vede. */
function beginning(line: string, name: string): { errors: number; visible: number } {
  let previous = Array.from({ length: name.length + 1 }, (_, j) => j);
  for (let i = 1; i <= line.length; i++) {
    const current = [i];
    for (let j = 1; j <= name.length; j++) {
      current.push(Math.min(previous[j]! + 1, current[j - 1]! + 1, previous[j - 1]! + (line[i - 1] === name[j - 1] ? 0 : 1)));
    }
    previous = current;
  }
  let errors = Infinity;
  let visible = 0;
  previous.forEach((value, j) => { if (value < errors) [errors, visible] = [value, j / name.length]; });
  return { errors, visible };
}

const similarity = ({ name, errors, junk, visible }: Match) => visible * (1 - errors / name.key.length) * (1 - 0.05 * junk);

/** Una riga accanto, a sinistra, che finisce con "land": allora la riga è il tipo di una terra base, non il suo nome. */
function typeLinePart(line: TextLine, lines: readonly TextLine[]): boolean {
  const { x, y, height } = line.box;
  return lines.some((other) => {
    if (other === line || !compact(other.text).endsWith("land")) return false;
    const gap = x - (other.box.x + other.box.width);
    const centers = Math.abs(y + height / 2 - (other.box.y + other.box.height / 2));
    return gap > -height && gap < 2 * height && centers < 0.6 * Math.max(height, other.box.height);
  });
}

const overlap = (a: TextLine["box"], b: TextLine["box"]): number => {
  const width = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const height = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return width > 0 && height > 0 ? (width * height) / Math.min(a.width * a.height, b.width * b.height) : 0;
};

/**
 * Un pezzo di una riga più lunga, letta intera in un altro passaggio sulla foto: chi legge a riquadri taglia le righe
 * sul bordo, e "Mountain" può essere la fine di "Land — Mountain Forest".
 */
function fragment(line: TextLine, text: string, lines: readonly TextLine[]): boolean {
  return lines.some((other) => {
    if (other === line || other.box.width <= line.box.width || overlap(other.box, line.box) < 0.7) return false;
    const whole = compact(other.text);
    return whole.length > text.length && whole.includes(text);
  });
}

/**
 * Prepara il riconoscimento in un elenco ordinato dalla carta più giocata alla meno giocata, che decide tra nomi
 * ugualmente simili. Restituisce le carte trovate, dall'alto in basso nella foto, con il testo letto e una fiducia
 * da 0 a 1: quella di chi ha letto, ridotta da errori, lettere in più e parti coperte.
 */
export function cardRecognition(cards: readonly CardInfo[]): (lines: readonly TextLine[]) => CardCandidate[] {
  let index: { names: Name[]; exact: Map<string, Name>; postings: Map<string, number[]> } | undefined;
  // L'indice si prepara al primo uso: chi non fotografa carte non lo paga.
  function prepare() {
    const names: Name[] = [];
    const exact = new Map<string, Name>();
    const postings = new Map<string, number[]>();
    for (const [order, card] of cards.entries()) {
      const key = compact(card.name);
      if (key.length < 3) continue;
      const grams = trigrams(key);
      const name = { card, key, order, grams: grams.size, firstWord: compact(card.name.split(/\s+/)[0]!).length };
      if (!exact.has(key)) exact.set(key, name);
      for (const gram of grams) {
        const list = postings.get(gram);
        if (list) list.push(names.length);
        else postings.set(gram, [names.length]);
      }
      names.push(name);
    }
    return { names, exact, postings };
  }

  function match(raw: string, text: string): Match | undefined {
    index ??= prepare();
    const exact = index.exact.get(text);
    if (exact) return { name: exact, errors: 0, junk: 0, visible: 1 };
    const shared = new Map<number, number>();
    const grams = trigrams(text);
    for (const gram of grams) for (const at of index.postings.get(gram) ?? []) shared.set(at, (shared.get(at) ?? 0) + 1);
    // Il confronto lettera per lettera è lento: solo per i nomi che hanno in comune con la riga molti gruppi di tre lettere.
    const candidates = [...shared]
      .filter(([at, count]) => count >= Math.ceil(0.4 * Math.min(index!.names[at]!.grams, grams.size)))
      .sort(([a, x], [b, y]) => y - x || a - b)
      .slice(0, 50);
    let best: Match | undefined;
    for (const [at] of candidates) {
      const name = index.names[at]!;
      if (name.key.length <= 4) continue; // i nomi corti valgono solo se letti uguali
      let found: Match | undefined;
      // Un nome più lungo della riga è un nome coperto, o un'altra carta: "Creature" non è Creature Guy. Nei nomi
      // corti basta una lettera in meno per fare un'altra parola: "the en" non è The End.
      const shorter = name.key.length <= 7 ? 0 : 2;
      const inside = text.length >= name.key.length - shorter ? within(name.key, text) : undefined;
      const after = inside ? text.slice(text.length - inside.after) : "";
      // Una lettera in più prima del nome conta solo se ne è staccata: in "preparation" non c'è Reparations.
      const attached = inside !== undefined && inside.before > 0 && /[\p{L}\p{N}]/u.test(raw.trimStart()[inside.before] ?? "") &&
        compact(raw.trimStart().slice(0, inside.before + 1)).length === inside.before + 1;
      if (inside && inside.errors <= allowedErrors(name.key.length) && inside.before <= JUNK_BEFORE && !attached &&
        inside.after <= JUNK_AFTER && (inside.after <= 1 || MANA.test(after))) {
        found = { name, errors: inside.errors, junk: inside.before + inside.after, visible: 1 };
      } else if (text.length >= MIN_VISIBLE && text.length < name.key.length && name.firstWord + 2 <= text.length) {
        // Una riga che finisce dove finisce una parola del nome è più probabilmente quella parola da sola, come "Creature".
        const start = beginning(text, name.key);
        if (start.errors <= 1 && start.visible >= 0.5) found = { name, errors: start.errors, junk: 0, visible: start.visible };
      }
      if (!found) continue;
      const better = !best || similarity(found) > similarity(best) || (similarity(found) === similarity(best) && name.order < best.name.order);
      if (better) best = found;
    }
    return best;
  }

  return (lines) => {
    const found: { line: TextLine; card: CardInfo; confidence: number }[] = [];
    for (const line of lines) {
      const text = compact(line.text);
      if (text.length < 3 || line.confidence < MIN_LINE_CONFIDENCE) continue;
      const matched = match(line.text, text);
      if (!matched) continue;
      // Più parole del nome sono una frase che lo contiene, o che gli somiglia: "counter on it" non è Counterpoint.
      if (words(line.text) > words(matched.name.card.name) + 1) continue;
      const { key } = matched.name;
      // Un nome di più parole letto senza errori resta: la riga più lunga può essere due titoli vicini letti insieme.
      if (!(matched.errors === 0 && matched.junk === 0 && matched.visible === 1 && words(line.text) > 1) && fragment(line, text, lines)) continue;
      // Nelle carte stampate fino al 1997 la riga del tipo di una creatura è "Summon" e il tipo: "Summon Wall".
      if (text.startsWith("summon") && text !== key) continue;
      if (BASIC_LANDS.has(key) && typeLinePart(line, lines)) continue;
      // I nomi cominciano con la maiuscola; una riga in minuscolo è il pezzo di una frase. La l si confonde con I e J.
      const lowercase = /^[a-km-z]/.test(line.text.trimStart());
      const confidence = line.confidence * similarity(matched) * (RULES_WORDS.has(key) ? 0.4 : 1) * (lowercase ? 0.6 : 1);
      const card = matched.name.card;
      // La stessa riga letta più volte è una carta sola, anche se una lettura fa pensare a un'altra: resta la migliore.
      const twin = found.findIndex((other) => overlap(other.line.box, line.box) > 0.5);
      if (twin < 0) found.push({ line, card, confidence });
      else if (confidence > found[twin]!.confidence) found[twin] = { line, card, confidence };
    }
    return found
      .sort((a, b) => a.line.box.y - b.line.box.y || a.line.box.x - b.line.box.x)
      .map(({ line, card, confidence }) => ({ rawText: line.text, matchedCardId: card.id, confidence: Math.round(confidence * 100) / 100 }));
  };
}
