/** The nine flights, in the order they are told. */
import type { Kind, Warm } from "./cloud";
import type { Dust } from "./foes";
import type { Spot } from "./maths";
import { PLACES, type Place } from "./places";
import type { LakeName } from "./valley";

interface After {
  /** What the player is asked to do, in a few words. */
  ask: string;
  /** Places that come back to life when it is done. */
  wakes?: Place[];
  /** How far down the river now runs. */
  river?: number;
  fills?: LakeName[];
  /** Clouds that join when it is done. */
  joins?: { kind: Kind; x: number; z: number; water: number; up?: number }[];
}

export type Goal = After &
  (
    | { kind: "rain"; at: Spot; r: number; need: number; snow?: boolean }
    | { kind: "gather"; at: Spot; r: number; count: number }
    | { kind: "fires" }
    | { kind: "strike" }
    | { kind: "hunger" }
  );

export type Hour =
  "dawn" | "morning" | "noon" | "smoke" | "dust" | "gold" | "night" | "snow" | "storm";

export interface FlightPlan {
  id: string;
  name: string;
  /** One line as the flight begins. */
  line: string;
  /** One line once it is done. */
  end: string;
  hour: Hour;
  seed: number;
  start: Spot & { yaw: number; up?: number };
  clouds: { kind: Kind; x: number; z: number; water: number; leads?: boolean; up?: number }[];
  goals: Goal[];
  /** Where more clouds drift in from if you run out. */
  strays: Spot;
  /** Lakes with nothing in them yet. */
  dry: LakeName[];
  wind?: Spot;
  /** The wind drops south of here. */
  still?: number;
  warm?: Warm[];
  sun?: number;
  frost?: number;
  fires?: (Spot & { heat: number })[];
  ships?: (Spot & { nerve: number })[];
  rods?: (Spot & { up?: number })[];
  hunger?: Spot;
  dust?: Dust;
  /** Seconds for the "swift" mark. */
  par: number;
}

const S = Math.PI;
const E = Math.PI / 2;

/** Clumps of pine on the shelf; the first few are already alight. */
const PINES: (Spot & { heat: number })[] = [
  [1330, 1500, 0.9],
  [1380, 1560, 1],
  [1420, 1490, 0.7],
  [1310, 1575, 0],
  [1475, 1545, 0],
  [1440, 1620, 0],
  [1365, 1635, 0],
  [1290, 1650, 0],
  [1500, 1470, 0],
  [1395, 1425, 0],
  [1320, 1430, 0],
  [1505, 1610, 0],
  [1380, 1705, 0],
  [1255, 1520, 0],
].map(([x, z, heat]) => ({ x, z, heat }));

export const FLIGHTS: readonly FlightPlan[] = [
  {
    id: "first-light",
    name: "First light",
    line: "Three small clouds, and a tarn that has been dry for years.",
    end: "The tarn is filling.",
    hour: "dawn",
    seed: 1,
    start: { x: 1000, z: 120, yaw: S, up: 48 },
    clouds: [
      { kind: "lamb", x: 1000, z: 265, water: 1.5, leads: true },
      { kind: "lamb", x: 972, z: 285, water: 1.4 },
      { kind: "lamb", x: 1030, z: 290, water: 1.4 },
    ],
    goals: [
      {
        kind: "rain",
        ask: "Drive the clouds to the tarn, then fly through them",
        at: { x: 1010, z: 430 },
        r: 95,
        need: 1.8,
        wakes: [{ ...PLACES.tarn, r: 210 }],
        fills: ["tarn"],
        joins: [
          { kind: "fleece", x: 905, z: 380, water: 3.2 },
          { kind: "fleece", x: 1120, z: 400, water: 3 },
        ],
      },
      {
        kind: "rain",
        ask: "Two more have come to drink. Take them down to the meadow",
        at: { x: 1000, z: 600 },
        r: 85,
        need: 3.4,
        wakes: [PLACES.tarn],
        river: 735,
      },
    ],
    strays: { x: 1000, z: 300 },
    dry: ["tarn", "pan"],
    par: 95,
  },
  {
    id: "old-grey",
    name: "The old grey",
    line: "He is slow, he is stubborn, and he carries more water than all the rest.",
    end: "Farrow Steps can plant again.",
    hour: "morning",
    seed: 2,
    start: { x: 985, z: 470, yaw: S, up: 45 },
    clouds: [
      { kind: "grey", x: 1000, z: 590, water: 10, leads: true },
      { kind: "fleece", x: 960, z: 575, water: 3 },
      { kind: "lamb", x: 1045, z: 600, water: 1.3 },
      { kind: "lamb", x: 1030, z: 565, water: 1.3 },
    ],
    goals: [
      {
        kind: "gather",
        ask: "Get them over the lip. Fly underneath to lift them",
        at: { x: 1070, z: 850 },
        r: 120,
        count: 3,
      },
      {
        kind: "rain",
        ask: "Rain on the west terraces",
        at: { x: 820, z: 1010 },
        r: 125,
        need: 5,
        wakes: [{ ...PLACES.steps, x: 830, z: 1010, r: 260 }],
      },
      {
        kind: "rain",
        ask: "And the last of it for the village",
        at: { x: 1185, z: 1070 },
        r: 110,
        need: 3.2,
        wakes: [PLACES.steps],
        river: 1500,
      },
    ],
    strays: { x: 960, z: 850 },
    dry: ["pan"],
    par: 150,
  },
  {
    id: "fire",
    name: "Fire in the pines",
    line: "The pine shelf is alight, and the wind is up.",
    end: "The fire is out. The roots are alive.",
    hour: "smoke",
    seed: 3,
    start: { x: 880, z: 1330, yaw: S * 0.82, up: 45 },
    clouds: [
      { kind: "fleece", x: 960, z: 1450, water: 3.6, leads: true },
      { kind: "fleece", x: 1000, z: 1490, water: 3.4 },
      { kind: "fleece", x: 925, z: 1500, water: 3.4 },
      { kind: "lamb", x: 1040, z: 1450, water: 1.5 },
      { kind: "lamb", x: 990, z: 1420, water: 1.5 },
    ],
    goals: [
      {
        kind: "fires",
        ask: "Rain on the fires. Clouds drink at the lake",
        wakes: [PLACES.pines, PLACES.mirror],
        river: 1930,
      },
    ],
    strays: { x: 900, z: 1630 },
    dry: ["pan"],
    wind: { x: 1.5, z: 0.6 },
    fires: PINES,
    par: 175,
  },
  {
    id: "narrows",
    name: "The Narrows",
    line: "A wall of dust is coming down behind you. There is one way out.",
    end: "Gorge Farm has its first rain in nine years.",
    hour: "dust",
    seed: 4,
    start: { x: 955, z: 1790, yaw: S, up: 40 },
    clouds: [
      { kind: "fleece", x: 970, z: 1895, water: 3.6, leads: true },
      { kind: "fleece", x: 945, z: 1910, water: 3.6 },
      { kind: "fleece", x: 995, z: 1915, water: 3.4 },
      { kind: "lamb", x: 965, z: 1930, water: 1.5 },
      { kind: "lamb", x: 990, z: 1880, water: 1.5 },
    ],
    goals: [
      {
        kind: "gather",
        ask: "Drive them down the gorge before the dust",
        at: { x: 1050, z: 2440 },
        r: 115,
        count: 3,
        wakes: [PLACES.gorge],
      },
      {
        kind: "rain",
        ask: "Rain on Gorge Farm",
        at: { x: 1130, z: 2500 },
        r: 95,
        need: 4.5,
        wakes: [PLACES.farm],
        river: 2560,
      },
    ],
    strays: { x: 1040, z: 2560 },
    dry: ["pan"],
    dust: { z: 1700, speed: 12.5, from: 1700, until: 2420, wait: 9 },
    par: 95,
  },
  {
    id: "rustlers",
    name: "Rustlers",
    line: "Two patched airships over Orchard Town. They haven't come for the apples.",
    end: "They'll be patching those ropes for a while.",
    hour: "gold",
    seed: 5,
    start: { x: 1030, z: 2460, yaw: S, up: 45 },
    clouds: [
      { kind: "grey", x: 1010, z: 2590, water: 8, leads: true },
      { kind: "fleece", x: 975, z: 2570, water: 3.6 },
      { kind: "fleece", x: 1050, z: 2580, water: 3.6 },
      { kind: "fleece", x: 1010, z: 2625, water: 3.4 },
      { kind: "lamb", x: 1040, z: 2620, water: 1.5 },
    ],
    goals: [
      {
        kind: "rain",
        ask: "Rain on the orchards. If they net a cloud, fly through the rope",
        at: { x: 1120, z: 2720 },
        r: 115,
        need: 5,
        wakes: [{ ...PLACES.orchard, x: 1120, z: 2720, r: 240 }],
      },
      {
        kind: "rain",
        ask: "Now the west terraces",
        at: { x: 760, z: 2770 },
        r: 120,
        need: 5,
        wakes: [PLACES.orchard],
        river: 3200,
      },
    ],
    strays: { x: 1010, z: 2900 },
    dry: ["pan"],
    ships: [
      { x: 640, z: 2560, nerve: 2 },
      { x: 1390, z: 2960, nerve: 2 },
    ],
    par: 175,
  },
  {
    id: "mills",
    name: "Night of the mills",
    line: "Tallowmill has been dark since the wind died. Thunder has a temper you can use.",
    end: "Every lamp in Tallowmill is lit.",
    hour: "night",
    seed: 6,
    start: { x: 560, z: 2880, yaw: S * 1.2, up: 55 },
    clouds: [
      { kind: "thunder", x: 500, z: 2960, water: 7, leads: true },
      { kind: "thunder", x: 395, z: 2915, water: 6 },
    ],
    goals: [
      {
        kind: "strike",
        ask: "Push a thundercloud over a mast and clap until it strikes",
        wakes: [{ ...PLACES.mills, r: 160 }],
      },
      {
        kind: "rain",
        ask: "Fly through them. Let it all go over the town",
        at: { x: 430, z: 3030 },
        r: 130,
        need: 4,
        wakes: [PLACES.mills],
      },
    ],
    strays: { x: 470, z: 2900 },
    dry: ["pan"],
    rods: [
      { x: 430, z: 3030, up: 34 },
      { x: 338, z: 2985 },
      { x: 515, z: 2990 },
      { x: 425, z: 3120 },
    ],
    par: 160,
  },
  {
    id: "pass",
    name: "The White Pass",
    line: "The bridge is down and the herds can't cross. High enough, rain falls as snow.",
    end: "The ravine is bridged with snow, and the herds are coming home.",
    hour: "snow",
    seed: 7,
    start: { x: 1190, z: 2735, yaw: E, up: 45 },
    clouds: [
      { kind: "fleece", x: 1300, z: 2690, water: 3.8, leads: true },
      { kind: "fleece", x: 1290, z: 2730, water: 3.8 },
      { kind: "fleece", x: 1320, z: 2760, water: 3.6 },
      { kind: "lamb", x: 1330, z: 2710, water: 1.6 },
    ],
    goals: [
      {
        kind: "rain",
        ask: "Ride the warm air up with them, then snow on the ravine",
        at: { x: 1600, z: 2705 },
        r: 100,
        need: 5.2,
        snow: true,
        wakes: [PLACES.pass],
      },
    ],
    strays: { x: 1330, z: 2730 },
    dry: ["pan"],
    warm: [{ x: 1435, z: 2715, r: 62, up: 13, top: 800 }],
    frost: 690,
    par: 135,
  },
  {
    id: "hunger",
    name: "The hungry wind",
    line: "This is what has been eating the clouds. It can't stand being rained on.",
    end: "It was only ever a thirsty wind.",
    hour: "storm",
    seed: 8,
    start: { x: 1010, z: 3080, yaw: S, up: 50 },
    clouds: [
      { kind: "grey", x: 1010, z: 3200, water: 9, leads: true },
      { kind: "fleece", x: 970, z: 3190, water: 3.8 },
      { kind: "fleece", x: 1050, z: 3190, water: 3.8 },
      { kind: "fleece", x: 1010, z: 3240, water: 3.6 },
      { kind: "lamb", x: 985, z: 3230, water: 1.6 },
    ],
    goals: [
      {
        kind: "hunger",
        ask: "Fly through a cloud when the wind is under it",
        wakes: [{ ...PLACES.pan, r: 260 }],
      },
    ],
    strays: { x: 1040, z: 3150 },
    dry: ["pan"],
    hunger: { x: 985, z: 3620 },
    par: 170,
  },
  {
    id: "river-home",
    name: "The river home",
    line: "Now take them all the way. The river will follow you down.",
    end: "",
    hour: "dawn",
    seed: 9,
    start: { x: 1010, z: 330, yaw: S, up: 45 },
    clouds: [
      { kind: "grey", x: 1010, z: 470, water: 9, leads: true },
      { kind: "fleece", x: 980, z: 455, water: 3.6 },
      { kind: "fleece", x: 1045, z: 460, water: 3.6 },
      { kind: "lamb", x: 1010, z: 440, water: 1.5 },
    ],
    goals: [
      {
        kind: "gather",
        ask: "Down past Farrow Steps",
        at: { x: 1050, z: 1010 },
        r: 150,
        count: 3,
        joins: [
          { kind: "fleece", x: 960, z: 1090, water: 3.8 },
          { kind: "fleece", x: 1090, z: 1120, water: 3.8 },
        ],
      },
      {
        kind: "gather",
        ask: "Over Mirror Lake",
        at: { x: 910, z: 1650 },
        r: 160,
        count: 4,
        joins: [{ kind: "thunder", x: 990, z: 1720, water: 6 }],
      },
      {
        kind: "gather",
        ask: "Through the Narrows",
        at: { x: 1050, z: 2470 },
        r: 140,
        count: 4,
        joins: [
          { kind: "fleece", x: 1000, z: 2560, water: 3.8 },
          { kind: "lamb", x: 1080, z: 2580, water: 1.6 },
        ],
      },
      {
        kind: "gather",
        ask: "Past the orchards. Someone wants one last cloud",
        at: { x: 1040, z: 2980 },
        r: 150,
        count: 4,
        joins: [{ kind: "grey", x: 1040, z: 3090, water: 9 }],
      },
      {
        kind: "rain",
        ask: "Fill the Salt Pan. All of it. Fly through them",
        at: { x: 985, z: 3470 },
        r: 220,
        need: 11,
        wakes: [PLACES.pan, PLACES.delta],
        river: 4096,
        fills: ["pan"],
      },
    ],
    strays: { x: 1020, z: 3000 },
    dry: ["pan"],
    wind: { x: 0, z: 13 },
    still: 3230,
    ships: [{ x: 1500, z: 2960, nerve: 1 }],
    par: 330,
  },
];

/** What the valley looks like before flight `n`: places awake, and how far the river runs. */
export function before(n: number): { wakes: Place[]; river: number } {
  const wakes: Place[] = [];
  let river = 0;
  for (const f of FLIGHTS.slice(0, n))
    for (const g of f.goals) {
      if (g.wakes) wakes.push(...g.wakes);
      river = Math.max(river, g.river ?? 0);
    }
  return { wakes, river };
}
