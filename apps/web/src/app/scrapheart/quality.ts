/** How much is drawn: smooth on small phones, rich on big screens. */

export type Level = "low" | "medium" | "high";
export const LEVELS: Level[] = ["low", "medium", "high"];

export interface Quality {
  /** Most device pixels drawn per CSS pixel. */
  ratio: number;
  /** Shadow map size. 0 means round blobs instead. */
  shadow: number;
  /** Swap in the 2048 px atlases once they've come down. */
  fine: boolean;
  /** Full models for junk on the ground, not only on the fighters. */
  near: boolean;
  sparks: number;
  dust: number;
  /** The heart lights what's round it. */
  glow: boolean;
  /** Share of the scenery beyond the walls. */
  far: number;
}

export const QUALITY: Record<Level, Quality> = {
  low: {
    ratio: 1.15,
    shadow: 512,
    fine: false,
    near: false,
    sparks: 90,
    dust: 40,
    glow: false,
    far: 0.5,
  },
  medium: {
    ratio: 1.6,
    shadow: 1024,
    fine: true,
    near: false,
    sparks: 180,
    dust: 80,
    glow: true,
    far: 0.8,
  },
  high: {
    ratio: 2,
    shadow: 2048,
    fine: true,
    near: true,
    sparks: 320,
    dust: 130,
    glow: true,
    far: 1,
  },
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
