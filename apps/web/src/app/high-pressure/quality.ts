/** Three picture levels. Picked from the device, changeable, and dropped when frames are slow. */
export type Level = "low" | "medium" | "high";
export const LEVELS: readonly Level[] = ["low", "medium", "high"];

export interface Quality {
  level: Level;
  /** Most device pixels per CSS pixel. */
  ratio: number;
  /** Most pixels in all, millions. */
  pixels: number;
  surfaces: 256 | 512;
  relief: boolean;
  fine: boolean;
  smooth: boolean;
  shadow: number;
  near: number;
  flames: number;
  smoke: number;
  bits: number;
  plain: boolean;
}

export const QUALITY: Record<Level, Quality> = {
  low: {
    level: "low",
    ratio: 1.25,
    pixels: 0.62,
    surfaces: 256,
    relief: false,
    fine: false,
    smooth: false,
    shadow: 1024,
    near: 256,
    flames: 60,
    smoke: 34,
    bits: 90,
    plain: true,
  },
  medium: {
    level: "medium",
    ratio: 1.75,
    pixels: 1.1,
    surfaces: 512,
    relief: true,
    fine: false,
    smooth: true,
    shadow: 2048,
    near: 512,
    flames: 100,
    smoke: 60,
    bits: 160,
    plain: true,
  },
  high: {
    level: "high",
    ratio: 2,
    pixels: 2.6,
    surfaces: 512,
    relief: true,
    fine: true,
    smooth: true,
    shadow: 2048,
    near: 1024,
    flames: 170,
    smoke: 100,
    bits: 260,
    plain: false,
  },
};

export function guess(): Level {
  const n = navigator as Navigator & { deviceMemory?: number };
  const touch = matchMedia("(pointer: coarse)").matches;
  const cores = n.hardwareConcurrency ?? 4;
  if (touch) return cores <= 4 || (n.deviceMemory ?? 4) <= 3 ? "low" : "medium";
  return cores <= 4 ? "medium" : "high";
}

export const lower = (l: Level): Level | null =>
  l === "high" ? "medium" : l === "medium" ? "low" : null;
