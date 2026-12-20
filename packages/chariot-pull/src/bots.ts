/** Bot pullers: they keep good time, but they're not perfect. */

import { ACTIONS, type Cue } from "./protocol";
import type { Tap } from "./pull";
import { gaussian, type Rng } from "./random";

export const BOT_NAMES = [
  "Bikash",
  "Sarita",
  "Ramesh",
  "Kamala",
  "Suman",
  "Anita",
  "Dipesh",
  "Mina",
  "Prakash",
  "Sabina",
  "Rajan",
  "Sunita",
  "Nabin",
  "Gita",
];

export function pickBotNames(count: number, taken: string[], rng: Rng): string[] {
  const free = BOT_NAMES.filter((n) => !taken.some((t) => t.toLowerCase() === n.toLowerCase()));
  const out: string[] = [];
  while (out.length < count) {
    if (free.length === 0) {
      out.push(`Puller ${out.length + 1}`);
      continue;
    }
    out.push(free.splice(Math.floor(rng() * free.length), 1)[0]);
  }
  return out;
}

/** A bot's tap on a beat with this cue, or null for no tap. */
export function botTap(cue: Cue, skill: number, rng: Rng): Tap | null {
  if (cue === "steady") return null;
  if (cue === "hold") {
    // Now and then a bot forgets to hold.
    return rng() < (1 - skill) * 0.5 ? { action: "pull", offset: gaussian(rng, 40) } : null;
  }
  if (rng() > skill) return null;
  const right = rng() < 0.95;
  const action = right ? cue : ACTIONS.filter((a) => a !== cue)[Math.floor(rng() * 2)];
  return { action, offset: gaussian(rng, 32) };
}
