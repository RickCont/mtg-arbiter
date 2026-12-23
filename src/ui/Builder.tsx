import { useState } from "react";
import type { BoardState } from "../domain/board.ts";
import type { EngineVersion } from "../domain/engineVersion.ts";
import { CardPool } from "./CardPool.tsx";
import { PlayerPanel } from "./PlayerPanel.tsx";
import { PlayerTabs } from "./PlayerTabs.tsx";
import { TopBar } from "./TopBar.tsx";
import { Zones } from "./Zones.tsx";

interface Props {
  board: BoardState;
  engineVersion: EngineVersion;
  hidden: boolean;
  onChange: (board: BoardState) => void;
  onStart: () => void;
}

/** Prepara il board. Mostra un giocatore alla volta: 4-5 insieme avrebbero comandi troppo piccoli da toccare. */
export function Builder({ board, engineVersion, hidden, onChange, onStart }: Props) {
  const [selected, setSelected] = useState(0);
  const seat = Math.min(selected, board.players.length - 1);
  return (
    <div className="builder" hidden={hidden}>
      <TopBar board={board} onChange={onChange} onStart={onStart} />
      <CardPool engineVersion={engineVersion} />
      <section className="board" aria-label="Board">
        <PlayerTabs board={board} selected={seat} onSelect={setSelected} />
        <PlayerPanel board={board} seat={seat} onChange={onChange} />
        <Zones player={board.players[seat]!} />
      </section>
    </div>
  );
}
