/** How much the game draws, so it stays smooth on small phones and rich on big screens. */

export type Level = "low" | "medium" | "high";
export const LEVELS: Level[] = ["low", "medium", "high"];

export interface Quality {
  /** Most device pixels drawn per CSS pixel. */
  ratio: number;
  /** Size of the rock's mesh cells, in the cave's units. */
  cell: number;
  /** How thickly dripstone, rubble and moss grow. 1 is all of it. */
  growth: number;
  dust: number;
  /** Use the big rock textures, once they've arrived. */
  fine: boolean;
  /** Shader detail: 0 plain, 1 with a second scale of relief. */
  relief: 0 | 1;
}

export const QUALITY: Record<Level, Quality> = {
  low: { ratio: 1.1, cell: 0.54, growth: 0.55, dust: 260, fine: false, relief: 0 },
  medium: { ratio: 1.6, cell: 0.44, growth: 0.8, dust: 460, fine: true, relief: 0 },
  high: { ratio: 2, cell: 0.35, growth: 1, dust: 800, fine: true, relief: 1 },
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
