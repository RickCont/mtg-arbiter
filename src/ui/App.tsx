import { useCallback, useEffect, useState } from "react";
import { newBoard } from "../domain/board.ts";
import type { EngineVersion } from "../domain/engineVersion.ts";
import type { BoardRepository } from "../ports/BoardRepository.ts";
import type { CardCamera } from "../ports/CardCamera.ts";
import type { CardCatalog } from "../ports/CardCatalog.ts";
import type { OfflineCopy } from "../ports/OfflineCopy.ts";
import type { PhotoReader } from "../ports/PhotoReader.ts";
import type { Scenario, ScenarioLoader } from "../ports/ScenarioLoader.ts";
import type { SimulatorView } from "../ports/SimulatorView.ts";
import { Builder } from "./Builder.tsx";
import { FirstDownload } from "./FirstDownload.tsx";
import { RotateNotice } from "./RotateNotice.tsx";
import { Simulator } from "./Simulator.tsx";
import { StartError, Starting } from "./StartPopups.tsx";
import "./style.css";

interface Props {
  engineVersion: EngineVersion;
  boards: BoardRepository;
  /** Si carica mentre l'app è già utilizzabile. */
  catalog: Promise<CardCatalog>;
  /** Legge le foto delle carte. */
  reader: PhotoReader;
  camera: CardCamera | undefined;
  loader: ScenarioLoader;
  simulator: SimulatorView;
  /** Manca dove l'app non si scarica sul dispositivo, come con npm run dev. */
  offline?: OfflineCopy;
}

type Simulation = { starting: AbortController } | { error: unknown } | { scenario: Scenario };

export function App({ engineVersion, boards, catalog: loading, reader, camera, loader, simulator, offline }: Props) {
  const [board, setBoard] = useState(() => boards.load() ?? newBoard());
  const [catalog, setCatalog] = useState<CardCatalog>();
  const [catalogFailed, setCatalogFailed] = useState(false);
  const [simulation, setSimulation] = useState<Simulation | null>(null);
  const edit = useCallback(() => setSimulation(null), []);
  useEffect(() => boards.save(board), [boards, board]);
  useEffect(() => void loading.then(setCatalog, () => setCatalogFailed(true)), [loading]);

  async function start() {
    const starting = new AbortController();
    setSimulation({ starting });
    const outcome = await loader.load(board, starting.signal).then((scenario) => ({ scenario }), (error: unknown) => ({ error }));
    if (!starting.signal.aborted) setSimulation(outcome);
  }

  // Durante la simulazione il Builder resta montato: al ritorno è come lo si era lasciato.
  const scenario = simulation && "scenario" in simulation ? simulation.scenario : undefined;
  return (
    <main>
      <Builder board={board} catalog={catalog} catalogFailed={catalogFailed} reader={reader} camera={camera} engineVersion={engineVersion}
        hidden={scenario !== undefined} onChange={setBoard} onStart={start} />
      {simulation && "starting" in simulation && <Starting onCancel={() => { simulation.starting.abort(); edit(); }} />}
      {simulation && "error" in simulation && <StartError board={board} error={simulation.error} onClose={edit} />}
      {scenario && <Simulator view={simulator} scenario={scenario} onEdit={edit} />}
      <RotateNotice />
      {offline && <FirstDownload copy={offline} />}
    </main>
  );
}
