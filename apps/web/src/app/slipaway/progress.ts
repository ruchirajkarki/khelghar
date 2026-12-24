import { fresh, type Progress, readProgress } from "@khelghar/slipaway";

const KEY = "khelghar:slipaway";

export function loadProgress(): Progress {
  try {
    return readProgress(JSON.parse(localStorage.getItem(KEY) ?? "null"));
  } catch {
    return fresh();
  }
}

export function saveProgress(p: Progress) {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    // Full or blocked storage: the game carries on without saving.
  }
}
