/**
 * The daily round: eight parcels, somewhere in town, each at its own size.
 * Every door has a way to it from the nearest street corner, and the corners
 * join up, so whatever the seed picks can be walked. The tests walk it.
 */
import type { Beat, Chapter, Light, Way } from "./game";
import { ATTIC } from "./places/attic";
import { COVE } from "./places/shore";
import { hash, Random } from "./random";
import { GREEN, PAVE, ROAD, streetY } from "./town";
import { HUGE, NORMAL, type Size, TINY } from "./tuning";
import { F } from "./world";

const w = (x: number, z: number, more: Partial<Way> = {}): Way => ({ x, z, ...more });

/** Street corners and which join. */
const CORNERS: Record<string, [number, number]> = {
  square: [0, 14],
  fish: [-15.5, 13.6],
  fishend: [-45, 13.6],
  beach: [-52, 16],
  quay: [0, 28.6],
  jetty: [-28, 28.6],
  rope: [15.5, 13.6],
  ropeend: [45, 13.6],
  pier: [55, 20],
  low: [0, -3],
  high: [0, -30],
  green: [0, -53.6],
  greeneast: [22, -52.5],
};
const JOINS: [string, string][] = [
  ["square", "fish"],
  ["fish", "fishend"],
  ["fishend", "beach"],
  ["square", "quay"],
  ["quay", "jetty"],
  ["square", "rope"],
  ["rope", "ropeend"],
  ["ropeend", "pier"],
  ["square", "low"],
  ["low", "high"],
  ["high", "green"],
  ["green", "greeneast"],
];

export function streets(from: string, to: string): string[] {
  const was = new Map<string, string>([[from, from]]);
  const queue = [from];
  while (queue.length) {
    const at = queue.shift() as string;
    if (at === to) break;
    for (const [a, b] of JOINS) {
      const next = a === at ? b : b === at ? a : null;
      if (next && !was.has(next)) {
        was.set(next, at);
        queue.push(next);
      }
    }
  }
  const out = [to];
  while (out[0] !== from) out.unshift(was.get(out[0]) as string);
  return out;
}

export interface Door {
  id: string;
  /** What the label on the parcel says. */
  say: string;
  near: string;
  size: Size;
  x: number;
  y: number;
  z: number;
  r: number;
  tall: number;
  way: Way[];
  /** Down again, to the corner. */
  back?: Way[];
}

const S = streetY;
export const DOORS: Door[] = [
  {
    id: "stall",
    say: "The fruit stall, on the counter",
    near: "square",
    size: NORMAL,
    x: 9,
    y: ROAD + 0.86,
    z: 5.5,
    r: 0.9,
    tall: 0.6,
    way: [w(9, 7.6, { near: 0.4 }), w(9, 5.8, { jump: true, near: 0.6, y: ROAD + 0.86 })],
  },
  {
    id: "under",
    say: "Under the fish stall, for the mice",
    near: "square",
    size: TINY,
    x: -9,
    y: ROAD,
    z: 4.5,
    r: 0.4,
    tall: 0.3,
    way: [w(-9, 6.8, { near: 0.4 }), w(-9, 4.6, { size: TINY, at: 0.4, near: 0.3 })],
  },
  {
    id: "pump",
    say: "The top of the pump",
    near: "square",
    size: NORMAL,
    x: -9,
    y: ROAD + 1.7,
    z: 21,
    r: 0.6,
    tall: 0.6,
    way: [w(-9, 19.8, { near: 0.4 }), w(-9, 21, { jump: true, near: 0.5, y: ROAD + 1.7 })],
  },
  {
    id: "flap",
    say: "Through the bakery's cat flap",
    near: "square",
    size: TINY,
    x: -6.5,
    y: ROAD,
    z: -1.2,
    r: 0.3,
    tall: 0.3,
    way: [w(-6.5, 4, { near: 0.12 }), w(-6.5, -1.1, { size: TINY, at: 0.55, near: 0.2 })],
    back: [w(-6.5, -0.2, { near: 0.1 }), w(-6.5, 2, { size: NORMAL, near: 0.6 })],
  },
  {
    id: "bell",
    say: "Hung from the harbour bell, for someone tall",
    near: "quay",
    size: HUGE,
    x: 0,
    y: ROAD,
    z: 24.5,
    r: 1.2,
    tall: 2,
    way: [w(0, 24.5, { size: HUGE, near: 0.8 })],
  },
  {
    id: "gutter",
    say: "The matchbox in the gutter",
    near: "fish",
    size: TINY,
    x: -18.15,
    y: 1.045,
    z: 10.1,
    r: 0.12,
    tall: 0.12,
    way: [
      w(-18, 11.4, { near: 0.3 }),
      w(-18, 10.42, { size: TINY, near: 0.1 }),
      w(-18.1, 10.16, { near: 0.1 }),
    ],
    back: [w(-18.1, 10.3, { size: NORMAL, near: 0.6 })],
  },
  {
    id: "drain",
    say: "On the drain's iron bars",
    near: "fishend",
    size: TINY,
    x: -40.3,
    y: 1.06,
    z: 10.18,
    r: 0.2,
    tall: 0.15,
    way: [
      w(-40.3, 11.4, { near: 0.3 }),
      w(-40.3, 10.42, { size: TINY, near: 0.1 }),
      w(-40.3, 10.2, { near: 0.12 }),
    ],
    back: [w(-40.3, 10.3, { size: NORMAL, near: 0.6 })],
  },
  {
    id: "kerb",
    say: "Number three, Fish Street, on the step",
    near: "fish",
    size: NORMAL,
    x: -32.5,
    y: PAVE,
    z: 9.4,
    r: 0.6,
    tall: 0.5,
    way: [w(-32.5, 12, { near: 0.5 }), w(-32.5, 9.5, { near: 0.4 })],
  },
  {
    id: "boat",
    say: "On the keel of the upturned boat",
    near: "beach",
    size: NORMAL,
    x: -54,
    y: 1.45,
    z: 12,
    r: 0.8,
    tall: 0.6,
    way: [w(-53.4, 14.2, { near: 0.4 }), w(-54, 12.2, { jump: true, near: 0.6, y: 1.45 })],
  },
  {
    id: "cove",
    say: "The crab's cave, right at the back",
    near: "beach",
    size: TINY,
    x: COVE.x + 0.2,
    y: 0.42,
    z: COVE.z - 1,
    r: 0.35,
    tall: 0.3,
    way: [
      w(-59, 12.2),
      w(COVE.x, 9.4, { near: 0.12 }),
      w(COVE.x, 5.9, { size: TINY, at: 0.3, near: 0.15 }),
      w(COVE.x + 0.1, 4.9),
      w(COVE.x + 0.2, 4.1),
    ],
    back: [
      w(COVE.x + 0.1, 4.9),
      w(COVE.x, 5.9),
      w(COVE.x, 8.6, { near: 0.3 }),
      w(-59, 12.2, { size: NORMAL }),
    ],
  },
  {
    id: "jetty",
    say: "The last plank of the jetty",
    near: "jetty",
    size: NORMAL,
    x: -28,
    y: 1,
    z: 47,
    r: 0.8,
    tall: 0.5,
    way: [w(-28, 46.8)],
  },
  {
    id: "buoy",
    say: "Handed down to the middle of the harbour",
    near: "jetty",
    size: HUGE,
    x: -12,
    y: -3.2,
    z: 48,
    r: 2,
    tall: 2,
    way: [w(-20, 34, { size: HUGE, near: 2 }), w(-12, 47, { near: 1.4 })],
    back: [w(-16, 33, { near: 2 }), w(-14, 26, { jump: true, near: 2, y: ROAD, tall: 1.4 })],
  },
  {
    id: "inn",
    say: "The inn's roof, for the chimney sweep",
    near: "rope",
    size: NORMAL,
    x: 18,
    y: 10.9,
    z: 4.4,
    r: 2.6,
    tall: 1.8,
    way: [
      w(18, 14, { size: HUGE, near: 0.8 }),
      w(18, 11.4, { near: 0.8 }),
      w(18, 5, { jump: true, size: NORMAL, at: 0.45, near: 1.6, y: 10.4, tall: 2.2 }),
    ],
    back: [w(18, 12, { near: 1 })],
  },
  {
    id: "flowers",
    say: "In the flower tub on Rope Walk",
    near: "ropeend",
    size: TINY,
    x: 36.5,
    y: PAVE + 0.42,
    z: 9.35,
    r: 0.3,
    tall: 0.15,
    way: [
      w(36.5, 10.6, { near: 0.25 }),
      w(36.5, 9.85, { size: TINY, near: 0.1 }),
      w(36.5, 9.45, { y: PAVE + 0.42, near: 0.16 }),
    ],
    back: [w(36.5, 10.6, { size: NORMAL, near: 0.5 })],
  },
  {
    id: "carousel",
    say: "The carousel, while it's turning",
    near: "pier",
    size: NORMAL,
    x: 74,
    y: 1.9,
    z: 21,
    r: 1.5,
    tall: 0.5,
    way: [w(68, 19.5), w(73.6, 21, { near: 0.8 })],
    back: [w(67, 19)],
  },
  {
    id: "knot",
    say: "Down a knot-hole in the pier",
    near: "pier",
    size: TINY,
    x: 56,
    y: 1.1,
    z: 24,
    r: 0.3,
    tall: 0.15,
    way: [
      w(57.4, 24, { near: 0.3 }),
      w(56.9, 24, { size: TINY, near: 0.2 }),
      w(56, 24, { near: 0.05 }),
      w(55.96, 24, { y: 1.1, near: 0.2 }),
    ],
    back: [
      w(54, 12, { size: NORMAL, near: 0.8 }),
      w(51.6, 11.9, { jump: true, y: 0.25, near: 0.6 }),
      w(49.2, 11.9, { jump: true, y: ROAD, near: 0.7 }),
    ],
  },
  {
    id: "post",
    say: "The post box on High Street",
    near: "low",
    size: NORMAL,
    x: 3.6,
    y: S(-17.4) + 0.1,
    z: -17.4,
    r: 0.7,
    tall: 0.5,
    way: [w(1.5, -16.5), w(3.4, -17.4, { near: 0.4 })],
  },
  {
    id: "tub",
    say: "The tub outside the tea rooms, for the bees",
    near: "high",
    size: TINY,
    x: -3.95,
    y: S(-24.5) + 0.52,
    z: -24.5,
    r: 0.3,
    tall: 0.16,
    way: [
      w(-2.9, -24.5, { near: 0.25 }),
      w(-3.45, -24.5, { size: TINY, near: 0.1 }),
      w(-3.85, -24.5, { y: S(-24.5) + 0.52, near: 0.16 }),
    ],
    back: [w(-2.6, -24.5, { size: NORMAL, near: 0.5 })],
  },
  {
    id: "arch",
    say: "The church tower's ledge, passed up by hand",
    near: "green",
    size: HUGE,
    x: 0,
    y: GREEN,
    z: -65,
    r: 1.4,
    tall: 2,
    way: [
      w(0, -53, { size: HUGE }),
      w(0, -58.6, { jump: true, near: 2.2 }),
      w(0, -64, { near: 1.4 }),
    ],
    back: [w(0, -61, { near: 1.4 }), w(0, -53, { jump: true, near: 1.4 })],
  },
  {
    id: "stone",
    say: "The oldest headstone, on top",
    near: "green",
    size: TINY,
    x: -13,
    y: GREEN + 0.85,
    z: -68,
    r: 0.35,
    tall: 0.12,
    way: [
      w(0, -58.6),
      w(-10, -61),
      w(-12.9, -67, { near: 0.3 }),
      w(-13, -67.7, { size: TINY, near: 0.12 }),
      w(-13, -67.98, { y: GREEN + 0.85, near: 0.12 }),
    ],
    back: [w(-12.6, -67, { size: NORMAL, near: 0.6 }), w(-8, -60), w(0, -58.6)],
  },
  {
    id: "signal",
    say: "Signal House, up on the porch roof",
    near: "greeneast",
    size: NORMAL,
    x: 30,
    y: 9.6,
    z: -54.4,
    r: 1.4,
    tall: 0.6,
    way: [
      w(31.8, -51.4, { near: 0.3 }),
      w(31.8, -53, { near: 0.14, skip: (g) => g.hero.y > 6.7 }),
      w(31, -54.3, { y: 9.6, near: 0.5 }),
    ],
    back: [w(29, -51.4, { near: 1 })],
  },
];
void ATTIC;

const LIGHTS: Light[] = ["morning", "noon", "windy", "dusk", "dawn"];
export const PARCELS = 8;

/** Kathmandu's date, as everywhere on the site. */
export function dayKey(now: Date): string {
  return new Date(now.getTime() + (5 * 60 + 45) * 60000).toISOString().slice(0, 10);
}
/** Round 1 was on 24 December 2026. */
export function dayNumber(key: string): number {
  return (
    Math.round((Date.parse(`${key}T00:00:00Z`) - Date.parse("2026-12-24T00:00:00Z")) / 86400000) + 1
  );
}

/** Every size at least twice, no door twice, and never two next door to each other in a row. */
export function pickDoors(seed: number): Door[] {
  const r = new Random(seed);
  for (let tries = 0; ; tries++) {
    const list = r.shuffle(DOORS).slice(0, PARCELS);
    const count = [0, 0, 0];
    for (const d of list) count[d.size]++;
    const close = list.some((d, i) => i > 0 && list[i - 1].near === d.near);
    if ((count.every((n) => n >= 2) && !close) || tries > 400) return list;
  }
}

export function dailyRound(key: string): Chapter {
  const seed = hash(`big-little:${key}`);
  const doors = pickDoors(seed);
  const r = new Random(seed ^ 0x5bd1e995);
  const light = r.pick(LIGHTS);
  let from = "square";
  let last: Door | null = null;
  let par = 14;
  const beats: Beat[] = doors.map((d, i) => {
    const path = streets(from, d.near);
    const way: Way[] = [];
    if (last?.back) way.push(...last.back);
    for (const c of path) way.push(w(CORNERS[c][0], CORNERS[c][1], { near: 1.1 }));
    // Long legs are quicker with nothing small to catch at either end.
    if (way.length)
      for (const q of way) if (q.size === undefined && !last?.back?.includes(q)) q.size = NORMAL;
    way.push(...d.way);
    let far = 0;
    for (let k = 1; k < path.length; k++)
      far += Math.hypot(
        CORNERS[path[k]][0] - CORNERS[path[k - 1]][0],
        CORNERS[path[k]][1] - CORNERS[path[k - 1]][1],
      );
    par += far / 8 + (d.size === TINY ? 9 : d.size === HUGE ? 6 : 6);
    const c = CORNERS[from];
    const was = last;
    from = d.near;
    last = d;
    return {
      id: `p${i}`,
      say: d.say,
      goal: { x: d.x, y: d.y, z: d.z, r: d.r, tall: d.tall },
      need: d.size,
      save: was && i > 0 ? { x: c[0], y: 9, z: c[1], size: NORMAL } : undefined,
      route: way,
      begin(g) {
        // The last safe place is always a street corner, on the ground there.
        g.save = { x: c[0], y: g.world.ground(c[0], c[1]) + 0.65, z: c[1], size: NORMAL };
        g.add("parcel", "parcel", d.x, d.y, d.z, {
          s: d.size === TINY ? 0.06 : d.size === NORMAL ? 0.5 : 2.2,
        });
      },
      end(g) {
        g.drop("parcel");
        g.say("parcel", { x: d.x, y: d.y, z: d.z });
      },
    } satisfies Beat;
  });
  return {
    id: "daily",
    number: 0,
    title: `Parcel round ${dayNumber(key)}`,
    about: "Eight parcels, eight doors, three sizes.",
    light,
    start: { x: 0, y: ROAD, z: 14, size: NORMAL, face: Math.PI },
    allowed: [true, true, true],
    gold: Math.round(par * 1.35),
    silver: Math.round(par * 2.1),
    areas: [],
    beats,
  };
}

/** Just the town, to wander about in and look for buttons. */
export const WANDER: Chapter = {
  id: "wander",
  number: 0,
  title: "A walk round Tidewick",
  about: "No hurry, and nobody to chase. The Constable is missing some buttons.",
  light: "noon",
  start: { x: 0, y: ROAD, z: 17, size: NORMAL, face: Math.PI },
  allowed: [true, true, true],
  gold: 0,
  silver: 0,
  areas: [],
  setup(g) {
    g.add("bell", "bell", 0, 3.72, 27.5);
    g.open("bakerydoor");
  },
  beats: [{ id: "walk", say: "", tick: () => false }],
};
void F;
