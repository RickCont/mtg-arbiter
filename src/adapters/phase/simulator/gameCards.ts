// I dati delle carte della partita in corso, al posto dei file completi di phase.rs (più di 140 MB, e circa
// 0,4 GB di memoria mentre si leggono). phaseScenarioLoader li salva in IndexedDB prima di aprire la partita;
// dentro la UI di phase.rs, `serveGameCards` li dà a chi chiede i file completi.
// Lo usano sia l'app sia la build della UI di phase.rs: solo API del browser.

/** I file completi di phase.rs, e il nome con cui si salva la parte che serve alla partita. */
const FILES: Readonly<Record<string, "cards" | "images">> = {
  "/phase/card-data.json": "cards",
  "/phase/scryfall-data.json": "images",
};

/** phase.rs usa lo stesso spazio: i nostri nomi non devono iniziare per "phase". */
const DATABASE = "mtg-arbiter-game-cards";
const STORE = "files";

function open(): Promise<IDBDatabase> {
  const opening = indexedDB.open(DATABASE);
  opening.onupgradeneeded = () => opening.result.createObjectStore(STORE);
  return new Promise((resolve, reject) => {
    opening.onsuccess = () => resolve(opening.result);
    opening.onerror = () => reject(opening.error);
  });
}

function finished(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error);
  });
}

/** Salva i dati delle carte di una partita, al posto di quelli della precedente. */
export async function saveGameCards(files: { readonly cards: string; readonly images: string }): Promise<void> {
  const database = await open();
  try {
    const transaction = database.transaction(STORE, "readwrite");
    const store = transaction.objectStore(STORE);
    store.put(files.cards, "cards");
    store.put(files.images, "images");
    await finished(transaction);
  } finally {
    database.close();
  }
}

async function load(name: "cards" | "images"): Promise<string | undefined> {
  const database = await open();
  try {
    const request = database.transaction(STORE).objectStore(STORE).get(name);
    return await new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result as string | undefined);
      request.onerror = () => reject(request.error);
    });
  } finally {
    database.close();
  }
}

const SERVING = Symbol.for("mtg-arbiter:serve-game-cards");

/**
 * Da qui in poi, nella finestra o nel worker `scope`, chi chiede i file completi delle carte riceve quelli della
 * partita. Se non ce ne sono, per esempio in una pagina di phase.rs aperta da sola, arrivano quelli completi.
 */
export function serveGameCards(scope: typeof globalThis & { [SERVING]?: true }): void {
  if (scope[SERVING]) return;
  scope[SERVING] = true;
  const original = scope.fetch.bind(scope);
  scope.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), scope.location.href);
    const name = url.origin === scope.location.origin ? FILES[url.pathname] : undefined;
    const text = name && (await load(name).catch(() => undefined));
    return text ? new Response(text, { headers: { "Content-Type": "application/json" } }) : original(input, init);
  };
}
