/** How much is drawn, so it stays smooth on small phones and rich on big screens. */
export type Level = "low" | "medium" | "high";
export const LEVELS: Level[] = ["low", "medium", "high"];

export interface Quality {
  /** Most device pixels drawn per CSS pixel. */
  ratio: number;
  /** Size of the surface pictures. */
  surfaces: 256 | 512;
  /** Metres within which the full and the middling models are used. */
  full: number;
  mid: number;
  /** How far there is anything at all. */
  sight: number;
  shadow: 0 | 1024 | 2048;
  /** Scenery throws shadows too, not only the train and its rails. */
  shade: boolean;
  /** Mirror picture width; it is redrawn every few frames. */
  mirror: number;
  mirrorEvery: number;
  clouds: number;
  sparks: number;
}

export const QUALITY: Record<Level, Quality> = {
  low: {
    ratio: 1,
    surfaces: 256,
    full: 0,
    mid: 40,
    sight: 380,
    shadow: 1024,
    shade: false,
    mirror: 256,
    mirrorEvery: 4,
    clouds: 60,
    sparks: 80,
  },
  medium: {
    ratio: 1.5,
    surfaces: 512,
    full: 0,
    mid: 60,
    sight: 500,
    shadow: 1024,
    shade: false,
    mirror: 384,
    mirrorEvery: 3,
    clouds: 110,
    sparks: 160,
  },
  high: {
    ratio: 2,
    surfaces: 512,
    full: 60,
    mid: 190,
    sight: 800,
    shadow: 2048,
    shade: true,
    mirror: 640,
    mirrorEvery: 2,
    clouds: 180,
    sparks: 300,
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
