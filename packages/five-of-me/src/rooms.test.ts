import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { perform, replay } from "./director";
import { packKeys, unpackKeys } from "./recording";
import { parseRoom } from "./room";
import { ROOMS } from "./rooms";
import { SOLUTIONS } from "./solutions";
import { Planner } from "./solver";

/**
 * recorded.json holds, for every room, the exact keys of a full solution, one
 * life after another. After changing a room or the physics, play the scripts
 * again with: RECORD=1 pnpm --filter @khelghar/five-of-me test
 */
const FILE = new URL("./recorded.json", import.meta.url);
type Recorded = Record<string, { slot: number; keys: string }[]>;

if (process.env.RECORD) {
  const out: Recorded = {};
  for (const def of ROOMS)
    out[def.id] = perform(def, SOLUTIONS[def.id]).takes.map((t) => ({
      slot: t.slot,
      keys: packKeys(t.keys),
    }));
  writeFileSync(FILE, `${JSON.stringify(out, null, 2)}\n`);
}
const recorded: Recorded = existsSync(FILE) ? JSON.parse(readFileSync(FILE, "utf8")) : {};

describe.each(ROOMS.map((def) => [def.id, def] as const))("%s", (id, def) => {
  const takes = (recorded[id] ?? []).map((t) => ({ slot: t.slot, keys: unpackKeys(t.keys) }));

  it("is won by its recorded solution, played by the real rules", () => {
    const world = replay(def, takes);
    expect(world.wonBy).toBeGreaterThanOrEqual(0);
    expect(world.t).toBeLessThanOrEqual(parseRoom(def).ticks);
  });

  it("that solution uses as few of you as the room asks for, within the quick time", () => {
    expect(new Set(takes.map((t) => t.slot)).size).toBe(def.needs);
    expect(replay(def, takes).t).toBeLessThanOrEqual(def.par * 60);
  });

  it("can't be done with fewer, even if everything went as kindly as it could", () => {
    const planner = new Planner(def);
    for (let k = 1; k < def.needs; k++) expect(planner.solve(k).solved, `${k} of you`).toBe(false);
    // And the planner isn't just saying no to everything.
    expect(planner.solve(def.needs).solved).toBe(true);
  }, 60_000);
});

it("there are twenty rooms, three minutes of the hour each, with names of their own", () => {
  expect(ROOMS).toHaveLength(20);
  expect(new Set(ROOMS.map((r) => r.id)).size).toBe(20);
  expect(new Set(ROOMS.map((r) => r.name)).size).toBe(20);
});
