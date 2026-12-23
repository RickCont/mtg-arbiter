import type { EngineVersion } from "../domain/engineVersion.ts";

export function App({ engineVersion }: { engineVersion: EngineVersion }) {
  const date = new Date(engineVersion.date).toLocaleDateString("it-IT", { timeZone: "UTC" });
  return (
    <main>
      <h1>MTG Stack Analyzer</h1>
      <p>
        Motore: phase.rs {engineVersion.commit.slice(0, 7)} del {date}
      </p>
    </main>
  );
}
