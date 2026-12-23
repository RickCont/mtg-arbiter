import type { EngineVersion } from "../domain/engineVersion.ts";

/** Ricerca e carte in attesa di una zona. Per ora solo lo spazio: li riempie la Milestone 2. */
export function CardPool({ engineVersion }: { engineVersion: EngineVersion }) {
  const date = new Date(engineVersion.date).toLocaleDateString("it-IT", { timeZone: "UTC" });
  return (
    <aside className="pool">
      <input type="search" placeholder="Cerca una carta" aria-label="Cerca una carta" disabled />
      <p className="hint">Le carte scelte aspetteranno qui la loro zona. La ricerca arriva con la Milestone 2.</p>
      <footer>phase.rs {engineVersion.commit.slice(0, 7)} del {date}</footer>
    </aside>
  );
}
