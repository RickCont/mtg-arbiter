// Composition root: l'unico punto in cui gli adapter vengono collegati alla UI.
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { loadCardCatalog } from "./adapters/phase/cardCatalog.ts";
import { phaseScenarioLoader } from "./adapters/phase/phaseScenarioLoader.ts";
import { phaseSimulatorView } from "./adapters/phase/phaseSimulatorView.ts";
import { engineVersion } from "./adapters/phase/version.ts";
import { localBoardRepository } from "./adapters/storage/localBoardRepository.ts";
import { App } from "./ui/App.tsx";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App engineVersion={engineVersion} boards={localBoardRepository(localStorage)} catalog={loadCardCatalog()}
      loader={phaseScenarioLoader} simulator={phaseSimulatorView} />
  </StrictMode>,
);
