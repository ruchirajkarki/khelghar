/** How much is drawn: smooth on small phones, rich on big screens. */
export type Level = "low" | "medium" | "high";
export const LEVELS: Level[] = ["low", "medium", "high"];

export interface Quality {
  /** Most device pixels per CSS pixel. */
  ratio: number;
  shadow: number;
  /** Texture set. */
  big: boolean;
  /** Surfaces laid on again close up. */
  fine: boolean;
  /** Stretches the distances at which lighter versions take over. */
  reach: number;
  specks: number;
  smooth: boolean;
}

export const QUALITY: Record<Level, Quality> = {
  low: { ratio: 1, shadow: 768, big: false, fine: false, reach: 0.62, specks: 90, smooth: false },
  medium: {
    ratio: 1.5,
    shadow: 1024,
    big: false,
    fine: true,
    reach: 0.85,
    specks: 180,
    smooth: true,
  },
  high: { ratio: 2, shadow: 2048, big: true, fine: true, reach: 1.25, specks: 320, smooth: true },
};

export function guessLevel(): Level {
  const phone = matchMedia("(pointer: coarse)").matches;
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 4;
  const cores = navigator.hardwareConcurrency ?? 4;
  if (memory <= 2 || cores <= 3) return "low";
  if (phone) return "medium";
  return memory >= 8 && cores >= 6 ? "high" : "medium";
}
