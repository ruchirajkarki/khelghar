import { describe, expect, it } from "vitest";
import { GRAB_KEY, JUMP_KEY, LEFT, RIGHT, SLOTS, TILE } from "./constants";
import { perform } from "./director";
import type { Recording } from "./recording";
import type { RoomDef } from "./room";
import { ROOMS } from "./rooms";
import { SOLUTIONS } from "./solutions";
import { Planner } from "./solver";
import { type Actor, World } from "./world";

/** A small repeatable random generator (mulberry32). */
function random(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Someone pressing keys with some purpose but no plan. */
function wander(rng: () => number, steps: number): number[] {
  const keys: number[] = [];
  let dir = 0;
  while (keys.length < steps) {
    const roll = rng();
    if (roll < 0.4) dir = [0, LEFT, RIGHT][Math.floor(rng() * 3)];
    const n = 5 + Math.floor(rng() * 40);
    const act = rng();
    const extra = act < 0.45 ? JUMP_KEY : act < 0.65 ? GRAB_KEY : 0;
    for (let i = 0; i < n; i++) keys.push(dir | (i < n - 2 ? extra : 0));
  }
  return keys.slice(0, steps);
}

/**
 * Follows real play and checks that everything that happens is something the
 * planner's simplified room allows. That is what makes its "can't be done"
 * worth believing.
 */
class Watcher {
  private planner: Planner;
  private stood = new Map<number, number[]>();
  private flying = new Map<number, { from: number[]; mates: number }>();
  checks = 0;

  constructor(private def: RoomDef) {
    this.planner = new Planner(def);
  }

  /** Cells something may be said to be in, by the ground it rests on. */
  private cells(world: World, b: { x: number; y: number; w: number }): number[] {
    const { w } = world.room;
    const cells: number[] = [];
    for (let x = Math.floor(b.x / TILE); x <= Math.floor((b.x + b.w - 1) / TILE); x++)
      for (const y of new Set([Math.floor(b.y / TILE), Math.ceil(b.y / TILE)]))
        cells.push(y * w + x);
    return cells;
  }

  /** The one at the bottom of the stack someone is on, or null in mid-air. */
  private bottom(world: World, a: Actor): Actor | null {
    if (a.base.on === "air") return null;
    if (a.base.on !== "actor") return a;
    const under = world.actor(a.base.i);
    return under ? this.bottom(world, under) : null;
  }

  look(world: World) {
    const mates = world.actors.length - 1;
    for (const a of world.actors) {
      const root = a.out ? null : this.bottom(world, a);
      if (!root) continue;
      const now = this.cells(world, root);
      const before = this.stood.get(a.slot);
      this.stood.set(a.slot, now);
      if (!before || now.some((c) => before.includes(c))) continue;
      this.checks++;
      const fine = now.some((c) => this.planner.allows(before, c, mates, false));
      if (!fine)
        throw new Error(`${this.def.id} t=${world.t}: ${a.slot} got from ${before} to ${now}`);
    }
    for (const e of world.events) {
      if (e.kind !== "throw" && e.kind !== "drop") continue;
      const from = this.stood.get(e.slot) ?? [];
      const i = world.cogs.findIndex(
        (c, k) => c.holder < 0 && !c.seated && !c.out && !this.flying.has(k),
      );
      if (i >= 0) this.flying.set(i, { from, mates });
    }
    for (const [i, { from, mates: n }] of this.flying) {
      const c = world.cogs[i];
      if (!c.out && c.holder < 0 && !c.seated && c.base.on === "air") continue;
      this.flying.delete(i);
      if (c.out || c.holder >= 0) continue;
      this.checks++;
      if (!this.planner.allowsCog(from, this.cells(world, c), n))
        throw new Error(
          `${this.def.id} t=${world.t}: a cog got from ${from} to ${this.cells(world, c)}`,
        );
    }
  }
}

describe("the planner's room is never harder than the real one", () => {
  it.each(ROOMS.map((d) => [d.id, d] as const))(
    "%s, played at random",
    (_, def) => {
      let checks = 0;
      for (let seed = 1; seed <= 12; seed++) {
        const rng = random(seed * 7919 + def.id.length);
        const recordings: (Recording | null)[] = new Array(SLOTS).fill(null);
        const copies = 1 + (seed % 4);
        for (let slot = 0; slot < copies; slot++) {
          const world = new World(def, recordings, slot);
          const watcher = new Watcher(def);
          const keys = wander(rng, 700);
          const path: number[] = [];
          for (const k of keys) {
            world.step(k);
            watcher.look(world);
            path.push(world.actor(slot)!.x, world.actor(slot)!.y);
          }
          checks += watcher.checks;
          recordings[slot] = { keys, path };
          // Random play that wins with too few would be the end of the claim.
          if (world.wonBy >= 0) expect(slot + 1).toBeGreaterThanOrEqual(def.needs);
        }
      }
      expect(checks).toBeGreaterThan(20);
    },
    60_000,
  );

  it.each(ROOMS.map((d) => [d.id, d] as const))("%s, played well", (_, def) => {
    const { recordings } = perform(def, SOLUTIONS[def.id]);
    const world = new World(def, recordings, -1);
    const watcher = new Watcher(def);
    for (let t = 0; t < world.room.ticks && world.wonBy < 0; t++) {
      world.step();
      watcher.look(world);
    }
    expect(world.wonBy).toBeGreaterThanOrEqual(0);
  });
});
