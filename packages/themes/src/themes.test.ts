import { describe, expect, it } from "vitest";
import { DEFAULT_THEME_ID, THEMES, getTheme, themeCssVars } from "./index";

describe("themes", () => {
  it("has five themes with unique ids, Temple Stone first", () => {
    expect(THEMES).toHaveLength(5);
    expect(new Set(THEMES.map((t) => t.id)).size).toBe(5);
    expect(DEFAULT_THEME_ID).toBe("temple-stone");
  });

  it("falls back to the default theme for unknown ids", () => {
    expect(getTheme("nope").id).toBe(DEFAULT_THEME_ID);
    expect(getTheme(null).id).toBe(DEFAULT_THEME_ID);
    expect(getTheme("night").id).toBe("night");
  });

  it("gives every theme complete CSS variables and sounds", () => {
    for (const t of THEMES) {
      const vars = themeCssVars(t);
      for (const v of Object.values(vars)) expect(v).toBeTruthy();
      expect(vars["--k-bg"]).toMatch(/^#[0-9a-f]{6}$/);
      for (const s of Object.values(t.sounds)) expect(s.notes.length).toBeGreaterThan(0);
    }
  });
});
