/**
 * The building's plan as JSON, for the modelling scripts: which faces of each
 * solid can be seen from inside a room, and which solids only stand in for a
 * modelled prop.
 *
 *   tsx dump.ts > plan.json
 */
import { building, type Solid, v3, World } from "../../../../../packages/slipaway/src/index";

const plan = building();
const world = new World(plan.solids);
/** Props that add to what's there instead of standing in for it. */
const ADDS = new Set(["reef", "stock", "hoard", "igloo", "mop", "tap", "lamp"]);

const inRoom = (area: string, x: number, y: number, z: number) => {
  if (area === "roof")
    return (
      (y > 7.34 && !(x < 16.2 && z > 12 && z < 32.2 && y < 8.54)) ||
      (y > 0.55 && (x < -0.29 || z > 32.3 || x > 42.2)) ||
      (x < 0 && y > -6.2)
    );
  return plan.rooms.some(
    (r) =>
      r.area === area &&
      r.hi.x < 50 &&
      x > r.lo.x - 0.02 &&
      x < r.hi.x + 0.02 &&
      y > r.lo.y - 0.02 &&
      y < r.hi.y + 0.02 &&
      z > r.lo.z - 0.02 &&
      z < r.hi.z + 0.02,
  );
};

const world3 = (s: Solid, l: [number, number, number]) => {
  const m = s.m;
  if (!m) return v3(s.pos.x + l[0], s.pos.y + l[1], s.pos.z + l[2]);
  return v3(
    s.pos.x + m[0] * l[0] + m[3] * l[1] + m[6] * l[2],
    s.pos.y + m[1] * l[0] + m[4] * l[1] + m[7] * l[2],
    s.pos.z + m[2] * l[0] + m[5] * l[1] + m[8] * l[2],
  );
};

/** The areas each face can be seen from: [-x, +x, -y, +y, -z, +z]. */
function faces(s: Solid): string[][] {
  const out: string[][] = [];
  const areas = new Set(plan.rooms.map((r) => r.area as string));
  for (let ax = 0; ax < 3; ax++)
    for (const sign of [-1, 1]) {
      const [u, w] = [(ax + 1) % 3, (ax + 2) % 3];
      const nu = Math.max(3, Math.min(24, Math.ceil(s.half[u] * 4)));
      const nw = Math.max(3, Math.min(24, Math.ceil(s.half[w] * 4)));
      const seen = new Set<string>();
      for (let i = 0; i < nu; i++)
        for (let j = 0; j < nw; j++) {
          const l: [number, number, number] = [0, 0, 0];
          l[ax] = sign * (s.half[ax] + 0.012);
          l[u] = ((i + 0.5) / nu) * 2 * s.half[u] - s.half[u];
          l[w] = ((j + 0.5) / nw) * 2 * s.half[w] - s.half[w];
          const p = world3(s, l);
          if (world.distance(p, false) < 0.004) continue;
          for (const a of areas) if (!seen.has(a) && inRoom(a, p.x, p.y, p.z)) seen.add(a);
        }
      out.push([...seen]);
    }
  return out;
}

const boxed = plan.props
  .filter((p) => !ADDS.has(p.model))
  .map((p) => {
    // The bones hang from their middle; everything else stands on its foot.
    const mid = p.model === "bones" || p.model === "boiler";
    const s =
      Math.abs(Math.sin(p.yaw)) > 0.7 && Math.abs(Math.sin(p.yaw)) < 1.01 && p.size[0] !== p.size[2]
        ? [p.size[2], p.size[1], p.size[0]]
        : p.size;
    return {
      p,
      lo: [p.at[0] - s[0] / 2, p.at[1] - (mid ? s[1] / 2 : 0), p.at[2] - s[2] / 2],
      hi: [p.at[0] + s[0] / 2, p.at[1] + (mid ? s[1] / 2 : s[1]), p.at[2] + s[2] / 2],
    };
  });
const standsIn = (s: Solid) =>
  boxed.find(({ p, lo, hi }) => {
    if (p.area !== s.area || s.clear) return false;
    const c = [s.pos.x, s.pos.y, s.pos.z];
    const pad = p.model === "crane" ? 9 : p.model === "bones" ? 1.7 : 0.35;
    const big =
      s.half.some((h, i) => h > (hi[i] - lo[i]) / 2 + 0.25) &&
      p.model !== "crane" &&
      p.model !== "bones";
    return (
      !big &&
      c.every(
        (v, i) =>
          v > lo[i] - (i === 1 ? 0.1 : pad * 0.4) && v < hi[i] + (i === 1 ? 0.1 : pad * 0.4),
      )
    );
  })?.p.model;

const solids = world.solids.map((s) => ({
  shape: s.shape,
  at: [s.pos.x, s.pos.y, s.pos.z],
  half: s.half,
  m: s.m ? [...s.m] : null,
  round: s.round,
  mat: s.mat,
  tint: s.tint ?? 0xffffff,
  area: s.area,
  tag: s.tag ?? null,
  live: !!s.live,
  clear: !!s.clear,
  proxy: s.live ? null : (standsIn(s) ?? null),
  faces: s.shape === "box" && !s.live && !s.clear ? faces(s) : null,
}));
console.log(
  JSON.stringify({
    solids,
    props: plan.props,
    lamps: plan.lamps,
    rooms: plan.rooms,
    fixtures: plan.fixtures,
    pools: plan.pools,
  }),
);
