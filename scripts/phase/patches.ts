import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

/**
 * Prova le patch di `dir`, in ordine, sui file di `commit`. Lavora su un indice temporaneo: la copia
 * di phase.rs in `repo` non viene modificata. Si ferma alla prima patch che non va, dicendo quale.
 */
export function checkPatches(repo: string, commit: string, dir: string): void {
  const patches = readdirSync(dir).filter((name) => name.endsWith(".patch")).sort();
  if (patches.length === 0) return;

  const temp = mkdtempSync(path.join(tmpdir(), "phase-patches-"));
  const git = (...args: string[]) =>
    execFileSync("git", args, {
      cwd: repo,
      env: { ...process.env, GIT_INDEX_FILE: path.join(temp, "index") },
      encoding: "utf8",
      stdio: "pipe",
    });
  try {
    git("read-tree", commit);
    for (const name of patches) {
      const file = path.join(dir, name);
      try {
        const touched = git("apply", "--numstat", file).trim().split("\n").map((line) => line.split("\t")[2] ?? "");
        const outside = touched.filter((target) => !target.startsWith("client/"));
        if (outside.length > 0) throw new Error(`modifica file fuori da client/: ${outside.join(", ")}`);
        git("apply", "--cached", file);
      } catch (error) {
        const reason = (error as { stderr?: string }).stderr || (error as Error).message;
        throw new Error(`La patch ${name} non si può usare con phase.rs ${commit.slice(0, 7)}:\n${reason.trim()}`, { cause: error });
      }
    }
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}
