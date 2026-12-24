import { describe, expect, test } from "vitest";
import { reducedMotionQuery } from "../src/adapters/phase/simulator/motion.ts";

describe("meno animazioni nella UI di phase.rs", () => {
  test.each([
    ["(prefers-reduced-motion: reduce)", "(min-width: 0px)"],
    ["(prefers-reduced-motion)", "(min-width: 0px)"],
    ["(prefers-reduced-motion:reduce) and (min-width: 600px)", "(min-width: 0px) and (min-width: 600px)"],
    ["(prefers-reduced-motion: no-preference)", "((max-width: 0px) and (min-width: 1px))"],
    ["not all and (prefers-reduced-motion: no-preference)", "not all and ((max-width: 0px) and (min-width: 1px))"],
    ["(hover: hover)", "(hover: hover)"],
  ])("%s diventa %s", (query, expected) => {
    expect(reducedMotionQuery(query)).toBe(expected);
  });
});
