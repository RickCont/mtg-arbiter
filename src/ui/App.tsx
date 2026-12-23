import { useEffect, useState } from "react";
import { newBoard } from "../domain/board.ts";
import type { EngineVersion } from "../domain/engineVersion.ts";
import type { BoardRepository } from "../ports/BoardRepository.ts";
import { Builder } from "./Builder.tsx";
import { Simulator } from "./Simulator.tsx";
import "./style.css";

export function App({ engineVersion, boards }: { engineVersion: EngineVersion; boards: BoardRepository }) {
  const [board, setBoard] = useState(() => boards.load() ?? newBoard());
  const [simulating, setSimulating] = useState(false);
  useEffect(() => boards.save(board), [boards, board]);

  // Durante la simulazione il Builder resta montato: al ritorno è come lo si era lasciato.
  return (
    <main>
      <Builder board={board} engineVersion={engineVersion} hidden={simulating} onChange={setBoard} onStart={() => setSimulating(true)} />
      {simulating && <Simulator board={board} onExit={() => setSimulating(false)} />}
    </main>
  );
}
