/**
 * Plays rooms from a script, for the tests: "walk to 5, jump, wait for the
 * gate". It presses keys and looks at the room, like a player would; what it
 * pressed becomes the recording that the tests replay.
 */
import { GRAB_KEY, JUMP_KEY, LEFT, RIGHT, SET_DOWN, SLOTS, TILE } from "./constants";
import type { Recording } from "./recording";
import type { RoomDef } from "./room";
import { World } from "./world";

export class Take {
  readonly keys: number[] = [];
  readonly path: number[] = [];

  constructor(
    readonly world: World,
    readonly slot: number,
  ) {}

  get me() {
    return this.world.actor(this.slot)!;
  }
  /** Where you are, in tiles: the middle of the body, and the feet. */
  get x() {
    return (this.me.x + this.me.w / 2) / TILE;
  }
  get y() {
    return this.me.y / TILE;
  }
  get done() {
    return this.world.wonBy >= 0 || this.me.out || this.world.t >= this.world.room.ticks;
  }

  press(keys: number, steps = 1) {
    for (let i = 0; i < steps && !this.done; i++) {
      this.world.step(keys);
      this.keys.push(keys);
      this.path.push(this.me.x, this.me.y);
    }
    return this;
  }
  wait(steps: number, keys = 0) {
    return this.press(keys, steps);
  }
  /** Wait until something is so. */
  until(test: (w: World) => boolean, keys = 0, atMost = 1200) {
    for (let i = 0; i < atMost && !test(this.world); i++) {
      if (this.done) break;
      this.press(keys);
    }
    return this;
  }
  untilTick(t: number, keys = 0) {
    return this.until((w) => w.t >= t, keys);
  }
  /** Walk until your middle is at tile position `x` (3.5 is the middle of column 3). */
  to(x: number, extra = 0) {
    const right = x > this.x;
    let stuck = 0;
    while (!this.done && (right ? this.x < x - 0.12 : this.x > x + 0.12)) {
      const was = this.me.x;
      this.press((right ? RIGHT : LEFT) | extra);
      stuck = this.me.x === was ? stuck + 1 : 0;
      if (stuck > 150) throw new Error(`stuck at ${this.at()} going to ${x}`);
    }
    return this.press(extra, 6);
  }
  /** Keep walking, even into something shut. */
  push(dir: 1 | -1, steps: number) {
    return this.press(dir > 0 ? RIGHT : LEFT, steps);
  }
  /** Jump, steering to `x`, and land. */
  hop(x = this.x, extra = 0) {
    const right = x > this.x;
    let air = 0;
    do {
      const go = Math.abs(this.x - x) > 0.12 && this.x < x === right ? (right ? RIGHT : LEFT) : 0;
      this.press(JUMP_KEY | go | extra);
      air++;
    } while (!this.done && (air < 5 || this.me.base.on === "air"));
    return this.press(extra, 4);
  }
  /** Straight up first, then over: for getting onto something `top` tiles up, right beside you. */
  climb(x: number, top: number, extra = 0) {
    const dir = x > this.x ? RIGHT : LEFT;
    let air = 0;
    do {
      const go =
        this.y >= top && Math.abs(this.x - x) > 0.12 && this.x < x === (dir === RIGHT) ? dir : 0;
      this.press(JUMP_KEY | go | extra);
      air++;
    } while (!this.done && (air < 5 || this.me.base.on === "air"));
    return this.press(extra, 4);
  }
  /** Turn to face a side without going anywhere much. */
  face(dir: 1 | -1) {
    return this.press(dir > 0 ? RIGHT : LEFT, 1).press(0, 5);
  }
  grab() {
    return this.press(GRAB_KEY, 3).press(0, 3);
  }
  /** Hold the hands out until something lands in them. */
  catch(atMost = 900) {
    this.until(() => this.me.held >= 0, GRAB_KEY, atMost);
    return this.press(0, 3);
  }
  setDown() {
    return this.press(GRAB_KEY, SET_DOWN - 4).press(0, 3);
  }
  throw(charge: number) {
    return this.press(GRAB_KEY, charge).press(0, 3);
  }
  at() {
    return `${this.x.toFixed(2)},${this.y.toFixed(2)} t=${this.world.t}`;
  }
}

/** One life in one slot. */
export type Script = [slot: number, play: (me: Take) => void];

export interface Performance {
  world: World;
  recordings: (Recording | null)[];
  takes: { slot: number; keys: number[] }[];
}

/** Record each life in turn. The last one should finish the room. */
export function perform(def: RoomDef, scripts: readonly Script[]): Performance {
  const recordings: (Recording | null)[] = new Array(SLOTS).fill(null);
  const takes: Performance["takes"] = [];
  let world!: World;
  for (const [slot, play] of scripts) {
    world = new World(def, recordings, slot);
    const take = new Take(world, slot);
    play(take);
    // Afterwards the room runs on with the copies, as it does for a player who waits.
    if (scripts.at(-1)?.[1] === play) take.until((w) => w.wonBy >= 0);
    recordings[slot] = { keys: take.keys, path: take.path };
    takes.push({ slot, keys: take.keys });
  }
  return { world, recordings, takes };
}

/** The same lives again from their keys alone. */
export function replay(def: RoomDef, takes: Performance["takes"]): World {
  const recordings: (Recording | null)[] = new Array(SLOTS).fill(null);
  let world!: World;
  for (const { slot, keys } of takes) {
    world = new World(def, recordings, slot);
    const path: number[] = [];
    for (const k of keys) {
      world.step(k);
      const me = world.actor(slot)!;
      path.push(me.x, me.y);
    }
    recordings[slot] = { keys, path };
  }
  return world;
}

/** The room as text, for debugging. */
export function sketch(world: World): string {
  const { room } = world;
  const rows: string[][] = [];
  for (let y = 0; y < room.h; y++)
    rows.push(
      room.solid[y].map((s, x) => (s ? "#" : room.def.map[room.h - 1 - y][x] === "S" ? "." : ".")),
    );
  const put = (x: number, y: number, c: string) => {
    const cx = Math.floor(x / TILE);
    const cy = Math.floor(y / TILE);
    if (rows[cy]?.[cx]) rows[cy][cx] = c;
  };
  for (const p of room.parts)
    if (!["gate", "lift", "shuttle", "pan", "slab", "cog"].includes(p.def.kind))
      for (let i = 0; i < p.w; i++) put((p.x + i) * TILE, p.y * TILE, p.letter);
  for (const s of world.solids)
    if (!s.gone)
      for (let y = s.y + 10; y < s.y + s.h; y += TILE)
        for (let x = s.x + 10; x < s.x + s.w; x += TILE) put(x, y, s.part.letter);
  for (const c of world.cogs) if (!c.out) put(c.x + 256, c.y + 256, "*");
  for (const a of world.actors) if (!a.out) put(a.x + 350, a.y + 400, `${a.slot + 1}`);
  return rows
    .reverse()
    .map((r) => r.join(""))
    .join("\n");
}
