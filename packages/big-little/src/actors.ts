/** The others: things to ride, someone to chase, someone to duel, and the bakery cat. */
import type { Hero, Input } from "./hero";
import { type P3, Path } from "./path";
import { BODY, HUGE, NORMAL, type Size, STEP, TINY } from "./tuning";

export type Say = (type: string, more?: Record<string, unknown>) => void;

// --- Riding -------------------------------------------------------------------

export interface RideSpec {
  id: string;
  m: string;
  path: P3[];
  speed: number;
  /** How far to each side, and up and down, it can be steered. */
  wide: number;
  tall: number;
  /** In the way: distance along, side, up, radius. */
  rocks: [number, number, number, number][];
  /** Hoops worth flying through: the same, but welcome. */
  hoops?: [number, number, number, number][];
  /** Knocks it can take. */
  puffs: number;
  /** Jump makes it hop this high. */
  hop?: number;
  /** Where she sits above it. */
  seat: number;
  radius: number;
}

export class Ride {
  path: Path;
  s = 0;
  u = 0;
  v = 0;
  vu = 0;
  vv = 0;
  hopY = 0;
  hopV = 0;
  pace = 0.35;
  hurt = 0;
  puffs: number;
  won = new Set<number>();
  done = false;
  sunk = false;
  x = 0;
  y = 0;
  z = 0;
  dx = 0;
  dz = 1;
  dy = 0;
  lean = 0;
  private hits = new Set<number>();

  constructor(readonly spec: RideSpec) {
    this.path = new Path(spec.path);
    this.puffs = spec.puffs;
    this.put();
  }

  private put() {
    const a = this.path.at(this.s);
    // Right of the way it heads: the same as the camera's right.
    this.x = a.x - a.dz * this.u;
    this.z = a.z + a.dx * this.u;
    this.y = a.y + this.v + this.hopY;
    this.dx = a.dx;
    this.dz = a.dz;
    this.dy = a.dy;
  }

  step(input: Input, say: Say) {
    const { spec } = this;
    const dt = STEP;
    this.hurt = Math.max(0, this.hurt - dt);
    this.pace += ((this.hurt > 0 ? 0.45 : 1) - this.pace) * dt * 1.8;
    this.s += spec.speed * this.pace * dt;
    const side = input.mx * -this.dz + input.mz * this.dx;
    const ahead = input.mx * this.dx + input.mz * this.dz;
    const quick = spec.wide * 3.1;
    this.vu += (side * quick - this.vu) * Math.min(1, dt * 6);
    this.u += this.vu * dt;
    if (Math.abs(this.u) > spec.wide) {
      this.u = Math.sign(this.u) * spec.wide;
      this.vu *= -0.2;
    }
    if (spec.tall) {
      this.vv += (ahead * spec.tall * 2.4 - this.vv) * Math.min(1, dt * 4.5);
      this.v = Math.min(spec.tall, Math.max(-spec.tall, this.v + this.vv * dt));
    }
    if (spec.hop) {
      const g = 9 * spec.hop;
      if (input.jump && this.hopY <= 0) {
        this.hopV = Math.sqrt(2 * g * spec.hop);
        say("jump");
      }
      this.hopV -= g * dt;
      this.hopY = Math.max(0, this.hopY + this.hopV * dt);
      if (this.hopY <= 0) this.hopV = Math.max(0, this.hopV);
    }
    this.lean += (this.vu / quick - this.lean) * Math.min(1, dt * 7);
    this.put();
    for (const [i, [s, u, v, r]] of spec.rocks.entries()) {
      if (this.hits.has(i) || Math.abs(this.s - s) > r + spec.radius) continue;
      const d = Math.hypot(
        this.s - s,
        this.u - u,
        spec.tall || spec.hop ? this.v + this.hopY - v : 0,
      );
      if (d < r + spec.radius) {
        this.hits.add(i);
        this.hurt = 0.9;
        this.puffs--;
        this.vu = (this.u >= u ? 1 : -1) * quick * 0.9;
        say("bump", { x: this.x, y: this.y, z: this.z });
        if (this.puffs <= 0) this.sunk = true;
      }
    }
    for (const [i, [s, u, v, r]] of (spec.hoops ?? []).entries()) {
      if (this.won.has(i) || Math.abs(this.s - s) > spec.speed * dt * 1.2) continue;
      if (Math.hypot(this.u - u, this.v - v) < r) {
        this.won.add(i);
        say("hoop", { x: this.x, y: this.y, z: this.z });
      }
    }
    if (this.s >= this.path.length - 0.001) this.done = true;
  }
}

// --- Chasing ------------------------------------------------------------------

export interface Leg {
  path: P3[];
  closed: boolean;
  size: Size;
  /** Model and how tall it is. */
  m: string;
  tall: number;
  /** Speed when she is close behind, and when she has fallen back, as a share of her run. */
  near: number;
  far: number;
  /** How close is caught, in her heights. */
  grab: number;
  /** Seconds between things thrown in her way; 0 for none. */
  drop?: number;
}

export interface Litter {
  x: number;
  y: number;
  z: number;
  r: number;
  t: number;
  hit: boolean;
}

export class Runner {
  path: Path;
  s = 0;
  x = 0;
  y = 0;
  z = 0;
  dx = 0;
  dz = 1;
  v = 0;
  caught = false;
  litter: Litter[] = [];
  private since = 0;
  time = 0;

  constructor(
    readonly leg: Leg,
    from = 0,
  ) {
    this.path = new Path(leg.path, leg.closed);
    this.s = from;
    this.put();
  }
  private put() {
    const a = this.path.at(this.s);
    this.x = a.x;
    this.y = a.y;
    this.z = a.z;
    this.dx = a.dx;
    this.dz = a.dz;
  }
  step(h: Hero, say: Say) {
    if (this.caught) return;
    const dt = STEP;
    this.time += dt;
    const b = BODY[this.leg.size];
    const d = Math.hypot(h.x - this.x, h.z - this.z);
    // The longer it goes on, the more out of breath: nobody chases forever.
    const tired = Math.max(0.55, 1 - Math.max(0, this.time - 14) * 0.016);
    const share =
      d < b.h * 7
        ? this.leg.near
        : d > b.h * 18
          ? this.leg.far
          : (this.leg.near + this.leg.far) / 2;
    const want = b.run * share * tired;
    this.v += (want - this.v) * Math.min(1, dt * 3);
    this.s += this.v * dt;
    if (!this.leg.closed && this.s > this.path.length) this.s = this.path.length;
    this.put();
    if (this.leg.drop) {
      this.since += dt;
      if (this.since > this.leg.drop && d < b.h * 16) {
        this.since = 0;
        this.litter.push({ x: this.x, y: this.y, z: this.z, r: b.h * 0.24, t: 0, hit: false });
        say("drop", { x: this.x, y: this.y, z: this.z });
      }
    }
    for (const q of this.litter) {
      q.t += dt;
      if (q.hit || q.t < 0.25 || h.size !== this.leg.size || h.mode === "tumble") continue;
      if (
        Math.hypot(h.x - q.x, h.z - q.z) < q.r + h.r &&
        h.y < q.y + q.r * 1.4 &&
        h.y > q.y - b.h * 0.4
      ) {
        q.hit = true;
        h.knock(h.vx * 0.5, b.jump * 0.42, h.vz * 0.5);
        say("trip", { x: q.x, y: q.y, z: q.z });
      }
    }
    if (this.litter.length && this.litter[0].t > 9) this.litter.shift();
    if (h.size === this.leg.size && h.mode !== "tumble" && h.mode !== "held") {
      const dy = h.y + b.h * 0.5 - (this.y + this.leg.tall * 0.5);
      if (d < b.h * this.leg.grab && Math.abs(dy) < b.h * 0.9) {
        this.caught = true;
        say("caught", { x: this.x, y: this.y, z: this.z });
      }
    }
  }
}

// --- Duelling -----------------------------------------------------------------

export type DuelState =
  "enter" | "stalk" | "wind" | "lunge" | "stamp" | "stuck" | "reel" | "beaten";

export interface DuelSpec {
  m: string;
  /** Middle of the ground they fight on, how far it goes, and its height. */
  x: number;
  y: number;
  z: number;
  r: number;
  /** Solid hits needed at each size. */
  need: [number, number, number];
  /** Seconds before it answers a change of size. */
  reply: number;
  /** How much slower or faster than usual its lunge is. */
  pace: number;
  stamps: boolean;
}

/**
 * A duel through all three sizes. The rival copies every change of size, but
 * only after a beat, and that beat belongs to her.
 */
export class Duel {
  x: number;
  y: number;
  z: number;
  size: Size = NORMAL;
  /** Height as drawn, catching up like hers does. */
  shown: number;
  face = Math.PI;
  state: DuelState = "enter";
  t = 0;
  hits: [number, number, number] = [0, 0, 0];
  ring = 0;
  ringOn = false;
  private lx = 0;
  private lz = 1;
  private late = 0;
  private round = 0;
  private kx = 0;
  private kz = 0;
  private struck = false;
  /** Last thing that hurt it, for the words on screen. */
  how = "";

  constructor(readonly spec: DuelSpec) {
    this.x = spec.x;
    this.y = spec.y;
    this.z = spec.z - spec.r * 0.5;
    this.shown = this.tall;
  }
  get tall() {
    return BODY[this.size].h * 1.55;
  }
  get wide() {
    return BODY[this.size].r * 1.9;
  }
  get beaten() {
    return this.state === "beaten";
  }
  left(size: Size) {
    return this.spec.need[size] - this.hits[size];
  }

  private set(state: DuelState) {
    this.state = state;
    this.t = 0;
  }

  private hit(h: Hero, size: Size, how: string, say: Say) {
    if (this.state === "reel" || this.beaten) return;
    const counts = this.left(size) > 0;
    this.how = how;
    if (counts) this.hits[size]++;
    const d = Math.hypot(this.x - h.x, this.z - h.z) || 1;
    const b = BODY[this.size];
    this.kx = ((this.x - h.x) / d) * b.run * 1.5;
    this.kz = ((this.z - h.z) / d) * b.run * 1.5;
    this.ringOn = false;
    say(counts ? "duelhit" : "glance", {
      x: this.x,
      y: this.y + this.tall * 0.6,
      z: this.z,
      how,
      size,
    });
    if (this.spec.need.every((n, i) => this.hits[i] >= n)) {
      this.set("beaten");
      say("beaten", { x: this.x, y: this.y, z: this.z });
    } else this.set("reel");
  }

  step(h: Hero, say: Say): boolean {
    const dt = STEP;
    this.t += dt;
    const gap = Math.log(this.tall / this.shown);
    this.shown *= Math.exp(gap * Math.min(1, dt * 11));
    if (this.beaten) {
      this.x += this.kx * dt;
      this.z += this.kz * dt;
      this.kx *= 0.95;
      this.kz *= 0.95;
      return false;
    }
    const b = BODY[this.size];
    const dx = h.x - this.x;
    const dz = h.z - this.z;
    const d = Math.hypot(dx, dz) || 1e-6;
    // Answering her size, a beat late.
    if (h.size !== this.size) {
      this.late += dt;
      if (
        this.late > this.spec.reply &&
        this.state !== "lunge" &&
        this.state !== "reel" &&
        this.state !== "stuck"
      ) {
        this.size = h.size;
        this.late = 0;
        this.ringOn = false;
        this.set("stalk");
        say("match", { x: this.x, y: this.y, z: this.z, size: this.size });
      }
    } else this.late = 0;

    // What she does to it.
    const touch = d < this.wide + h.r * 1.15;
    const below = h.y - this.y;
    for (const e of h.events) {
      if (
        e.type === "size" &&
        e.to > e.from &&
        d < this.wide * 1.35 + h.r &&
        this.size >= e.to &&
        below < this.tall * 0.5
      ) {
        this.hit(h, e.to, "flip", say);
        return false;
      }
      if (e.type === "land" && (e.heavy || e.power > 1.05) && h.size >= this.size) {
        const near = d < this.wide + BODY[h.size].h * 1.25;
        if (near && (this.state === "stuck" || h.size > this.size)) {
          this.hit(h, h.size, "slam", say);
          return false;
        }
      }
    }
    const hittable = h.mode !== "tumble" && h.mode !== "held";
    if (hittable && h.size === this.size && touch && below < this.tall * 1.05) {
      const toward = -(h.vx * dx + h.vz * dz) / d;
      if (h.vy < -0.2 * b.jump && below > this.tall * 0.55) {
        h.vy = b.jump * 0.95;
        if (this.state === "stuck" || this.state === "wind") {
          this.hit(h, h.size, "stomp", say);
          return false;
        }
        say("boing", { x: h.x, y: h.y, z: h.z });
      } else if (this.state === "stuck" && toward > b.run * 0.45) {
        this.hit(h, h.size, "shove", say);
        h.vx = (dx / d) * b.run * 0.5;
        h.vz = (dz / d) * b.run * 0.5;
        return false;
      } else if (h.speed > b.run * 1.45 && toward > b.run && this.state !== "lunge") {
        this.hit(h, h.size, "ram", say);
        return false;
      }
    }

    const turn = (rate: number) => {
      let da = Math.atan2(dx, dz) - this.face;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      this.face += Math.max(-rate * dt, Math.min(rate * dt, da));
    };
    let hurt = false;
    switch (this.state) {
      case "enter":
        turn(4);
        if (this.t > 1) this.set("stalk");
        break;
      case "stalk": {
        turn(6);
        const far = d > b.h * 9;
        const v = b.run * (far ? Math.min(4, 0.8 + d / (b.h * 12)) : 0.5);
        if (d > this.wide * 1.6) {
          this.x += Math.sin(this.face) * v * dt;
          this.z += Math.cos(this.face) * v * dt;
        }
        if (this.t > 0.75 && d < b.h * 5.2) {
          this.round++;
          const next: DuelState = this.spec.stamps && this.round % 3 === 0 ? "stamp" : "wind";
          this.set(next);
          say(next === "stamp" ? "stampwind" : "wind", {
            x: this.x,
            y: this.y,
            z: this.z,
            size: this.size,
          });
        }
        break;
      }
      case "wind":
        if (this.t < 0.52) turn(5);
        if (this.t > 0.74) {
          this.lx = Math.sin(this.face);
          this.lz = Math.cos(this.face);
          this.struck = false;
          this.set("lunge");
          say("lunge", { x: this.x, y: this.y, z: this.z, size: this.size });
        }
        break;
      case "lunge": {
        const v = b.run * 1.75 * this.spec.pace;
        this.x += this.lx * v * dt;
        this.z += this.lz * v * dt;
        if (!this.struck && d < this.wide + h.r && hittable) {
          if (h.size === this.size && below < this.tall * 0.72) {
            this.struck = true;
            h.knock(this.lx * b.run * 1.2, b.jump * 0.62, this.lz * b.run * 1.2);
            say("ouch", { x: h.x, y: h.y, z: h.z });
            hurt = true;
          } else if (h.size > this.size) {
            this.struck = true;
            this.set("stuck");
            say("clang", { x: this.x, y: this.y, z: this.z });
          }
        }
        if (this.state === "lunge" && this.t > 0.62) {
          this.set("stuck");
          say("clang", { x: this.x, y: this.y, z: this.z });
        }
        break;
      }
      case "stamp":
        if (this.t > 0.7 && !this.ringOn) {
          this.ringOn = true;
          this.struck = false;
          this.ring = this.wide;
          say("stamp", { x: this.x, y: this.y, z: this.z, size: this.size });
        }
        if (this.ringOn) {
          this.ring += b.h * 6.5 * dt;
          const low = below < b.h * 0.22;
          if (
            !this.struck &&
            h.size === this.size &&
            hittable &&
            low &&
            Math.abs(d - this.ring) < b.h * 0.32
          ) {
            this.struck = true;
            h.knock((dx / d) * b.run, b.jump * 0.6, (dz / d) * b.run);
            say("ouch", { x: h.x, y: h.y, z: h.z });
            hurt = true;
          }
          if (this.ring > b.h * 5.6) {
            this.ringOn = false;
            this.set("stuck");
          }
        }
        break;
      case "stuck":
        if (this.t > 1.7) this.set("stalk");
        break;
      case "reel":
        this.x += this.kx * dt;
        this.z += this.kz * dt;
        this.kx *= 0.94;
        this.kz *= 0.94;
        if (this.t > 1.1) this.set("stalk");
        break;
    }
    const ax = this.x - this.spec.x;
    const az = this.z - this.spec.z;
    const a = Math.hypot(ax, az);
    if (a > this.spec.r) {
      this.x = this.spec.x + (ax / a) * this.spec.r;
      this.z = this.spec.z + (az / a) * this.spec.r;
    }
    return hurt;
  }
}

// --- The cat ------------------------------------------------------------------

export type CatState = "doze" | "prowl" | "watch" | "pounce" | "carry" | "purr" | "hide";

export class Cat {
  x: number;
  y: number;
  z: number;
  face = 0;
  state: CatState = "prowl";
  t = 0;
  v = 0;
  private path: Path;
  private s = 0;
  private home: P3;

  constructor(
    beat: P3[],
    readonly zone: { x0: number; x1: number; z0: number; z1: number; y0: number; y1: number },
    /** Places it can't get a paw into: x, z, radius. */
    readonly cover: [number, number, number][],
  ) {
    this.path = new Path(beat, true);
    this.home = beat[0];
    [this.x, this.y, this.z] = beat[0];
  }
  private set(s: CatState) {
    if (this.state === s) return;
    this.state = s;
    this.t = 0;
  }
  hidden(h: Hero) {
    return this.cover.some(([x, z, r]) => Math.hypot(h.x - x, h.z - z) < r);
  }
  /** True when it has her. */
  step(h: Hero, say: Say): boolean {
    const dt = STEP;
    this.t += dt;
    const dx = h.x - this.x;
    const dz = h.z - this.z;
    const d = Math.hypot(dx, dz) || 1e-6;
    const q = this.zone;
    const inside =
      h.x > q.x0 && h.x < q.x1 && h.z > q.z0 && h.z < q.z1 && h.y >= q.y0 && h.y < q.y1;
    const turnTo = (a: number, rate: number) => {
      let da = a - this.face;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      this.face += Math.max(-rate * dt, Math.min(rate * dt, da));
    };
    const walk = (x: number, z: number, v: number) => {
      const ex = x - this.x;
      const ez = z - this.z;
      const e = Math.hypot(ex, ez);
      turnTo(Math.atan2(ex, ez), 7);
      this.v += (v - this.v) * Math.min(1, dt * 8);
      const go = Math.min(e, this.v * dt);
      this.x += (ex / (e || 1)) * go;
      this.z += (ez / (e || 1)) * go;
      return e;
    };
    if (this.state === "carry") return false;
    if (h.size === HUGE && d < 30) {
      if (this.state !== "hide") say("catflee", { x: this.x, y: this.y, z: this.z });
      this.set("hide");
      walk(this.home[0], this.home[2], 3.4);
      return false;
    }
    if (h.size === NORMAL && inside) {
      if (this.state === "pounce" || this.state === "watch")
        say("catstop", { x: this.x, y: this.y, z: this.z });
      this.set("purr");
      this.v = 0;
      turnTo(Math.atan2(dx, dz), 3);
      return false;
    }
    if (this.state === "purr" || this.state === "hide") {
      if (this.t > 1) this.set("prowl");
      this.v = 0;
      return false;
    }
    const sees = h.size === TINY && inside && !this.hidden(h) && h.mode !== "held";
    if (this.state === "prowl") {
      this.s += 0.42 * dt;
      const a = this.path.at(this.s);
      if (walk(a.x, a.z, 0.62) > 0.6) this.s -= 0.42 * dt;
      const ahead = Math.abs(
        Math.atan2(
          Math.sin(Math.atan2(dx, dz) - this.face),
          Math.cos(Math.atan2(dx, dz) - this.face),
        ),
      );
      if (sees && (d < 0.55 || (d < 2.1 && ahead < 1.15))) {
        this.set("watch");
        say("catsee", { x: this.x, y: this.y, z: this.z });
      }
      return false;
    }
    if (this.state === "watch") {
      this.v = 0;
      turnTo(Math.atan2(dx, dz), 4);
      if (!sees && this.t > 0.5) this.set("prowl");
      else if (this.t > 0.95) {
        this.set("pounce");
        say("catpounce", { x: this.x, y: this.y, z: this.z });
      }
      return false;
    }
    // Pouncing: quick, but it tires, and it can't follow into cover.
    if (!sees || this.t > 3.2) {
      this.set("prowl");
      this.s = this.path.nearest(this.x, this.z);
      return false;
    }
    walk(h.x, h.z, 1.5);
    if (d < 0.16 && h.y < this.y + 0.3) {
      this.set("carry");
      say("catcaught", { x: h.x, y: h.y, z: h.z });
      return true;
    }
    return false;
  }
  home_() {
    [this.x, this.y, this.z] = this.home;
    this.s = 0;
    this.set("prowl");
  }
}
