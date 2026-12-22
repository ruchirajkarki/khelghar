/** Progress is kept on this device (localStorage). A broken save reads as whatever still makes sense in it. */
import { newProgress, type Progress, readProgress } from "@khelghar/five-of-me";

const KEY = "khelghar-five-of-me";

export function loadProgress(): Progress {
  try {
    return readProgress(JSON.parse(localStorage.getItem(KEY) ?? "null"));
  } catch {
    return newProgress();
  }
}

export function saveProgress(p: Progress) {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    // Storage full or blocked: play on without saving.
  }
}
