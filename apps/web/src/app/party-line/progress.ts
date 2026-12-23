/** The winter so far, kept on this device (localStorage). */

import {
  ENDINGS,
  type EndingId,
  newWorld,
  type Pace,
  readWorld,
  type World,
} from "@khelghar/party-line";

const KEY = "khelghar-party-line";

export interface Progress {
  /** The town as it was at the start of each night played, Monday first. */
  nights: World[];
  pace: Pace;
  /** Endings seen, in any winter. */
  endings: EndingId[];
}

export const newWinter = () => [newWorld(Math.floor(Math.random() * 1e6))];

export function loadProgress(): Progress {
  const fresh: Progress = { nights: [], pace: "normal", endings: [] };
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (!raw || typeof raw !== "object") return fresh;
    const nights: World[] = [];
    if (Array.isArray(raw.nights))
      for (const [i, w] of raw.nights.slice(0, 8).entries()) {
        const world = readWorld(w);
        // Keep what's readable up to the first damaged night.
        if (!world || world.night !== i + 1) break;
        nights.push(world);
      }
    const endings = Array.isArray(raw.endings)
      ? (Object.keys(ENDINGS) as EndingId[]).filter((e) => raw.endings.includes(e))
      : [];
    return { nights, pace: raw.pace === "relaxed" ? "relaxed" : "normal", endings };
  } catch {
    return fresh;
  }
}

export function saveProgress(p: Progress) {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* storage full or blocked: play on without saving */
  }
}
