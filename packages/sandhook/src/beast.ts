/** One living beast: where it swims, what it's about to do, and the shape of its back this moment. */
import { along, type BeastShape } from "./beasts";
import { apart, EYE, type Land, WORLD, wayAt } from "./land";
import { clamp, ease, lerp, type Random, set, smooth, toward, type V3, v3, wrap } from "./maths";

export type Mood =
  "swim" | "tell" | "under" | "leap" | "sprint" | "winded" | "aboard" | "free" | "tame";

const STEP = 0.5;
const TRAIL = 128;
export const FALL = 17;

/** A place and its three directions. */
export interface Frame {
  at: V3;
  fwd: V3;
  up: V3;
  right: V3;
}

export const frame = (): Frame => ({ at: v3(), fwd: v3(1), up: v3(0, 1), right: v3(0, 0, 1) });

export class Beast {
  readonly shape: BeastShape;
  /** The nose, on the spine line. */
  pos = v3();
  vel = v3();
  yaw = 0;
  speed = 0;
  mood: Mood = "swim";
  /** Seconds in this mood, and how long it lasts. */
  clock = 0;
  until = 6;
  /** 0 on top of the sand, 1 right under. */
  depth = 0;
  /** 1 fresh, 0 spent. */
  puff = 1;
  /** Lean to one side, radians, and how fast the whole body is thrashing. */
  roll = 0;
  thrash = 0;
  flying = false;
  /** Iron still in it. */
  iron: boolean[];
  /** Which way it is thinking of going. */
  aim = 0;
  /** Leaps left before it needs a rest. */
  leaps = 3;
  /** Steps in a jink, -1 or 1. */
  jink = 0;
  /** Its breath, for the picture and for hauling: seconds. */
  breath = 0;
  /** A herd animal's place beside the mother. */
  place: { x: number; z: number } | null = null;
  hurt = 0;
  private rng: Random;
  private tx = new Float32Array(TRAIL);
  private ty = new Float32Array(TRAIL);
  private tz = new Float32Array(TRAIL);
  private head = 0;
  private behind = 0;
  private a = v3();
  private b = v3();

  constructor(shape: BeastShape, rng: Random) {
    this.shape = shape;
    this.rng = rng;
    this.iron = shape.spikes.map(() => true);
  }

  /** Lay it out straight behind its nose. */
  put(land: Land, x: number, z: number, yaw: number, speed = this.shape.cruise) {
    this.yaw = this.aim = yaw;
    this.speed = speed;
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    for (let i = 0; i < TRAIL; i++) {
      const k = (i + 1) * STEP;
      const px = x - c * k;
      const pz = z - s * k;
      const at = (TRAIL - i) % TRAIL;
      this.tx[at] = px;
      this.tz[at] = pz;
      this.ty[at] = land.broad(px, pz) + this.rest();
    }
    this.head = 0;
    this.behind = 0;
    set(this.pos, x, land.broad(x, z) + this.rest(), z);
    set(this.vel, c * speed, 0, s * speed);
    this.flying = false;
  }

  private rest() {
    return this.shape.float - this.depth * this.shape.deep;
  }

  /** The spine s metres behind the nose. */
  spine(o: V3, s: number): V3 {
    if (s <= this.behind) {
      const t = this.behind > 0 ? s / this.behind : 0;
      const h = this.head;
      return set(
        o,
        lerp(this.pos.x, this.tx[h], t),
        lerp(this.pos.y, this.ty[h], t),
        lerp(this.pos.z, this.tz[h], t),
      );
    }
    const u = (s - this.behind) / STEP;
    const i = Math.min(TRAIL - 2, Math.floor(u));
    const t = Math.min(1, u - i);
    const p = (this.head - i + TRAIL * 2) % TRAIL;
    const q = (p - 1 + TRAIL) % TRAIL;
    return set(
      o,
      lerp(this.tx[p], this.tx[q], t),
      lerp(this.ty[p], this.ty[q], t),
      lerp(this.tz[p], this.tz[q], t),
    );
  }

  /** The spine's directions there, with the roll and the thrash in them. */
  frame(o: Frame, s: number): Frame {
    const { a, b } = this;
    this.spine(o.at, s);
    this.spine(a, Math.max(0, s - 1.6));
    this.spine(b, s + 1.6);
    let fx = a.x - b.x;
    let fy = a.y - b.y;
    let fz = a.z - b.z;
    const l = 1 / Math.max(1e-6, Math.sqrt(fx * fx + fy * fy + fz * fz));
    fx *= l;
    fy *= l;
    fz *= l;
    set(o.fwd, fx, fy, fz);
    // right = fwd x up(world)
    const rl = 1 / Math.max(1e-6, Math.sqrt(fx * fx + fz * fz));
    const rx = -fz * rl;
    const rz = fx * rl;
    // up = right x fwd
    const ux = -rz * fy;
    const uy = rz * fx - rx * fz;
    const uz = rx * fy;
    const c = Math.cos(this.roll);
    const n = Math.sin(this.roll);
    set(o.right, rx * c - ux * n, -uy * n, rz * c - uz * n);
    set(o.up, ux * c + rx * n, uy * c, uz * c + rz * n);
    return o;
  }

  /** A spot on the skin: s metres from the nose, a across it (-1..1), lifted off by h. */
  skin(o: V3, f: Frame, s: number, a: number, h = 0): V3 {
    this.frame(f, s);
    const th = a * 1.15;
    const g = along(this.shape.girth, this.shape.length, s) + h;
    const r = along(this.shape.rise, this.shape.length, s) + h;
    const c = Math.cos(th) * r;
    const n = Math.sin(th) * g;
    return set(
      o,
      f.at.x + f.up.x * c + f.right.x * n,
      f.at.y + f.up.y * c + f.right.y * n,
      f.at.z + f.up.z * c + f.right.z * n,
    );
  }

  /** The next bit of iron to go for, or -1 when it's clean. */
  get next() {
    return this.iron.indexOf(true);
  }

  /** How much of the body shows: 1 all of it, 0 nothing. */
  get shown() {
    return this.flying ? 1 : clamp(1 - this.depth * 1.35, 0, 1);
  }

  go(mood: Mood, seconds: number) {
    this.mood = mood;
    this.clock = 0;
    this.until = seconds;
  }

  /** Spring off the sand. */
  leap(up: number) {
    if (this.flying) return;
    this.flying = true;
    this.vel.y = up;
  }

  /**
   * One step. `rider` is where the board is, `held` whether it's on the rope.
   * Returns true when it comes back down from a leap.
   */
  step(land: Land, dt: number): boolean {
    this.clock += dt;
    this.breath += dt * (this.mood === "winded" ? 2 : 1);
    const turn = this.shape.turn * (this.flying ? 0.25 : 1) * (this.mood === "winded" ? 0.6 : 1);
    this.yaw = wrap(this.yaw + clamp(wrap(this.aim - this.yaw) * 1.6, -turn, turn) * dt);
    const c = Math.cos(this.yaw);
    const s = Math.sin(this.yaw);
    let down = false;
    const px = this.pos.x;
    const py = this.pos.y;
    const pz = this.pos.z;
    this.pos.x += c * this.speed * dt;
    this.pos.z += s * this.speed * dt;
    const rest = land.broad(this.pos.x, this.pos.z, 8) + this.rest();
    if (this.flying) {
      this.vel.y -= FALL * dt;
      this.pos.y += this.vel.y * dt;
      if (this.pos.y < rest && this.vel.y < 0) {
        this.flying = false;
        down = true;
      }
    } else {
      // Heavy: it rides up and down slowly.
      this.pos.y += (rest - this.pos.y) * ease(5, dt);
    }
    this.vel.x = (this.pos.x - px) / dt;
    if (!this.flying) this.vel.y = (this.pos.y - py) / dt;
    this.vel.z = (this.pos.z - pz) / dt;
    // Keep a trail for the body to follow.
    const moved = Math.sqrt(
      (this.pos.x - px) ** 2 + (this.pos.y - py) ** 2 + (this.pos.z - pz) ** 2,
    );
    this.behind += moved;
    while (this.behind >= STEP) {
      this.behind -= STEP;
      this.head = (this.head + 1) % TRAIL;
      const t = Math.min(1, this.behind / Math.max(moved, 1e-6));
      this.tx[this.head] = lerp(this.pos.x, px, t);
      this.ty[this.head] = lerp(this.pos.y, py, t);
      this.tz[this.head] = lerp(this.pos.z, pz, t);
    }
    this.hurt = Math.max(0, this.hurt - dt);
    return down;
  }

  /** Live its life: choose where to go and what to do next. Returns what it just began, if anything. */
  live(
    land: Land,
    rider: V3,
    fast: number,
    held: boolean,
    pulling: number,
    dt: number,
  ): Mood | null {
    const { shape } = this;
    const r = this.rng;
    const away = Math.hypot(rider.x - this.pos.x, rider.z - this.pos.z);
    const tired = 1 - this.puff;
    // Pulling tires it; being let alone rests it.
    this.puff = clamp(
      this.puff +
        (held ? -(pulling / 20) * 0.056 * shape.wind : 0.012) * dt -
        (this.mood === "sprint" ? 0.02 * dt : 0),
      0,
      1,
    );

    this.guide(land, dt);
    const base =
      this.mood === "winded"
        ? shape.cruise * 0.62
        : this.mood === "sprint"
          ? shape.sprint
          : this.mood === "under"
            ? shape.cruise * 1.02
            : shape.cruise * (1 - tired * 0.16);
    // It never wants to lose you for good: it waits, or rather it hurts and slows.
    const wait = held ? 0 : smooth(24, 38, away);
    if (!this.flying)
      this.speed += (lerp(base, clamp(fast - 7, 5, base), wait) - this.speed) * ease(1.4, dt);
    this.depth = toward(
      this.depth,
      this.mood === "under" ? 1 : 0,
      dt / (this.mood === "under" ? 0.9 : 0.7),
    );
    if (this.clock < this.until || this.flying) return null;
    const was = this.mood;
    switch (shape.id) {
      case "moller":
        if (was === "swim") this.go("tell", 1.1);
        else if (was === "tell") {
          this.go("under", 3.2 + r() * 1.4 - tired * 1.2);
          this.aim = wrap(this.yaw + (r() < 0.5 ? -1 : 1) * (0.5 + r() * 0.8));
        } else if (was === "under") {
          this.leap(7.5);
          this.speed = Math.max(this.speed, shape.cruise);
          if (this.puff < 0.35) {
            this.go("winded", 8);
            this.puff = 0.7;
          } else this.go("swim", 6.5 + r() * 3 + tired * 3);
        } else this.go("swim", 7);
        break;
      case "kesh":
        if (was === "swim") this.go("tell", 0.7);
        else if (was === "tell") {
          this.go("leap", 0.1);
          this.leap(13.5 + r() * 3);
          this.speed = shape.sprint;
          this.leaps -= 1;
        } else if (was === "leap") {
          if (this.leaps <= 0 || this.puff < 0.3) {
            this.leaps = 3;
            if (this.puff < 0.3) this.puff = 0.65;
            this.go("winded", 6.5);
          } else this.go("swim", 2 + r() * 1.6);
        } else this.go("swim", 3 + r() * 2);
        break;
      case "tarrow":
        if (was === "swim") this.go("tell", 0.8);
        else if (was === "tell") {
          this.jink = this.jink > 0 ? -1 : 1;
          this.aim = wrap(this.aim + this.jink * 0.55);
          this.go("sprint", 3);
        } else if (was === "sprint" && this.puff < 0.4) {
          this.puff = 0.72;
          this.go("winded", 7);
        } else this.go("swim", 4 + r() * 3);
        break;
      case "grindle":
        if (was === "swim") this.go("tell", 0.8);
        else if (was === "tell") this.go("sprint", 4.2);
        else if (was === "sprint") {
          if (this.puff < 0.45) {
            this.puff = 0.72;
            this.go("winded", 7);
          } else this.go("swim", 4 + r() * 2);
        } else this.go("swim", 4);
        break;
      case "wen":
        if (was === "swim") this.go("tell", 0.8);
        else if (was === "tell") {
          this.jink = r() < 0.5 ? -1 : 1;
          this.go("sprint", 4);
        } else if (was === "sprint" && this.puff < 0.4) {
          this.puff = 0.7;
          this.go("winded", 7);
        } else this.go("swim", 4.5 + r() * 2.5);
        break;
    }
    return this.mood === was ? null : this.mood;
  }

  /** Where it means to go. */
  guide(land: Land, dt: number) {
    const { style } = land.spec;
    if (style === "canyon") {
      const ahead = 30;
      const weave = Math.sin(this.breath * 0.55) * 10;
      const tz = WORLD / 2 + wayAt(style, this.pos.x + ahead) + weave;
      this.aim = Math.atan2(apart(tz, this.pos.z), ahead);
      return;
    }
    if (style === "storm") {
      const dx = apart(this.pos.x, EYE.x);
      const dz = apart(this.pos.z, EYE.z);
      const d = Math.max(1, Math.hypot(dx, dz));
      const r = EYE.r + (this.mood === "sprint" ? this.jink * 55 : 0);
      this.aim = wrap(Math.atan2(dz, dx) + Math.PI / 2 + clamp((r - d) / 110, -0.8, 0.8) * -1);
      return;
    }
    // Open sand: a slow wander.
    if (!this.place)
      this.aim = wrap(this.aim + Math.sin(this.breath * 0.37 + this.shape.length) * 0.1 * dt);
  }

  /** Standing its ground: the whole body in a line behind the nose. */
  settle(land: Land, yaw: number) {
    this.pos.y = land.broad(this.pos.x, this.pos.z, 8) + this.rest();
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    this.behind = 0;
    this.head = 0;
    for (let i = 0; i < 90; i++) {
      const at = (TRAIL - i) % TRAIL;
      const x = this.pos.x - c * i * STEP;
      const z = this.pos.z - s * i * STEP;
      this.tx[at] = x;
      this.tz[at] = z;
      this.ty[at] = land.height(x, z) + this.rest();
    }
  }

  /** Fear or joy in the body: how much it is shaking, for the picture. */
  shake(to: number, dt: number) {
    this.thrash += (to - this.thrash) * ease(6, dt);
  }

  /** How open the wound is around the iron: 1 soft, 0 clenched. Follows its breath. */
  static ease(t: number) {
    return smooth(0, 0.25, t) * (1 - smooth(0.75, 1, t));
  }
}
