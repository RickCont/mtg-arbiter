// Costruzione e vista della partita senza il motore, per i test della UI. Devono rispettare gli stessi
// contratti degli adapter veri: li controlla tests/phase/ports.test.ts.
import { type BoardState, isCommander, ZONES } from "../../src/domain/board.ts";
import type { TextLine } from "../../src/domain/cardRecognition.ts";
import type { OfflineCopy, OfflineState } from "../../src/ports/OfflineCopy.ts";
import type { PhotoReader } from "../../src/ports/PhotoReader.ts";
import { type ScenarioLoader, ScenarioError } from "../../src/ports/ScenarioLoader.ts";
import type { SimulatorView } from "../../src/ports/SimulatorView.ts";

/** Quello che i test possono decidere. */
export const control: {
  /** Finché non si risolve, la partita resta in costruzione e la foto in lettura. */
  gate: Promise<void>;
  /** Se c'è, il motore, o il lettore delle foto, si blocca con questo messaggio. */
  failure?: string;
  /** Le righe che il lettore finto trova in qualunque foto. */
  lines: TextLine[];
  /** Il tipo e la dimensione delle foto che ha letto. */
  photos: { type: string; size: number }[];
  /** Dice alla copia finta sul dispositivo a che punto è. */
  offline: (state: OfflineState) => void;
  /** Quante volte l'app ha chiesto di riprovare il download. */
  retries: number;
} = { gate: Promise.resolve(), lines: [], photos: [], offline: (state) => { for (const listener of offlineListeners) listener(state); }, retries: 0 };

const offlineListeners = new Set<(state: OfflineState) => void>();
/** La copia dell'app sul dispositivo: non sa niente finché un test non usa control.offline. */
export const fakeOffline: OfflineCopy = {
  watch(listener) {
    offlineListeners.add(listener);
    return () => offlineListeners.delete(listener);
  },
  retry: () => { control.retries += 1; },
};

/** Legge in ogni foto le righe di control.lines. */
export const fakeReader: PhotoReader = {
  async read(photo, { signal, onProgress } = {}) {
    signal?.throwIfAborted();
    control.photos.push({ type: photo.type, size: photo.size });
    onProgress?.({ stage: "reading", fraction: 0.5 });
    await Promise.race([control.gate, new Promise((_, reject) => signal?.addEventListener("abort", () => reject(signal.reason)))]);
    signal?.throwIfAborted();
    if (control.failure) throw new Error(control.failure);
    return control.lines;
  },
};

const games = new Map<string, BoardState>();

export const fakeLoader: ScenarioLoader = {
  async load(board, signal) {
    await Promise.race([control.gate, new Promise((_, reject) => signal?.addEventListener("abort", () => reject(signal.reason)))]);
    signal?.throwIfAborted();
    if (control.failure) throw new Error(control.failure);
    const commanders = board.players.flatMap((player) => ZONES.flatMap((zone) => player.zones[zone].filter(({ id }) => isCommander(player, id))));
    const invalid = commanders.filter(({ info }) => !info.types.startsWith("Legendary"));
    if (invalid.length > 0) throw new ScenarioError(invalid.map(({ id }) => ({ card: id, message: "non può fare da comandante: serve una creatura leggendaria." })));
    const id = `finta-${games.size + 1}`;
    games.set(id, board);
    return { id, players: board.players.length };
  },
};

/** Una partita in cui si può solo passare la priorità, farla finire o uscire. */
export const fakeSimulator: SimulatorView = {
  open(container, { id, players }, { onActing, onExit }) {
    let seat = games.get(id)!.activePlayer;
    const button = (text: string, onclick: () => void) => Object.assign(document.createElement("button"), { textContent: text, onclick });
    container.append(
      button("Passa", () => onActing(seat = (seat + 1) % players)),
      button("Concludi", () => onActing(null)),
      button("Esci dalla partita", onExit),
    );
    const timer = setTimeout(() => onActing(seat));
    return () => {
      clearTimeout(timer);
      container.replaceChildren();
    };
  },
};
