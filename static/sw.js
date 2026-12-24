// Service worker dell'app: la fa ripartire senza rete, con quello che ha già scaricato.
// Lo registra src/main.tsx, solo nella build. scripts/pwa/plugin.ts mette al posto di __BUILD__ la build da servire:
// { app: impronta dei file dell'app, phase: build di phase.rs, files: i file dell'app da tenere subito }.
const BUILD = __BUILD__;
const APP = `app-${BUILD.app}`;
/**
 * La build di phase.rs (UI, motore, dati delle carte) si tiene man mano che serve, finché non cambia. Dei dati delle
 * carte si scaricano solo i file di quelle usate in una partita (card-shards).
 */
const PHASE = `phase-${BUILD.phase}`;
const PHASE_FILES = /^\/(phase|audio|card-shards)\/|^\/(cards\.json|logo\.webp)$/;

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(APP).then((cache) => cache.addAll(BUILD.files)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) if (name !== APP && name !== PHASE) await caches.delete(name);
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  // Le immagini delle carte arrivano da Scryfall, e l'audio a pezzi: se ne occupa la cache del browser.
  if (request.method !== "GET" || url.origin !== location.origin || request.headers.has("range")) return;
  const cache = PHASE_FILES.test(url.pathname) ? PHASE : APP;
  event.respondWith(request.mode === "navigate" ? page(request, url, cache) : file(event, cache));
});

/**
 * Le pagine dalla rete, per avere sempre l'ultima versione. Senza rete, o senza il server, l'ultima scaricata: con
 * npm run phone fermo, l'indirizzo del tunnel risponde ancora, ma con una pagina d'errore di Cloudflare (530).
 */
async function page(request, url, name) {
  const key = url.origin + url.pathname; // una sola copia di /phase/index.html, qualunque partita apra
  // Un indirizzo mai visto, come quello di una partita ricaricata, è la nostra app: lo ha deciso il server.
  const saved = async () => (await caches.match(key)) ?? (await caches.match("/"));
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
  const cached = await cache.match(event.request);
  if (cached) return cached;
  const response = await fetch(event.request);
  // Se lo spazio non basta pazienza: si riscarica la prossima volta.
  if (response.status === 200) event.waitUntil(cache.put(event.request, response.clone()).catch(() => {}));
  return response;
}
