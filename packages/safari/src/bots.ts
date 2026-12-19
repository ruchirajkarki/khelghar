/**
 * Bot photographers, for quick play and "play with bots". A bot looks at the
 * trail (it knows where the animals will be, like a guide who knows the
 * jungle) but aims and times its shots with a human-sized wobble, saves film
 * for rarer animals, and sometimes misses a moment.
 */
import { getSpecies, pointsFor } from "./species";
import { placeAt, type Trail } from "./trail";
import { SHUTTER_MS, type Shot } from "./camera";
import { seededRandom, wobble } from "./random";

export const BOT_NAMES = ["Sita", "Bikash", "Pema", "Ramesh", "Anju", "Tenzing", "Kiran", "Maya"];

/** Skill 0..1: how close to the centre and the best moment a bot gets. */
export function botShots(trail: Trail, film: number, skill: number, seed: string): Shot[] {
  const rand = seededRandom(`bot:${seed}`);
  const aim = 18 + (1 - skill) * 70; // scene units
  const late = 120 + (1 - skill) * 700; // ms
  // Value each animal, rarest first, and skip a few at random.
  const wanted = trail.sightings
    .map((s) => ({ s, value: pointsFor(s.species) * (0.6 + rand() * 0.8) }))
    .filter(() => rand() < 0.55 + skill * 0.4)
    .sort((a, b) => b.value - a.value);
  const seenSpecies = new Set<string>();
  const shots: Shot[] = [];
  for (const { s } of wanted) {
    if (shots.length >= film) break;
    // One good try per kind of animal, unless it's rare.
    if (seenSpecies.has(s.species) && getSpecies(s.species).rarity === "common") continue;
    const t = Math.round(
      Math.min(s.hideAt - 50, Math.max(s.showAt + 50, s.peakAt + wobble(rand) * late)),
    );
    // Only while the ride is on: the camera refuses shots outside it.
    if (t < 0 || t > trail.lengthMs) continue;
    const at = placeAt(s, t);
    if (!at) continue;
    if (shots.some((o) => Math.abs(o.t - t) < SHUTTER_MS)) continue;
    shots.push({ t, x: at.x + wobble(rand) * aim, y: at.y + wobble(rand) * aim * 0.7 });
    seenSpecies.add(s.species);
  }
  return shots.sort((a, b) => a.t - b.t);
}
