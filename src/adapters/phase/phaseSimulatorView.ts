import type { SimulatorView } from "../../ports/SimulatorView.ts";
import type { SimulatorMessage } from "./simulator/messages.ts";

/** La UI di phase.rs in un iframe, che riprende la partita lasciata da phaseScenarioLoader. */
export const phaseSimulatorView: SimulatorView = {
  open(container, { id, players }, { onActing, onExit }) {
    const game = `/game/${id}?mode=local&players=${players}`;
    const url = `/phase/index.html?open=${encodeURIComponent(game)}`;
    const frame = document.createElement("iframe");
    frame.title = "Partita in phase.rs";

    const onMessage = ({ source, data }: MessageEvent<SimulatorMessage | undefined>) => {
      if (source !== frame.contentWindow) return;
      if (data?.type === "phase:acting") onActing(data.seat);
      if (data?.type === "phase:exited") onExit();
    };
    frame.onload = () => {
      // Dopo un errore phase.rs propone di ricaricarsi, ma all'indirizzo della partita c'è la nostra app.
      // Riaperta da capo, riprende dall'ultima azione.
      if (!("__PHASE_CONFIG__" in frame.contentWindow!)) frame.src = url;
      frame.contentWindow!.focus(); // per le scorciatoie da tastiera
    };
    window.addEventListener("message", onMessage);
    frame.src = url;
    container.append(frame);
    return () => {
      window.removeEventListener("message", onMessage);
      frame.remove();
    };
  },
};
