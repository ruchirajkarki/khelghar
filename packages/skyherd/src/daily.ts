/**
 * The sky of the day: one flight a day, the same for everyone, made from the
 * date in Kathmandu. Everything it picks from has been flown by the simulated
 * players; the tests fly hundreds of days ahead.
 */
import type { Kind } from "./cloud";
import type { FlightPlan, Goal, Hour } from "./flights";
import { dice, flat, type Spot, seedOf } from "./maths";

const FIRST = Date.UTC(2026, 11, 23);
const DAY = 86_400_000;

/** Today in Nepal (UTC+5:45), as YYYY-MM-DD. */
export const nepalDay = (now: number) => new Date(now + 345 * 60_000).toISOString().slice(0, 10);

/** Day 1 is the day the game was made. */
export const dayNumber = (day: string) => Math.round((Date.parse(day) - FIRST) / DAY) + 1;

interface Ground {
  from: Spot;
  /** Where the bird waits, and which way she looks. */
  start: Spot & { yaw: number };
  spots: (Spot & { r: number; name: string })[];
  strays: Spot;
  ships: Spot[];
  hours: Hour[];
}

const GROUNDS: Ground[] = [
  {
    from: { x: 1040, z: 800 },
    start: { x: 1060, z: 690, yaw: Math.PI },
    spots: [
      { x: 820, z: 1010, r: 125, name: "the west terraces" },
      { x: 1185, z: 1070, r: 110, name: "Farrow Steps" },
      { x: 1010, z: 1260, r: 110, name: "the water meadow" },
    ],
    strays: { x: 1000, z: 880 },
    ships: [
      { x: 700, z: 1230 },
      { x: 1330, z: 820 },
    ],
    hours: ["morning", "gold", "dawn"],
  },
  {
    from: { x: 1020, z: 1360 },
    start: { x: 1010, z: 1240, yaw: Math.PI },
    spots: [
      { x: 1290, z: 1590, r: 110, name: "the young pines" },
      { x: 730, z: 1560, r: 100, name: "the lake shore" },
      { x: 1040, z: 1760, r: 100, name: "the reed beds" },
    ],
    strays: { x: 1000, z: 1450 },
    ships: [
      { x: 720, z: 1360 },
      { x: 1380, z: 1720 },
    ],
    hours: ["morning", "gold", "noon"],
  },
  {
    from: { x: 1030, z: 2560 },
    start: { x: 1035, z: 2450, yaw: Math.PI },
    spots: [
      { x: 1120, z: 2720, r: 115, name: "the orchards" },
      { x: 760, z: 2770, r: 115, name: "the long terraces" },
      { x: 1290, z: 2870, r: 100, name: "the east steps" },
      { x: 1010, z: 3000, r: 110, name: "the river fields" },
    ],
    strays: { x: 1010, z: 2660 },
    ships: [
      { x: 650, z: 2570 },
      { x: 1390, z: 2980 },
    ],
    hours: ["gold", "noon", "dawn", "morning"],
  },
  {
    from: { x: 1020, z: 3090 },
    start: { x: 1030, z: 2970, yaw: Math.PI },
    spots: [
      { x: 780, z: 3260, r: 110, name: "the west shore" },
      { x: 1220, z: 3280, r: 110, name: "the east shore" },
      { x: 1200, z: 3750, r: 110, name: "Edgewater" },
      { x: 860, z: 3740, r: 110, name: "the last meadow" },
    ],
    strays: { x: 1020, z: 3200 },
    ships: [
      { x: 700, z: 3420 },
      { x: 1330, z: 3560 },
    ],
    hours: ["gold", "dawn", "morning", "noon"],
  },
];

const HERDS: { kind: Kind; water: number }[][] = [
  [
    { kind: "fleece", water: 3.8 },
    { kind: "fleece", water: 3.6 },
    { kind: "fleece", water: 3.6 },
    { kind: "lamb", water: 1.5 },
    { kind: "lamb", water: 1.5 },
  ],
  [
    { kind: "grey", water: 9 },
    { kind: "lamb", water: 1.5 },
    { kind: "lamb", water: 1.5 },
    { kind: "lamb", water: 1.4 },
  ],
  [
    { kind: "grey", water: 8.5 },
    { kind: "fleece", water: 3.8 },
    { kind: "fleece", water: 3.6 },
  ],
  [
    { kind: "lamb", water: 1.6 },
    { kind: "lamb", water: 1.6 },
    { kind: "lamb", water: 1.6 },
    { kind: "lamb", water: 1.5 },
    { kind: "lamb", water: 1.5 },
    { kind: "lamb", water: 1.5 },
    { kind: "lamb", water: 1.5 },
  ],
  [
    { kind: "thunder", water: 7 },
    { kind: "fleece", water: 3.8 },
    { kind: "lamb", water: 1.5 },
    { kind: "lamb", water: 1.5 },
  ],
];

const NAMES = ["Small and quick", "Slow company", "A full flock", "Seven lambs", "One bad temper"];

export function dailyPlan(day: string): FlightPlan {
  const seed = seedOf(`skyherd ${day}`);
  const roll = dice(seed);
  const pick = <T>(list: readonly T[]): T => list[Math.floor(roll() * list.length)];
  const ground = pick(GROUNDS);
  const h = Math.floor(roll() * HERDS.length);
  const herd = [NAMES[[3, 1, 2, 3, 4][h]], HERDS[h]] as const;
  const all = herd[1].reduce((s, c) => s + c.water, 0);

  // Two places, or three on Saturdays.
  const count = new Date(`${day}T00:00:00Z`).getUTCDay() === 6 ? 3 : 2;
  const spots = [...ground.spots];
  const order: Ground["spots"] = [];
  while (order.length < count) order.push(spots.splice(Math.floor(roll() * spots.length), 1)[0]);
  const share = (all * 0.74) / count;
  const goals: Goal[] = order.map((s) => ({
    kind: "rain",
    ask: `Rain on ${s.name}`,
    at: { x: s.x, z: s.z },
    r: s.r,
    need: Math.round(share * 10) / 10,
  }));

  let far = 0;
  let from: Spot = ground.from;
  for (const s of order) {
    far += flat(from, s);
    from = s;
  }
  const ships = roll() < 0.55 ? [pick(ground.ships)] : [];
  const angle = roll() * Math.PI * 2;
  const blow = roll() * 4;
  const slow = h === 1 || h === 2 ? 11 : 15;
  return {
    id: "daily",
    name: h === 0 ? NAMES[0] : herd[0],
    line: `${order.map((s) => s.name[0].toUpperCase() + s.name.slice(1)).join(", then ")}.`,
    end: "That's today's sky.",
    hour: pick(ground.hours),
    seed,
    start: { ...ground.start, up: 45 },
    clouds: herd[1].map((c, i) => ({
      ...c,
      x: ground.from.x + Math.cos(i * 2.4) * (i ? 42 + i * 5 : 0),
      z: ground.from.z + Math.sin(i * 2.4) * (i ? 34 : 0),
      leads: i === 0,
    })),
    goals,
    strays: ground.strays,
    dry: [],
    wind: { x: Math.cos(angle) * blow, z: Math.sin(angle) * blow },
    sun: roll() < 0.3 ? 0.006 : 0,
    ships: ships.map((s) => ({ ...s, nerve: 2 })),
    par: Math.round((far / slow + count * 16 + ships.length * 18) / 5) * 5,
  };
}
