/**
 * The first region: a hill village in the style of Bandipur. A flagstone
 * bazaar street runs along the top of a ridge, lined with old two and three
 * storey town houses; rice terraces step down both sides; forest below.
 * The layout is made up for the game, not a map of the real town.
 */
import { rng, smoothstep } from "../math";
import type { Building, Region, ResourceNode, Surface, Tree } from "../region";

/** Height of the ridge top (the street). */
const TOP = 10;
/** Half the width of the flat ridge top (street plus houses). */
const RIDGE_HALF = 9;
/** Half the width of the paved street. */
const STREET_HALF = 3;
/** Width and drop of each terrace. */
const STEP_W = 7;
const STEP_H = 1.5;
/** Width of the sloped stone wall at the front of each terrace. */
const RISER = 1.4;
const HALF = 46;

/** The ridge line wanders a little, like a real hilltop. */
export const ridgeZ = (x: number) => 2.5 * Math.sin(x * 0.06);
const ridgeAngle = (x: number) => Math.atan(2.5 * 0.06 * Math.cos(x * 0.06));

const HOME = { x: 12, z: ridgeZ(12) + 19.5, radius: 6.5 };
const HOME_HEIGHT = TOP - 2 * STEP_H;
const POND = { x: -22, z: ridgeZ(-22) - 27, radius: 3.5 };
const POND_HEIGHT = TOP - 3 * STEP_H - 0.35;

/** Terrace number (0 = ridge top) and how far into it, for a point. */
function band(x: number, z: number) {
  const d = Math.abs(z - ridgeZ(x));
  if (d <= RIDGE_HALF) return { d, k: 0, within: d };
  const t = d - RIDGE_HALF;
  const k = Math.floor(t / STEP_W) + 1;
  return { d, k, within: t - (k - 1) * STEP_W };
}

function terraceHeight(x: number, z: number) {
  const { k, within } = band(x, z);
  if (k === 0) return TOP;
  const upper = TOP - (k - 1) * STEP_H;
  return upper - STEP_H * smoothstep(within / RISER);
}

/** Flatten the ground inside a circle, blending back over `ring` metres. */
function flatten(
  h: number,
  x: number,
  z: number,
  c: { x: number; z: number; radius: number },
  to: number,
  ring: number,
) {
  const r = Math.hypot(x - c.x, z - c.z);
  if (r >= c.radius + ring) return h;
  if (r <= c.radius) return to;
  return to + (h - to) * smoothstep((r - c.radius) / ring);
}

/** Where the hill drops away to the valley floor at the edge of the world. */
export const VALLEY_FLOOR = -8;
const EDGE = 7;

function height(x: number, z: number) {
  let h = terraceHeight(x, z);
  h = flatten(h, x, z, HOME, HOME_HEIGHT, 2.5);
  h = flatten(h, x, z, POND, POND_HEIGHT, 1.2);
  const m = HALF - Math.max(Math.abs(x), Math.abs(z));
  if (m < EDGE) h = VALLEY_FLOOR + (h - VALLEY_FLOOR) * smoothstep(m / EDGE);
  return h;
}

function surface(x: number, z: number): Surface {
  if (Math.hypot(x - POND.x, z - POND.z) < POND.radius) return "water";
  if (Math.hypot(x - HOME.x, z - HOME.z) < HOME.radius) return "yard";
  const { d, k, within } = band(x, z);
  const side = z > ridgeZ(x) ? 1 : -1;
  // The steps down from the street to your home.
  if (
    side > 0 &&
    x > HOME.x - 1.5 &&
    x < HOME.x + 1.5 &&
    d > RIDGE_HALF - 0.5 &&
    d < HOME.radius + 13
  )
    return "path";
  if (k === 0) return d <= STREET_HALF ? "street" : "grass";
  if (within < RISER) return "wall";
  if (k >= 4) return "grass";
  return (k + (side > 0 ? 0 : 1)) % 2 === 0 ? "field" : "fallow";
}

// ---- fixed buildings ----

function buildings(): Building[] {
  const out: Building[] = [];
  const xs = [-30, -24, -18, -12, -6, 0, 6, 12, 18, 24, 30];
  xs.forEach((x, i) => {
    const a = ridgeAngle(x);
    // North side (front faces the street, toward +z).
    const nz = ridgeZ(x) - 6;
    if (x === -6)
      out.push({
        id: "teahouse",
        kind: "teahouse",
        x,
        z: nz,
        w: 5.6,
        d: 5,
        rot: a,
        floors: 2,
        variant: 0,
      });
    else if (x === 6)
      out.push({
        id: "workshop",
        kind: "shop",
        x,
        z: nz,
        w: 5.4,
        d: 5,
        rot: a,
        floors: 2,
        variant: 1,
      });
    else
      out.push({
        id: `house-n${i}`,
        kind: "town-house",
        x,
        z: nz,
        w: 5.4,
        d: 5,
        rot: a,
        floors: 2 + (i % 2),
        variant: i % 4,
      });
    // South side (front faces -z). Leave a gap for the steps down to your home.
    if (x === 12) return;
    const sz = ridgeZ(x) + 6;
    const kind = x === -18 ? "shop" : "town-house";
    out.push({
      id: `house-s${i}`,
      kind,
      x,
      z: sz,
      w: 5.4,
      d: 5,
      rot: a + Math.PI,
      floors: 2 + ((i + 1) % 2),
      variant: (i + 2) % 4,
    });
  });
  out.push({
    id: "chautari",
    kind: "chautari",
    x: -37,
    z: ridgeZ(-37),
    w: 4.4,
    d: 4.4,
    rot: ridgeAngle(-37),
    floors: 1,
    variant: 0,
  });
  out.push({
    id: "shrine",
    kind: "shrine",
    x: 37,
    z: ridgeZ(37),
    w: 3.6,
    d: 3.6,
    rot: ridgeAngle(37),
    floors: 2,
    variant: 0,
  });
  out.push({
    id: "potter-shed",
    kind: "shed",
    x: -26,
    z: ridgeZ(-26) - 20,
    w: 4,
    d: 3,
    rot: ridgeAngle(-26),
    floors: 1,
    variant: 0,
  });
  return out;
}

// ---- resource nodes ----

/** A point `d` metres from the ridge line, north (side -1) or south (side 1). */
const at = (x: number, side: 1 | -1, d: number) => ({ x, z: ridgeZ(x) + side * d });

function nodes(): ResourceNode[] {
  const wood = (id: string, x: number, side: 1 | -1, d: number): ResourceNode => ({
    id,
    kind: "wood",
    label: "Fallen branches",
    ...at(x, side, d),
    yield: 2,
    uses: 3,
    refillMs: 90_000,
  });
  const stone = (id: string, x: number, side: 1 | -1, d: number): ResourceNode => ({
    id,
    kind: "stone",
    label: "Slate rocks",
    ...at(x, side, d),
    yield: 2,
    uses: 3,
    refillMs: 120_000,
  });
  const clay = (id: string, x: number, side: 1 | -1, d: number): ResourceNode => ({
    id,
    kind: "clay",
    label: "Red clay bank",
    ...at(x, side, d),
    yield: 2,
    uses: 3,
    refillMs: 100_000,
  });
  const straw = (id: string, x: number, side: 1 | -1, d: number): ResourceNode => ({
    id,
    kind: "straw",
    label: "Straw stack",
    ...at(x, side, d),
    yield: 3,
    uses: 2,
    refillMs: 80_000,
  });
  return [
    wood("wood-1", -28, 1, 33),
    wood("wood-2", -8, 1, 35),
    wood("wood-3", 26, 1, 33),
    wood("wood-4", 32, -1, 34),
    wood("wood-5", -14, -1, 35),
    wood("wood-6", 4, -1, 33),
    stone("stone-1", 36, 1, 18),
    stone("stone-2", -38, -1, 14),
    stone("stone-3", 22, -1, 21),
    clay("clay-1", -16.5, -1, 28),
    clay("clay-2", -27.5, -1, 26),
    clay("clay-3", 2, 1, 27),
    straw("straw-1", -24, 1, 13),
    straw("straw-2", -2, 1, 12.5),
    straw("straw-3", 28, 1, 12.5),
    straw("straw-4", -6, -1, 13),
    straw("straw-5", 16, -1, 19.5),
  ];
}

// ---- trees ----

function trees(ns: ResourceNode[], bs: Building[]): Tree[] {
  const rand = rng(8848);
  const out: Tree[] = [{ kind: "pipal", x: -37, z: ridgeZ(-37), scale: 1.4 }];
  const clear = (x: number, z: number, r: number) =>
    ns.every((n) => n.kind === "wood" || Math.hypot(n.x - x, n.z - z) > r + 1.5) &&
    bs.every((b) => Math.hypot(b.x - x, b.z - z) > Math.max(b.w, b.d) / 2 + r + 1) &&
    Math.hypot(x - POND.x, z - POND.z) > POND.radius + r + 1 &&
    Math.hypot(x - HOME.x, z - HOME.z) > HOME.radius + r + 2;
  // Forest on the lower slopes, both sides.
  let tries = 0;
  while (out.length < 90 && tries++ < 2000) {
    const x = -HALF + 2 + rand() * (HALF * 2 - 4);
    const side = rand() < 0.5 ? 1 : -1;
    const d = 31.5 + rand() * 13;
    const z = ridgeZ(x) + side * d;
    if (Math.abs(z) > HALF - 1) continue;
    const { within } = band(x, z);
    if (within < RISER + 0.4) continue;
    if (!clear(x, z, 1.2)) continue;
    if (out.some((t) => Math.hypot(t.x - x, t.z - z) < 3)) continue;
    out.push({ kind: rand() < 0.6 ? "pine" : "broadleaf", x, z, scale: 0.8 + rand() * 0.6 });
  }
  // A few banana plants and fruit trees by the houses and terraces.
  for (let i = 0; i < 16; i++) {
    const x = -32 + rand() * 64;
    const side = rand() < 0.5 ? 1 : -1;
    const d = RIDGE_HALF + RISER + 0.8 + rand() * 4;
    const z = ridgeZ(x) + side * d;
    if (!clear(x, z, 0.8)) continue;
    if (side > 0 && Math.abs(x - HOME.x) < 3) continue;
    out.push({ kind: rand() < 0.6 ? "banana" : "broadleaf", x, z, scale: 0.6 + rand() * 0.3 });
  }
  return out;
}

const NODES = nodes();
const BUILDINGS = buildings();

export const BANDIPUR: Region = {
  id: "bandipur",
  name: "Bandipur",
  nameNp: "बन्दीपुर",
  half: HALF,
  spawn: { x: HOME.x - 2, z: HOME.z - 4.5, facing: Math.PI },
  home: HOME,
  nodes: NODES,
  buildings: BUILDINGS,
  trees: trees(NODES, BUILDINGS),
  spots: [
    {
      id: "carrom",
      label: "Play carrom at the teahouse",
      href: "/carrom",
      x: -9.2,
      z: ridgeZ(-9.2) - 2.6,
    },
    {
      id: "chungi",
      label: "Kick the chungi with Bikash",
      href: "/chungi",
      x: -33.5,
      z: ridgeZ(-33.5) + 2.2,
    },
    {
      id: "pottery",
      label: "Sit at Sita's potter's wheel",
      href: "/pottery",
      x: -29.5,
      z: ridgeZ(-29.5) - 20,
    },
  ],
  villagers: [
    { id: "maya", x: -5.5, z: ridgeZ(-5.5) - 2.3 },
    { id: "bishnu", x: 30, z: ridgeZ(30) + 1.2 },
    { id: "ramesh", x: 6.5, z: ridgeZ(6.5) - 2.3 },
    { id: "kanchi", x: -18, z: ridgeZ(-18) + 13.5 },
    { id: "sita", x: -23, z: ridgeZ(-23) - 20.5 },
    { id: "bikash", x: -35.5, z: ridgeZ(-35.5) + 3.2 },
  ],
  water: [{ ...POND, level: POND_HEIGHT + 0.25 }],
  height,
  surface,
};
