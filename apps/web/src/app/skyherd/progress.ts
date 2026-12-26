/** What this device remembers (localStorage). A broken or old save is mended, never trusted. */
import { readSave, type Save } from "@khelghar/skyherd";
import { LEVELS, type Level } from "./quality";

const KEY = "khelghar-skyherd";
const HOW = "khelghar-skyherd-settings";

export interface Settings {
  quality: Level | "auto";
  /** Less camera shake, roll and stretch. */
  calm: boolean;
  /** Pull down to climb. */
  flip: boolean;
}

export function loadSave(): Save {
  try {
    return readSave(localStorage.getItem(KEY));
  } catch {
    return readSave(null);
  }
}

export function keepSave(s: Save) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // Private windows may refuse: the game goes on without.
  }
}

export function loadSettings(): Settings {
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  try {
    const s = JSON.parse(localStorage.getItem(HOW) ?? "null") as Partial<Settings> | null;
    return {
      quality: LEVELS.includes(s?.quality as Level) ? (s?.quality as Level) : "auto",
      calm: typeof s?.calm === "boolean" ? s.calm : calm,
      flip: s?.flip === true,
    };
  } catch {
    return { quality: "auto", calm, flip: false };
  }
}

export function keepSettings(s: Settings) {
  try {
    localStorage.setItem(HOW, JSON.stringify(s));
  } catch {
    // As above.
  }
}
