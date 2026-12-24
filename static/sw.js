// Service worker dell'app: la fa funzionare senza il computer che la serve, e senza rete.
// Lo registra src/adapters/pwa/serviceWorkerCopy.ts, solo nella build. scripts/pwa/plugin.ts mette al posto di
// __BUILD__ la build da servire: { app, phase, cards: impronte; files, phaseFiles, cardFiles: [percorso, byte];
// size: i byte di tutto, pacchetti delle carte compresi }.
const BUILD = __BUILD__;
const APP = `app-${BUILD.app}`;
/** La build di phase.rs: la sua UI, il motore, gli effetti sonori. Cambia solo con un'altra versione di phase.rs. */
const PHASE = `phase-${BUILD.phase}`;
/** L'elenco delle carte e i loro dati (card-shards), che l'app prepara dalla build di phase.rs. */
const CARDS = `cards-${BUILD.cards}`;
const PHASE_FILES = /^\/(phase|audio)\/|^\/logo\.webp$/;
const CARD_FILES = /^\/card-shards\/|^\/cards\.json$/;
/** Come in src/adapters/phase/cardShards.ts. */
const SHARDS = "/card-shards/";
const shardUrl = (name) => `${SHARDS}${name}.jsonz`;
/**
 * Vite risponde con Vary: Origin, e la pagina chiede script e CSS con l'intestazione Origin, che il service worker non
 * manda quando scarica: per la cache sarebbero richieste diverse. Per i nostri file Origin non cambia niente.
 */
const MATCH = { ignoreVary: true };

/**
 * All'installazione si scarica tutto ciò che serve per giocare e leggere le foto: l'app è pronta senza il computer
 * solo quando il service worker si attiva. Se il download si interrompe, quello che è arrivato resta: si riprende
 * dal resto alla prossima apertura con il computer acceso.
 */
self.addEventListener("install", (event) => {
  event.waitUntil(download().then(() => self.skipWaiting(), async (error) => {
    await tell({ failed: true });
    throw error;
  }));
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) if (![APP, PHASE, CARDS].includes(name)) await caches.delete(name);
    await self.clients.claim();
  })());
});

/** Alle pagine dell'app, anche a quelle che questo service worker non controlla ancora: a che punto è il download. */
async function tell(message) {
  for (const client of await self.clients.matchAll({ type: "window", includeUncontrolled: true })) {
    client.postMessage({ type: "offline", ...message });
  }
}

async function download() {
  const progress = { done: 0, total: BUILD.size };
  let told = 0;
  const step = async (bytes) => {
    progress.done += bytes;
    // Una notizia ogni 1% basta.
    if (progress.done - told < progress.total / 100) return;
    told = progress.done;
    await tell(progress);
  };
  await tell(progress);
  await keep(APP, BUILD.files, step);
  await keep(PHASE, BUILD.phaseFiles, step);
  await keep(CARDS, BUILD.cardFiles, step);
  await keepShards(step);
}

async function fetchOk(path) {
  // no-cache: dal server, o dalla cache del browser se il server dice che il file non è cambiato.
  const response = await fetch(path, { cache: "no-cache" });
  // Anche la pagina d'errore di Cloudflare (530), che arriva quando npm run phone è fermo.
  if (!response.ok || response.redirected) throw new Error(`${path}: ${response.status}`);
  return response;
}

/** Tiene i file in quella cache, scaricando solo quelli che non ha. Quattro alla volta. */
async function keep(name, files, step) {
  const cache = await caches.open(name);
  const pending = [...files];
  const next = async () => {
    for (let file = pending.shift(); file; file = pending.shift()) {
      const [path, size] = file;
      if (!(await cache.match(path, MATCH))) {
        // Un file dell'app con l'impronta nel nome è uguale in ogni build che lo contiene: lo dà quella di prima.
        const previous = path.startsWith("/assets/") ? await caches.match(path, MATCH) : undefined;
        await cache.put(path, previous ?? (await fetchOk(path)));
      }
      await step(size);
    }
  };
  await Promise.all([next(), next(), next(), next()]);
}

/**
 * I dati delle carte: 16 pacchetti, ognuno con i file di centinaia di carte uno dopo l'altro (packs.json dice dove).
 * Ogni file si tiene da solo, compresso com'è, per darlo al worker che costruisce la partita quando lo chiede.
 * Un pacchetto alla volta, per non occupare memoria: circa 1,5 MB.
 */
async function keepShards(step) {
  const cache = await caches.open(CARDS);
  const packs = await (await cache.match(`${SHARDS}packs.json`, MATCH))?.json();
  for (const { file, size, shards } of packs ?? []) {
    // I file di un pacchetto si tengono tutti prima di passare al successivo: se c'è l'ultimo, ci sono tutti.
    if (!(await cache.match(shardUrl(shards.at(-1)[0]), MATCH))) {
      const bytes = await (await fetchOk(`${SHARDS}${file}`)).arrayBuffer();
      await Promise.all(shards.map(([name, offset, length]) =>
        cache.put(shardUrl(name), new Response(bytes.slice(offset, offset + length), { headers: { "content-type": "application/gzip" } }))));
    }
    await step(size);
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  // Le immagini delle carte arrivano da Scryfall, e la musica a pezzi: se ne occupa la cache del browser.
  if (request.method !== "GET" || url.origin !== location.origin || request.headers.has("range")) return;
  const cache = CARD_FILES.test(url.pathname) ? CARDS : PHASE_FILES.test(url.pathname) ? PHASE : APP;
  event.respondWith(request.mode === "navigate" ? page(request, url, cache) : file(event, cache));
});

/**
 * Le pagine dalla rete, per avere sempre l'ultima versione. Senza rete, o senza il server, l'ultima scaricata: con
 * npm run phone fermo, l'indirizzo del tunnel risponde ancora, ma con una pagina d'errore di Cloudflare (530).
 */
async function page(request, url, name) {
  const key = url.origin + url.pathname; // una sola copia di /phase/index.html, qualunque partita apra
  // Un indirizzo mai visto, come quello di una partita ricaricata, è la nostra app: lo ha deciso il server.
  const saved = async () => (await caches.match(key, MATCH)) ?? (await caches.match("/", MATCH));
  let response;
  try {
    response = await fetch(request);
  } catch (error) {
    const cached = await saved();
    if (cached) return cached;
    throw error;
  }
  if (response.ok && !response.redirected) await (await caches.open(name)).put(key, response.clone());
  return response.status >= 500 ? ((await saved()) ?? response) : response;
}

/** Gli altri file non cambiano: o hanno l'impronta nel nome, o stanno in una cache che ha il nome della build. */
async function file(event, name) {
  const cache = await caches.open(name);
  const cached = await cache.match(event.request, MATCH);
  if (cached) return cached;
  const response = await fetch(event.request);
  // Se lo spazio non basta pazienza: si riscarica la prossima volta.
  if (response.status === 200) event.waitUntil(cache.put(event.request, response.clone()).catch(() => {}));
  return response;
}
