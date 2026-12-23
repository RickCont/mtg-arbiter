import { useEffect, useState } from "react";
import { newBoard } from "../domain/board.ts";
import type { EngineVersion } from "../domain/engineVersion.ts";
import type { BoardRepository } from "../ports/BoardRepository.ts";
import type { CardCatalog } from "../ports/CardCatalog.ts";
import { Builder } from "./Builder.tsx";
import { Simulator } from "./Simulator.tsx";
import "./style.css";

interface Props {
  engineVersion: EngineVersion;
  boards: BoardRepository;
  /** Si carica mentre l'app è già utilizzabile. */
  catalog: Promise<CardCatalog>;
}

export function App({ engineVersion, boards, catalog: loading }: Props) {
  const [board, setBoard] = useState(() => boards.load() ?? newBoard());
  const [catalog, setCatalog] = useState<CardCatalog>();
  const [catalogFailed, setCatalogFailed] = useState(false);
  const [simulating, setSimulating] = useState(false);
  useEffect(() => boards.save(board), [boards, board]);
  useEffect(() => void loading.then(setCatalog, () => setCatalogFailed(true)), [loading]);

  // Durante la simulazione il Builder resta montato: al ritorno è come lo si era lasciato.
  return (
    <main>
      <Builder board={board} catalog={catalog} catalogFailed={catalogFailed} engineVersion={engineVersion}
        hidden={simulating} onChange={setBoard} onStart={() => setSimulating(true)} />
      {simulating && <Simulator board={board} onExit={() => setSimulating(false)} />}
    </main>
  );
}
