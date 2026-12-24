import { expect, test } from "vitest";
import { preparePreferences } from "../src/adapters/phase/handoff.ts";

/** Le preferenze di phase.rs dopo l'avvio di una simulazione, partendo da quelle salvate. */
function prepared(saved: string | null) {
  let written = "";
  preparePreferences({ getItem: () => saved, setItem: (_, value) => { written = value; } });
  return JSON.parse(written);
}

const HOT_SEAT = { priorityPassingMode: "FullControl", dismissedFlowHelpNudge: true, dismissedSandboxToolsNudge: true, dismissedReportCardNudge: true };

test("la prima volta phase.rs parte già pronto per il controllo manuale", () => {
  expect(prepared(null)).toEqual({ state: HOT_SEAT, version: 43 });
});

test("quello che l'utente ha scelto in phase.rs resta, con la versione a cui appartiene", () => {
  const saved = { state: { language: "it", animationSpeed: 0.5, priorityPassingMode: "Mtga" }, version: 47 };
  expect(prepared(JSON.stringify(saved))).toEqual({ state: { language: "it", animationSpeed: 0.5, ...HOT_SEAT }, version: 47 });
});

test.each(["{rotto", "null", "3"])("preferenze illeggibili (%s) non impediscono di partire", (saved) => {
  expect(prepared(saved)).toEqual({ state: HOT_SEAT, version: 43 });
});
