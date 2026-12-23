import path from "node:path";
import version from "../../src/adapters/phase/version.json" with { type: "json" };

export const ROOT = path.resolve(import.meta.dirname, "../..");
export const BUILDS = path.join(ROOT, ".phase");

export interface BuildId {
  /** Commit completo di phase.rs. */
  commit: string;
  /** Impronta dei nostri file che entrano nella build: vedi inputs.sh. */
  inputs: string;
}

export const buildDir = ({ commit, inputs }: BuildId): string =>
  path.join(BUILDS, `${commit.slice(0, 12)}-${inputs}`);

/** La build in uso: quella registrata nel repository, o quella in prova durante un aggiornamento. */
export const activeBuildDir = (): string => process.env.PHASE_BUILD ?? buildDir(version);
