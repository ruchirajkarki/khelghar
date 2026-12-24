/** How much is drawn, so it stays smooth on small phones and rich on big screens. */

export type Level = "low" | "medium" | "high";
export const LEVELS: Level[] = ["low", "medium", "high"];

export interface Quality {
  /** Most device pixels drawn per CSS pixel. */
  ratio: number;
  /** Size of the shadow maps. */
  shadow: number;
  /** Do torches throw shadows? */
  torch: boolean;
  /** The bigger surface textures, once they've arrived. */
  fine: boolean;
  /** Fish in the tanks, drops of rain, specks in the beam. */
  life: number;
  /** Is the relief of a second, crossing surface mixed in? */
  blend: boolean;
}

export const QUALITY: Record<Level, Quality> = {
  low: { ratio: 1.15, shadow: 512, torch: false, fine: false, life: 0.45, blend: false },
  medium: { ratio: 1.6, shadow: 1024, torch: true, fine: false, life: 0.75, blend: true },
  high: { ratio: 2, shadow: 1024, torch: true, fine: true, life: 1, blend: true },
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
