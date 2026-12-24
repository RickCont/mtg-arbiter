// L'app con una partita finta, per provare la UI senza il motore. Espone ai test anche gli adapter veri,
// per verificare che i finti si comportino allo stesso modo.
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { androidCamera } from "../../src/adapters/android/androidCamera.ts";
import { paddlePhotoReader } from "../../src/adapters/ocr/paddlePhotoReader.ts";
import { loadCardCatalog } from "../../src/adapters/phase/cardCatalog.ts";
import { phaseScenarioLoader } from "../../src/adapters/phase/phaseScenarioLoader.ts";
import { phaseSimulatorView } from "../../src/adapters/phase/phaseSimulatorView.ts";
import { engineVersion } from "../../src/adapters/phase/version.ts";
import { localBoardRepository } from "../../src/adapters/storage/localBoardRepository.ts";
import { App } from "../../src/ui/App.tsx";
import { control, fakeLoader, fakeOffline, fakeReader, fakeSimulator } from "./fakeSimulation.ts";

const exposed = {
  control,
  ports: {
    phase: { loader: phaseScenarioLoader, simulator: phaseSimulatorView, reader: paddlePhotoReader },
    finti: { loader: fakeLoader, simulator: fakeSimulator, reader: fakeReader },
  },
};
declare global {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface Window extends Exposed {}
}
type Exposed = typeof exposed;
Object.assign(window, exposed);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App engineVersion={engineVersion} boards={localBoardRepository(localStorage)} catalog={loadCardCatalog()} reader={fakeReader} camera={androidCamera()}
      loader={fakeLoader} simulator={fakeSimulator} offline={fakeOffline} />
  </StrictMode>,
);
