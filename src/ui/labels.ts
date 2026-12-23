import type { Phase, Zone } from "../domain/board.ts";

// I termini di gioco restano in inglese, come nella UI di phase.rs.
export const PHASE_NAMES: Record<Phase, string> = {
  upkeep: "Upkeep",
  draw: "Draw",
  main1: "Main 1",
  declareAttackers: "Declare Attackers",
  main2: "Main 2",
  end: "End Step",
};

export const ZONE_NAMES: Record<Zone, string> = {
  battlefield: "Battlefield",
  hand: "Hand",
  graveyard: "Graveyard",
  exile: "Exile",
  command: "Command Zone",
};
