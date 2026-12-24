// Aggiunto in coda all'ingresso della UI di phase.rs: il posto locale segue chi deve agire, tutti hanno
// il nome che hanno nel Builder, e l'app che ospita la partita sa a chi tocca. Gli import di un modulo si eseguono
// prima del suo codice: questo modulo gira prima che la UI di phase.rs disegni qualcosa.
import i18n from "@phase/i18n";
import { GAME_MODE_TRAITS, useGameStore } from "@phase/stores/gameStore";
import { useMultiplayerStore } from "@phase/stores/multiplayerStore";
import { usePreferencesStore } from "@phase/stores/preferencesStore";
import { serveGameCards } from "./gameCards.ts";
import type { SimulatorMessage } from "./messages.ts";
import { reduceMotion } from "./motion.ts";

// Le immagini delle carte le cerca la pagina, a partita aperta: solo quelle della partita.
serveGameCards(globalThis);

// Per la batteria: niente animazioni continue, sempre.
reduceMotion(window);

// La prima volta su questo indirizzo anche musica spenta ed effetti al minimo. Si riaccendono nelle impostazioni di
// phase.rs, che le ricorda.
const DEFAULTS = "mtg-arbiter:phase-defaults";
if (localStorage.getItem(DEFAULTS) === null) {
  usePreferencesStore.setState({ musicMuted: true, vfxQuality: "minimal" });
  localStorage.setItem(DEFAULTS, "1");
}

// Una partita locale prende il posto dallo store, come una online, invece di essere sempre il posto 0.
Object.assign(GAME_MODE_TRAITS.local, { seat: "wire-assigned" });

const nameOf = (seat: number) => `P${seat + 1}`;
const NAMES = new Map(Array.from({ length: 6 }, (_, seat) => [seat, nameOf(seat)]));

/** L'indirizzo della partita, impostato da config.js. */
const game = location.pathname;

let told: string | undefined;
function tell(message: SimulatorMessage): void {
  const text = JSON.stringify(message);
  if (text !== told) parent.postMessage(message, location.origin);
  told = text;
}

function followActingSeat(): void {
  if (location.pathname !== game) return tell({ type: "phase:exited" });
  const { gameState } = useGameStore.getState();
  if (!gameState) return;
  const acting = gameState.derived?.unique_authorized_submitter ?? null;
  const seat = acting ?? 0;
  const { activePlayerId, playerNames } = useMultiplayerStore.getState();
  if (activePlayerId !== seat || playerNames !== NAMES) {
    // phase.rs chiama "You" chi agisce, chiunque sia, e toglie i nomi degli altri all'avvio di una partita locale.
    for (const language of Object.keys(i18n.store.data)) i18n.addResource(language, "game", "player.you", nameOf(seat));
    useMultiplayerStore.setState({ activePlayerId: seat, playerNames: NAMES });
  }
  tell({ type: "phase:acting", seat: acting });
}
useGameStore.subscribe(followActingSeat);
useMultiplayerStore.subscribe(followActingSeat);
