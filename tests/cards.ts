// Carte vere, per i test che non hanno bisogno del catalogo.
import type { CardInfo } from "../src/domain/card.ts";

const card = (name: string, types: string, manaCost: string, loyalty?: number): CardInfo =>
  ({ id: name.toLowerCase(), name, types, manaCost, ...(loyalty !== undefined && { loyalty }) });

export const KRENKO = card("Krenko, Mob Boss", "Legendary Creature — Goblin Warrior", "{2}{R}{R}");
export const TYMNA = card("Tymna the Weaver", "Legendary Creature — Human Cleric", "{1}{W}{B}");
export const THRASIOS = card("Thrasios, Triton Hero", "Legendary Creature — Merfolk Wizard", "{G}{U}");
export const JACE = card("Jace Beleren", "Legendary Planeswalker — Jace", "{1}{U}{U}", 3);
export const ISLAND = card("Island", "Basic Land — Island", "");
/** Il nome più lungo senza spazi: è lì che un riquadro stretto si rompe. */
export const LONG_NAME = card("Asmoranomardicadaistinaculdacar", "Legendary Creature — Human Wizard", "");
