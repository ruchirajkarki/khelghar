import { newSave, readSave, type Save } from "@khelghar/scrapheart";
import { LEVELS, type Level } from "./quality";

const KEY = "khelghar-scrapheart";
const PREFS = "khelghar-scrapheart-settings";

export function loadProgress(): Save {
  try {
    return readSave(JSON.parse(localStorage.getItem(KEY) ?? "null"));
  } catch {
    return newSave();
  }
}
export function saveProgress(s: Save) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // Private windows and full disks: play on without saving.
  }
}

export interface Prefs {
  /** Null: chosen for this device, and lowered if frames are slow. */
  level: Level | null;
  calm: boolean | null;
}
export function loadPrefs(): Prefs {
  try {
    const p = JSON.parse(localStorage.getItem(PREFS) ?? "null") ?? {};
    return {
      level: LEVELS.includes(p.level) ? p.level : null,
      calm: typeof p.calm === "boolean" ? p.calm : null,
    };
  } catch {
    return { level: null, calm: null };
  }
}
export function savePrefs(p: Prefs) {
  try {
    localStorage.setItem(PREFS, JSON.stringify(p));
  } catch {
    // Not saved; still used for this visit.
  }
}
