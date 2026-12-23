// Ciò che la UI di phase.rs trova quando si apre: una partita salvata e le sue preferenze.

/** Il database in cui phase.rs salva le partite, e anche il nome del suo unico archivio. */
const SAVED_GAMES = "phase-game-state";

const PREFERENCES = "phase-preferences";
/** Le preferenze che servono a una partita giocata da una persona sola per tutti. */
const HOT_SEAT = {
  priorityPassingMode: "FullControl",
  dismissedFlowHelpNudge: true,
  dismissedSandboxToolsNudge: true,
  dismissedReportCardNudge: true,
};
/** La versione delle preferenze di phase.rs a cui appartengono questi nomi: dalle successive le aggiorna da sola. */
const PREFERENCES_VERSION = 43;

/** Salva la partita al posto di quella precedente. */
export async function saveGame(id: string, state: object): Promise<void> {
  const opening = indexedDB.open(SAVED_GAMES);
  opening.onupgradeneeded = () => opening.result.createObjectStore(SAVED_GAMES);
  const database = await new Promise<IDBDatabase>((resolve, reject) => {
    opening.onsuccess = () => resolve(opening.result);
    opening.onerror = () => reject(opening.error);
  });
  try {
    const transaction = database.transaction(SAVED_GAMES, "readwrite");
    const games = transaction.objectStore(SAVED_GAMES);
    games.clear(); // ogni partita pesa circa 1 MB, e si gioca solo l'ultima
    games.put(state, `phase-game:${id}`);
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    database.close();
  }
}

/** Imposta le preferenze di phase.rs, conservando quelle scelte dall'utente nella sua UI. */
export function preparePreferences(storage: Pick<Storage, "getItem" | "setItem">): void {
  let saved: { state?: object; version?: number } | null = null;
  try {
    saved = JSON.parse(storage.getItem(PREFERENCES) ?? "null");
  } catch {
    // Illeggibili: phase.rs ripartirebbe comunque dalle sue predefinite.
  }
  storage.setItem(PREFERENCES, JSON.stringify({ state: { ...saved?.state, ...HOT_SEAT }, version: saved?.version ?? PREFERENCES_VERSION }));
}
