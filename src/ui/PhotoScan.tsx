import { useRef, useState } from "react";
import type { CardCandidate } from "../domain/card.ts";
import { SURE } from "../domain/cardRecognition.ts";
import type { CardCatalog } from "../ports/CardCatalog.ts";
import type { PhotoReader, ReadingProgress } from "../ports/PhotoReader.ts";
import { CameraIcon } from "./icons.tsx";
import { Popup } from "./Popup.tsx";

type Reading =
  | { controller: AbortController; progress: ReadingProgress }
  | { found: CardCandidate[]; chosen: boolean[] }
  | { error: string };

interface Props {
  reader: PhotoReader;
  /** Undefined finché non è pronto: senza, i nomi letti non si riconoscono. */
  catalog: CardCatalog | undefined;
  /** La zona scelta nel Builder, per esempio "Battlefield di P1": le carte vanno lì invece che in attesa. */
  destination: string | undefined;
  onFound: (cards: CardCandidate[]) => void;
}

/**
 * Riconosce le carte in una foto, scattata al momento o presa dalla galleria. Le carte trovate si controllano in un
 * elenco, e quelle scelte finiscono nella zona scelta, o in attesa come quelle cercate per nome. La foto non lascia il telefono.
 */
export function PhotoScan({ reader, catalog, destination, onFound }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState<Reading | null>(null);

  async function read(photo: File, catalog: CardCatalog) {
    const controller = new AbortController();
    const onProgress = (progress: ReadingProgress) =>
      setReading((now) => (now && "controller" in now && now.controller === controller ? { controller, progress } : now));
    setReading({ controller, progress: { stage: "preparing", fraction: 0 } });
    try {
      const found = catalog.recognize(await reader.read(photo, { signal: controller.signal, onProgress }));
      // Le carte sicure sono già scelte; le altre le sceglie chi guarda la foto.
      if (!controller.signal.aborted) setReading({ found, chosen: found.map(({ confidence }) => confidence >= SURE) });
    } catch (error) {
      if (!controller.signal.aborted) setReading({ error: error instanceof Error ? error.message : String(error) });
    }
  }

  function cancel() {
    if (reading && "controller" in reading) reading.controller.abort();
    setReading(null);
  }

  function confirm(found: CardCandidate[], chosen: boolean[]) {
    onFound(found.filter((_, i) => chosen[i]));
    setReading(null);
  }

  return (
    <>
      <button type="button" className="photo" aria-label="Da una foto" title="Da una foto" disabled={!catalog} onClick={() => input.current?.click()}>
        <CameraIcon />
      </button>
      <input ref={input} type="file" accept="image/*" aria-label="Foto delle carte" hidden onChange={(event) => {
        const photo = event.target.files?.[0];
        event.target.value = ""; // la stessa foto, scelta di nuovo, si rilegge
        if (photo && catalog) void read(photo, catalog);
      }} />
      {reading && "controller" in reading && (
        <Popup title="Lettura della foto">
          <p className="hint" role="status">
            {reading.progress.stage === "preparing"
              ? "Preparo il lettore. La prima volta lo scarica: circa 22 MB."
              : "Cerco i nomi delle carte: qualche secondo."}
          </p>
          {reading.progress.stage === "preparing"
            ? <progress aria-label="Lettura in corso" />
            : <progress aria-label="Lettura in corso" value={reading.progress.fraction} />}
          <button type="button" onClick={cancel}>Annulla</button>
        </Popup>
      )}
      {reading && "found" in reading && (
        <Found catalog={catalog} found={reading.found} chosen={reading.chosen} destination={destination} onClose={cancel}
          onChoose={(chosen) => setReading({ ...reading, chosen })} onConfirm={() => confirm(reading.found, reading.chosen)} />
      )}
      {reading && "error" in reading && (
        <Popup title="La foto non si è letta" onClose={cancel}>
          <p className="hint" role="alert">{reading.error}</p>
        </Popup>
      )}
    </>
  );
}

interface FoundProps {
  catalog: CardCatalog | undefined;
  found: CardCandidate[];
  chosen: boolean[];
  destination: string | undefined;
  onChoose: (chosen: boolean[]) => void;
  onConfirm: () => void;
  onClose: () => void;
}

/** Le carte trovate, dall'alto in basso nella foto: si tocca una carta per sceglierla o scartarla. */
function Found({ catalog, found, chosen, destination, onChoose, onConfirm, onClose }: FoundProps) {
  const count = chosen.filter(Boolean).length;
  if (found.length === 0) {
    return (
      <Popup title="Nessuna carta trovata" onClose={onClose}>
        <p className="hint" role="status">Servono i nomi leggibili: più vicino, con più luce e senza riflessi sulle carte.</p>
      </Popup>
    );
  }
  return (
    <Popup title={`Carte nella foto: ${found.length}`} onClose={onClose}>
      <p className="hint">Quelle con il punto interrogativo sono incerte: controlla il testo letto prima di sceglierle.</p>
      <ul className="found" aria-label="Carte trovate nella foto">
        {found.map((candidate, i) => {
          const name = catalog?.get(candidate.matchedCardId)?.name ?? candidate.rawText;
          return (
            <li key={i}>
              <button type="button" aria-pressed={chosen[i]} onClick={() => onChoose(chosen.map((value, j) => (j === i ? !value : value)))}>
                <span>{name}{candidate.confidence < SURE && " ?"}</span>
                <small>letto: {candidate.rawText}</small>
              </button>
            </li>
          );
        })}
      </ul>
      <button type="button" className="primary" disabled={count === 0} onClick={onConfirm}>
        {destination
          ? `Metti ${count === 1 ? "1 carta" : `${count} carte`} in ${destination}`
          : count === 1 ? "Metti in attesa 1 carta" : `Metti in attesa ${count} carte`}
      </button>
    </Popup>
  );
}
