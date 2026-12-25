import {
  ACCEL,
  BODY_H,
  BODY_W,
  COYOTE,
  CRUMBLE_DELAY,
  DECK,
  FULL_CHARGE,
  GATE_DOWN,
  GATE_UP,
  GRAB_KEY,
  GRAVITY,
  ITEM,
  JUMP,
  JUMP_BUFFER,
  JUMP_CARRYING,
  JUMP_KEY,
  LEFT,
  MAX_FALL,
  PAN_SPEED,
  RIGHT,
  SET_DOWN,
  SLOTS,
  TILE,
  WALK,
} from "./constants";
import { keysAt, type Recording } from "./recording";
import { deckY, isOn, type Placed, parseRoom, type Room, type RoomDef } from "./room";

/** x and y are the lower left corner; y is up. */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** What something stands on: nothing, stone, a moving part or another caretaker. */
type Base = { on: "air" } | { on: "stone" } | { on: "solid" | "actor"; i: number };
const AIR: Base = { on: "air" };
const STONE: Base = { on: "stone" };

export interface Actor extends Box {
  slot: number;
  vx: number;
  vy: number;
  face: 1 | -1;
  base: Base;
  /** The moving part it last stood on, or -2 for stone. */
  root: number;
  /** Steps since it last stood on something. */
  airborne: number;
  /** Steps left for an early jump press to count. */
  wantJump: number;
  keys: number;
  /** The cog in its arms, or -1. */
  held: number;
  /** Steps the grab key has been held to throw. */
  charge: number;
  /** The grab key must come up before it does anything new. */
  latched: boolean;
  /** It fell into the works; gone until the rewind. */
  out: boolean;
  /** Its plan has gone wrong: it is well away from where it was the first time. */
  lost: boolean;
}

export interface Cog extends Box {
  vx: number;
  vy: number;
  base: Base;
  holder: number;
  /** In a socket for good. */
  seated: boolean;
  out: boolean;
}

export interface Solid extends Box {
  part: Placed;
  homeX: number;
  homeY: number;
  /** A slab's countdown (-1: untouched). Once it has dropped (`gone`), it counts the steps since. */
  timer: number;
  gone: boolean;
}

export type EventKind =
  | "jump"
  | "land"
  | "shoulders"
  | "take"
  | "catch"
  | "throw"
  | "drop"
  | "lever"
  | "lever-off"
  | "plate"
  | "plate-off"
  | "flip"
  | "socket"
  | "gate"
  | "crack"
  | "fall"
  | "out"
  | "clank"
  | "bump"
  | "lost"
  | "win";

export interface WorldEvent {
  t: number;
  kind: EventKind;
  /** Whose doing it was, or -1. */
  slot: number;
  /** Where, in units. */
  x: number;
  y: number;
  /** How hard, for landings and clanks. For a gate: 1 going up, 0 when it is down. */
  force?: number;
}

/** How far a cog flies depends on how long the key was held. */
export function throwSpeed(charge: number): { vx: number; vy: number } {
  const p = Math.min(FULL_CHARGE, Math.max(SET_DOWN, charge)) - SET_DOWN;
  const span = FULL_CHARGE - SET_DOWN;
  return { vx: 36 + Math.trunc((100 * p) / span), vy: 96 + Math.trunc((74 * p) / span) };
}

const overlaps = (a: Box, b: Box) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const spans = (a0: number, a1: number, b0: number, b1: number) => a0 < b1 && b0 < a1;
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const approach = (from: number, to: number, by: number) =>
  from < to ? Math.min(to, from + by) : Math.max(to, from - by);

/** How far a copy may be from its first run and still shuffle back into place. */
const TOLERANCE = TILE;
const LOST_AT = TILE + 512;

export class World {
  readonly room: Room;
  t = 0;
  actors: Actor[] = [];
  cogs: Cog[] = [];
  solids: Solid[] = [];
  /** Signals that are on now. */
  on = new Set<string>();
  /** By part letter: steps left before a lever is back at rest. */
  levers = new Map<Placed, number>();
  /** Plates and flips that are down. */
  down = new Set<Placed>();
  wonBy = -1;
  events: WorldEvent[] = [];
  private latchedSignals = new Set<string>();
  /** Pairs that still overlap from the start pass through each other. */
  private through: boolean[] = new Array(SLOTS * SLOTS).fill(true);
  private lostFor: number[] = new Array(SLOTS).fill(0);

  constructor(
    def: RoomDef,
    readonly recordings: readonly (Recording | null)[],
    /** The slot you are playing now, or -1 to only watch. */
    readonly live: number,
  ) {
    this.room = parseRoom(def);
    const { start, parts } = this.room;
    for (let slot = 0; slot < SLOTS; slot++) {
      if (slot !== live && !recordings[slot]) continue;
      this.actors.push({
        slot,
        x: start.x * TILE + ((TILE - BODY_W) >> 1),
        y: start.y * TILE,
        w: BODY_W,
        h: BODY_H,
        vx: 0,
        vy: 0,
        face: 1,
        base: STONE,
        root: -2,
        airborne: 0,
        wantJump: 0,
        keys: 0,
        held: -1,
        charge: 0,
        latched: false,
        out: false,
        lost: false,
      });
    }
    for (const part of parts) {
      const { x, y, w, h, def: d } = part;
      const solid = (box: Box) =>
        this.solids.push({
          ...box,
          part,
          homeX: box.x,
          homeY: d.kind === "gate" ? y * TILE : box.y,
          timer: -1,
          gone: false,
        });
      if (d.kind === "gate" || d.kind === "slab")
        // A gate that starts open is up from the first moment.
        solid(
          d.kind === "gate" && isOn(d.when, () => false)
            ? { x: x * TILE, y: (y + h) * TILE, w: w * TILE, h: 0 }
            : { x: x * TILE, y: y * TILE, w: w * TILE, h: h * TILE },
        );
      else if (d.kind === "lift" || d.kind === "pan")
        solid({ x: x * TILE, y: deckY(y), w: w * TILE, h: DECK });
      else if (d.kind === "cog")
        this.cogs.push({
          x: x * TILE + ((TILE - ITEM) >> 1),
          y: y * TILE,
          w: ITEM,
          h: ITEM,
          vx: 0,
          vy: 0,
          base: STONE,
          holder: -1,
          seated: false,
          out: false,
        });
    }
  }

  actor(slot: number) {
    return this.actors.find((a) => a.slot === slot);
  }

  /** One sixtieth of a second. `keys` are the live player's. */
  step(keys = 0) {
    this.events.length = 0;
    this.movePart();
    for (const a of this.actors) this.readKeys(a, keys);
    // Whoever stands lowest moves first, so riders are carried and never lag.
    const order = this.actors.filter((a) => !a.out).sort((a, b) => a.y - b.y || a.slot - b.slot);
    for (const a of order) this.moveActor(a);
    this.settlePairs();
    for (const c of this.cogs) this.moveCog(c);
    for (const a of order) {
      const root = this.rootOf(a);
      if (root !== -1) a.root = root;
      this.useHands(a);
    }
    this.sense();
    this.checkPlans();
    this.t++;
  }

  private emit(kind: EventKind, slot: number, b: Box, force?: number) {
    this.events.push({ t: this.t, kind, slot, x: b.x + (b.w >> 1), y: b.y + (b.h >> 1), force });
  }

  // ---------- keys ----------

  private readKeys(a: Actor, live: number) {
    const rec = a.slot === this.live ? null : this.recordings[a.slot];
    const keys = rec ? keysAt(rec, this.t) : live;
    if (keys & JUMP_KEY && !(a.keys & JUMP_KEY)) a.wantJump = JUMP_BUFFER;
    else if (a.wantJump > 0) a.wantJump--;
    if (!(keys & GRAB_KEY)) a.latched = false;
    // The grab key just came up after charging: let go in useHands.
    a.keys = keys | (a.keys & GRAB_KEY && !(keys & GRAB_KEY) ? 16 : 0);
  }

  // ---------- collisions ----------

  /** How far `b` can go along one axis before it touches something, and what. */
  private sweep(
    b: Box,
    axis: "x" | "y",
    d: number,
    self: Base,
    actorsBlock: boolean,
    stoneBlocks = true,
  ) {
    let best = d;
    let hit: Base = AIR;
    let hitSpan = 0;
    const cross = axis === "x" ? "y" : "x";
    const size = axis === "x" ? "w" : "h";
    const crossSize = axis === "x" ? "h" : "w";
    const test = (o: Box, ref: Base) => {
      if (!spans(b[cross], b[cross] + b[crossSize], o[cross], o[cross] + o[crossSize])) return;
      const gap = d > 0 ? o[axis] - (b[axis] + b[size]) : o[axis] + o[size] - b[axis];
      if (d > 0 ? gap < 0 || gap > best : gap > 0 || gap < best) return;
      const span =
        Math.min(b[cross] + b[crossSize], o[cross] + o[crossSize]) - Math.max(b[cross], o[cross]);
      // At the same distance, stone counts before moving things (but a pan under your middle feels you),
      // then the wider one.
      if (gap === best && hit.on !== "air") {
        if (hit.on === "stone" && this.onPan(b, ref)) {
          hit = ref;
          hitSpan = span;
          return;
        }
        if (ref.on === "stone" && this.onPan(b, hit)) return;
        if (hit.on === "stone" || (ref.on !== "stone" && span <= hitSpan)) return;
      }
      best = gap;
      hit = ref;
      hitSpan = span;
    };
    const lo = Math.min(b[axis], b[axis] + d);
    const hi = Math.max(b[axis] + b[size], b[axis] + b[size] + d);
    const x0 = Math.floor((axis === "x" ? lo : b.x) / TILE) - 1;
    const x1 = Math.floor((axis === "x" ? hi : b.x + b.w) / TILE) + 1;
    const y0 = Math.floor((axis === "y" ? lo : b.y) / TILE) - 1;
    const y1 = Math.floor((axis === "y" ? hi : b.y + b.h) / TILE) + 1;
    for (let y = y0; stoneBlocks && y <= y1; y++)
      for (let x = x0; x <= x1; x++)
        if (this.isStone(x, y, self.on !== "air"))
          test({ x: x * TILE, y: y * TILE, w: TILE, h: TILE }, STONE);
    for (let i = 0; i < this.solids.length; i++) {
      if ((self.on === "solid" && self.i === i) || this.solids[i].gone || !this.solids[i].h)
        continue;
      test(this.solids[i], { on: "solid", i });
    }
    if (actorsBlock)
      for (const o of this.actors) {
        if (o.out || (self.on === "actor" && (o.slot === self.i || this.passes(o.slot, self.i))))
          continue;
        test(o, { on: "actor", i: o.slot });
      }
    return { d: best, hit };
  }

  private onPan(b: Box, ref: Base) {
    if (ref.on !== "solid") return false;
    const s = this.solids[ref.i];
    const mid = b.x + (b.w >> 1);
    return s.part.def.kind === "pan" && mid >= s.x && mid < s.x + s.w;
  }

  /** The walls go on forever upwards; below the floor there is only the drop. */
  private isStone(x: number, y: number, barsStop: boolean) {
    const { w, h, solid, bars } = this.room;
    if (x < 0 || x >= w) return true;
    if (y < 0) return false;
    return y >= h || solid[y][x] || (barsStop && bars[y][x]);
  }

  private passes(a: number, b: number) {
    return this.through[Math.min(a, b) * SLOTS + Math.max(a, b)];
  }

  /** Caretakers who are inside each other pass through until they are apart; then they are solid. */
  private settlePairs() {
    for (let i = 0; i < this.actors.length; i++)
      for (let j = i + 1; j < this.actors.length; j++) {
        const a = this.actors[i];
        const b = this.actors[j];
        this.through[a.slot * SLOTS + b.slot] = !a.out && !b.out && overlaps(a, b);
      }
  }

  private ridersOf(ref: Base) {
    return this.actors.filter(
      (r) => !r.out && r.base.on === ref.on && "i" in r.base && "i" in ref && r.base.i === ref.i,
    );
  }

  /** Move a caretaker and everyone on its shoulders sideways. Returns how far it got. */
  private pushX(a: Actor, d: number): number {
    if (!d) return 0;
    const self: Base = { on: "actor", i: a.slot };
    const got = this.sweep(a, "x", d, self, true);
    a.x += got.d;
    if (got.d) for (const r of this.ridersOf(self)) this.pushX(r, got.d);
    return got.d;
  }

  /** Up or down, taking riders along. */
  private pushY(a: Actor, d: number): number {
    if (!d) return 0;
    const self: Base = { on: "actor", i: a.slot };
    const riders = this.ridersOf(self);
    if (d > 0) for (const r of riders) this.pushY(r, d);
    const got = this.sweep(a, "y", d, self, true).d;
    a.y += got;
    if (d < 0) for (const r of riders) this.pushY(r, got);
    return got;
  }

  // ---------- moving parts ----------

  private movePart() {
    const isSignal = (s: string) => this.on.has(s);
    const pans = new Map<string, number[]>();
    for (let i = 0; i < this.solids.length; i++) {
      const s = this.solids[i];
      const { def } = s.part;
      if (def.kind === "gate") {
        const open = isOn(def.when, isSignal);
        // It rolls up into its own top edge, so an open gate takes no room above.
        const top = s.homeY + s.part.h * TILE;
        const before = s.y;
        if (open) {
          s.y = Math.min(top, s.y + GATE_UP);
          s.h = top - s.y;
        } else if (s.y > s.homeY) {
          this.moveSolid(i, 0, Math.max(-GATE_DOWN, s.homeY - s.y));
          s.h = top - s.y;
        }
        if (s.y !== before && (before === s.homeY || (!open && s.y === s.homeY)))
          this.emit("gate", -1, s, open ? 1 : 0);
      } else if (def.kind === "lift") {
        const active = isOn(def.when, isSignal);
        this.travel(i, active ? def.to : [0, 0], def.speed);
      } else if (def.kind === "slab") {
        if (s.timer < 0 && this.ridersOf({ on: "solid", i }).length) {
          s.timer = CRUMBLE_DELAY;
          this.emit("crack", -1, s);
        } else if (s.gone) s.timer++;
        else if (s.timer > 0) s.timer--;
        else if (s.timer === 0) {
          s.gone = true;
          this.emit("fall", -1, s);
        }
      } else if (def.kind === "pan") {
        const pair = pans.get(def.pair);
        if (pair) pair.push(i);
        else pans.set(def.pair, [i]);
      }
    }
    for (const [i, j] of pans.values()) {
      const tilt = this.felt(i) - this.felt(j);
      const s = this.solids[i];
      if (tilt) this.tip(tilt > 0 ? i : j, tilt > 0 ? j : i, true);
      else if (s.y !== s.homeY) this.tip(s.y > s.homeY ? i : j, s.y > s.homeY ? j : i, false);
    }
  }

  /** What a pan feels. Someone who hops still counts until they land, so jumping can't pump it. */
  private felt(i: number) {
    let n = this.loadOn({ on: "solid", i });
    for (const a of this.actors)
      if (!a.out && a.root === i && this.rootOf(a) === -1) n += this.weight(a);
    return n;
  }

  /** The moving part someone stands on, straight or on shoulders. -1: in the air, -2: stone. */
  private rootOf(a: Actor): number {
    if (a.base.on === "air") return -1;
    if (a.base.on === "stone") return -2;
    if (a.base.on === "solid") return a.base.i;
    const under = this.actor(a.base.i);
    return under ? this.rootOf(under) : -1;
  }

  /** One pan sinks and the other climbs by the same amount; level again when the loads match. */
  private tip(sinking: number, rising: number, all: boolean) {
    const h = this.solids[sinking];
    if (h.part.def.kind !== "pan") return;
    const lowest = h.homeY - (all ? h.part.def.drop * TILE : 0);
    const want = Math.max(-PAN_SPEED, lowest - h.y);
    // At the bottom the deck sinks into a recess, level with the floor.
    const room = -this.sweep(h, "y", want, { on: "solid", i: sinking }, true, false).d;
    const l = this.solids[rising];
    const before = l.y;
    if (room > 0) this.moveSolid(rising, 0, room);
    if (l.y > before) this.moveSolid(sinking, 0, before - l.y);
  }

  /** Go towards an offset (in tiles) from home. */
  private travel(i: number, to: readonly [number, number], speed: number) {
    const s = this.solids[i];
    const tx = s.homeX + to[0] * TILE;
    const ty = s.homeY + to[1] * TILE;
    this.moveSolid(i, approach(s.x, tx, speed) - s.x, approach(s.y, ty, speed) - s.y);
  }

  /** Move a solid part: carry what stands on it, push what is in the way, wait if that can't move. */
  private moveSolid(i: number, dx: number, dy: number) {
    const s = this.solids[i];
    const ref: Base = { on: "solid", i };
    const cogsOn = this.cogs.filter((c) => c.base.on === "solid" && c.base.i === i);
    if (dy > 0) {
      for (const a of this.actors) {
        if (a.out || !spans(a.x, a.x + a.w, s.x, s.x + s.w) || a.y < s.y + s.h) continue;
        const need = s.y + s.h + dy - a.y;
        if (need > 0) dy -= need - Math.max(0, this.pushY(a, need));
      }
      s.y += dy;
      for (const c of cogsOn) c.y = s.y + s.h;
    } else if (dy < 0) {
      dy = this.sweep(s, "y", dy, ref, true, s.part.def.kind !== "pan").d;
      for (const c of this.cogs)
        if (
          !c.out &&
          c.holder < 0 &&
          spans(c.x, c.x + c.w, s.x, s.x + s.w) &&
          c.y + c.h <= s.y &&
          c.y + c.h > s.y + dy
        )
          dy = c.y + c.h - s.y;
      s.y += dy;
      for (const a of this.ridersOf(ref)) this.pushY(a, dy);
      for (const c of cogsOn) c.y = s.y + s.h;
    }
    if (dx) {
      // Push anyone standing beside it; stop if one of them can't move.
      for (const a of this.actors) {
        if (a.out || !spans(a.y, a.y + a.h, s.y, s.y + s.h)) continue;
        const need = dx > 0 ? s.x + s.w + dx - a.x : s.x + dx - (a.x + a.w);
        if (dx > 0 ? a.x >= s.x + s.w && need > 0 : a.x + a.w <= s.x && need < 0)
          dx -= need - this.pushX(a, need);
      }
      s.x += dx;
      for (const a of this.ridersOf(ref)) this.pushX(a, dx);
      for (const c of cogsOn) c.x += dx;
    }
  }

  // ---------- caretakers ----------

  /** Standing on something that is not itself in mid-air: the only place to jump from. */
  private steady(a: Actor): boolean {
    if (a.base.on !== "actor") return a.base.on !== "air";
    const under = this.actor(a.base.i);
    return !!under && this.steady(under);
  }

  private moveActor(a: Actor) {
    let dir = (a.keys & RIGHT ? 1 : 0) - (a.keys & LEFT ? 1 : 0);
    let top = WALK;
    const rec = a.slot === this.live ? null : this.recordings[a.slot];
    if (rec && dir === 0 && a.base.on !== "air") {
      // Nudged a little out of place since the last step: shuffle back.
      const k = Math.min(this.t, rec.keys.length) - 1;
      const off = k < 0 ? 0 : rec.path[2 * k] - a.x;
      const level = k < 0 ? 0 : Math.abs(rec.path[2 * k + 1] - a.y);
      if (off && Math.abs(off) <= TOLERANCE && level < 512) {
        dir = Math.sign(off);
        top = Math.min(40, Math.abs(off));
        a.vx = clamp(a.vx, -top, top);
      }
    }
    if (dir && top === WALK) a.face = dir > 0 ? 1 : -1;
    a.vx = approach(a.vx, dir * top, ACCEL);
    a.airborne = this.steady(a) ? 0 : a.airborne + 1;

    // Nobody can jump with someone on their shoulders.
    const loaded = this.ridersOf({ on: "actor", i: a.slot }).length > 0;
    if (a.wantJump && a.airborne <= COYOTE && a.vy <= 0 && !loaded) {
      a.vy = a.held >= 0 ? JUMP_CARRYING : JUMP;
      a.wantJump = 0;
      a.airborne = COYOTE + 1;
      this.emit("jump", a.slot, a);
    } else if (a.vy > 60 && !(a.keys & JUMP_KEY)) {
      // Let go early for a smaller hop.
      a.vy = 60;
    }
    a.vy = Math.max(-MAX_FALL, a.vy - GRAVITY);

    if (a.vx) {
      const got = this.pushX(a, a.vx);
      if (got !== a.vx) {
        if (Math.abs(a.vx) > 50) {
          const { hit } = this.sweep(a, "x", a.vx, { on: "actor", i: a.slot }, true);
          if (hit.on === "actor") this.emit("bump", a.slot, a);
        }
        a.vx = 0;
      }
    }
    const falling = a.vy;
    const got = this.pushY(a, a.vy);
    if (got !== a.vy) {
      if (a.vy < 0) {
        const { hit } = this.sweep(a, "y", -1, { on: "actor", i: a.slot }, true);
        if (a.base.on === "air" && falling < -30)
          this.emit(hit.on === "actor" ? "shoulders" : "land", a.slot, a, -falling);
        a.base = hit;
      } else a.base = AIR;
      a.vy = 0;
    } else a.base = AIR;

    if (a.y < -2 * TILE) {
      a.out = true;
      a.base = AIR;
      if (a.held >= 0) {
        this.cogs[a.held].holder = -1;
        this.cogs[a.held].out = true;
        a.held = -1;
      }
      this.emit("out", a.slot, a);
    }
  }

  // ---------- cogs ----------

  private moveCog(c: Cog) {
    if (c.out || c.seated) return;
    if (c.holder >= 0) {
      const a = this.actor(c.holder)!;
      c.x = a.x + ((a.w - c.w) >> 1);
      c.y = a.y + 330;
      return;
    }
    c.vy = Math.max(-MAX_FALL, c.vy - GRAVITY);
    if (c.vx) {
      const got = this.sweep(c, "x", c.vx, AIR, false).d;
      c.x += got;
      if (got !== c.vx) {
        if (Math.abs(c.vx) > 40) this.emit("clank", -1, c, Math.abs(c.vx));
        c.vx = -Math.trunc(c.vx / 3);
      }
    }
    const { d, hit } = this.sweep(c, "y", c.vy, AIR, false);
    c.y += d;
    if (d !== c.vy) {
      if (c.vy < 0) {
        if (c.vy < -40) this.emit("clank", -1, c, -c.vy);
        c.vy = c.vy < -70 ? Math.trunc(-c.vy / 4) : 0;
        c.vx = Math.trunc((c.vx * 2) / 3);
        if (Math.abs(c.vx) < 6) c.vx = 0;
        c.base = c.vy ? AIR : hit;
      } else c.vy = 0;
    } else c.base = AIR;
    if (c.y < -2 * TILE) {
      c.out = true;
      this.emit("out", -1, c);
    }
  }

  private inReach(a: Actor, b: Box) {
    return overlaps({ x: a.x - 330, y: a.y - 100, w: a.w + 660, h: a.h + 480 }, b);
  }

  private useHands(a: Actor) {
    const down = !!(a.keys & GRAB_KEY);
    const letGo = !!(a.keys & 16);
    if (a.held >= 0) {
      const c = this.cogs[a.held];
      if (down && !a.latched) a.charge = Math.min(FULL_CHARGE, a.charge + 1);
      else if (letGo && a.charge > 0) {
        c.holder = -1;
        c.base = AIR;
        if (a.charge < SET_DOWN) {
          c.vx = 0;
          c.vy = 0;
          this.emit("drop", a.slot, a);
        } else {
          const { vx, vy } = throwSpeed(a.charge);
          c.vx = vx * a.face;
          c.vy = vy;
          this.emit("throw", a.slot, a, a.charge);
        }
        a.held = -1;
        a.charge = 0;
      }
      return;
    }
    if (!down) return;
    const fresh = !a.latched && a.charge === 0;
    // An open hand catches anything that flies by; a fresh press also picks up and pulls.
    for (let i = 0; i < this.cogs.length; i++) {
      const c = this.cogs[i];
      if (c.out || c.seated || c.holder >= 0 || !this.inReach(a, c)) continue;
      const flying = c.base.on === "air";
      if (!fresh && !flying) continue;
      c.holder = a.slot;
      c.vx = 0;
      c.vy = 0;
      c.base = AIR;
      a.held = i;
      a.latched = true;
      a.charge = 0;
      this.emit(flying ? "catch" : "take", a.slot, a);
      return;
    }
    if (!fresh) return;
    a.latched = true;
    for (const p of this.room.parts) {
      if (p.def.kind !== "lever") continue;
      const near =
        Math.abs(a.x + (a.w >> 1) - (p.x * TILE + 512)) <= 900 && Math.abs(a.y - p.y * TILE) <= 700;
      if (!near) continue;
      this.levers.set(p, p.def.ticks);
      this.emit("lever", a.slot, a);
      return;
    }
  }

  // ---------- sensing ----------

  /** How many bodies and cogs weigh on something, stacks included. */
  private loadOn(ref: Base): number {
    let n = 0;
    for (const c of this.cogs)
      if (c.holder < 0 && !c.out && c.base.on === ref.on && "i" in c.base && "i" in ref)
        if (c.base.i === ref.i) n++;
    for (const r of this.ridersOf(ref)) n += this.weight(r);
    return n;
  }

  private weight(a: Actor): number {
    return 1 + (a.held >= 0 ? 1 : 0) + this.loadOn({ on: "actor", i: a.slot });
  }

  private loadOnPlate(p: Placed) {
    const x0 = p.x * TILE + 160;
    const x1 = (p.x + p.w) * TILE - 160;
    const y = p.y * TILE;
    let n = 0;
    for (const a of this.actors)
      if (!a.out && a.base.on !== "air" && a.y === y && spans(a.x, a.x + a.w, x0, x1))
        n += this.weight(a);
    for (const c of this.cogs)
      if (c.holder < 0 && !c.out && !c.seated && c.y === y && spans(c.x, c.x + c.w, x0, x1)) n++;
    return n;
  }

  private sense() {
    this.on.clear();
    for (const s of this.latchedSignals) this.on.add(s);
    for (const p of this.room.parts) {
      const d = p.def;
      const box = { x: p.x * TILE, y: p.y * TILE, w: p.w * TILE, h: p.h * TILE };
      if (d.kind === "plate" || d.kind === "flip") {
        const pressed = this.loadOnPlate(p) >= (d.kind === "plate" ? (d.need ?? 1) : 1);
        const was = this.down.has(p);
        if (pressed && !was) {
          this.down.add(p);
          if (d.kind === "flip") {
            if (!this.latchedSignals.delete(d.signal)) this.latchedSignals.add(d.signal);
            if (this.latchedSignals.has(d.signal)) this.on.add(d.signal);
            else this.on.delete(d.signal);
          }
          this.emit(d.kind === "flip" ? "flip" : "plate", this.whoIsOn(p), box);
        } else if (!pressed && was) {
          this.down.delete(p);
          this.emit("plate-off", -1, box);
        }
        if (d.kind === "plate" && pressed) this.on.add(d.signal);
      } else if (d.kind === "lever") {
        const left = this.levers.get(p) ?? 0;
        if (left > 0) {
          this.on.add(d.signal);
          this.levers.set(p, left - 1);
          if (left === 1) this.emit("lever-off", -1, box);
        }
      } else if (d.kind === "socket") {
        if (this.latchedSignals.has(d.signal)) continue;
        for (let i = 0; i < this.cogs.length; i++) {
          const c = this.cogs[i];
          if (c.out || c.seated || !overlaps(c, { x: box.x + 100, y: box.y, w: 824, h: TILE }))
            continue;
          if (c.holder >= 0) {
            const a = this.actor(c.holder)!;
            a.held = -1;
            a.charge = 0;
            a.latched = true;
          }
          const by = c.holder;
          c.holder = -1;
          c.seated = true;
          c.x = box.x + ((TILE - ITEM) >> 1);
          c.y = box.y + ((TILE - ITEM) >> 1);
          this.latchedSignals.add(d.signal);
          this.on.add(d.signal);
          this.emit("socket", by, box);
          break;
        }
      }
    }
    if (this.wonBy >= 0) return;
    for (const p of this.room.parts) {
      if (p.def.kind !== "exit" || !isOn(p.def.when, (s) => this.on.has(s))) continue;
      for (const a of this.actors) {
        const cx = a.x + (a.w >> 1);
        const cy = a.y + (a.h >> 1);
        if (a.out || cx < p.x * TILE || cx >= (p.x + p.w) * TILE) continue;
        if (cy < p.y * TILE || cy >= (p.y + p.h) * TILE) continue;
        this.wonBy = a.slot;
        this.emit("win", a.slot, a);
        return;
      }
    }
  }

  private whoIsOn(p: Placed) {
    return (
      this.actors.find(
        (a) =>
          !a.out && a.y === p.y * TILE && spans(a.x, a.x + a.w, p.x * TILE, (p.x + p.w) * TILE),
      )?.slot ?? -1
    );
  }

  /** Is each copy still roughly where it was the first time? */
  private checkPlans() {
    for (const a of this.actors) {
      const rec = a.slot === this.live ? null : this.recordings[a.slot];
      if (!rec?.keys.length || a.out) continue;
      const k = Math.min(this.t, rec.keys.length - 1);
      const far =
        Math.abs(rec.path[2 * k] - a.x) > LOST_AT || Math.abs(rec.path[2 * k + 1] - a.y) > LOST_AT;
      this.lostFor[a.slot] = far ? this.lostFor[a.slot] + 1 : 0;
      const lost = this.lostFor[a.slot] > 20;
      if (lost && !a.lost) this.emit("lost", a.slot, a);
      a.lost = lost;
    }
  }
}
