// Aggiunto in coda all'ingresso della UI di phase.rs: il posto locale segue chi deve agire.
import { GAME_MODE_TRAITS, useGameStore } from "@phase/stores/gameStore";
import { useMultiplayerStore } from "@phase/stores/multiplayerStore";

// Una partita locale prende il posto dallo store, come una online, invece di essere sempre il posto 0.
Object.assign(GAME_MODE_TRAITS.local, { seat: "wire-assigned" });

function followActingSeat(): void {
  const seat = useGameStore.getState().gameState?.derived?.unique_authorized_submitter ?? 0;
  if (useMultiplayerStore.getState().activePlayerId !== seat) {
    useMultiplayerStore.setState({ activePlayerId: seat });
  }
}
useGameStore.subscribe(followActingSeat);
useMultiplayerStore.subscribe(followActingSeat);
