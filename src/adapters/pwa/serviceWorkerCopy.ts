// La copia dell'app sul dispositivo è quella del service worker (static/sw.js): all'installazione scarica tutto ciò
// che serve senza il computer, e si attiva solo quando ha finito. Mentre scarica, dice alle pagine a che punto è.
import type { OfflineCopy, OfflineState } from "../../ports/OfflineCopy.ts";

interface Progress {
  readonly type: "offline";
  readonly done?: number;
  readonly total?: number;
  readonly failed?: boolean;
}

/** Registra il service worker e segue il suo download. */
export function serviceWorkerCopy(container: ServiceWorkerContainer = navigator.serviceWorker): OfflineCopy {
  let state: OfflineState | undefined;
  const listeners = new Set<(state: OfflineState) => void>();
  const set = (next: OfflineState) => {
    state = next;
    for (const listener of listeners) listener(next);
  };

  /** Un service worker che si installa: scarica, poi o si attiva o fallisce. */
  const follow = (worker: ServiceWorker) => {
    if (state?.stage !== "downloading") set({ stage: "downloading", fraction: 0 });
    worker.addEventListener("statechange", () => {
      if (worker.state === "activated") set({ stage: "ready" });
      if (worker.state === "redundant" && state?.stage === "downloading") set({ stage: "failed" });
    });
  };

  container.addEventListener("message", ({ data }: MessageEvent<Progress>) => {
    if (data?.type !== "offline") return;
    if (data.failed) set({ stage: "failed" });
    else if (data.total) set({ stage: "downloading", fraction: Math.min(1, (data.done ?? 0) / data.total) });
  });
  // Senza, i messaggi arrivati prima del caricamento della pagina aspetterebbero.
  container.startMessages();

  container.register("/sw.js").then((registration) => {
    registration.addEventListener("updatefound", () => registration.installing && follow(registration.installing));
    if (registration.installing) follow(registration.installing);
    else if (registration.active || registration.waiting) set({ stage: "ready" });
  }, (error: unknown) => console.warn("Service worker non registrato", error));
  // Il browser può togliere i dati di un sito quando manca spazio, ma non quelli che il sito chiede di tenere.
  void navigator.storage?.persist?.().catch(() => false);

  return {
    watch(listener) {
      listeners.add(listener);
      if (state) listener(state);
      return () => listeners.delete(listener);
    },
  };
}
