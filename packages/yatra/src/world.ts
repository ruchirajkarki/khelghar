/**
 * Walking around: what you bump into and what you can reach. Pure, so a
 * future server can check movement the same way the browser does.
 */
import { HOUSE_SIZES, type HomeLevels, PART_INFO, PARTS, type Part } from "./home";
import { clamp } from "./math";
import type { Region } from "./region";
import type { Vec2 } from "./types";

export type Obstacle =
  | { kind: "box"; x: number; z: number; w: number; d: number; rot: number }
  | { kind: "circle"; x: number; z: number; r: number };

export const PLAYER_RADIUS = 0.35;
/** How close you must be to use something. */
export const REACH = 2.2;

/** World position of a home part (home parts face the street, so they're not rotated). */
export function partPosition(region: Region, part: Part): Vec2 {
  const s = PART_INFO[part].slot;
  return { x: region.home.x + s.dx, z: region.home.z + s.dz };
}

export function obstacles(region: Region, home: HomeLevels): Obstacle[] {
  const out: Obstacle[] = [];
  for (const b of region.buildings) {
    if (b.kind === "chautari") out.push({ kind: "circle", x: b.x, z: b.z, r: b.w / 2 });
    else out.push({ kind: "box", x: b.x, z: b.z, w: b.w, d: b.d, rot: b.rot });
  }
  for (const t of region.trees)
    out.push({ kind: "circle", x: t.x, z: t.z, r: t.kind === "pipal" ? 2.2 : 0.3 * t.scale });
  for (const n of region.nodes) out.push({ kind: "circle", x: n.x, z: n.z, r: 0.55 });
  for (const v of region.villagers) out.push({ kind: "circle", x: v.x, z: v.z, r: 0.35 });
  for (const w of region.water) out.push({ kind: "circle", x: w.x, z: w.z, r: w.radius - 0.2 });
  for (const p of PARTS) {
    if (home[p] <= 0 || p === "garden") continue;
    const pos = partPosition(region, p);
    const s = PART_INFO[p].slot;
    if (s.round) out.push({ kind: "circle", x: pos.x, z: pos.z, r: s.w / 2 });
    else if (p === "house")
      out.push({
        kind: "box",
        x: pos.x,
        z: pos.z,
        w: houseFootprint(home.house).w,
        d: houseFootprint(home.house).d,
        rot: 0,
      });
    else out.push({ kind: "box", x: pos.x, z: pos.z, w: s.w, d: s.d, rot: 0 });
  }
  return out;
}

export const houseFootprint = (level: number) => HOUSE_SIZES[clamp(Math.round(level), 1, 5)];

/** Push a circle out of one obstacle. */
function pushOut(p: Vec2, o: Obstacle, r: number): Vec2 {
  if (o.kind === "circle") {
    const dx = p.x - o.x,
      dz = p.z - o.z;
    const d = Math.hypot(dx, dz);
    const min = o.r + r;
    if (d >= min) return p;
    if (d < 1e-6) return { x: o.x + min, z: o.z };
    return { x: o.x + (dx / d) * min, z: o.z + (dz / d) * min };
  }
  // Into the box's own frame: width along local x, depth along local z.
  const c = Math.cos(o.rot),
    s = Math.sin(o.rot);
  const rx = p.x - o.x,
    rz = p.z - o.z;
  const lx = rx * c - rz * s;
  const lz = rx * s + rz * c;
  const hw = o.w / 2,
    hd = o.d / 2;
  const cx = clamp(lx, -hw, hw),
    cz = clamp(lz, -hd, hd);
  let nx = lx,
    nz = lz;
  const ddx = lx - cx,
    ddz = lz - cz;
  const d = Math.hypot(ddx, ddz);
  if (d > 0) {
    if (d >= r) return p;
    nx = cx + (ddx / d) * r;
    nz = cz + (ddz / d) * r;
  } else {
    // Centre inside the box: leave by the nearest side.
    const gaps = [hw - lx, lx + hw, hd - lz, lz + hd];
    const m = Math.min(...gaps);
    if (m === gaps[0]) nx = hw + r;
    else if (m === gaps[1]) nx = -hw - r;
    else if (m === gaps[2]) nz = hd + r;
    else nz = -hd - r;
  }
  // Back to the world frame.
  return { x: o.x + nx * c + nz * s, z: o.z - nx * s + nz * c };
}

/** Move from `from` by (dx, dz), sliding around obstacles and staying inside the region. */
export function walk(
  region: Region,
  obs: Obstacle[],
  from: Vec2,
  dx: number,
  dz: number,
  r = PLAYER_RADIUS,
): Vec2 {
  const lim = region.half - 1.5;
  let p = { x: clamp(from.x + dx, -lim, lim), z: clamp(from.z + dz, -lim, lim) };
  for (let pass = 0; pass < 3; pass++) {
    for (const o of obs) {
      if (Math.abs(o.x - p.x) > 8 || Math.abs(o.z - p.z) > 8) continue;
      p = pushOut(p, o, r);
    }
  }
  return { x: clamp(p.x, -lim, lim), z: clamp(p.z, -lim, lim) };
}

/** True if a point is inside any obstacle (used by tests and spawn checks). */
export function blocked(obs: Obstacle[], p: Vec2, r = PLAYER_RADIUS) {
  return obs.some((o) => {
    const q = pushOut(p, o, r);
    return Math.abs(q.x - p.x) > 1e-6 || Math.abs(q.z - p.z) > 1e-6;
  });
}
