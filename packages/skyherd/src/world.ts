/** The valley as the player left it: what is green, how far the river runs, which lakes are dry. */
import { before, FLIGHTS, type FlightPlan } from "./flights";
import { GCELL, GCOLS, GROWS } from "./game";
import { dice, smooth } from "./maths";
import type { Place } from "./places";
import { type Save, unpackGreen } from "./save";
import type { LakeName } from "./valley";

/** The green grid with these places alive. */
export function greenOf(
  places: readonly Place[],
  onto: Float32Array = new Float32Array(GCOLS * GROWS),
) {
  for (const p of places)
    for (let j = 0; j < GROWS; j++)
      for (let i = 0; i < GCOLS; i++) {
        const d = Math.hypot((i + 0.5) * GCELL - p.x, (j + 0.5) * GCELL - p.z);
        if (d > p.r) continue;
        const k = j * GCOLS + i;
        onto[k] = Math.max(onto[k], smooth(p.r, p.r * 0.72, d));
      }
  return onto;
}

export interface World {
  green: Float32Array;
  river: number;
  dry: LakeName[];
}

/**
 * The world a flight begins in. Flown again, a flight finds its own places dry,
 * so they can be woken again; everything after it waits too.
 */
export function worldFor(plan: FlightPlan, save: Save): World {
  const n = FLIGHTS.findIndex((f) => f.id === plan.id);
  const at = n < 0 ? save.done : Math.min(n, save.done);
  const { wakes, river } = before(at);
  const own = at === save.done && save.green ? unpackGreen(save.green) : undefined;
  const dry: LakeName[] = n < 0 ? (save.done >= FLIGHTS.length ? [] : ["pan"]) : plan.dry;
  return {
    green: greenOf(wakes, own),
    river,
    dry: n < 0 && save.done < 1 ? ["tarn", ...dry] : dry,
  };
}

/** No task: the whole valley, a few clouds for company, and the bells to look for. */
export function openPlan(seed: number): FlightPlan {
  const roll = dice(seed);
  const hours = ["dawn", "morning", "gold", "noon", "night"] as const;
  const spots = [
    [1000, 420],
    [980, 1080],
    [930, 1560],
    [1030, 2560],
    [1000, 3050],
  ];
  return {
    id: "open",
    name: "Open sky",
    line: "Nothing to do but fly.",
    end: "",
    hour: hours[Math.floor(roll() * hours.length)],
    seed,
    start: { x: 1000, z: 130, yaw: Math.PI, up: 55 },
    clouds: spots.flatMap(([x, z], i) => [
      { kind: "fleece" as const, x, z, water: 3.6, leads: i === 0 },
      { kind: "lamb" as const, x: x + 38, z: z + 20, water: 1.5 },
    ]),
    goals: [],
    strays: { x: 1000, z: 1000 },
    dry: [],
    warm: [{ x: 1435, z: 2715, r: 62, up: 13, top: 800 }],
    par: 0,
  };
}
