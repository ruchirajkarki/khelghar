import { fresh, isProgress, type Progress } from "@khelghar/sandhook";
import { LEVELS, type Level } from "./quality";

const KEY = "khelghar-sandhook";
const SETTINGS = "khelghar-sandhook-settings";

export function loadProgress(): Progress {
  try {
    const x: unknown = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (isProgress(x)) return x;
  } catch {
    // A broken save is a fresh start.
  }
  return fresh();
}

export function saveProgress(p: Progress) {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    // Storage full or blocked: the ride still works, it just won't be remembered.
  }
}

export interface Settings {
  picture: Level | "auto";
  /** Slower warnings, stronger rope. */
  gentle: boolean;
  /** Less shake, lean and widening. */
  calm: boolean;
}

export function loadSettings(): Settings {
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const base: Settings = { picture: "auto", gentle: false, calm };
  try {
    const x = JSON.parse(localStorage.getItem(SETTINGS) ?? "null") as Partial<Settings> | null;
    if (!x || typeof x !== "object") return base;
    return {
      picture:
        x.picture && (x.picture === "auto" || LEVELS.includes(x.picture)) ? x.picture : "auto",
      gentle: x.gentle === true,
      calm: typeof x.calm === "boolean" ? x.calm : calm,
    };
  } catch {
    return base;
  }
}

export function saveSettings(s: Settings) {
  try {
    localStorage.setItem(SETTINGS, JSON.stringify(s));
  } catch {
    // Only for this visit, then.
  }
}
