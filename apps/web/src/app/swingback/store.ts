/** The journey so far, on this device. */
import {
  newProgress,
  PLACES,
  type Progress,
  packGhost,
  readProgress,
  unpackGhost,
  type Vec,
} from "@khelghar/swingback";

const KEY = "khelghar-swingback";
const IDS = PLACES.map((p) => p.id);

export function loadProgress(): Progress {
  try {
    return readProgress(JSON.parse(localStorage.getItem(KEY) ?? "null"), IDS);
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

/** Where your best run through a place went. `which` changes with the day for the daily crossing. */
export function loadGhost(slot: string, which: string): Float32Array | null {
  try {
    const raw = JSON.parse(localStorage.getItem(`${KEY}-ghost-${slot}`) ?? "null") as {
      which?: string;
      path?: string;
    } | null;
    return raw?.which === which && typeof raw.path === "string" ? unpackGhost(raw.path) : null;
  } catch {
    return null;
  }
}
export function saveGhost(slot: string, which: string, points: Vec[]) {
  try {
    localStorage.setItem(
      `${KEY}-ghost-${slot}`,
      JSON.stringify({ which, path: packGhost(points) }),
    );
  } catch {
    // No room for a ghost. Never mind.
  }
}
