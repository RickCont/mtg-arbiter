import { useEffect, useRef, useState } from "react";
import type { CardCandidate } from "../domain/card.ts";
import { SURE } from "../domain/cardRecognition.ts";
import type { CardCatalog } from "../ports/CardCatalog.ts";
import type { PhotoReader, ReadingProgress } from "../ports/PhotoReader.ts";
import { Camera } from "./Camera.tsx";
import { CameraIcon } from "./icons.tsx";
import { Popup } from "./Popup.tsx";

type Reading =
  | { camera: true }
  | { controller: AbortController; progress: ReadingProgress }
  | { found: CardCandidate[]; chosen: boolean[] }
  | { error: string };

interface Props {
  reader: PhotoReader;
  /** Undefined finché non è pronto: senza, i nomi letti non si riconoscono. */
  catalog: CardCatalog | undefined;
  /** La zona scelta nel Builder, per esempio "Battlefield di P1": le carte vanno lì invece che nel pool. */
  destination: string | undefined;
  onFound: (cards: CardCandidate[]) => void;
}

/**
 * Mentre si sceglie una foto dalla galleria l'app è in secondo piano, e Android può chiuderla per liberare memoria:
 * la pagina riparte, e la foto è persa. Questo segno, nella sessione della scheda, lo fa sapere alla pagina che riparte.
 */
const CHOOSING = "mtg-arbiter:choosing-photo";
/** Un segno più vecchio è di una scelta finita senza che la pagina lo sapesse. */
const CHOOSING_FOR = 10 * 60_000;

function lostPhoto(): boolean {
  const since = Number(sessionStorage.getItem(CHOOSING));
  sessionStorage.removeItem(CHOOSING);
  return since > 0 && Date.now() - since < CHOOSING_FOR;
}
/** Letto una volta sola, all'avvio della pagina: dopo, il segno è di questa pagina. */
const LOST = lostPhoto();

/**
 * Riconosce le carte in una foto, scattata al momento o presa dalla galleria. Le carte trovate si controllano in un
 * elenco, e quelle scelte finiscono nella zona scelta, o nel pool come quelle cercate per nome. La foto non lascia il telefono.
 */
export function PhotoScan({ reader, catalog, destination, onFound }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState<Reading | null>(() =>
    LOST ? { error: "La foto non è arrivata: Android ha chiuso l'app mentre era aperta la galleria, per liberare memoria. Con Scatta, la fotocamera resta dentro l'app." } : null);

  // Chiusa la galleria senza scegliere, la pagina è ancora qui: il segno non serve più.
  useEffect(() => {
    const element = input.current!;
    const chosen = () => sessionStorage.removeItem(CHOOSING);
    element.addEventListener("cancel", chosen);
    return () => element.removeEventListener("cancel", chosen);
  }, []);

  async function read(photo: Blob, catalog: CardCatalog) {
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

  function gallery() {
    sessionStorage.setItem(CHOOSING, String(Date.now()));
    input.current?.click();
    setReading(null);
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
      <button type="button" className="photo" aria-label="Da una foto" title="Da una foto" disabled={!catalog} onClick={() => setReading({ camera: true })}>
        <CameraIcon />
      </button>
      <input ref={input} type="file" accept="image/*" aria-label="Foto delle carte" hidden
        onChange={(event) => {
          sessionStorage.removeItem(CHOOSING);
          const photo = event.target.files?.[0];
          event.target.value = ""; // la stessa foto, scelta di nuovo, si rilegge
          if (photo && catalog) void read(photo, catalog);
        }} />
      {reading && "camera" in reading && (
        <Camera onPhoto={(photo) => catalog && void read(photo, catalog)} onGallery={gallery} onClose={cancel} />
      )}
      {reading && "controller" in reading && (
        <Popup title="Lettura della foto">
          <p className="hint" role="status">
            {reading.progress.stage === "preparing"
              ? "Preparo il lettore."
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
          : count === 1 ? "Metti 1 carta nel pool" : `Metti ${count} carte nel pool`}
      </button>
    </Popup>
  );
}
