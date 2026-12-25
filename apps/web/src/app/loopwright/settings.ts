import { guessLevel, LEVELS, type Level } from "./quality";

/** How this device likes to ride. Kept apart from the saved coasters. */
export interface Settings {
  level: Level;
  /** Chosen by hand, so it isn't guessed again. */
  picked: boolean;
  comfort: boolean;
  /** Pull back to climb, as in a plane. */
  invert: boolean;
  view: "front" | "behind";
}

const KEY = "khelghar:loopwright:settings";

export function readSettings(): Settings {
  const out: Settings = {
    level: guessLevel(),
    picked: false,
    comfort: matchMedia("(prefers-reduced-motion: reduce)").matches,
    invert: false,
    view: "front",
  };
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Settings>;
    if (s.picked && s.level && LEVELS.includes(s.level)) {
      out.level = s.level;
      out.picked = true;
    }
    if (typeof s.comfort === "boolean") out.comfort = s.comfort;
    if (typeof s.invert === "boolean") out.invert = s.invert;
    if (s.view === "front" || s.view === "behind") out.view = s.view;
  } catch {
    // An unreadable setting is as good as none.
  }
  return out;
}

export function writeSettings(s: Settings) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // Private windows may not keep anything.
  }
}
