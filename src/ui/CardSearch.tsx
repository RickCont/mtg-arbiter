import type { KeyboardEvent, ReactNode, Ref } from "react";
import type { CardInfo } from "../domain/card.ts";
import { keepFocus } from "./keepFocus.ts";
import { ManaCost } from "./ManaCost.tsx";

interface Props {
  ref: Ref<HTMLInputElement>;
  disabled: boolean;
  text: string;
  results: readonly CardInfo[];
  /** Il risultato scelto da Invio, o dal tocco su una zona. */
  highlighted: number;
  onText: (text: string) => void;
  onHighlight: (index: number) => void;
  onPick: (card: CardInfo) => void;
  /** Altri comandi, accanto al campo. */
  children?: ReactNode;
}

/** Il campo di ricerca con i suoi risultati: frecce per scorrere, Invio per scegliere. */
export function CardSearch({ ref, disabled, text, results, highlighted, onText, onHighlight, onPick, children }: Props) {
  function onKeyDown(event: KeyboardEvent) {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (step && results.length > 0) {
      event.preventDefault();
      onHighlight((highlighted + step + results.length) % results.length);
    } else if (event.key === "Enter" && results[highlighted]) {
      onPick(results[highlighted]);
    } else if (event.key === "Escape") {
      onText("");
    }
  }

  return (
    <>
      <div className="search">
        <input
          ref={ref} type="search" placeholder="Cerca carta" aria-label="Cerca una carta" disabled={disabled}
          role="combobox" aria-expanded={results.length > 0} aria-controls="results" aria-activedescendant={results.length > 0 ? `result-${highlighted}` : undefined}
          autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false} enterKeyHint="enter"
          value={text} onChange={(event) => onText(event.target.value)} onKeyDown={onKeyDown}
        />
        {children}
      </div>
      {results.length > 0 && (
        <ul id="results" className="results" role="listbox" aria-label="Carte trovate" onMouseDown={keepFocus}>
          {results.map((card, i) => (
            <li key={card.id} id={`result-${i}`} role="option" aria-selected={i === highlighted} onClick={() => onPick(card)}
              ref={i === highlighted ? (item) => item?.scrollIntoView({ block: "nearest" }) : undefined}>
              <span>{card.name}</span>
              <ManaCost cost={card.manaCost} />
              <small>{card.types}</small>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
