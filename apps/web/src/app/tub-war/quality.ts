/** How much the game draws, so it stays smooth on small phones and rich on big screens. */

export type Level = "low" | "medium" | "high";
export const LEVELS: Level[] = ["low", "medium", "high"];

export interface Quality {
  /** Most device pixels drawn per CSS pixel. */
  ratio: number;
  /** Smoothing of edges. */
  samples: number;
  /** Shadow map size; 0 for none. */
  shadow: number;
  /** Water triangles per cell, across. */
  mesh: number;
  spray: number;
}

export const QUALITY: Record<Level, Quality> = {
  low: { ratio: 1, samples: 2, shadow: 512, mesh: 1, spray: 220 },
  medium: { ratio: 1.5, samples: 4, shadow: 1024, mesh: 2, spray: 420 },
  high: { ratio: 2, samples: 4, shadow: 2048, mesh: 2, spray: 700 },
};

/** A guess from what the browser says about the device. It drops by itself if this was too hopeful. */
export function guessLevel(): Level {
  const phone = matchMedia("(pointer: coarse)").matches;
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 4;
  const cores = navigator.hardwareConcurrency ?? 4;
  if (memory <= 2 || cores <= 3) return "low";
  if (phone) return "medium";
  return memory >= 8 && cores >= 8 ? "high" : "medium";
}
