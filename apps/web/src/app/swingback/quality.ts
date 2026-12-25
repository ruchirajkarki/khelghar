/** How much is drawn, so it stays smooth on small phones and rich on big screens. */
export type Level = "low" | "medium" | "high";
export const LEVELS: Level[] = ["low", "medium", "high"];

export interface Quality {
  /** Most device pixels drawn per CSS pixel. */
  ratio: number;
  /** Side of the shadow picture. 0: a soft blob under the gibbon only. */
  shadow: number;
  /** How far the forest is drawn, and how thickly it grows. */
  far: number;
  growth: number;
  /** Use the big surface pictures once they've arrived. */
  fine: boolean;
  /** Relief on wood, hide and bone. */
  relief: boolean;
  motes: number;
  fur: "near" | "far";
}

export const QUALITY: Record<Level, Quality> = {
  low: {
    ratio: 1,
    shadow: 0,
    far: 95,
    growth: 0.5,
    fine: false,
    relief: false,
    motes: 60,
    fur: "far",
  },
  medium: {
    ratio: 1.5,
    shadow: 1024,
    far: 125,
    growth: 0.75,
    fine: true,
    relief: true,
    motes: 130,
    fur: "near",
  },
  high: {
    ratio: 2,
    shadow: 2048,
    far: 170,
    growth: 1,
    fine: true,
    relief: true,
    motes: 240,
    fur: "near",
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
