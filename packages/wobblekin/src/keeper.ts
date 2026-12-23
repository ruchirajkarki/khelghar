/**
 * A pretend player for the tests. It plays the real game state: races the
 * brood, nests a pair, and looks in the meadow when a family is stuck. It never
 * touches the clay, so anything it wins can be won by breeding alone.
 */
import { GENES, type Genome } from "./genes";
import { courseOf } from "./islands";
import { makeRng } from "./random";
import {
  bringBack,
  campOf,
  genomeOf,
  islandOf,
  type Kin,
  meadowOf,
  nest,
  recordRace,
  type State,
  standing,
} from "./state";
import { type Result, runTrial } from "./trial";

export type Picker = "sensible" | "random";

/** How unlike two creatures are, 0 to 1. */
export const apart = (a: Genome, b: Genome) =>
  a.reduce((sum, g, i) => sum + Math.abs(g - b[i]), 0) / (GENES.length * 31);

/** Runs are repeatable, so each creature only needs one on each island. */
const seen = new Map<string, Result>();
export function go(genes: string, island: State["island"], s: State): Result {
  const key = `${island}:${genes}`;
  let r = seen.get(key);
  if (!r) {
    r = runTrial(genomeOf({ genes }), courseOf(islandOf(s)));
    seen.set(key, r);
  }
  return r;
}

const race = (s: State) =>
  recordRace(
    s,
    campOf(s).map((k) => ({ id: k.id, result: go(k.genes, s.island, s) })),
  );

/** Race and breed on the current island until someone gets home. */
export function winIsland(
  start: State,
  seed: number,
  picker: Picker = "sensible",
  limit = 30,
): { state: State; nests: number; won: boolean } {
  const rng = makeRng(seed);
  let s = start;
  let best = -1;
  let still = 0;
  for (let nests = 0; ; nests++) {
    s = race(s);
    if (s.wins[s.island]) return { state: s, nests, won: true };
    if (nests >= limit) return { state: s, nests, won: false };
    const rank = (list: Kin[]) =>
      [...list].sort((a, b) => standing(b, s.island) - standing(a, s.island));
    const camp = rank(campOf(s));
    const unlike = (k: Kin) => apart(genomeOf(k), genomeOf(camp[0])) > 0.06;
    const top = standing(camp[0], s.island);
    still = top > best + 0.5 ? 0 : still + 1;
    best = Math.max(best, top);
    let mum = camp[0];
    // Near-twins lay near-copies, so it nests the best with the best of the rest.
    let dad = camp.slice(1).find(unlike) ?? camp[1];
    if (picker === "random") {
      mum = camp[Math.floor(rng() * camp.length)];
      const rest = camp.filter((k) => k !== mum);
      dad = rest[Math.floor(rng() * rest.length)];
    } else if (still >= 3) {
      // Stuck: swap everyone else for five from the meadow and marry the best one in.
      still = 0;
      const field = meadowOf(s).filter(unlike);
      for (const old of camp.slice(1)) {
        if (!field.length) break;
        const [guest] = field.splice(Math.floor(rng() * field.length), 1);
        s = bringBack(s, guest.id, old.id);
      }
      s = race(s);
      if (s.wins[s.island]) return { state: s, nests, won: true };
      dad = rank(campOf(s)).find((k) => k.id !== mum.id) ?? dad;
    }
    s = nest(s, mum.id, dad.id);
  }
}
