/** How this device likes the game shown. A broken setting is ignored. */
import { LEVELS, type Level } from "./quality";

const KEY = "khelghar-tub-war-settings";

export interface Settings {
  picture: "auto" | Level;
  calm: boolean;
}

export function loadSettings(): Settings {
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  try {
    const o = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<Settings> | null;
    return {
      picture: LEVELS.find((l) => l === o?.picture) ?? "auto",
      calm: typeof o?.calm === "boolean" ? o.calm : calm,
    };
  } catch {
    return { picture: "auto", calm };
  }
}

export function saveSettings(s: Settings) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* storage full or blocked */
  }
}
