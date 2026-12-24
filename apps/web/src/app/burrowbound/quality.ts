/** How much is drawn, so it runs on a small phone and shows off on a big screen. */

export type Level = "low" | "medium" | "high";
export const LEVELS: Level[] = ["low", "medium", "high"];

export interface Quality {
  /** Most device pixels drawn per CSS pixel. */
  ratio: number;
  /** Metres of ground drawn round the camera. */
  far: number;
  /** Big ground textures once they arrive. */
  fine: boolean;
  /** Second look at the ground's texture, to hide repeats. */
  detail: boolean;
  sunShadow: number;
  lampShadow: number;
  /** Share of grass and small stones. */
  growth: number;
  motes: number;
  chips: number;
  /** Loose lights beyond the machine's own. */
  lights: number;
}

export const QUALITY: Record<Level, Quality> = {
  low: {
    ratio: 1,
    far: 52,
    fine: false,
    detail: false,
    sunShadow: 0,
    lampShadow: 0,
    growth: 0.35,
    motes: 220,
    chips: 24,
    lights: 2,
  },
  medium: {
    ratio: 1.5,
    far: 64,
    fine: false,
    detail: true,
    sunShadow: 1024,
    lampShadow: 0,
    growth: 0.65,
    motes: 420,
    chips: 44,
    lights: 3,
  },
  high: {
    ratio: 2,
    far: 82,
    fine: true,
    detail: true,
    sunShadow: 2048,
    lampShadow: 1024,
    growth: 1,
    motes: 800,
    chips: 80,
    lights: 4,
  },
};

export function guessLevel(): Level {
  const phone = matchMedia("(pointer: coarse)").matches;
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 4;
  const cores = navigator.hardwareConcurrency ?? 4;
  if (memory <= 2 || cores <= 3) return "low";
  if (phone) return "medium";
  return memory >= 8 && cores >= 8 ? "high" : "medium";
}
