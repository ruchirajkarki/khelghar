/** The six waters: the shape of each basin and what lies on its floor. */
import type { Mound } from "./battle";
import { smooth } from "./random";
import { CELL, type Shape, WALL } from "./water";

export type PlaceId = "bath" | "sink" | "pool" | "barrel" | "fountain" | "sea";

export interface Place {
  id: PlaceId;
  name: string;
  /** Half width and half length of the water, and its depth. */
  hx: number;
  hz: number;
  deep: number;
  /** Roundness of the corners. */
  corner: number;
  /** A post in the middle. */
  post?: number;
}

export const PLACES: Record<PlaceId, Place> = {
  bath: { id: "bath", name: "The bath", hx: 7.4, hz: 16.6, deep: 3.4, corner: 5.6 },
  sink: { id: "sink", name: "The kitchen sink", hx: 8.4, hz: 13, deep: 3, corner: 1.8 },
  pool: { id: "pool", name: "The paddling pool", hx: 9.6, hz: 13, deep: 2.6, corner: 9.4 },
  barrel: { id: "barrel", name: "The rain barrel", hx: 9, hz: 9, deep: 5, corner: 9 },
  fountain: {
    id: "fountain",
    name: "The fountain",
    hx: 11.4,
    hz: 11.4,
    deep: 2,
    corner: 11.4,
    post: 2.7,
  },
  sea: { id: "sea", name: "The sea", hx: 11, hz: 19, deep: 4.2, corner: 0.1 },
};

/** Distance inside the rim; negative outside. */
export function inside(p: Place, x: number, z: number): number {
  const r = p.corner;
  const ax = Math.abs(x) - (p.hx - r);
  const az = Math.abs(z) - (p.hz - r);
  const out = Math.hypot(Math.max(ax, 0), Math.max(az, 0)) + Math.min(Math.max(ax, az), 0);
  const d = r - out;
  return p.post ? Math.min(d, Math.hypot(x, z) - p.post) : d;
}

/** The bed of a place without the things standing on it. */
export function floor(p: Place, x: number, z: number): number {
  if (p.id === "sea") {
    // A beach at your feet, shelving away.
    const t = (z + p.hz) / (2 * p.hz);
    const slope = -p.deep + 5.1 * smooth(0.42, 1.02, t) ** 1.25;
    return slope + 0.12 * Math.sin(x * 0.9 + z * 0.35) + 0.08 * Math.sin(z * 1.4 - x * 0.3);
  }
  const d = inside(p, x, z);
  // Rounded where the side meets the floor.
  const r = p.id === "bath" ? 2.2 : p.id === "sink" ? 1 : 0.8;
  const t = Math.min(1, Math.max(0, d / r));
  return -p.deep + (1 - Math.sqrt(1 - (1 - t) * (1 - t))) * p.deep * 0.62;
}

export function moundTop(m: Mound, x: number, z: number, deep: number): number {
  const a = (m.turn ?? 0) * Math.PI * 2;
  const dx = x - m.x;
  const dz = z - m.z;
  const px = (dx * Math.cos(a) - dz * Math.sin(a)) / m.rx;
  const pz = (dx * Math.sin(a) + dz * Math.cos(a)) / m.rz;
  // Sponges are blocks; plates and rocks are round.
  const d = m.kind === "sponge" ? Math.max(Math.abs(px), Math.abs(pz)) : Math.hypot(px, pz);
  const edge =
    m.kind === "sponge" || m.kind === "cup" || m.kind === "statue"
      ? 0.82
      : m.kind === "plate"
        ? 0.7
        : 0.35;
  if (d >= 1) return -99;
  return -deep + (m.top + deep) * (1 - smooth(edge, 1, d));
}

export function basin(id: PlaceId, mounds: readonly Mound[]): Shape {
  const p = PLACES[id];
  const nx = Math.ceil((p.hx * 2) / CELL) + 4;
  const nz = Math.ceil((p.hz * 2) / CELL) + 4;
  return {
    nx,
    nz,
    bed(x, z) {
      if (inside(p, x, z) <= 0) return WALL;
      let y = floor(p, x, z);
      for (const m of mounds) y = Math.max(y, moundTop(m, x, z, p.deep));
      return y;
    },
  };
}
