/**
 * The day's battle: the same for everyone, by the date in Kathmandu. Battles
 * come from a shelf of numbered ones that the tests have shown can be won.
 */
import type { BattleDef, Forces, Start, Wave_ } from "./battle";
import type { FoeKind, FriendKind } from "./kinds";
import { PLACES, type PlaceId } from "./places";
import { pick, type Rng, rng } from "./random";

/** Day 1. */
export const FIRST_DAY = "2026-12-23";
/** How many battles are on the shelf. */
export const SHELF = 36;

export function nepalDate(now = Date.now()): string {
  return new Date(now + (5 * 60 + 45) * 60_000).toISOString().slice(0, 10);
}

export function dayNumber(date: string): number {
  return Math.round((Date.parse(date) - Date.parse(FIRST_DAY)) / 86_400_000) + 1;
}

/** Which battle a day gets: the whole shelf once, in a new order each time round. */
export function slotFor(day: number): number {
  const n = Math.max(0, day - 1);
  const round = Math.floor(n / SHELF);
  const r = rng(9001 + round * 77);
  const order = Array.from({ length: SHELF }, (_, i) => i);
  for (let i = SHELF - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order[n % SHELF];
}

export interface Daily {
  def: BattleDef;
  fleet: FriendKind[];
}

const SEAS: readonly PlaceId[] = ["bath", "sink", "pool", "barrel", "fountain", "sea"];
const FLEETS: readonly FriendKind[][] = [
  ["tug", "destroyer", "fireboat"],
  ["destroyer", "popper", "tug"],
  ["sub", "tug", "fireboat"],
  ["popper", "fireboat", "destroyer"],
  ["tug", "tug", "destroyer"],
  ["sub", "destroyer", "popper"],
];
const COST: Record<FoeKind, number> = {
  raft: 1,
  layer: 1.7,
  plunger: 2,
  paddler: 2.2,
  galleon: 2.6,
};
const NAMES = [
  "Squall",
  "Rinse",
  "Backwash",
  "Undertow",
  "Dregs",
  "Cold tap",
  "High water",
  "Soap storm",
  "Cross sea",
  "Spin cycle",
  "Overflow",
  "Long soak",
] as const;

export function shelfBattle(slot: number): Daily {
  const r = rng(slot * 1013 + 40);
  const place = SEAS[slot % SEAS.length];
  const p = PLACES[place];
  const fleet = [...FLEETS[(slot + Math.floor(slot / 6)) % FLEETS.length]];
  const near = place === "sea" ? 4 : p.hz - 4.6;
  const wide = Math.min(p.hx - 3.4, 4.4);
  const far = -p.hz + (place === "bath" ? 7 : place === "sea" ? 11 : 4.4);
  const waves: Wave_[] = [];
  let budget = 6.4 + (slot % 5) * 0.65;
  let at = 0;
  while (budget >= 1) {
    const ships: Start[] = [];
    let part = Math.min(budget, 2.2 + r() * 1.6);
    while (part >= 1 && ships.length < 3) {
      const can = (Object.keys(COST) as FoeKind[]).filter((k) => COST[k] <= part + 0.3);
      const kind = pick(r, can);
      part -= COST[kind];
      budget -= COST[kind];
      ships.push({ kind, ...berth(ships.length, wide, far, p.post ?? 0, r), face: 0.5 });
    }
    waves.push({ at, ships });
    at += 21 + Math.floor(r() * 9);
  }
  const forces: Forces = {};
  const things: Start[] = [];
  const twist = r();
  if (place === "bath") {
    if (twist < 0.5)
      forces.gale = { x: -p.hx, z: 0, dx: 1, dz: r() - 0.5, on: 5, off: 11, from: 9 };
    else forces.tap = { x: r() < 0.5 ? -2 : 2, z: -12.5, on: 7, off: 9, from: 8 };
    if (r() < 0.5) things.push({ kind: "duck", x: 0, z: 1, face: r(), side: "none" });
  } else if (place === "sink") {
    forces.tap = { x: 0, z: -8.2, on: 6, off: 11, from: 8, hot: twist < 0.4 };
    for (let i = 0; i < 2 + (slot % 3); i++)
      things.push({ kind: "ice", x: -4.5 + i * 3, z: 1 + r() * 2, side: "none" });
  } else if (place === "pool") {
    if (twist < 0.55) forces.dog = { x: 9.6, z: -1.5 + r() * 3, every: 6, from: 8 };
    else forces.gale = { x: 8, z: 0, dx: -1, dz: 0.2, on: 5, off: 9, from: 9 };
  } else if (place === "barrel") {
    forces.rain = 18;
    if (twist < 0.6)
      things.push(
        { kind: "bomb", x: -2.4, z: -0.8, side: "none" },
        { kind: "bomb", x: 2.4, z: -0.8, side: "none" },
      );
  } else if (place === "fountain") {
    forces.swirl = twist < 0.5 ? 1.4 : -1.4;
    forces.jets = [
      { x: -5.6, z: -1, on: 4, off: 5 },
      { x: 5.6, z: 1, on: 3, off: 6 },
    ];
  } else forces.sea = { high: 0.7 + r() * 0.25, every: 6, set: 3 };
  return {
    fleet,
    def: {
      id: `day-${slot}`,
      place,
      name: NAMES[(slot * 5) % NAMES.length],
      brief: "Sink them all. The faster and drier, the better.",
      goal: { type: "sink" },
      berths: [
        { x: -wide, z: near },
        { x: 0, z: near + 0.9 },
        { x: wide, z: near },
      ],
      things,
      waves,
      forces,
      par: 80 + waves.length * 8,
      trick: "double",
      seed: slot * 31 + 7,
      // Waves come straight back in the small round barrel, and dishes crowd the sink.
      luck: place === "barrel" ? 2.6 : place === "sink" ? 2.2 : 1.7,
      foes: 1.2,
    },
  };
}

function berth(i: number, wide: number, far: number, post: number, r: Rng) {
  const x = [-wide * 0.8, wide * 0.8, 0][i] + (r() - 0.5) * 1.2;
  // Clear of whatever stands in the middle.
  return { x: post && Math.abs(x) < 2 ? (x < 0 ? -4 : 4) : x, z: far + r() * 1.6 };
}

/** What a win is worth: quick, dry, and with everyone home. */
export function score(o: {
  won: boolean;
  time: number;
  ships: number;
  lost: number;
  wet: number;
  trick: boolean;
}): number {
  if (!o.won) return 0;
  const speed = Math.max(0, Math.round(500 - o.time * 3));
  const home = Math.round((o.ships - o.lost) * 150 * (1 - o.wet * 0.5));
  return 200 + speed + home + (o.trick ? 100 : 0);
}
