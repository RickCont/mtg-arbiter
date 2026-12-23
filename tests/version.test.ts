import { execFileSync } from "node:child_process";
import { expect, test } from "vitest";
import version from "../src/adapters/phase/version.json";

test("la versione mostrata nell'app è quella di vendor/phase", () => {
  const entry = execFileSync("git", ["ls-files", "--stage", "vendor/phase"], { encoding: "utf8" });
  expect(entry.split(" ")[1]).toBe(version.commit);
});
