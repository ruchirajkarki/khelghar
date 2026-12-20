import { describe, expect, it } from "vitest";
import { cleanName, isRoundChoice, normalizeCode } from "./protocol";

// Added after mutation testing (StrykerJS) showed these were untested.
describe("room input from the browser", () => {
  it("cleans room codes", () => {
    expect(normalizeCode(" ab-c d9e ")).toBe("ABCD");
    expect(normalizeCode("xy")).toBe("XY");
  });

  it("cleans player names", () => {
    expect(cleanName("  Ram   Bahadur  ")).toBe("Ram Bahadur");
    expect(cleanName("x".repeat(30))).toHaveLength(16);
    expect(cleanName(42)).toBe("");
  });

  it("takes only 5, 10 or 15 rounds", () => {
    for (const n of [5, 10, 15]) expect(isRoundChoice(n)).toBe(true);
    for (const n of [0, 7, "10", null]) expect(isRoundChoice(n)).toBe(false);
  });
});
