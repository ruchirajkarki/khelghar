/** How much is drawn, so small phones stay smooth and big screens look rich. */

export type Level = "low" | "medium" | "high";
export const LEVELS: readonly Level[] = ["low", "medium", "high"];

export interface Quality {
  /** Most device pixels per CSS pixel. */
  ratio: number;
  /** Half the width of each ring of ground, in cells. */
  ground: number;
  fine: boolean;
  /** Clouds marched as volumes, or built of lit puffs. */
  volumes: boolean;
  steps: number;
  stride: number;
  /** Cloud pixels per picture pixel, along one side. */
  share: number;
  samples: number;
  tile: number;
  shadow: number;
  trees: { trees: number; near: number; far: number; grass: number };
  puffs: number;
  rain: number;
  crowd: number;
  /** The 2048 picture of the bird. */
  sharp: boolean;
}

export const QUALITY: Record<Level, Quality> = {
  low: {
    ratio: 1.15,
    ground: 24,
    fine: false,
    volumes: false,
    steps: 0,
    stride: 0,
    share: 0,
    samples: 0,
    tile: 256,
    shadow: 0,
    trees: { trees: 0.55, near: 85, far: 1100, grass: 500 },
    puffs: 520,
    rain: 220,
    crowd: 0.6,
    sharp: false,
  },
  medium: {
    ratio: 1.5,
    ground: 32,
    fine: false,
    volumes: true,
    steps: 18,
    stride: 0.11,
    share: 0.36,
    samples: 2,
    tile: 512,
    shadow: 1024,
    trees: { trees: 0.8, near: 125, far: 1500, grass: 1100 },
    puffs: 380,
    rain: 420,
    crowd: 1,
    sharp: false,
  },
  high: {
    ratio: 2,
    ground: 44,
    fine: true,
    volumes: true,
    steps: 26,
    stride: 0.08,
    share: 0.5,
    samples: 4,
    tile: 512,
    shadow: 2048,
    trees: { trees: 1, near: 190, far: 2300, grass: 2600 },
    puffs: 560,
    rain: 700,
    crowd: 1.2,
    sharp: true,
  },
};

/** A first guess from what the browser says. The view steps down by itself if this was too hopeful. */
export function guessLevel(): Level {
  const phone = matchMedia("(pointer: coarse)").matches;
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 4;
  const cores = navigator.hardwareConcurrency ?? 4;
  if (memory <= 2 || cores <= 4) return "low";
  if (phone) return "medium";
  return memory >= 8 && cores >= 8 ? "high" : "medium";
}
