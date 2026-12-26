/**
 * One battle: the water, everything floating on it, the captains, the shots,
 * the bathroom's own weather, your hand, and who has won. A fixed step of
 * 1/60 s and seeded chance, so the same hand makes the same battle.
 */
import { Body } from "./body";
import { type Kind, type Side, SPECS, type Spec, type Weapon } from "./kinds";
import { basin, type PlaceId } from "./places";
import { clamp, type Rng, rng, smooth } from "./random";
import { CELL, type Sample, Water } from "./water";
import { newWhale, stepWhale, type Whale } from "./whale";

export const STEP = 1 / 60;

/** Something under or in the water that doesn't move. */
export interface Mound {
  kind: "sponge" | "plate" | "bowl" | "cup" | "rock" | "stone" | "statue" | "dish";
  x: number;
  z: number;
  /** Half its length and width, and how high its top is over still water (below zero: under it). */
  rx: number;
  rz: number;
  top: number;
  turn?: number;
}

export interface Start {
  kind: Kind;
  x: number;
  z: number;
  /** Which way it faces, in turns: 0 away from you, 0.5 towards you. */
  face?: number;
  side?: Side;
}

export interface Wave_ {
  /** Seconds into the battle, or "clear" once those before are sunk. */
  at: number | "clear";
  ships: Start[];
}

export interface Forces {
  tap?: { x: number; z: number; on: number; off: number; from?: number; hot?: boolean };
  gale?: { x: number; z: number; dx: number; dz: number; on: number; off: number; from?: number };
  /** The plughole. `from` is when it opens, or -1 for when the plug is pulled. */
  drain?: { x: number; z: number; from: number; rate: number };
  fog?: { x: number; z: number; r: number }[];
  /** The dog: laps, pats the water and shakes itself. */
  dog?: { x: number; z: number; every: number; from?: number };
  rain?: number;
  /** Fountain jets that fall on the water. */
  jets?: { x: number; z: number; on: number; off: number }[];
  /** Water going round, in units a second at mid radius. */
  swirl?: number;
  /** Waves rolling in from the open sea: height, seconds between, waves in a set. */
  sea?: { high: number; every: number; set: number };
}

export type Goal =
  | { type: "sink" }
  | { type: "escort"; need: number; x: number; z: number; r: number }
  | { type: "stop"; let: number; z: number }
  | { type: "plug"; x: number; z: number; homeZ: number }
  | { type: "last"; seconds: number }
  | { type: "whale" };

export interface BattleDef {
  id: string;
  place: PlaceId;
  name: string;
  /** One line, said before it starts. */
  brief: string;
  goal: Goal;
  /** Always there: ships that come with this battle whatever the fleet. */
  lent?: Start[];
  /** Where the fleet you picked starts. */
  berths: { x: number; z: number; face?: number }[];
  things?: Start[];
  waves: Wave_[];
  mounds?: Mound[];
  forces?: Forces;
  /** Quick, in seconds. */
  par: number;
  trick: Trick;
  seed: number;
  /** Your crews are hardier than the pirates: 1 is even. */
  luck?: number;
  /** How hardy the pirates are, 1 is normal. */
  foes?: number;
}

export type Trick =
  | "wave-sink" // sink one with no shot in it
  | "sky-shot" // make a galleon fire at the ceiling
  | "double" // two sunk within 3 seconds
  | "surf-ram" // ram while surfing
  | "bomb-sink" // sink one with a bath bomb
  | "drain-sink" // let the plughole have one
  | "ice-hit" // hit one with an ice cube
  | "duck-hit" // the duck bumps one hard
  | "dry" // nobody ships any water
  | "still"; // use your hand fewer than so many times

export interface Ship {
  id: number;
  kind: Kind;
  side: Side;
  spec: Spec;
  body: Body;
  target: Ship | null;
  /** Seconds until each gun is ready, and left on its fuse (-1: not lit). */
  load: number[];
  fuse: number[];
  /** Where each gun points now, against its mount; and how high. */
  yaw: number[];
  lift: number[];
  burst: number[];
  /** How hard the engine is running, for the picture and the sound. */
  engine: number;
  /** Paddler and plunger: winding up (counts up), then striking (counts down). */
  windup: number;
  strike: number;
  rest: number;
  /** Harm by what hurt it last, for tricks. */
  shot: number;
  lastHurt: { by: string; at: number };
  gone: boolean;
  /** Its sinking has been counted. */
  down: boolean;
  /** Reached safety. */
  home: boolean;
  /** Bath bombs: seconds until it goes off, -1 while quiet. */
  fizz: number;
  /** Ice: how much is left. */
  melt: number;
  hold: number;
  born: number;
  bumped: number;
}

export interface Shot {
  live: boolean;
  kind: Weapon["shot"];
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  harm: number;
  from: Ship | null;
  side: Side;
}

export type EventKind =
  | "shot"
  | "fuse"
  | "hit"
  | "clang"
  | "plop"
  | "sink"
  | "ram"
  | "bump"
  | "boom"
  | "spawn"
  | "slam"
  | "thrash"
  | "slap"
  | "flick"
  | "swamp"
  | "home"
  | "trick"
  | "plug"
  | "dog"
  | "shake"
  | "whale"
  | "tap"
  | "gale"
  | "won"
  | "lost";

export interface Happening {
  kind: EventKind;
  x: number;
  y: number;
  z: number;
  /** How big, 0 to 1 or so. */
  size: number;
  note?: string;
}

export interface Hand {
  down: boolean;
  x: number;
  z: number;
  /** Where the finger is; the hand follows. */
  tx: number;
  tz: number;
  vx: number;
  vz: number;
  /** How long it has been held still, and how deep it leans. */
  hold: number;
  deep: number;
  /** Strength left, 0 to 1. */
  strength: number;
  strokes: number;
  /** Seconds since it came down. */
  since: number;
}

export const HAND = {
  /** Reach of the push, and of the lean. */
  r: 2.2,
  lean: 2.7,
  fast: 10,
  grip: 0.03,
  /** Deepest dent, and how fast it gets there. */
  deep: 2.1,
  sink: 3.4,
  tire: 0.62,
  rest: 0.42,
};

const w: Sample = { eta: 0, rise: 0, sx: 0, sz: 0, u: 0, w: 0, depth: 0 };
const TAU = Math.PI * 2;
const wrap = (a: number) => a - TAU * Math.round(a / TAU);

export class Battle {
  readonly water: Water;
  readonly ships: Ship[] = [];
  readonly shots: Shot[] = [];
  readonly hand: Hand = {
    down: false,
    x: 0,
    z: 0,
    tx: 0,
    tz: 0,
    vx: 0,
    vz: 0,
    hold: 0,
    deep: 0,
    strength: 1,
    strokes: 0,
    since: 0,
  };
  /** What happened since the picture last looked. The reader empties it. */
  events: Happening[] = [];
  time = 0;
  state: "on" | "won" | "lost" = "on";
  /** Seconds since it was decided. */
  over = 0;
  why = "";
  lost = 0;
  sunk = 0;
  escaped = 0;
  safe = 0;
  trick = false;
  /** Water level when at rest; drops when the plug is out. */
  level = 0;
  tapOn = 0;
  galeOn = 0;
  drainOn = 0;
  dogDo: { what: "rest" | "lap" | "pat" | "shake"; t: number; x: number; z: number } = {
    what: "rest",
    t: 0,
    x: 0,
    z: 0,
  };
  plugHeld = 0;
  whale: Whale | null = null;
  private nextWave = 0;
  private clearAt = 0;
  private ids = 0;
  private readonly r: Rng;
  private lastSunkAt = -99;
  seaPhase = -1;
  private seaLeft = 0;
  private seaRest = 3;

  constructor(
    readonly def: BattleDef,
    fleet: readonly Kind[],
  ) {
    this.r = rng(def.seed);
    this.water = new Water(basin(def.place, def.mounds ?? []));
    if (def.place === "sea") this.seaShore();
    const berths = def.berths;
    fleet.forEach((kind, i) => {
      if (i < berths.length) this.add({ kind, ...berths[i], side: "tin" });
    });
    for (const s of def.lent ?? []) this.add({ side: "tin", ...s });
    for (const s of def.things ?? []) this.add({ side: "none", ...s });
    this.dogDo.x = def.forces?.dog?.x ?? 0;
    this.dogDo.z = def.forces?.dog?.z ?? 0;
    this.spawnDue();
  }

  private seaShore() {
    // Swallow waves near the far edge so the sea looks endless.
    const { water } = this;
    water.calmed = true;
    for (let k = 0; k < water.nz; k++)
      for (let i = 0; i < water.nx; i++) {
        const z = water.z(k);
        const d = z - water.z0;
        if (d < 5) water.calm[k * water.nx + i] = 0.35 * (1 - d / 5);
      }
  }

  tell(kind: EventKind, x: number, y: number, z: number, size = 1, note?: string) {
    if (this.events.length < 200) this.events.push({ kind, x, y, z, size, note });
  }

  add(s: Start, drop = 0): Ship {
    const spec = SPECS[s.kind];
    const guns = spec.weapon?.guns.length ?? 0;
    const heading = Math.PI - (s.face ?? 0) * TAU;
    this.water.sample(s.x, s.z, w);
    const body = new Body(spec.hull, s.x, s.z, heading, w.eta + drop);
    const hardy =
      s.side === "tin" ? (this.def.luck ?? 1) : s.side === "none" ? 1 : 1.9 * (this.def.foes ?? 1);
    body.thirst = 1 / hardy;
    const ship: Ship = {
      id: this.ids++,
      kind: s.kind,
      side: s.side ?? "pirate",
      spec,
      body,
      target: null,
      load: Array.from({ length: guns }, () => (spec.weapon?.every ?? 0) * (0.35 + this.r() * 0.4)),
      fuse: new Array(guns).fill(-1),
      yaw: new Array(guns).fill(0),
      lift: new Array(guns).fill(0),
      burst: new Array(guns).fill(0),
      engine: 0,
      windup: 0,
      strike: 0,
      rest: 2 + this.r() * 2,
      shot: 0,
      lastHurt: { by: "", at: -99 },
      gone: false,
      down: false,
      home: false,
      fizz: -1,
      melt: 1,
      hold: 0,
      born: this.time,
      bumped: -9,
    };
    this.ships.push(ship);
    if (s.kind === "whale") this.whale = newWhale(ship);
    if (drop) this.tell("spawn", s.x, 0, s.z, 1, s.kind);
    return ship;
  }

  /** Ships still fighting on one side. */
  afloat(side: Side): Ship[] {
    return this.ships.filter((s) => s.side === side && !s.body.sunk && !s.gone && !s.home);
  }

  get wavesLeft() {
    return this.def.waves.length - this.nextWave;
  }

  // --- Your hand --------------------------------------------------------------

  touch(x: number, z: number) {
    const h = this.hand;
    h.down = true;
    h.x = h.tx = x;
    h.z = h.tz = z;
    h.vx = h.vz = 0;
    h.hold = 0;
    h.deep = 0;
    h.since = 0;
    h.strokes++;
  }
  move(x: number, z: number) {
    this.hand.tx = x;
    this.hand.tz = z;
  }
  lift() {
    const h = this.hand;
    if (!h.down) return;
    h.down = false;
    const v = Math.sqrt(h.vx * h.vx + h.vz * h.vz);
    if (v > 7) {
      this.tell("flick", h.x, 0.3, h.z, v / HAND.fast, `${h.vx.toFixed(2)},${h.vz.toFixed(2)}`);
      // The last of a fast stroke throws the water on ahead of the hand.
      const { strength } = h;
      this.water.push(
        h.x + h.vx * 0.1,
        h.z + h.vz * 0.1,
        h.vx,
        h.vz,
        HAND.r * 0.8,
        0.5 * power(strength),
      );
    } else if (h.since < 0.18 && h.deep < 0.8)
      h.deep = -1; // a tap: one quick slap
    else if (h.deep > 0.4) this.tell("slap", h.x, 0, h.z, h.deep / HAND.deep);
  }

  private stepHand(dt: number) {
    const h = this.hand;
    if (!h.down) {
      if (h.deep < 0) {
        h.deep += dt * 6;
        this.water.press(h.x, h.z, 1.7, 1.1 * power(h.strength));
        if (h.deep >= 0) {
          h.deep = 0;
          this.tell("slap", h.x, 0, h.z, 0.35);
        }
      } else h.deep = 0;
      h.strength = Math.min(1, h.strength + dt * HAND.rest);
      return;
    }
    h.since += dt;
    let vx = (h.tx - h.x) / 0.07;
    let vz = (h.tz - h.z) / 0.07;
    const v = Math.sqrt(vx * vx + vz * vz);
    if (v > HAND.fast) {
      vx *= HAND.fast / v;
      vz *= HAND.fast / v;
    }
    h.vx += (vx - h.vx) * 0.5;
    h.vz += (vz - h.vz) * 0.5;
    h.x += h.vx * dt;
    h.z += h.vz * dt;
    const { water } = this;
    if (water.roomAt(h.x, h.z) <= 0.05) {
      // Slide along the wall.
      h.x -= h.vx * dt;
      h.z -= h.vz * dt;
      h.vx *= 0.3;
      h.vz *= 0.3;
    }
    const speed = Math.sqrt(h.vx * h.vx + h.vz * h.vz);
    const p = power(h.strength);
    if (speed > 1.6) {
      h.hold = 0;
      h.deep = Math.max(0, h.deep - dt * 6);
      water.push(h.x, h.z, h.vx, h.vz, HAND.r, HAND.grip * p * smooth(1, 6, speed));
      // The hand itself parts the water a little.
      water.press(h.x, h.z, 1.1, 0.35 * p * smooth(2, 9, speed));
      h.strength = Math.max(0, h.strength - dt * HAND.tire * (0.3 + 0.7 * (speed / HAND.fast)));
    } else {
      h.hold += dt;
      if (h.hold > 0.1) {
        h.deep = Math.min(HAND.deep, h.deep + dt * HAND.sink);
        h.strength = Math.max(0, h.strength - dt * HAND.tire * 0.35);
      }
    }
    if (h.deep > 0) water.press(h.x, h.z, HAND.lean, h.deep * p);
  }

  // --- The step ---------------------------------------------------------------

  step() {
    const dt = STEP;
    this.time += dt;
    this.weather(dt);
    this.stepHand(dt);
    this.water.step(dt);
    for (const s of this.ships) {
      if (s.gone) continue;
      if (this.state === "on" || s.side === "tin") this.captain(s, dt);
      if (s.kind === "whale" && this.whale) stepWhale(this, this.whale, dt);
      const before = s.body.flood;
      if (s.kind !== "whale" || s.body.sunk) s.body.step(dt, this.water);
      if (s.body.flood - before > 0.02 * dt && s.body.swamped > 0) {
        s.lastHurt = {
          by: this.near(s, "duck", 5) ? "duck" : this.drained(s) ? "drain" : "wave",
          at: this.time,
        };
      }
      this.wash(s, dt);
      if (s.body.sunk && !s.down) this.sank(s);
      if (s.body.under > 9) s.gone = true;
    }
    this.bumps();
    this.fly(dt);
    this.spawnDue();
    this.judge(dt);
  }

  private near(s: Ship, kind: Kind, r: number) {
    return this.ships.some(
      (o) =>
        o.kind === kind &&
        !o.gone &&
        (o.body.x - s.body.x) ** 2 + (o.body.z - s.body.z) ** 2 < r * r,
    );
  }

  private drained(s: Ship) {
    const d = this.def.forces?.drain;
    return !!d && this.drainOn > 0 && (s.body.x - d.x) ** 2 + (s.body.z - d.z) ** 2 < 9;
  }

  /** A hull shoulders the water aside: bow waves, and rings from bobbing. */
  private wash(s: Ship, dt: number) {
    const b = s.body;
    if (b.wet < 0.05 || b.sunk || s.kind === "whale") return;
    const { hull } = s.spec;
    const down = clamp(-b.vy, -3, 6) * dt * hull.long * hull.wide * 0.3 * b.wet;
    const f =
      clamp(b.vx * b.r[2] + b.vz * b.r[8], -6, 6) * dt * hull.wide * hull.draft * 0.42 * b.wet;
    const reach = hull.long * 0.42;
    const r = Math.max(0.75, hull.wide * 0.6);
    this.water.pour(b.x + b.r[2] * reach, b.z + b.r[8] * reach, r, f + down * 0.5);
    this.water.pour(b.x - b.r[2] * reach, b.z - b.r[8] * reach, r, -f + down * 0.5);
  }

  private sank(s: Ship) {
    s.down = true;
    this.tell("sink", s.body.x, 0, s.body.z, s.spec.hull.long / 4, s.kind);
    if (s.side === "tin") this.lost++;
    if (s.side === "pirate") {
      this.sunk++;
      const { by, at } = s.lastHurt;
      const fresh = this.time - at < 4;
      if (s.shot < 0.02 && fresh && by === "wave") this.did("wave-sink");
      if (by === "bomb" && this.time - at < 14) this.did("bomb-sink");
      if (by === "drain" && fresh) this.did("drain-sink");
      if (this.time - this.lastSunkAt < 3) this.did("double");
      this.lastSunkAt = this.time;
    }
  }

  did(t: Trick) {
    if (this.trick || this.def.trick !== t || this.state !== "on") return;
    this.trick = true;
    this.tell("trick", 0, 0, 0, 1, t);
  }

  /** Water let in by a hit. Some at once, some through the hole. */
  hurt(s: Ship, harm: number, by: string) {
    if (!s.spec.hull.sinks || s.body.sunk) return;
    let h = s.side === "tin" ? harm / (this.def.luck ?? 1) : harm / (this.def.foes ?? 1);
    if (s.kind === "whale" && by !== "bomb") h *= this.whale?.mood === "stun" ? 0.4 : 0.1;
    // The Leviathan is all one tank: it takes everything at once.
    const now = s.kind === "whale" ? 1 : 0.45;
    s.body.flood = Math.min(1, s.body.flood + h * now);
    s.body.leak += h * (1 - now);
    if (by === "shot") s.shot += h;
    if (by !== "shot" || this.time - s.lastHurt.at > 2) s.lastHurt = { by, at: this.time };
    if (s.body.flood >= 1) s.body.sunk = true;
  }

  // --- The bathroom's weather -------------------------------------------------

  private weather(dt: number) {
    const f = this.def.forces;
    if (!f) return;
    const { water, time } = this;
    const cycle = (on: number, off: number, from = 0) => {
      const t = time - from;
      return t >= 0 && t % (on + off) < on;
    };
    if (f.tap) {
      const on = cycle(f.tap.on, f.tap.off, f.tap.from ?? 6) && this.state === "on";
      if (on && this.tapOn === 0) this.tell("tap", f.tap.x, 2, f.tap.z);
      this.tapOn = clamp(this.tapOn + (on ? dt * 2 : -dt * 2), 0, 1);
      if (this.tapOn > 0) {
        // The stream lands hard and shoves the water outwards; the overflow takes it away.
        water.press(
          f.tap.x,
          f.tap.z,
          1.9,
          1.5 * this.tapOn + 0.5 * Math.sin(time * 11) * this.tapOn,
        );
        water.pour(f.tap.x, f.tap.z, 1.5, 5.5 * dt * this.tapOn);
        this.pushOut(f.tap.x, f.tap.z, 5, 3.2 * this.tapOn, 0.05);
      }
      const extra = this.mean() - this.level;
      if (extra > 0.02) this.shed(extra * dt * 0.8);
    }
    if (f.gale) {
      const g = f.gale;
      const on = cycle(g.on, g.off, g.from ?? 8);
      if (on && this.galeOn === 0) this.tell("gale", g.x, 3, g.z);
      this.galeOn = clamp(this.galeOn + (on ? dt * 1.2 : -dt * 1.2), 0, 1);
      if (this.galeOn > 0) {
        const l = Math.hypot(g.dx, g.dz);
        const ax = g.dx / l;
        const az = g.dz / l;
        // Ripples run down the gale; ships feel it on everything above the water.
        for (let d = 2; d < 20; d += 3) {
          const x = g.x + ax * d;
          const z = g.z + az * d;
          if (water.roomAt(x, z) > 0) water.push(x, z, ax * 2.6, az * 2.6, 2.6, 0.03 * this.galeOn);
        }
        for (const s of this.ships) {
          if (s.gone || s.body.sunk) continue;
          const px = s.body.x - g.x;
          const pz = s.body.z - g.z;
          const along = px * ax + pz * az;
          const off = Math.abs(px * az - pz * ax);
          if (along < 0 || along > 22 || off > 4) continue;
          const k =
            this.galeOn *
            (1 - off / 4) *
            dt *
            (0.5 + s.spec.top * 0.42) *
            (s.kind === "duck" ? 0.35 : 1);
          s.body.kick(ax * k, 0, az * k, 0, s.spec.top * 0.5, 0);
        }
      }
    }
    if (f.drain && (f.drain.from < 0 ? this.pulled : time > f.drain.from)) {
      const d = f.drain;
      if (this.drainOn === 0) this.tell("plug", d.x, 0, d.z);
      // With the plug just pulled it only draws half as hard: there's a tug on a chain beside it.
      this.drainOn = Math.min(d.from < 0 ? 0.6 : 1, this.drainOn + dt * (d.from < 0 ? 0.06 : 0.3));
      const out = -water.pour(d.x, d.z, 1.1, -d.rate * dt * this.drainOn);
      water.drained += out;
      // Weak enough there for the tug to crawl clear on her own engine.
      const pull = d.from < 0 ? 0.4 : 1;
      this.pushRound(d.x, d.z, 9, 2.7 * this.drainOn * pull, 0.018);
      for (const s of this.ships) {
        if (s.gone || s.body.sunk) continue;
        const dx = s.body.x - d.x;
        const dz = s.body.z - d.z;
        const r = Math.hypot(dx, dz) + 0.01;
        if (r < 7)
          s.body.kick(
            (-dx / r) * dt * (1 - r / 7) * 1.7 * pull * this.drainOn,
            0,
            (-dz / r) * dt * (1 - r / 7) * 1.7 * pull * this.drainOn,
            0,
            -0.3,
            0,
          );
        // On the plug's chain the tug can't go down the hole, only be dragged about by it.
        if (r < 1.5 && s.spec.hull.sinks && !(d.from < 0 && s.kind === "tug")) {
          s.body.flood = Math.min(1, s.body.flood + dt * 0.34 * this.drainOn ** 2);
          s.lastHurt = { by: "drain", at: time };
          if (s.body.flood >= 1) s.body.sunk = true;
        }
      }
    }
    if (f.swirl) this.pushRound(0, 0, 30, f.swirl, 0.012);
    for (const j of f.jets ?? []) {
      if (!cycle(j.on, j.off)) continue;
      water.press(j.x, j.z, 1.5, 0.9 + 0.35 * Math.sin(time * 9 + j.x));
      this.pushOut(j.x, j.z, 3.2, 2.2, 0.04);
    }
    if (f.rain && this.r() < f.rain * dt) {
      const x = (this.r() - 0.5) * water.nx * CELL;
      const z = (this.r() - 0.5) * water.nz * CELL;
      if (water.roomAt(x, z) > 0.5) water.pour(x, z, 0.6, 0.05);
    }
    if (f.dog) this.dog(f.dog, dt);
    if (f.sea) this.sea(f.sea, dt);
  }

  private mean(): number {
    // The level in a few quiet spots is enough.
    const { water } = this;
    let sum = 0;
    let m = 0;
    for (let c = water.nx * 2 + 3; c < water.n; c += 97)
      if (!water.wall[c] && water.h[c] > 0.3) {
        sum += water.h[c] + water.bed[c];
        m++;
      }
    return sum / Math.max(1, m);
  }

  private shed(d: number) {
    const { water } = this;
    for (let c = 0; c < water.n; c++) if (!water.wall[c] && water.h[c] > d) water.h[c] -= d;
  }

  private pushOut(x: number, z: number, r: number, v: number, k: number) {
    for (let a = 0; a < 8; a++) {
      const cx = Math.cos((a * TAU) / 8);
      const cz = Math.sin((a * TAU) / 8);
      if (this.water.roomAt(x + cx * r * 0.5, z + cz * r * 0.5) > 0)
        this.water.push(x + cx * r * 0.5, z + cz * r * 0.5, cx * v, cz * v, r * 0.45, k);
    }
  }

  private pushRound(x: number, z: number, r: number, v: number, k: number) {
    const { water } = this;
    const { nx } = water;
    for (let q = 1; q < water.nz - 1; q++)
      for (let i = 1; i < nx - 1; i++) {
        const c = q * nx + i;
        if (water.wall[c]) continue;
        const dx = water.x(i) - x;
        const dz = water.z(q) - z;
        const d = Math.sqrt(dx * dx + dz * dz) + 0.3;
        if (d > r) continue;
        const go = v * Math.min(1, d / 1.6) * Math.min(1, 3 / d);
        water.u[c] += ((-dz / d) * go - water.u[c]) * k;
        water.w[c] += ((dx / d) * go - water.w[c]) * k;
      }
  }

  private dog(d: NonNullable<Forces["dog"]>, dt: number) {
    const a = this.dogDo;
    a.t += dt;
    if (a.what === "rest") {
      if (this.time > (d.from ?? 6) && a.t > d.every) {
        const roll = this.r();
        a.what = roll < 0.4 ? "lap" : roll < 0.8 ? "pat" : "shake";
        a.t = 0;
        const { x, z } = this.before(
          d,
          2 + this.r() * (a.what === "lap" ? 2 : 6),
          (this.r() - 0.5) * 7,
        );
        a.x = x;
        a.z = z;
        this.tell("dog", a.x, 0, a.z, 1, a.what);
      }
      return;
    }
    if (a.what === "lap") {
      // Each lick draws the water in, and it wobbles back.
      const beat = Math.sin(a.t * 14);
      if (a.t > 0.7) {
        this.water.press(a.x, a.z, 1.5, 0.5 * beat);
        this.pushIn(a.x, a.z, 4.5, 2.2, 0.03);
      }
      if (a.t > 4) this.dogRest();
    } else if (a.what === "pat") {
      // The paw goes up for a second, then comes down.
      if (a.t > 1.1 && a.t < 1.4) this.water.press(a.x, a.z, 2.6, 2.3);
      if (a.t - dt <= 1.1 && a.t > 1.1) {
        this.tell("slam", a.x, 0, a.z, 1);
        for (const s of this.ships)
          if (!s.gone && Math.hypot(s.body.x - a.x, s.body.z - a.z) < 1.5) {
            s.body.vy -= 4;
            this.hurt(s, 0.25, "dog");
          }
      }
      if (a.t > 2.2) this.dogRest();
    } else {
      if (a.t > 0.8 && a.t < 2.6 && this.r() < 0.5) {
        const { x, z } = this.before(d, 1 + this.r() * 11, (this.r() - 0.5) * 12);
        if (this.water.roomAt(x, z) > 0.4) {
          this.water.press(x, z, 1, 1.6);
          this.tell("plop", x, 0, z, 0.5);
        }
      }
      if (a.t > 3.2) this.dogRest();
    }
  }
  /** A spot so far out in front of the dog, and so far to one side. He faces the middle. */
  private before(d: { x: number; z: number }, out: number, across: number) {
    const l = Math.hypot(d.x, d.z) || 1;
    const fx = -d.x / l;
    const fz = -d.z / l;
    return { x: d.x + fx * out + fz * across, z: d.z + fz * out - fx * across };
  }
  private dogRest() {
    this.dogDo.what = "rest";
    this.dogDo.t = 0;
  }
  private pushIn(x: number, z: number, r: number, v: number, k: number) {
    this.pushOut(x, z, r, -v, k);
  }

  /** A set of swells comes in from the open sea, then a lull. */
  private sea(f: NonNullable<Forces["sea"]>, dt: number) {
    const { water } = this;
    if (this.seaPhase < 0) {
      this.seaRest -= dt;
      if (this.seaRest > 0) return;
      this.seaPhase = 0;
      if (this.seaLeft <= 0) this.seaLeft = f.set;
    }
    this.seaPhase += dt / 1.7;
    const t = this.seaPhase;
    if (t >= 1) {
      this.seaPhase = -1;
      this.seaLeft--;
      this.seaRest = this.seaLeft > 0 ? f.every : f.every * 2.6;
      return;
    }
    // Lift a line of water far out and send it in.
    const up = Math.sin(Math.PI * t) ** 2;
    const row = Math.floor(5.5 / CELL);
    for (let k = row; k < row + 4; k++)
      for (let i = 1; i < water.nx - 1; i++) {
        const c = k * water.nx + i;
        if (water.wall[c]) continue;
        const go = Math.sqrt(10 / Math.max(1, water.h[c])) * f.high * up;
        if (water.w[c] < go) water.w[c] += (go - water.w[c]) * 0.3;
        water.h[c] += f.high * up * dt * 1.4;
      }
  }

  // --- Captains ---------------------------------------------------------------

  private hidden(a: Ship, b: Ship): boolean {
    const fog = this.def.forces?.fog;
    if (!fog) return false;
    const d = Math.hypot(a.body.x - b.body.x, a.body.z - b.body.z);
    if (d < 3.6) return false;
    return fog.some(
      (f) =>
        Math.hypot(b.body.x - f.x, b.body.z - f.z) < f.r ||
        Math.hypot(a.body.x - f.x, a.body.z - f.z) < f.r,
    );
  }

  private seek(s: Ship): Ship | null {
    let best: Ship | null = null;
    let least = 1e9;
    for (const o of this.ships) {
      if (o.side === s.side || o.side === "none" || o.body.sunk || o.gone || o.home) continue;
      if (this.hidden(s, o)) continue;
      if (o.kind === "whale" && this.whale && !this.whale.open) continue;
      let d = Math.hypot(o.body.x - s.body.x, o.body.z - s.body.z);
      if (o === s.target) d *= 0.75;
      if (o.kind === "duckling") d *= 1.25;
      if (d < least) {
        least = d;
        best = o;
      }
    }
    return best;
  }

  private captain(s: Ship, dt: number) {
    const b = s.body;
    s.engine *= 1 - dt * 3;
    if (b.sunk) {
      s.fuse.fill(-1);
      return;
    }
    if (s.side === "none") {
      this.thing(s, dt);
      return;
    }
    if (s.kind === "whale" || s.home) return;
    if (Math.floor(this.time * 60 + s.id * 7) % 20 === 0) s.target = this.seek(s);
    const t = s.target;
    let gx = 0;
    let gz = 0;
    let want = 0; // throttle
    const face = { x: b.r[2], z: b.r[8] };
    const goal = this.def.goal;
    let far = 99;
    if (t) {
      gx = t.body.x - b.x;
      gz = t.body.z - b.z;
      far = Math.hypot(gx, gz) + 1e-6;
      gx /= far;
      gz /= far;
    }
    let aimX = gx;
    let aimZ = gz;
    if (s.kind === "duckling" && goal.type === "escort") {
      aimX = goal.x - b.x;
      aimZ = goal.z - b.z;
      const l = Math.hypot(aimX, aimZ) + 1e-6;
      aimX /= l;
      aimZ /= l;
      want = 1;
    } else if (s.side === "pirate" && goal.type === "stop") {
      // Runs for the way out, fighting whatever is in reach on the way.
      aimX = clamp(-b.x * 0.08, -0.4, 0.4);
      aimZ = -1;
      want = 1;
    } else if (s.kind === "tug" && goal.type === "plug") {
      const p = this.ships.find((o) => o.kind === "plug");
      const x = p ? p.body.x : goal.x;
      const z = p ? p.body.z : goal.z;
      aimX = (p ? 0 : x) - b.x;
      aimZ = (p ? goal.homeZ : z) - b.z;
      const l = Math.hypot(aimX, aimZ) + 1e-6;
      aimX /= l;
      aimZ /= l;
      want = l > 1 ? 1 : 0;
    } else if (goal.type === "whale" && s.side === "tin" && t?.kind !== "raft") {
      // Nobody goes near that thing. Hold off the beach, bow towards it.
      const w = this.whale?.ship.body;
      const back = 9 - b.z + (s.id - 1) * 0.6;
      const across = (s.id - 1) * 4.2 - b.x;
      const l = Math.hypot(across, back);
      if (l > 2.2) {
        aimX = across / l;
        aimZ = back / l;
        want = 1;
      } else if (w) {
        aimX = w.x - b.x;
        aimZ = w.z - b.z;
        const d = Math.hypot(aimX, aimZ) + 0.01;
        aimX /= d;
        aimZ /= d;
        want = 0;
      }
    } else if (t && s.spec.ram > 0) want = 1;
    else if (t && s.spec.keep) {
      const gap = far - s.spec.keep;
      want = clamp(gap * 0.6, -0.7, 1);
      if (s.spec.broadside && far < s.spec.keep * 1.45) {
        // Show the nearer side.
        const cross = face.x * gz - face.z * gx;
        const k = cross > 0 ? 1 : -1;
        aimX = gz * k + gx * clamp(gap * 0.2, -0.5, 0.6);
        aimZ = -gx * k + gz * clamp(gap * 0.2, -0.5, 0.6);
        want = 0.45;
      }
      if (s.kind === "paddler" && far < 12 && (s.windup > 0 || s.strike > 0 || s.rest <= 0)) {
        aimX = -gx;
        aimZ = -gz;
        want = 0;
      }
    } else if (!t && s.side === "tin" && goal.type !== "last") {
      // Nobody in sight: move up slowly.
      aimX = clamp(-b.x * 0.05, -0.3, 0.3);
      aimZ = b.z > 0 ? -1 : 0;
      want = b.z > 0 ? 0.4 : 0;
    }
    // Keep off walls, shallows, friends and the plughole.
    const { water } = this;
    const q = 0.8;
    let ex = 0;
    let ez = 0;
    const room = water.roomAt(b.x, b.z);
    if (room < 2.6) {
      const k = (2.6 - room) * 0.6;
      ex += (water.roomAt(b.x + q, b.z) - water.roomAt(b.x - q, b.z)) * k;
      ez += (water.roomAt(b.x, b.z + q) - water.roomAt(b.x, b.z - q)) * k;
    }
    for (const o of this.ships) {
      if (o === s || o.gone || o.body.sunk) continue;
      const dx = b.x - o.body.x;
      const dz = b.z - o.body.z;
      const d2 = dx * dx + dz * dz;
      const r =
        (o.spec.hull.long + s.spec.hull.long) * 0.55 +
        (o.kind === "duck" ? 1.5 : o.kind === "bomb" ? 1.8 : 0);
      if (d2 < r * r && !(s.spec.ram > 0 && o.side === "pirate")) {
        const d = Math.sqrt(d2) + 0.01;
        ex += (dx / d) * (1 - d / r) * 1.6;
        ez += (dz / d) * (1 - d / r) * 1.6;
      }
    }
    const dr = this.def.forces?.drain;
    if (dr && this.drainOn > 0) {
      const dx = b.x - dr.x;
      const dz = b.z - dr.z;
      const d = Math.hypot(dx, dz) + 0.01;
      if (d < 9) {
        ex += (dx / d) * (1 - d / 9) * 3;
        ez += (dz / d) * (1 - d / 9) * 3;
        want = Math.max(want, 1);
      }
    }
    aimX += ex;
    aimZ += ez;
    const al = Math.hypot(aimX, aimZ);
    if (al > 0.05) {
      aimX /= al;
      aimZ /= al;
      const turn = Math.atan2(face.z * aimX - face.x * aimZ, face.x * aimX + face.z * aimZ);
      if (b.wet > 0.15) {
        b.wy += clamp(turn * 1.6, -1, 1) * s.spec.helm * dt * 1.1;
        const go =
          want * Math.max(want < 0 ? 0.4 : 0.15, Math.cos(turn)) * s.spec.push * dt * b.wet;
        b.vx += face.x * go;
        b.vz += face.z * go;
        s.engine += (Math.abs(want) + 0.25 - s.engine) * dt * 5;
      }
    }
    if (s.kind === "paddler") this.paddle(s, t, far, dt);
    else if (s.kind === "plunger") this.plunge(s, t, far, dt);
    else if (s.kind === "layer") this.lay(s, t, far, dt);
    if (s.spec.weapon) this.gunners(s, s.spec.weapon, t, dt);
    if (s.kind === "fireboat") this.bail(s, dt);
  }

  /** The stern wheeler turns its back, winds up, and thrashes a wave at you. */
  private paddle(s: Ship, t: Ship | null, far: number, dt: number) {
    const b = s.body;
    if (s.strike > 0) {
      s.strike -= dt;
      const k = smooth(0, 0.3, s.strike) * b.wet;
      const x = b.x - b.r[2] * 2.7;
      const z = b.z - b.r[8] * 2.7;
      this.water.push(x, z, -b.r[2] * 9, -b.r[8] * 9, 2.2, 0.04 * k);
      b.vx += b.r[2] * dt * 2.2 * k;
      b.vz += b.r[8] * dt * 2.2 * k;
      if (s.strike <= 0) s.rest = 5.2 + this.r() * 1.6;
      return;
    }
    s.rest -= dt;
    if (s.windup > 0) {
      s.windup += dt;
      if (s.windup > 1.8) {
        s.windup = 0;
        s.strike = 0.85;
        this.tell("thrash", b.x, 0, b.z);
      }
      return;
    }
    if (!t || s.rest > 0 || far > 12) return;
    const back = -(b.r[2] * (t.body.x - b.x) + b.r[8] * (t.body.z - b.z)) / far;
    if (back > 0.93) {
      s.windup = dt;
      this.tell("fuse", b.x, 1, b.z, 1, "paddler");
    }
  }

  /** The barge hauls its plunger up, then drops it: a ring wave. */
  private plunge(s: Ship, t: Ship | null, far: number, dt: number) {
    const b = s.body;
    if (s.strike > 0) {
      s.strike -= dt;
      this.water.press(b.x + b.r[2] * 2.3, b.z + b.r[8] * 2.3, 2.5, 2.5 * clamp(b.upright, 0, 1));
      if (s.strike <= 0) {
        s.rest = 4.6 + this.r() * 1.5;
        this.tell("slam", b.x + b.r[2] * 2.3, 0, b.z + b.r[8] * 2.3, 0.8);
      }
      return;
    }
    s.rest -= dt;
    if (s.windup > 0) {
      s.windup += dt;
      if (s.windup > 1.6) {
        s.windup = 0;
        s.strike = 0.26;
      }
      return;
    }
    if (t && s.rest <= 0 && far < 8.5) {
      s.windup = dt;
      this.tell("fuse", b.x, 1, b.z, 1, "plunger");
    }
  }

  private lay(s: Ship, t: Ship | null, far: number, dt: number) {
    s.rest -= dt;
    const b = s.body;
    if (!t || s.rest > 0 || far > 13) return;
    if (this.ships.filter((o) => o.kind === "bomb" && !o.gone).length >= 7) return;
    s.rest = 8;
    const x = b.x - b.r[2] * 2.7;
    const z = b.z - b.r[8] * 2.7;
    if (this.water.roomAt(x, z) < 0.8) return;
    const m = this.add({ kind: "bomb", x, z, side: "none" }, 0.8);
    m.body.vx = b.vx - b.r[2] * 1.2 + (t.body.x - x) * 0.12;
    m.body.vz = b.vz - b.r[8] * 1.2 + (t.body.z - z) * 0.12;
  }

  /** The fireboat pumps friends dry. */
  private bail(s: Ship, dt: number) {
    for (const o of this.ships)
      if (
        o.side === "tin" &&
        !o.body.sunk &&
        Math.hypot(o.body.x - s.body.x, o.body.z - s.body.z) < 5
      ) {
        o.body.flood = Math.max(0, o.body.flood - dt * 0.014);
        o.body.leak = Math.max(0, o.body.leak - dt * 0.03);
      }
  }

  private gunners(s: Ship, weapon: Weapon, t: Ship | null, dt: number) {
    const b = s.body;
    const { r } = b;
    for (let i = 0; i < weapon.guns.length; i++) {
      const gun = weapon.guns[i];
      if (s.fuse[i] >= 0) {
        s.fuse[i] -= dt;
        if (s.fuse[i] < 0) this.fire(s, weapon, i);
        continue;
      }
      s.load[i] -= dt;
      if (!t) continue;
      const gx = b.x + r[0] * gun.at[0] + r[1] * gun.at[1] + r[2] * gun.at[2];
      const gz = b.z + r[6] * gun.at[0] + r[7] * gun.at[1] + r[8] * gun.at[2];
      const dx = t.body.x - gx;
      const dz = t.body.z - gz;
      const far = Math.hypot(dx, dz);
      const turn = wrap(Math.atan2(dx, dz) - b.heading - gun.aim);
      const aim = clamp(turn, -gun.arc, gun.arc);
      s.yaw[i] += clamp(aim - s.yaw[i], -dt * 2.4, dt * 2.4);
      if (far > weapon.range || Math.abs(turn - s.yaw[i]) > 0.13) continue;
      // How high to aim, if the deck were level.
      const v = weapon.fast;
      const up = weapon.shot === "torpedo" ? 0 : 0.5 * Math.asin(clamp((10 * far) / (v * v), 0, 1));
      s.lift[i] += (up - s.lift[i]) * Math.min(1, dt * 6);
      if (s.load[i] > 0 || Math.abs(s.lift[i] - up) > 0.06) continue;
      // Your crews hold fire until the deck comes level. Pirates light the fuse and hope.
      if (s.side === "tin" && b.upright < 0.965) continue;
      if (s.side === "pirate" && b.upright < 0.8) continue;
      if (s.side === "tin" && weapon.shot !== "jet" && this.blocked(s, t)) continue;
      s.fuse[i] = weapon.fuse + (weapon.guns.length > 1 ? (i >> 1) * 0.13 : 0);
      if (weapon.fuse > 0.4) this.tell("fuse", gx, b.y + 0.6, gz, 0.6, s.kind);
    }
  }

  /** A friend is in the way. */
  private blocked(s: Ship, t: Ship): boolean {
    const dx = t.body.x - s.body.x;
    const dz = t.body.z - s.body.z;
    const l2 = dx * dx + dz * dz;
    for (const o of this.ships) {
      if (o === s || o.side !== s.side || o.body.sunk || o.gone) continue;
      const k = ((o.body.x - s.body.x) * dx + (o.body.z - s.body.z) * dz) / l2;
      if (k < 0.1 || k > 0.95) continue;
      if (Math.hypot(o.body.x - s.body.x - dx * k, o.body.z - s.body.z - dz * k) < 0.7) return true;
    }
    return false;
  }

  private fire(s: Ship, weapon: Weapon, i: number) {
    const gun = weapon.guns[i];
    const b = s.body;
    const { r } = b;
    const a = gun.aim + s.yaw[i] + (this.r() - 0.5) * 0.05;
    const up = s.lift[i] + (this.r() - 0.5) * 0.03;
    const cl = Math.cos(up);
    // The barrel in the hull's axes, turned with the hull: roll the ship and you roll the shot.
    const lx = Math.sin(a) * cl;
    const ly = Math.sin(up);
    const lz = Math.cos(a) * cl;
    const dx = r[0] * lx + r[1] * ly + r[2] * lz;
    const dy = r[3] * lx + r[4] * ly + r[5] * lz;
    const dz = r[6] * lx + r[7] * ly + r[8] * lz;
    const y = gun.at[1] + s.spec.hull.draft - s.spec.hull.heft;
    const m = 0.55;
    const px = b.x + r[0] * gun.at[0] + r[1] * y + r[2] * gun.at[2] + dx * m;
    const py = b.y + r[3] * gun.at[0] + r[4] * y + r[5] * gun.at[2] + dy * m;
    const pz = b.z + r[6] * gun.at[0] + r[7] * y + r[8] * gun.at[2] + dz * m;
    let shot = this.shots.find((o) => !o.live);
    if (!shot) {
      shot = {
        live: false,
        kind: "pea",
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        harm: 0,
        from: null,
        side: "none",
      };
      this.shots.push(shot);
    }
    const v = weapon.fast;
    shot.live = true;
    shot.kind = weapon.shot;
    shot.x = px;
    shot.y = py;
    shot.z = pz;
    shot.vx = dx * v + b.vx * 0.5;
    shot.vy = dy * v;
    shot.vz = dz * v + b.vz * 0.5;
    shot.age = 0;
    shot.harm = weapon.harm;
    shot.from = s;
    shot.side = s.side;
    s.burst[i]++;
    const more = (weapon.burst ?? 1) > s.burst[i] % 1000;
    if (more) s.load[i] = 0.28;
    else {
      s.burst[i] = 0;
      s.load[i] = weapon.every * (0.9 + this.r() * 0.2);
    }
    if (weapon.shot !== "jet" || Math.floor(this.time * 8) !== Math.floor((this.time - 0.11) * 8))
      this.tell("shot", px, py, pz, weapon.shot === "cork" ? 1 : 0.5, weapon.shot);
    if (weapon.shot === "cork") b.kick(-dx * 0.22, 0, -dz * 0.22, 0, 0.5, 0);
    if (s.kind === "galleon" && dy > 0.88) this.did("sky-shot");
  }

  private fly(dt: number) {
    for (const p of this.shots) {
      if (!p.live) continue;
      p.age += dt;
      if (p.kind === "torpedo") {
        // Runs just under the surface and goes where the water goes.
        this.water.sample(p.x, p.z, w);
        p.vx += (w.u - p.vx * 0) * dt * 1.1 - w.sx * 6 * dt;
        p.vz += w.w * dt * 1.1 - w.sz * 6 * dt;
        const v = Math.hypot(p.vx, p.vz);
        const keep = 4.6 / Math.max(0.1, v);
        p.vx += p.vx * (keep - 1) * dt * 1.5;
        p.vz += p.vz * (keep - 1) * dt * 1.5;
        p.y = w.eta - 0.35;
        if (
          p.age > 5.5 ||
          this.water.roomAt(p.x, p.z) < 0.2 ||
          this.water.bedAt(p.x, p.z) > p.y - 0.1
        ) {
          p.live = false;
          this.tell("plop", p.x, w.eta, p.z, 0.6);
          continue;
        }
      } else p.vy -= 10 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (this.struck(p)) continue;
      if (p.kind === "torpedo") continue;
      this.water.sample(p.x, p.z, w);
      if (this.water.roomAt(p.x, p.z) < 0.05 && p.y < 3) {
        p.live = false;
        this.tell("clang", p.x, p.y, p.z, 0.3, "wall");
      } else if (p.y < w.eta) {
        p.live = false;
        if (w.depth > 0.1) {
          if (p.kind !== "jet") this.water.press(p.x, p.z, 0.8, p.kind === "cork" ? 1.4 : 0.8);
          this.tell(
            "plop",
            p.x,
            w.eta,
            p.z,
            p.kind === "cork" ? 0.8 : p.kind === "jet" ? 0.15 : 0.35,
          );
        }
      } else if (p.age > 6) p.live = false;
    }
  }

  private struck(p: Shot): boolean {
    for (const s of this.ships) {
      if (s === p.from || s.gone || s.body.sunk || (s.side === p.side && s.kind !== "duckling"))
        continue;
      if (s.side === p.side || s.kind === "bomb") continue;
      const b = s.body;
      const dx = p.x - b.x;
      const dy = p.y - b.y;
      const dz = p.z - b.z;
      const { hull, top } = s.spec;
      const reach = hull.long * 0.6 + top;
      if (dx * dx + dy * dy + dz * dz > reach * reach) continue;
      const { r } = b;
      const lx = r[0] * dx + r[3] * dy + r[6] * dz;
      const ly = r[1] * dx + r[4] * dy + r[7] * dz + hull.heft;
      const lz = r[2] * dx + r[5] * dy + r[8] * dz;
      const round = p.kind === "cork" ? 0.16 : 0.1;
      const t = Math.abs(lz) / (hull.long * 0.5);
      if (t > 1 + round || ly < -0.15 || ly > hull.draft + top) continue;
      if (Math.abs(lx) > hull.wide * 0.5 * (1 - hull.sharp * t * t * 0.6) + round) continue;
      // Above the deck there's rigging and air.
      if (ly > hull.deep + 0.1 && t > 0.62) continue;
      p.live = false;
      if (s.spec.hull.sinks) {
        this.hurt(s, p.harm, "shot");
        const k =
          p.kind === "torpedo" ? 0.5 : p.kind === "jet" ? 0.006 : p.kind === "cork" ? 0.07 : 0.03;
        b.kick(p.vx * k, 0, p.vz * k, dx * 0.4, Math.max(0, dy) * 0.4, dz * 0.4);
        if (p.kind === "torpedo") {
          this.water.press(p.x, p.z, 2, 2.2);
          b.vy += 1.2;
          this.tell("boom", p.x, 0.2, p.z, 0.6, "torpedo");
        }
        this.tell("hit", p.x, p.y, p.z, p.kind === "jet" ? 0.12 : p.harm * 5, s.kind);
      } else {
        b.kick(p.vx * 0.015, 0, p.vz * 0.015, 0, 0, 0);
        this.tell("clang", p.x, p.y, p.z, 0.4, s.kind);
      }
      return true;
    }
    return false;
  }

  // --- Things -----------------------------------------------------------------

  private thing(s: Ship, dt: number) {
    const b = s.body;
    if (s.kind === "bomb") {
      // Fizzes once it's been knocked about, then goes off as one big wave.
      if (s.fizz < 0) {
        for (const o of this.ships) {
          if (o.side === "none" || o.gone || o.body.sunk || o.kind === "whale") continue;
          const r = o.spec.hull.long * 0.5 + 0.75;
          if (this.time - s.born > 2.4 && Math.hypot(o.body.x - b.x, o.body.z - b.z) < r) {
            s.fizz = 0.9;
            this.tell("fuse", b.x, 0.4, b.z, 1, "bomb");
            break;
          }
        }
      } else {
        s.fizz -= dt;
        if (s.fizz <= 0) this.explode(s);
      }
    } else if (s.kind === "ice") {
      const hot = this.def.forces?.tap?.hot && this.tapOn > 0;
      s.melt -= dt * (hot ? 0.02 : 0.004);
      if (s.melt <= 0.15) s.gone = true;
    } else if (s.kind === "plug") {
      const tug = this.ships.find((o) => o.kind === "tug" && !o.body.sunk && !o.gone);
      if (!tug) return;
      // Towed on its chain.
      const dx = tug.body.x - tug.body.r[2] * 1.5 - b.x;
      const dz = tug.body.z - tug.body.r[8] * 1.5 - b.z;
      const d = Math.hypot(dx, dz) + 1e-6;
      if (d > 1.6) {
        const k = Math.min(6, (d - 1.6) * 5) * dt;
        b.kick((dx / d) * k * 2, 0, (dz / d) * k * 2, 0, 0, 0);
        tug.body.vx -= (dx / d) * k * 0.45;
        tug.body.vz -= (dz / d) * k * 0.45;
      }
    }
  }

  explode(s: Ship) {
    s.gone = true;
    const { x, z } = s.body;
    this.tell("boom", x, 0.2, z, 1, "bomb");
    this.water.press(x, z, 3, 9);
    this.pushOut(x, z, 3.2, 6.5, 0.35);
    for (const o of this.ships) {
      if (o === s || o.gone) continue;
      const dx = o.body.x - x;
      const dz = o.body.z - z;
      const d = Math.hypot(dx, dz) + 0.01;
      if (d > 3.6) continue;
      const k = 1 - d / 3.6;
      o.body.kick(
        (dx / d) * k * 5,
        k * 3.5,
        (dz / d) * k * 5,
        (-dx / d) * 0.4,
        -0.5,
        (-dz / d) * 0.4,
      );
      if (o.kind === "bomb" && o.fizz < 0) o.fizz = 0.25;
      if (o.kind !== "whale") this.hurt(o, 0.24 + k * 0.38, "bomb");
    }
  }

  // --- Bumping ----------------------------------------------------------------

  private bumps() {
    const { ships } = this;
    for (let i = 0; i < ships.length; i++) {
      const a = ships[i];
      if (a.gone || a.body.under > 0.6) continue;
      for (let j = i + 1; j < ships.length; j++) {
        const c = ships[j];
        if (c.gone || c.body.under > 0.6) continue;
        const dx = c.body.x - a.body.x;
        const dz = c.body.z - a.body.z;
        const reach = (a.spec.hull.long + c.spec.hull.long) * 0.5 + 0.2;
        if (dx * dx + dz * dz > reach * reach) continue;
        this.bump(a, c);
      }
    }
  }

  private bump(a: Ship, c: Ship) {
    const A = a.body;
    const C = c.body;
    const ra = a.spec.hull.wide * 0.46;
    const rc = c.spec.hull.wide * 0.46;
    const la = Math.max(0, a.spec.hull.long * 0.5 - ra);
    const lc = Math.max(0, c.spec.hull.long * 0.5 - rc);
    // Nearest spots on the two keel lines.
    const ux = A.r[2] * la;
    const uz = A.r[8] * la;
    const vx = C.r[2] * lc;
    const vz = C.r[8] * lc;
    const wx = A.x - C.x;
    const wz = A.z - C.z;
    const aa = ux * ux + uz * uz + 1e-6;
    const bb = ux * vx + uz * vz;
    const cc = vx * vx + vz * vz + 1e-6;
    const dd = ux * wx + uz * wz;
    const ee = vx * wx + vz * wz;
    const den = aa * cc - bb * bb;
    let s = den > 1e-4 ? clamp((bb * ee - cc * dd) / den, -1, 1) : 0;
    let t = clamp((bb * s + ee) / cc, -1, 1);
    s = clamp((bb * t - dd) / aa, -1, 1);
    t = clamp((bb * s + ee) / cc, -1, 1);
    const px = A.x + ux * s;
    const pz = A.z + uz * s;
    const qx = C.x + vx * t;
    const qz = C.z + vz * t;
    let nx = qx - px;
    let nz = qz - pz;
    const d = Math.hypot(nx, nz);
    const gap = ra + rc - d;
    if (gap <= 0) return;
    if (Math.abs(A.y - C.y) > 1.3 + (a.kind === "duck" || c.kind === "duck" ? 2 : 0)) return;
    if (d > 1e-4) {
      nx /= d;
      nz /= d;
    } else {
      nx = 1;
      nz = 0;
    }
    const hx = px + nx * ra;
    const hz = pz + nz * ra;
    const share = C.m / (A.m + C.m);
    A.x -= nx * gap * share * 0.5;
    A.z -= nz * gap * share * 0.5;
    C.x += nx * gap * (1 - share) * 0.5;
    C.z += nz * gap * (1 - share) * 0.5;
    const ax = hx - A.x;
    const az = hz - A.z;
    const cx = hx - C.x;
    const cz = hz - C.z;
    const rel =
      (C.vx + C.wy * cz - A.vx - A.wy * az) * nx + (C.vz - C.wy * cx - A.vz + A.wy * ax) * nz;
    if (rel >= 0) return;
    const hit = -rel;
    const j = (hit * 1.25) / (1 / A.m + 1 / C.m);
    A.kick((-nx * j) / A.m, 0, (-nz * j) / A.m, ax * 0.7, 0.15, az * 0.7);
    C.kick((nx * j) / C.m, 0, (nz * j) / C.m, cx * 0.7, 0.15, cz * 0.7);
    if (hit > 0.7) this.rammed(a, c, hit, hx, hz, nx, nz);
  }

  private rammed(a: Ship, c: Ship, hit: number, x: number, z: number, nx: number, nz: number) {
    const quiet = this.time - Math.max(a.bumped, c.bumped) < 0.25;
    a.bumped = c.bumped = this.time;
    if (!quiet) this.tell("bump", x, 0.3, z, clamp(hit / 4, 0, 1), `${a.kind},${c.kind}`);
    for (const [s, o, sx, sz] of [
      [a, c, nx, nz],
      [c, a, -nx, -nz],
    ] as const) {
      // s runs into o. Only a bow does harm.
      const bow = s.body.r[2] * sx + s.body.r[8] * sz;
      if (o.side === "none") continue;
      if (s.side === o.side) continue;
      if (s.spec.ram > 0 && s.side !== "none" && bow > 0.45 && hit > 0.9) {
        const surf = hit > 2.3;
        this.hurt(o, clamp((hit - 0.5) * 0.2, 0.06, 0.62) * s.spec.ram, "ram");
        this.tell("ram", x, 0.3, z, clamp(hit / 3.5, 0.2, 1), o.kind);
        if (surf) this.did("surf-ram");
      } else if (s.kind === "ice" && hit > 0.8) {
        this.hurt(o, clamp((hit - 0.4) * 0.19, 0, 0.55), "ice");
        this.tell("ram", x, 0.3, z, clamp(hit / 3, 0.2, 1), "ice");
        if (o.side === "pirate" && hit > 1.2) this.did("ice-hit");
      } else if (s.kind === "duck" && hit > 1) {
        this.hurt(o, clamp((hit - 0.7) * 0.16, 0, 0.4), "duck");
        if (o.side === "pirate") this.did("duck-hit");
      } else if (s.side !== "none" && hit > 1.6)
        this.hurt(o, clamp((hit - 1.5) * 0.05, 0, 0.15), "bump");
    }
  }

  // --- Who comes when, who has won ----------------------------------------------

  private spawnDue() {
    if (this.state !== "on") return;
    const { waves } = this.def;
    while (this.nextWave < waves.length) {
      const next = waves[this.nextWave];
      if (next.at === "clear") {
        if (this.afloat("pirate").length) {
          this.clearAt = this.time;
          return;
        }
        if (this.time - this.clearAt < 1.6) return;
      } else if (this.time < next.at) return;
      const first = this.nextWave === 0;
      this.nextWave++;
      this.clearAt = this.time;
      for (const s of next.ships) this.add(s, first || s.kind === "whale" ? 0 : 1.6);
    }
  }

  private judge(dt: number) {
    if (this.state !== "on") {
      this.over += dt;
      return;
    }
    const { goal } = this.def;
    const tin = this.ships.filter((s) => s.side === "tin" && !s.body.sunk && !s.gone);
    const fighting = tin.filter((s) => s.kind !== "duckling");
    if (goal.type === "escort") {
      for (const s of tin)
        if (
          s.kind === "duckling" &&
          !s.home &&
          Math.hypot(s.body.x - goal.x, s.body.z - goal.z) < goal.r
        ) {
          s.home = true;
          this.safe++;
          this.tell("home", s.body.x, 0.5, s.body.z);
        }
      const left = tin.filter((s) => s.kind === "duckling" && !s.home).length;
      if (this.safe >= goal.need && left === 0) return this.end("won", "");
      if (this.safe + left < goal.need) return this.end("lost", "Too many ducklings went under.");
      if (!fighting.length && left === 0) return this.end("lost", "The fleet is on the bottom.");
      return;
    }
    if (!fighting.length) return this.end("lost", "Your fleet is on the bottom.");
    if (goal.type === "stop") {
      for (const s of this.ships)
        if (s.side === "pirate" && !s.gone && !s.body.sunk && s.body.z < goal.z) {
          s.gone = true;
          this.escaped++;
          this.tell("home", s.body.x, 0.5, s.body.z, 1, "escaped");
        }
      if (this.escaped > goal.let) return this.end("lost", "The convoy got away.");
      if (!this.wavesLeft && !this.afloat("pirate").length) return this.end("won", "");
    } else if (goal.type === "last") {
      if (this.time >= goal.seconds) return this.end("won", "");
    } else if (goal.type === "plug") {
      const tug = tin.find((s) => s.kind === "tug");
      if (!tug) return this.end("lost", "No tug, no plug.");
      const plug = this.ships.find((s) => s.kind === "plug");
      if (!plug) {
        const near = Math.hypot(tug.body.x - goal.x, tug.body.z - goal.z) < 1.9;
        this.plugHeld = clamp(this.plugHeld + (near ? dt : -dt * 0.5), 0, 2.5);
        if (this.plugHeld >= 2.5) {
          this.add({ kind: "plug", x: goal.x, z: goal.z, side: "none" });
          this.pulled = true;
          this.tell("plug", goal.x, 0, goal.z);
        }
      } else if (plug.body.z > goal.homeZ && tug.body.z > goal.homeZ - 1)
        return this.end("won", "");
    } else if (goal.type === "whale") {
      if (this.whale?.ship.body.sunk) return this.end("won", "");
    } else if (!this.wavesLeft && !this.afloat("pirate").length) this.end("won", "");
  }

  /** The plug is out (the "plug" goal), so the hole draws. */
  pulled = false;

  private end(state: "won" | "lost", why: string) {
    if (state === "won") {
      if (
        this.def.trick === "dry" &&
        this.ships.every((s) => s.side !== "tin" || (s.body.flood < 0.25 && !s.body.sunk))
      )
        this.did("dry");
      if (this.def.trick === "still" && this.hand.strokes <= 30) this.did("still");
    }
    this.state = state;
    this.why = why;
    this.tell(state, 0, 0, 0);
  }
}

export const power = (strength: number) => 0.12 + 0.88 * smooth(0, 0.3, strength);
