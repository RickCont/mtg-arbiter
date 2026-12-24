// Composition root: l'unico punto in cui gli adapter vengono collegati alla UI.
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { paddlePhotoReader } from "./adapters/ocr/paddlePhotoReader.ts";
import { loadCardCatalog } from "./adapters/phase/cardCatalog.ts";
import { phaseScenarioLoader } from "./adapters/phase/phaseScenarioLoader.ts";
import { phaseSimulatorView } from "./adapters/phase/phaseSimulatorView.ts";
import { engineVersion } from "./adapters/phase/version.ts";
import { serviceWorkerCopy } from "./adapters/pwa/serviceWorkerCopy.ts";
import { localBoardRepository } from "./adapters/storage/localBoardRepository.ts";
import { App } from "./ui/App.tsx";

// Nella build, il service worker scarica l'app sul dispositivo: funziona senza il computer e senza rete (static/sw.js).
const offline = import.meta.env.PROD && "serviceWorker" in navigator ? serviceWorkerCopy() : undefined;

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App engineVersion={engineVersion} boards={localBoardRepository(localStorage)} catalog={loadCardCatalog()}
      reader={paddlePhotoReader} loader={phaseScenarioLoader} simulator={phaseSimulatorView} offline={offline} />
  </StrictMode>,
);
