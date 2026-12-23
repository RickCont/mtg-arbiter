import type { EngineVersion } from "../../domain/engineVersion.ts";
import version from "./version.json";

/** Versione di phase.rs in uso: version.json lo scrive npm run update:phase. */
export const engineVersion: EngineVersion = { commit: version.commit, date: version.date };
