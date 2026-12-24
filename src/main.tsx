// Composition root: l'unico punto in cui gli adapter vengono collegati alla UI.
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { androidCamera } from "./adapters/android/androidCamera.ts";
import { paddlePhotoReader } from "./adapters/ocr/paddlePhotoReader.ts";
import { loadCardCatalog } from "./adapters/phase/cardCatalog.ts";
import { phaseScenarioLoader } from "./adapters/phase/phaseScenarioLoader.ts";
import { phaseSimulatorView } from "./adapters/phase/phaseSimulatorView.ts";
import { engineVersion } from "./adapters/phase/version.ts";
import { serviceWorkerCopy } from "./adapters/pwa/serviceWorkerCopy.ts";
import { localBoardRepository } from "./adapters/storage/localBoardRepository.ts";
import { App } from "./ui/App.tsx";

// Nell'app Android la fotocamera e la lettura delle foto sono native, e i file dell'app sono già sul telefono.
const camera = androidCamera();
// Nel browser, con la build, il service worker scarica l'app sul dispositivo: funziona senza il computer e senza rete (static/sw.js).
const offline = import.meta.env.PROD && !camera && "serviceWorker" in navigator ? serviceWorkerCopy() : undefined;

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App engineVersion={engineVersion} boards={localBoardRepository(localStorage)} catalog={loadCardCatalog()}
      reader={paddlePhotoReader} camera={camera} loader={phaseScenarioLoader} simulator={phaseSimulatorView} offline={offline} />
  </StrictMode>,
);
