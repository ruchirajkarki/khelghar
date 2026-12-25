/** The big planet of the story: every place in it, from the meadow to the other sky. */
import { type Digger, newDigger, newWorm, type Worm } from "./creatures";
import type { Feature, Plan } from "./ground";
import { LOOSE } from "./ground";
import type { Arm, Gas, Roof } from "./hazards";
import { MAT, type Mat } from "./materials";
import {
  add,
  at,
  cross,
  dot,
  type Frame,
  frameAt,
  len,
  mul,
  type Noise,
  noiseFrom,
  norm,
  randomFrom,
  smooth,
  sub,
  type V3,
} from "./math";
import { ball, box, drum, sdf, tube } from "./shapes";
import { type Solid, solid } from "./solids";

export type CrewId = "odo" | "bryn" | "sela" | "iven" | "tamsin" | "maro";

export interface Crew {
  id: CrewId;
  at: V3;
  up: V3;
  aboard: boolean;
}
export interface Find {
  id: string;
  at: V3;
  got: boolean;
  /** Which chapter it lies in. */
  chapter: number;
}
/** Something a chapter needs fetched. */
export interface Item {
  id: string;
  model: string;
  at: V3;
  up: V3;
  got: boolean;
}
export interface Ember {
  at: V3;
  up: V3;
  got: boolean;
}
export interface Decor {
  model: string;
  at: V3;
  up: V3;
  /** Which way its front looks. */
  ahead: V3;
  size: number;
}
export interface Scene {
  plan: Plan;
  crew: Crew[];
  finds: Find[];
  embers: Ember[];
  items: Item[];
  solids: Solid[];
  decor: Decor[];
  roofs: Roof[];
  gas: Gas[];
  diggers: Digger[];
  worms: Worm[];
  arms: Arm[];
}

const RAD = Math.PI / 180;
/** A place by its angle from the launch meadow, its bearing, and its distance from the middle. */
export const spot = (angle: number, bearing: number, r: number): V3 => [
  Math.sin(angle * RAD) * Math.cos(bearing * RAD) * r * WIDE,
  Math.cos(angle * RAD) * r * WIDE,
  Math.sin(angle * RAD) * Math.sin(bearing * RAD) * r * WIDE,
];

export const RADIUS = 280;
/** Sites were laid out on a planet of 200 and spread out from there. */
const WIDE = 1.4;

export const SITE = {
  pad: spot(4, 200, 200.4),
  pit: spot(0.4, 180, 200),
  hollow: spot(12, 2, 168),
  chasm: spot(26, 16, 150),
  odo: spot(37, 26, 147),
  sandtrap: spot(45, 40, 144),
  lake: spot(56, 60, 139),
  gallery: spot(57, 66, 106),
  city: spot(82, 100, 118),
  hall: spot(103, 124, 106),
  hallEnd: spot(114, 134, 104),
  coldLake: spot(120, 165, 103),
  lava: spot(121, 167, 73),
  ledge: spot(149, 186, 90),
  nave: spot(158, 130, 66),
  gateIn: spot(168, 60, 24),
  gateOut: spot(178, 300, 24),
  crystals: spot(168, 330, 98),
  frost: spot(174, 300, 158),
  south: spot(178, 20, 200),
  beacon: spot(163, 40, 200),
} as const;

export const CORE = 31;
export const LAVA_LEVEL = 73 * WIDE - 4;

const near = (p: V3, x: number, y: number, z: number, a: number, b: number) =>
  1 - smooth(a, b, Math.hypot(p[0] - x, p[1] - y, p[2] - z));

/** Height of the land above the round. Gentle meadows in the north, sharp frozen hills in the south. */
export function land(x: number, y: number, z: number, noise: Noise): number {
  const r = Math.sqrt(x * x + y * y + z * z) || 1;
  const s = RADIUS / r;
  x *= s;
  y *= s;
  z *= s;
  const south = smooth(56, -84, y);
  const soft = noise(x / 46, y / 46, z / 46) * 5 + noise(x / 17, y / 17, z / 17) * 1.3;
  const n = noise(x / 34 + 9, y / 34, z / 34);
  const sharp = (0.6 - Math.abs(n)) * 11 + noise(x / 12, y / 12, z / 12) * 1.6 - 2;
  const h = soft + (sharp - soft) * south;
  // Level ground for the pad, the pit and the beacon.
  const calm = Math.max(
    near(SITE.pad, x, y, z, 20, 42),
    near(SITE.pit, x, y, z, 16, 34),
    near(SITE.beacon, x, y, z, 7, 20) * 0.999,
    near(SITE.south, x, y, z, 8, 24),
  );
  return h * (1 - calm) + (near(SITE.beacon, x, y, z, 7, 20) > 0.01 ? 4 : 0) * calm;
}

function layer(r: number, x: number, y: number, z: number, noise: Noise, top: number): Mat {
  const deep = top - r;
  const wob = noise(x / 23, y / 23, z / 23);
  const south = y / (r || 1) < -0.62 + wob * 0.12;
  if (deep < 1.6) return south || (y < -56 && wob > 0.1) ? MAT.snow : MAT.turf;
  const s = r + wob * 7;
  if (south) {
    if (s > 264) return MAT.snow;
    if (s > 193) return noise(x / 9, y / 9, z / 9) > 0.5 ? MAT.slate : MAT.ice;
    if (s > 87) return noise(x / 11, y / 11, z / 11) > 0.42 ? MAT.crystal : MAT.slate;
  }
  if (s > 224) return noise(x / 7, y / 7, z / 7) > 0.56 ? MAT.rubble : MAT.loam;
  if (s > 169) return noise(x / 8, y / 8, z / 8) > 0.6 ? MAT.iron : MAT.sandstone;
  if (s > 87) return noise(x / 11, y / 11, z / 11) > 0.52 ? MAT.crystal : MAT.slate;
  return noise(x / 9, y / 9, z / 9) > 0.3 ? MAT.iron : MAT.basalt;
}

/** A frame at a place whose z looks as nearly as it can towards another. */
export function facingFrame(p: V3, to: V3): Frame {
  const y = norm(p);
  const d = sub(to, p);
  let z = add(d, mul(y, -dot(d, y)));
  z = len(z) < 1e-3 ? frameAt(p).z : norm(z);
  return { x: cross(y, z), y, z };
}

/** The story's planet as it stands when `chapter` begins. */
export function bigPlanet(chapter = 1): Scene {
  const S = SITE;
  const f: Feature[] = [];
  const solids: Solid[] = [];
  const decor: Decor[] = [];
  const finds: Find[] = [];
  const embers: Ember[] = [];
  const items: Item[] = [];
  const item = (id: string, model: string, p: V3) =>
    items.push({ id, model, at: p, up: norm(p), got: false });
  const rnd = randomFrom(4143);
  const put = (model: string, p: V3, fr: Frame, size = 1, up = fr.y) =>
    decor.push({ model, at: p, up, ahead: fr.z, size });
  const find = (chapterNo: number, p: V3) =>
    finds.push({ id: `k${finds.length + 1}`, at: p, got: false, chapter: chapterNo });
  const ember = (p: V3) => embers.push({ at: p, up: norm(p), got: false });

  // --- The meadow: the ship on its pad, and the pit the others went down ---
  const padF = facingFrame(S.pad, S.pit);
  put("ship", S.pad, padF);
  const pitF = facingFrame(S.pit, S.hollow);
  const mouth = at(S.pit, pitF, 0, 1.5, 0);
  const foot = at(S.pit, pitF, 0, -11, 19);
  f.push({
    op: "cave",
    s: tube(at(mouth, pitF, 0, 2.5, -5), foot, 5.4, { r2: 3.4, rough: 0.7, grain: 5 }),
  });
  put("winchframe", at(S.pit, pitF, 6.4, 0, -4), pitF);
  put("crates", at(S.pit, pitF, -7.5, 0, -7), pitF);

  // --- The glowing hollow ---
  const h = facingFrame(S.hollow, S.chasm);
  f.push({ op: "cave", s: ball(S.hollow, 14, 9, 14, { rough: 1.9, grain: 7 }) });
  f.push({ op: "cave", s: ball(at(S.hollow, h, 7, -3, 9), 8, 6, 8, { rough: 1.4, grain: 6 }) });
  f.push({ op: "pool", s: ball(S.hollow, 15), kind: LOOSE.water, level: len(S.hollow) - 7.2 });
  for (let i = 0; i < 9; i++) {
    const a = i * 0.78 + 0.3;
    const c = at(
      S.hollow,
      h,
      Math.cos(a) * (6 + (i % 3) * 2.6),
      0,
      Math.sin(a) * (6 + (i % 3) * 2.4),
    );
    put(i % 3 === 0 ? "root_big" : "root", at(c, h, 0, 8.2, 0), h, 1);
  }
  find(1, at(S.hollow, h, -12.5, -2, -3));
  // A side cave full of embers, off the glowing hollow.
  const den = at(S.hollow, h, -24, -9, 6);
  f.push({ op: "cave", s: ball(den, 7, 5, 7, { rough: 1.2, grain: 5 }) });
  item("ember0", "ember_big", at(den, h, 0, -3, 0));
  ember(at(den, h, 4, -2.6, 2));
  ember(at(den, h, -4, -2.6, -2));
  ember(at(S.hollow, h, 6, -5, 11));

  // --- The chasm, and Odo's ledge ---
  const c = facingFrame(S.chasm, S.odo);
  f.push({ op: "cave", s: ball(S.chasm, 17, 24, 11, { rough: 2.4, grain: 9, beds: true }) });
  f.push({ op: "cave", s: ball(at(S.chasm, c, 0, 12, 0), 12, 8, 15, { rough: 2, grain: 8 }) });
  f.push({ op: "pool", s: ball(S.chasm, 26), kind: LOOSE.water, level: len(S.chasm) - 19 });
  find(1, at(S.chasm, c, 9.5, 12, -3));
  const o = facingFrame(S.odo, S.chasm);
  f.push({ op: "cave", s: ball(S.odo, 8, 5.5, 8, { rough: 1.1, grain: 6 }) });
  put("pod", at(S.odo, o, 3.5, -4.6, -2.5), o);
  ember(at(S.odo, o, -4, -3.4, -3));

  // --- The sand trap ---
  f.push({ op: "mat", s: ball(S.sandtrap, 11, 9, 11, { rough: 2, grain: 6 }), mat: MAT.sand });
  f.push({
    op: "cave",
    s: ball(at(S.sandtrap, frameAt(S.sandtrap), 0, -13, 2), 8, 5, 8, { rough: 1.5, grain: 6 }),
  });
  find(2, at(S.sandtrap, frameAt(S.sandtrap), 3, -14.5, 5));
  item("hose", "hose", at(S.sandtrap, frameAt(S.sandtrap), 0, -1, 0));

  // --- The drowned hall and the dry gallery under it ---
  const l = facingFrame(S.lake, S.city);
  f.push({ op: "cave", s: ball(S.lake, 14, 10.5, 14, { rough: 2, grain: 8, beds: true }) });
  if (chapter <= 2)
    f.push({ op: "pool", s: ball(S.lake, 19), kind: LOOSE.water, level: len(S.lake) + 1 });
  const g = facingFrame(S.gallery, S.city);
  f.push({ op: "cave", s: ball(S.gallery, 20, 9, 17, { rough: 2.2, grain: 8, beds: true }) });
  if (chapter > 2)
    f.push({ op: "pool", s: ball(S.gallery, 22), kind: LOOSE.water, level: len(S.gallery) - 1 });
  put("bell", at(S.lake, l, 0, -9.8, 0), l);
  find(2, at(S.lake, l, -11, 4.5, -7));
  find(2, at(S.gallery, g, 14, -3.5, 4));
  ember(at(S.gallery, g, -10, -6, -5));
  ember(at(S.gallery, g, -7, -6.2, -8));

  // --- The sleeping city ---
  const t = facingFrame(S.city, S.hall);
  const floor = -10;
  f.push({ op: "cave", s: drum(S.city, 31, 10, { rough: 2.2, grain: 9, beds: true, f: t }) });
  f.push({
    op: "cave",
    s: ball(at(S.city, t, 0, 2, 0), 33, 17, 33, { rough: 2.6, grain: 11, beds: true }),
  });
  f.push({ op: "mat", s: drum(at(S.city, t, 0, floor - 2, 0), 33, 4.5, { f: t }), mat: MAT.brick });
  f.push({ op: "add", s: drum(at(S.city, t, 0, floor - 5, 0), 33, 4.4, { f: t }), mat: MAT.brick });
  f.push({
    op: "cave",
    s: ball(at(S.city, t, 27, -14, 22), 5.5, 4, 5.5, { rough: 0.8, grain: 5 }),
  });
  const deck = floor - 0.5;
  solids.push(
    solid({
      id: "tower",
      model: "tower",
      at: at(S.city, t, 0, deck, 0),
      s: box(at(S.city, t, 0, deck + 8, 0), [2.6, 8.5, 2.6], { f: t }),
      mat: MAT.brick,
    }),
  );
  let houses = 0;
  for (const [ring, count, turn] of [
    [13, 6, 0.52],
    [20.5, 10, 0.31],
    [27, 11, 0.1],
  ]) {
    for (let i = 0; i < count; i++) {
      const a = turn + (i / count) * Math.PI * 2;
      // Leave the street to the hall clear.
      if (Math.abs(Math.atan2(Math.sin(a), Math.cos(a)) - Math.PI / 2) < 0.24) continue;
      const kind = ["house_a", "house_b", "house_c"][Math.floor(rnd() * 3)];
      const high = kind === "house_a" ? 3.1 : kind === "house_b" ? 4.4 : 2.5;
      const q = at(S.city, t, Math.cos(a) * ring, deck, Math.sin(a) * ring);
      const hf = facingFrame(q, at(S.city, t, 0, deck, 0));
      solids.push(
        solid({
          id: `house${houses++}`,
          model: kind,
          at: q,
          s: box(at(q, hf, 0, high, 0), [2.5, high, 2.3], { f: hf }),
          mat: MAT.brick,
          hp: 0.55,
          spin: 0,
        }),
      );
      if (i % 3 === 1) put("lamp_old", at(q, hf, 3.6, 0, 3), hf);
    }
  }
  for (const s of [-1, 1])
    for (let i = 0; i < 3; i++) put("arch", at(S.city, t, 0, deck, s * (9 + i * 8)), t);
  find(3, at(S.city, t, -25, deck + 1.4, -13));
  find(3, at(S.city, t, 0, deck + 18.2, 0));
  item("horn0", "horn", at(S.city, t, 23.5, deck + 1.2, 10));
  item("horn1", "horn", at(S.city, t, -23, deck + 1.2, 13));
  ember(at(S.city, t, 17, deck + 0.6, -4));
  ember(at(S.city, t, -16, deck + 0.6, 7));

  // --- The hall of columns ---
  const w = facingFrame(S.hall, S.hallEnd);
  f.push({ op: "cave", s: drum(S.hall, 17, 7.5, { rough: 1.4, grain: 8, beds: true, f: w }) });
  f.push({ op: "cave", s: ball(S.hallEnd, 8, 6, 8, { rough: 1.3, grain: 6 }) });
  const posts: string[] = [];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.3;
    const q = at(S.hall, w, Math.cos(a) * 9, -7.6, Math.sin(a) * 9);
    const id = `post${i}`;
    posts.push(id);
    solids.push(
      solid({
        id,
        model: "column",
        at: q,
        s: { k: "tube", a: q, b: at(q, w, 0, 15.5, 0), r: 1.25 },
        mat: MAT.brick,
        hp: 0.8,
      }),
    );
  }
  const roofs: Roof[] = [
    {
      id: "hall",
      posts,
      spare: 2,
      at: at(S.hall, w, 0, 7.5, 0),
      f: w,
      size: [15, 6, 15],
      floor: -7.5,
      state: chapter > 3 ? "down" : "up",
      t: 0,
    },
  ];
  ember(at(S.hallEnd, w, 3, -4.6, 2));

  // --- The cold lake over the fire ---
  const k = facingFrame(S.coldLake, S.ledge);
  f.push({ op: "mat", s: ball(S.coldLake, 24, 14, 24, { rough: 3, grain: 8 }), mat: MAT.ice });
  f.push({ op: "cave", s: ball(S.coldLake, 17, 9, 17, { rough: 1.6, grain: 8 }) });
  if (chapter <= 4)
    f.push({
      op: "pool",
      s: ball(S.coldLake, 20),
      kind: LOOSE.water,
      level: len(S.coldLake) + 1.5,
    });
  const v = facingFrame(S.lava, S.ledge);
  f.push({ op: "cave", s: ball(S.lava, 21, 10, 21, { rough: 2.2, grain: 8 }) });
  f.push({
    op: "add",
    s: tube(at(S.lava, v, 0, -14, 0), at(S.lava, v, 0, -4.6, 0), 5.2, {
      r2: 4,
      rough: 0.9,
      grain: 4,
    }),
    mat: MAT.basalt,
  });
  if (chapter <= 4)
    f.push({ op: "pool", s: ball(S.lava, 24), kind: LOOSE.lava, level: LAVA_LEVEL });
  else f.push({ op: "add", s: ball(at(S.lava, v, 0, -15, 0), 22, 11, 22), mat: MAT.basalt });
  put("pod", at(S.lava, v, -1.6, -1.2, -1.8), v, 0.8);
  item("flask0", "flask", at(S.coldLake, k, 9, -5.6, 5));
  item("flask1", "flask", at(S.coldLake, k, -10, -4.6, -4));
  find(4, at(S.coldLake, k, 11, 3, -6));
  find(4, at(S.lava, v, -15, 3.4, 8));
  const j = facingFrame(S.ledge, S.nave);
  f.push({ op: "cave", s: ball(S.ledge, 9, 6, 9, { rough: 1.4, grain: 6 }) });
  ember(at(S.ledge, j, 4, -4.4, 3));

  // --- The bones ---
  const b = facingFrame(S.nave, S.ledge);
  // It lies head away from where you come in.
  const tail = at(S.nave, b, 0, 0, 27);
  const head = at(S.nave, b, 0, -1, -27);
  f.push({ op: "cave", s: tube(tail, head, 12.5, { rough: 2, grain: 9 }) });
  f.push({ op: "cave", s: ball(at(S.nave, b, 0, 4, 0), 16, 11, 22, { rough: 2, grain: 9 }) });
  const ribs = [18, 11, 4, -3, -10];
  ribs.forEach((z, i) => {
    const wide = 9.4 - Math.abs(i - 2) * 0.7;
    put("rib_pair", at(S.nave, b, 0, -9.6, z), b, wide / 9.4);
    for (const s of [-1, 1]) {
      solids.push(
        solid({
          id: `rib${i}${s}`,
          model: "",
          at: at(S.nave, b, s * wide, -10, z),
          s: {
            k: "tube",
            a: at(S.nave, b, s * wide, -11, z),
            b: at(S.nave, b, s * wide * 0.93, 3, z),
            r: 0.75,
          },
          mat: MAT.bone,
        }),
      );
    }
  });
  item("rope", "rope", at(S.nave, b, 2, 10.5, 2));
  put("spine", at(S.nave, b, 0, 7.2, 4), b);
  const skull = at(S.nave, b, 0, -5, -33);
  f.push({ op: "add", s: ball(skull, 9.5, 8.5, 9.5), mat: MAT.bone });
  f.push({ op: "cave", s: ball(at(skull, b, 0, 0, 0), 6, 5.2, 6), mat: MAT.bone, skin: 3 });
  f.push({
    op: "cave",
    s: tube(at(skull, b, 0, -0.6, 0), at(skull, b, 0, -0.6, 13), 3.3),
    mat: MAT.bone,
    skin: 2,
  });
  put("skull", at(skull, b, 0, -5, 3), b);
  solids.push(
    solid({
      id: "jaw",
      model: "jaw",
      at: at(skull, b, 0, -4, 9.4),
      s: box(at(skull, b, 0, -0.6, 9.4), [3.6, 3.6, 0.8], { f: b }),
      mat: MAT.bone,
    }),
  );
  const gas: Gas[] = [
    { id: "jaw", at: at(skull, b, 0, 0.5, 15), r: 5.2, state: "still", t: 0, frees: "jaw" },
    { id: "g1", at: at(S.nave, b, 9, 5, -4), r: 4, state: "still", t: 0 },
  ];
  // Flint in the floor under the gas: anything that strikes it sparks.
  f.push({ op: "mat", s: ball(at(skull, b, 0, -6.5, 15), 7, 3.6, 6), mat: MAT.crystal });
  find(5, at(S.nave, b, -12, 4, 13));
  find(5, at(S.nave, b, 12.5, -3, -14));
  ember(at(S.nave, b, 7, -8.4, 22));
  ember(at(S.nave, b, -6, -9, -7));
  const mid = mul(add(S.ledge, S.nave), 0.5);
  const worms = [
    newWorm(0, mul(norm(mid), 105), 22, 0.2),
    newWorm(1, at(S.nave, b, 12, 6, 18), 20, 1.7),
    newWorm(2, at(S.nave, b, -12, 3, -8), 20, 3.1),
  ];

  // --- The middle ---
  f.push({ op: "add", s: ball([0, 0, 0], CORE + 4), mat: MAT.plate });
  f.push({ op: "cave", s: ball([0, 0, 0], CORE), mat: MAT.plate, skin: 5 });
  const gi = norm(S.gateIn);
  const go = norm(S.gateOut);
  const gu = norm(S.pit);
  for (const d of [gi, go, gu]) {
    f.push({ op: "cave", s: tube(mul(d, 26), mul(d, 41), 5) });
    // It opens out like a funnel on the far side, so it is easy to come at.
    f.push({ op: "cave", s: tube(mul(d, 38), mul(d, 47), 5, { r2: 10, rough: 1.2, grain: 6 }) });
  }
  for (const d of [gi, go, gu]) {
    const fr = frameAt(d);
    put("gate", mul(d, CORE + 1), { x: fr.x, y: d, z: fr.z });
  }
  solids.push(
    solid({ id: "heart", model: "heart", at: [0, 0, 0], s: ball([0, 0, 0], 6.8), mat: MAT.plate }),
  );
  const bolts: V3[] = [norm([1, 0.25, 0.2]), norm([-0.45, 0.5, 0.95]), norm([-0.6, 0.15, -0.9])];
  bolts.forEach((d, i) => {
    solids.push(
      solid({
        id: `bolt${i}`,
        model: "bolt",
        at: mul(d, CORE - 0.4),
        s: { k: "tube", a: mul(d, CORE + 1), b: mul(d, CORE - 5.4), r: 1.5 },
        mat: MAT.iron,
        hp: 1.7,
      }),
    );
  });
  const arm = (id: string, axis: V3, speed: number, angle: number): Arm => {
    const ax = norm(axis);
    return {
      id,
      axis: ax,
      start: frameAt(ax).x,
      angle,
      speed,
      from: 8.5,
      to: 23.5,
      girth: 1.05,
      stopped: chapter > 6,
    };
  };
  const arms = [
    arm("arm0", [0.2, 1, 0.1], 0.62, 0),
    arm("arm1", [0.2, 1, 0.1], 0.62, Math.PI),
    arm("arm2", [1, 0.2, -0.3], -0.45, 1),
  ];
  find(6, mul(norm([0.3, -0.9, 0.4]), CORE - 2));
  find(6, mul(norm([0.1, 0.4, 1]), 9.2));

  // --- Up the other side ---
  const q = facingFrame(S.crystals, S.frost);
  f.push({ op: "mat", s: ball(S.crystals, 25, 18, 25, { rough: 3, grain: 7 }), mat: MAT.crystal });
  f.push({ op: "cave", s: ball(S.crystals, 19, 13, 19, { rough: 3, grain: 9 }) });
  for (let i = 0; i < 7; i++) {
    const a = i * 0.9 + 0.2;
    const e = at(S.crystals, q, Math.cos(a) * 13, i % 2 ? -10 : 8, Math.sin(a) * 13);
    const inn = norm(sub(S.crystals, e));
    const top = add(e, mul(inn, 9 + (i % 3) * 3));
    decor.push({ model: "crystal_giant", at: e, up: inn, ahead: q.z, size: 1 + (i % 3) * 0.25 });
    solids.push(
      solid({
        id: `shard${i}`,
        model: "",
        at: e,
        s: { k: "tube", a: e, b: top, r: 1.5, r2: 0.7 },
        mat: MAT.crystal,
        hp: 1.1,
      }),
    );
  }
  item("lens", "lens", at(S.crystals, q, 0, -11.4, 0));
  find(7, at(S.crystals, q, -6, -9, 9));
  ember(at(S.crystals, q, 6, -9.6, -3));
  const m = facingFrame(S.frost, S.south);
  f.push({ op: "cave", s: ball(S.frost, 20, 12, 15, { rough: 2.4, grain: 9 }) });
  f.push({ op: "cave", s: ball(at(S.frost, m, 6, 8, 10), 9, 9, 9, { rough: 1.8, grain: 7 }) });
  f.push({ op: "pool", s: ball(S.frost, 22), kind: LOOSE.water, level: len(S.frost) - 7.5 });
  find(7, at(S.frost, m, -15, 0, -5));
  ember(at(S.frost, m, 9, -4, 8));
  const bf = facingFrame(S.beacon, S.south);
  put("beacon", mul(norm(S.beacon), RADIUS + 4), bf);
  find(8, mul(norm(spot(6.5, 330, 200)), RADIUS + 1.4));

  // --- Little pockets everywhere, some with something in them ---
  const spots = Object.values(S) as V3[];
  const noise = noiseFrom(4143);
  let made = 0;
  // The straight ways home stay clear of fire.
  const lines: [V3, V3][] = [
    [S.south, S.gateOut],
    [S.beacon, S.gateOut],
    [S.gateOut, S.crystals],
    [S.crystals, S.frost],
    [S.pit, [0, CORE, 0]],
    [S.nave, S.gateIn],
  ];
  const offLine = (p: V3) =>
    Math.min(...lines.map(([a, b2]) => sdf({ k: "tube", a, b: b2, r: 0 }, p[0], p[1], p[2])));
  for (let i = 0; i < 700 && made < 190; i++) {
    const u = norm([rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1]);
    const r = 62 + Math.sqrt(rnd()) * 200;
    const e = mul(u, r);
    if (spots.some((s) => len(sub(s, e)) < 38)) continue;
    made++;
    const big = 3.5 + rnd() * 4.5;
    f.push({ op: "cave", s: ball(e, big * 1.3, big * 0.8, big, { rough: 1.2, grain: 5 }) });
    const roll = rnd();
    if (roll < 0.35) ember(add(e, mul(u, -big * 0.55)));
    else if (roll < 0.55 && r > 168)
      f.push({ op: "pool", s: ball(e, big * 1.6), kind: LOOSE.water, level: r });
    else if (roll < 0.7 && r < 126 && offLine(e) > 20)
      f.push({ op: "pool", s: ball(e, big * 1.6), kind: LOOSE.lava, level: r - big * 0.35 });
  }
  // Fuel along the ways people really go.
  const way: V3[] = [S.hollow, S.chasm, S.odo, S.lake, S.city, S.hall, S.coldLake, S.ledge, S.nave];
  for (let i = 0; i + 1 < way.length; i++) {
    for (const t0 of [0.42, 0.66]) {
      const p0 = add(mul(way[i], 1 - t0), mul(way[i + 1], t0));
      const r = len(way[i]) * (1 - t0) + len(way[i + 1]) * t0;
      const fr = frameAt(p0);
      ember(
        at(
          mul(norm(p0), r),
          fr,
          noise(i, 1.5, 2.5) * 8,
          noise(i, 4.5, 0.5) * 5,
          noise(i, 8.5, 3.5) * 8,
        ),
      );
    }
  }

  const crewAt = (id: CrewId, p: V3): Crew => ({ id, at: p, up: norm(p), aboard: false });
  const crew: Crew[] = [
    crewAt("odo", at(S.odo, o, 0, -4.6, 1)),
    crewAt("bryn", at(S.lake, l, 0, -9.4, 0)),
    crewAt("sela", at(S.city, t, 0, deck + 0.1, 3.6)),
    crewAt("iven", at(S.lava, v, 1.2, -0.9, 1)),
    crewAt("tamsin", at(skull, b, 0.5, -4.8, -2)),
    { id: "maro", at: [0, 7.1, 0], up: [0, 1, 0], aboard: false },
  ];
  const diggers = chapter <= 3 ? [newDigger(at(S.city, t, 27, -14, 22), 110)] : [];

  return {
    plan: { seed: 4143, radius: RADIUS, land, layer, features: f },
    crew,
    finds,
    embers,
    items,
    solids,
    decor,
    roofs,
    gas,
    diggers,
    worms,
    arms,
  };
}
