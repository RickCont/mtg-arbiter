import type { CardInfo } from "./card.ts";

/** Solo lettere e cifre minuscole, divise in parole: "Lim-Dûl's Vault" diventa ["lim", "duls", "vault"]. */
const wordsOf = (text: string): string[] =>
  text.normalize("NFD").replace(/[\p{M}'’]/gu, "").toLowerCase().replace(/æ/g, "ae").split(/[^a-z0-9]+/).filter(Boolean);

/** Quanti errori di battitura separano `typed` dall'inizio di `word`: lettere mancanti, in più, sbagliate o scambiate. */
function typos(typed: string, word: string): number {
  let beforePrevious: number[] = [];
  let previous = Array.from({ length: Math.min(word.length, typed.length + 2) + 1 }, (_, j) => j);
  for (let i = 1; i <= typed.length; i++) {
    const current = [i];
    for (let j = 1; j < previous.length; j++) {
      const wrong = typed[i - 1] === word[j - 1] ? 0 : 1;
      const swapped = i > 1 && j > 1 && typed[i - 1] === word[j - 2] && typed[i - 2] === word[j - 1];
      current.push(Math.min(previous[j]! + 1, current[j - 1]! + 1, previous[j - 1]! + wrong, swapped ? beforePrevious[j - 2]! + 1 : Infinity));
    }
    beforePrevious = previous;
    previous = current;
  }
  return Math.min(...previous);
}

/** Quanto una parola scritta è lontana da una del nome: 0 se ne è l'inizio, Infinity se non c'entra. */
function distance(typed: string, word: string, fuzzy: boolean): number {
  if (word.startsWith(typed)) return 0;
  if (typed.length >= 3 && word.includes(typed)) return 1;
  if (!fuzzy || typed.length < 4) return Infinity;
  const allowed = typed.length < 7 ? 1 : 2;
  // Una lettera che nel nome non c'è è di sicuro un errore: contarle evita quasi sempre il confronto completo, che è lento.
  let missing = 0;
  for (const letter of typed) if (!word.includes(letter) && ++missing > allowed) return Infinity;
  const errors = typos(typed, word);
  if (errors > allowed) return Infinity;
  return errors + (typed[0] === word[0] ? 1 : 2); // la prima lettera si sbaglia di rado
}

/**
 * Prepara la ricerca per nome in un elenco ordinato dalla carta più giocata alla meno giocata.
 * Conta sia quanto il nome somiglia al testo sia quanto la carta è giocata: "bolt" trova prima
 * Lightning Bolt di Bolt Bend.
 */
export function cardSearch(cards: readonly CardInfo[]): (text: string, limit: number) => CardInfo[] {
  // Le parole si ripetono molto tra i nomi: confrontarle una volta sola rende la ricerca immediata.
  const vocabulary = new Map<string, number>();
  const names = cards.map(({ name }) => {
    const words = wordsOf(name);
    return {
      joined: words.join(""),
      words: words.map((word) => vocabulary.get(word) ?? (vocabulary.set(word, vocabulary.size), vocabulary.size - 1)),
    };
  });
  const dictionary = [...vocabulary.keys()];

  function find(typed: string[], fuzzy: boolean): { index: number; score: number }[] {
    const joined = typed.join("");
    const distances = typed.map((part) => dictionary.map((word) => distance(part, word, fuzzy)));
    const found: { index: number; score: number }[] = [];
    names.forEach((name, index) => {
      if (name.joined === joined) return found.push({ index, score: 0 });
      let penalty = 0;
      const withoutSpaces = typed.length === 1 && name.joined.startsWith(joined); // "solring"
      if (!withoutSpaces) {
        // Ogni parola scritta deve corrispondere a una del nome, nello stesso ordine.
        let next = 0;
        for (const [i, wordDistances] of distances.entries()) {
          while (next < name.words.length && wordDistances[name.words[next]!] === Infinity) next++;
          if (next === name.words.length) return;
          penalty += wordDistances[name.words[next]!]! + (i === 0 && next > 0 ? 1 : 0);
          next++;
        }
      }
      found.push({ index, score: (index + 100) * 4 ** penalty });
    });
    return found.sort((a, b) => a.score - b.score);
  }

  return (text, limit) => {
    const typed = wordsOf(text);
    if (typed.length === 0) return [];
    const exact = find(typed, false);
    // Gli errori di battitura si cercano solo se serve: altrimenti aggiungerebbero nomi che non c'entrano.
    const found = exact.length > 0 ? exact : find(typed, true);
    return found.slice(0, limit).map(({ index }) => cards[index]!);
  };
}
