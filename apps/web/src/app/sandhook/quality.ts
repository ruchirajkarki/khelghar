/** How much Sandhook draws, so it stays smooth on small phones and rich on big screens. */

export type Level = "low" | "medium" | "high";
export const LEVELS: Level[] = ["low", "medium", "high"];

export interface Quality {
  /** Most device pixels drawn per CSS pixel. */
  ratio: number;
  /** Side of the square map that remembers trails. */
  trails: number;
  /** Side of the shadow map; 0 for a plain dark patch. */
  shadow: number;
  /** Sand in the air at once. */
  grains: number;
  /** Second scale of ripples, glitter and drifting sand. */
  fine: boolean;
  /** Nearer than this many metres a beast gets its full model. */
  near: number;
}

export const QUALITY: Record<Level, Quality> = {
  low: { ratio: 1.15, trails: 512, shadow: 512, grains: 500, fine: false, near: 34 },
  medium: { ratio: 1.6, trails: 512, shadow: 1024, grains: 900, fine: true, near: 60 },
  high: { ratio: 2, trails: 1024, shadow: 2048, grains: 1600, fine: true, near: 140 },
};

/** A guess from what the browser says about the device. The view steps down by itself if it was too hopeful. */
export function guessLevel(): Level {
  const phone = matchMedia("(pointer: coarse)").matches;
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 4;
  const cores = navigator.hardwareConcurrency ?? 4;
  if (memory <= 2 || cores <= 3) return "low";
  if (phone) return "medium";
  return memory >= 8 && cores >= 8 ? "high" : "medium";
}
