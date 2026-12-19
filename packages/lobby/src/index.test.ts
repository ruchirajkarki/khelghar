import { describe, expect, it } from "vitest";
import { isPlayMode } from "./index";

describe("play modes", () => {
  it("knows the three modes", () => {
    expect(["solo", "private", "quick"].every(isPlayMode)).toBe(true);
    expect(isPlayMode("ranked")).toBe(false);
    expect(isPlayMode(undefined)).toBe(false);
  });
});
