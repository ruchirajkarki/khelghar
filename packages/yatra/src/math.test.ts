import { describe, expect, it } from "vitest";
import { clamp, hash, rng, smoothstep } from "./math";

describe("numbers", () => {
  it("clamps to the range, at both edges", () => {
    expect(clamp(5, 0, 1)).toBe(1);
    expect(clamp(-5, 0, 1)).toBe(0);
    expect(clamp(0, 0, 1)).toBe(0);
    expect(clamp(1, 0, 1)).toBe(1);
    expect(clamp(0.4, 0, 1)).toBe(0.4);
  });

  it("smoothsteps 0 to 1", () => {
    expect(smoothstep(-1)).toBe(0);
    expect(smoothstep(0.5)).toBe(0.5);
    expect(smoothstep(2)).toBe(1);
  });

  it("hashes the same text the same way, and different text differently", () => {
    expect(hash("")).toBe(0x811c9dc5);
    expect(hash("maya:1")).toBe(hash("maya:1"));
    expect(hash("maya:1")).not.toBe(hash("maya:2"));
    expect(Number.isInteger(hash("yatra"))).toBe(true);
    expect(hash("yatra")).toBeGreaterThanOrEqual(0);
    expect(hash("yatra")).toBeLessThan(2 ** 32);
  });

  it("gives the same seeded random numbers every time", () => {
    const a = rng(7);
    const b = rng(7);
    for (let i = 0; i < 5; i++) {
      const v = a();
      expect(v).toBe(b());
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
    expect(rng(7)()).not.toBe(rng(8)());
  });
});
