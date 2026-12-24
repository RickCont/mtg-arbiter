// Carte vere, per i test che non hanno bisogno del catalogo.
import type { CardInfo } from "../src/domain/card.ts";

const card = (id: string, name: string, types: string, manaCost: string, loyalty?: number): CardInfo =>
  ({ id, name, types, manaCost, ...(loyalty !== undefined && { loyalty }) });

// Gli id sono gli oracle id veri: il motore riceve i dati delle carte in base a quelli.
export const KRENKO = card("68418069-f615-40ef-ae0d-764192acae00", "Krenko, Mob Boss", "Legendary Creature — Goblin Warrior", "{2}{R}{R}");
export const TYMNA = card("d15642e4-e61c-4d29-af48-de837991245e", "Tymna the Weaver", "Legendary Creature — Human Cleric", "{1}{W}{B}");
export const THRASIOS = card("3d867016-2601-4a37-a73d-308898d3bd37", "Thrasios, Triton Hero", "Legendary Creature — Merfolk Wizard", "{G}{U}");
export const JACE = card("cc2b6e58-2d6f-495e-95f3-9496105c4cba", "Jace Beleren", "Legendary Planeswalker — Jace", "{1}{U}{U}", 3);
export const ISLAND = card("b2c6aa39-2d2a-459c-a555-fb48ba993373", "Island", "Basic Land — Island", "");
/** Il nome più lungo senza spazi: è lì che un riquadro stretto si rompe. Non è una carta vera. */
export const LONG_NAME = card("asmoranomardicadaistinaculdacar", "Asmoranomardicadaistinaculdacar", "Legendary Creature — Human Wizard", "");
