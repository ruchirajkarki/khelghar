/**
 * The octopus: a soft body that sticks to any surface, pours through gaps,
 * swings from an arm, and jets when it is under water. One fixed step at a
 * time; the drawing side only reads it.
 */
import { type Solid, touch, type World } from "./solids";
import {
  add,
  carry,
  clamp,
  clone,
  copy,
  cross,
  dist,
  dot,
  ease,
  flatten,
  len,
  norm,
  scale,
  set,
  smooth,
  turn,
  type V3,
  v3,
} from "./vec";

export const STEP = 1 / 60;

/** What the thumbs or keys say this step. */
export interface Input {
  /** The stick: right and up, each -1 to 1. */
  mx: number;
  my: number;
  /** Where the camera looks: turn about y, and how far down. */
  yaw: number;
  pitch: number;
  /** The player is turning the camera by hand right now. */
  looking?: boolean;
  /** Held: leap, let go, jet; keep holding in the air to hang by an arm. */
  jump: boolean;
  /** Held: become what you are sitting on. */
  hide: boolean;
  /** Pressed this step: let the arms have the thing you point at. */
  act: boolean;
}

export const idle = (): Input => ({
  mx: 0,
  my: 0,
  yaw: 0,
  pitch: 0.35,
  jump: false,
  hide: false,
  act: false,
});

export const BODY = {
  /** How high the middle of the body rides above what it holds. */
  ride: 0.17,
  /** The beak: the only hard part, so the tightest it can squeeze. */
  beak: 0.052,
  /** How it rides once it has flattened itself to go through something. */
  low: 0.07,
  /** Clearance under which it counts as pouring through a gap. */
  tight: 0.14,
  crawl: 2.4,
  creep: 0.42,
  quick: 13,
  stop: 15,
  gravity: 9.6,
  leap: 4.1,
  drop: 1.1,
  airSteer: 5,
  swim: 2.9,
  jet: 6.2,
  jetEvery: 0.55,
  drag: 2.6,
  /** The longest reach of a swinging arm. */
  rope: 3.3,
  pump: 7,
  fling: 1.16,
  /** Seconds from soaked to dry. */
  dry: 100,
  soak: 1.3,
  /** Seconds of keeping still to match, on its own and when hiding on purpose. */
  settle: 1.15,
  hideFast: 0.5,
};

const FEEL = [0.35, -0.35, 0.8, -0.8];

export type Mode = "grip" | "air" | "swim" | "swing";

export interface Pool {
  id: string;
  area: string;
  lo: V3;
  hi: V3;
  /** Deep enough to live in: where you wake after being carried back. */
  home: boolean;
}

export type OctoEvent =
  | { kind: "leap" | "drop" | "jet" | "fling" | "faint" | "become" }
  | { kind: "land" | "splash" | "surface"; force: number }
  | { kind: "grab" };

export class Octo {
  pos = v3();
  vel = v3();
  /** Out of the surface it holds; up when it swims or falls. */
  n = v3(0, 1, 0);
  /** Which way it is going, along the surface. */
  heading = v3(0, 0, -1);
  /** Which way its eyes face: along the ground forwards, but jetting, backside first. */
  face = v3(0, 0, -1);
  mode: Mode = "swim";
  /** 1 soaked, 0 dry. */
  wet = 1;
  /** 0 plainly an octopus, 1 perfectly something else. */
  match = 0;
  /** The surface it is copying. */
  mat = 0;
  tint = 0xffffff;
  /** The thing it has turned itself into, if there is one near. */
  shape: string | null = null;
  /** Free room around it: under BODY.tight it is squeezing. */
  room = 1;
  squeeze = 0;
  /** How fast it is going over what it holds. */
  pace = 0;
  hold: Solid | null = null;
  /** The swinging arm's grip and length. */
  anchor = v3();
  rope = 0;
  pool: Pool | null = null;
  /** Water it is in, or at least has its arms in. */
  soaking: Pool | null = null;
  /** Under water, how deep; negative is above. */
  depth = -1;
  events: OctoEvent[] = [];
  /** Slows it down: carrying, fainting. */
  load = 1;
  wind = v3();
  rain = false;
  parched = 0;
  private duck = 0;

  private airTime = 0;
  private jetWait = 0;
  private jumpWas = false;
  private hold0 = 0;
  private hooked = 0;
  /** Carried round a corner, so the stick no longer matches the screen. */
  adrift = false;
  private stick = 0;
  private dir = v3();
  private steering = false;
  private t = touch();
  private a = v3();
  private b = v3();
  private c = v3();
  private want = v3();

  constructor(
    readonly world: World,
    public pools: Pool[],
  ) {}

  put(p: V3) {
    copy(this.pos, p);
    set(this.vel, 0, 0, 0);
    set(this.n, 0, 1, 0);
    this.pool = this.poolAt(p);
    this.depth = this.pool ? this.pool.hi.y - p.y : -1;
    this.mode = this.pool ? "swim" : "air";
    this.airTime = 1;
    this.match = 0;
    this.shape = null;
    this.steering = false;
    this.anchorOff();
  }

  private anchorOff() {
    this.rope = 0;
    this.hooked = 0;
  }

  /** Which way along the surface the stick points, seen from the camera. */
  static screen(out: V3, n: V3, mx: number, my: number, yaw: number): V3 {
    const fx = -Math.sin(yaw);
    const fz = -Math.cos(yaw);
    const rx = -fz;
    const rz = fx;
    const facing = n.x * fx + n.z * fz;
    const side = n.x * rx + n.z * rz;
    // Up the stick is away over floors and ceilings, and up on a wall you face.
    const f = 1 - Math.abs(facing);
    const r = 1 - Math.abs(side);
    set(
      out,
      fx * f * my + rx * r * mx,
      Math.abs(facing) * my - side * mx,
      fz * f * my + rz * r * mx,
    );
    return norm(flatten(out, n));
  }

  private steer(inp: Input): number {
    const push = Math.min(1, Math.hypot(inp.mx, inp.my));
    if (push < 0.12) {
      this.steering = false;
      return 0;
    }
    const s = Octo.screen(this.a, this.n, inp.mx, inp.my, inp.yaw);
    if (len(s) < 0.5) return this.steering ? push : 0;
    const angle = Math.atan2(inp.mx, inp.my);
    if (!this.steering || Math.abs(turn(this.stick, angle)) > 0.3) {
      copy(this.dir, s);
      this.stick = angle;
      this.steering = true;
    } else if (inp.looking && dot(s, this.dir) > 0) {
      // Turning the camera by hand bends the path with it.
      ease(this.dir, s, 0.25);
    }
    // Otherwise keep going the way it was going, round corners and over the
    // ceiling, whatever the camera does by itself.
    this.adrift = dot(s, this.dir) < -0.2;
    norm(flatten(this.dir, this.n));
    return push;
  }

  poolAt(p: V3): Pool | null {
    for (const w of this.pools)
      if (
        p.x > w.lo.x &&
        p.x < w.hi.x &&
        p.z > w.lo.z &&
        p.z < w.hi.z &&
        p.y > w.lo.y &&
        p.y < w.hi.y
      )
        return w;
    return null;
  }

  step(inp: Input, dt = STEP) {
    this.events.length = 0;
    const press = inp.jump && !this.jumpWas;
    this.jumpWas = inp.jump;
    this.jetWait -= dt;
    this.pool = this.poolAt(this.pos);
    this.depth = this.pool ? this.pool.hi.y - this.pos.y : -1;
    if (this.mode === "grip") this.grip(inp, press, dt);
    else if (this.mode === "swim") this.swim(inp, press, dt);
    else this.fly(inp, press, dt);
    this.water(dt);
    this.skin(inp, dt);
    this.turnFace(dt);
  }

  private turnFace(dt: number) {
    const { n, face } = this;
    const back = this.mode === "swim" && this.pace > 0.9 ? -1 : 1;
    copy(this.a, this.heading);
    scale(this.a, back);
    flatten(this.a, n);
    flatten(face, n);
    if (len(face) < 0.05) copy(face, this.a);
    if (len(face) < 0.05) return;
    norm(face);
    if (len(this.a) < 0.05) return;
    norm(this.a);
    cross(this.c, n, face);
    const angle = Math.atan2(dot(this.a, this.c), dot(this.a, face));
    const go = clamp(angle * Math.min(1, dt * 9), -8 * dt, 8 * dt);
    scale(face, Math.cos(go));
    add(face, this.c, Math.sin(go));
    norm(face);
  }

  private grip(inp: Input, press: boolean, dt: number) {
    const { pos, vel, n, t } = this;
    const push = this.steer(inp);
    const s = this.hold;
    if (s?.live) {
      // Ride along with whatever it holds.
      add(pos, s.vel, dt);
      if (s.spin) {
        const x = pos.x - s.pos.x;
        const z = pos.z - s.pos.z;
        const a = s.spin * dt;
        pos.x = s.pos.x + x * Math.cos(a) + z * Math.sin(a);
        pos.z = s.pos.z - x * Math.sin(a) + z * Math.cos(a);
      }
    }
    const dryness = 0.62 + 0.38 * smooth(0, 0.22, this.wet);
    const speed =
      (inp.hide ? BODY.creep : BODY.crawl) * dryness * (1 - 0.42 * this.squeeze) * this.load * push;
    copy(this.want, this.dir);
    scale(this.want, speed);
    flatten(vel, n);
    ease(vel, this.want, Math.min(1, dt * (push ? BODY.quick : BODY.stop)));
    if (this.wind.x || this.wind.z) add(vel, flatten(copy(this.b, this.wind), n), dt * 0.8);
    this.pace = len(vel);
    if (this.pace > 0.25) norm(flatten(ease(this.heading, vel, Math.min(1, dt * 9)), n));

    if (press && !(inp.hide && this.pace < 0.1)) {
      this.letGo(push);
      return;
    }
    this.duck -= dt;
    if (push && this.gapAhead()) this.duck = 0.16;
    const low = this.duck > 0;
    const ride = low ? BODY.low : BODY.ride;
    const parts = this.pace * dt > 0.05 ? 2 : 1;
    for (let i = 0; i < parts; i++) {
      add(pos, vel, dt / parts);
      this.world.probe(pos, t, true, low ? 0.018 : undefined);
      if (low) this.keepSide();
      if (!t.solid || t.d > 0.62) {
        this.mode = this.depth > 0 ? "swim" : "air";
        this.airTime = 0.2;
        this.hold = null;
        return;
      }
      copy(this.b, n);
      ease(n, t.n, Math.min(1, (dt / parts) * 17));
      norm(n);
      carry(this.dir, this.b, n);
      carry(this.heading, this.b, n);
      carry(vel, this.b, n);
      // Ride at the right height; never let the beak into anything.
      const off = ride - t.d;
      add(pos, t.n, off * Math.min(1, (dt / parts) * 16));
      this.push();
    }
    this.hold = t.solid;
    this.measure(dt);
  }

  /** Halfway through a gap the far side is as near as this one: hold on to this one. */
  private keepSide() {
    const { t, n } = this;
    if (dot(t.n, n) > 0.8) return;
    const k = this.world.near(this.pos, 0.2, this.around);
    let best = 0.55;
    for (let i = 0; i < k; i++) {
      const o = this.around[i];
      const s = dot(o.n, n) - o.d;
      if (s > best) {
        best = s;
        t.d = o.d;
        t.solid = o.solid;
        copy(t.n, o.n);
      }
    }
  }

  /** Something in the way that a flat octopus could go under, over or between? */
  private gapAhead(): boolean {
    const { world, pos, dir, n } = this;
    if (this.squeezeBy(n, dir)) return true;
    // Tucked into a corner, it leans on two things at once: try along each.
    const k = world.near(pos, 0.3, this.around);
    for (let i = 0; i < k; i++) {
      const m = this.around[i].n;
      const lean = dot(m, n);
      if (lean > 0.97 || lean < 0.25) continue;
      copy(this.along, dir);
      flatten(this.along, m);
      if (len(this.along) < 0.35) continue;
      norm(this.along);
      copy(this.base, m);
      if (this.squeezeBy(this.base, this.along)) {
        copy(n, this.base);
        copy(dir, this.along);
        return true;
      }
    }
    return false;
  }

  private squeezeBy(n: V3, dir: V3): boolean {
    const { world, pos } = this;
    if (world.ray(pos, dir, 0.42, true, 0.13) > 0.41) return false;
    const down = world.ray(pos, set(this.b, -n.x, -n.y, -n.z), 0.4, true, 0);
    if (down > 0.39) return false;
    copy(this.c, pos);
    add(this.c, n, BODY.low - down);
    if (world.ray(this.c, dir, 0.42, true, BODY.beak - 0.004) > 0.41) return true;
    // Not quite lined up: the arms feel for the opening either side.
    cross(this.side, dir, n);
    for (const k of FEEL) {
      copy(this.a, dir);
      add(this.a, this.side, k);
      norm(this.a);
      if (world.ray(this.c, this.a, 0.5, true, BODY.beak - 0.004) > 0.49) {
        norm(ease(dir, this.a, 0.3));
        return true;
      }
    }
    return false;
  }
  private around = Array.from({ length: 8 }, touch);
  private along = v3();
  private base = v3();
  private side = v3();

  /** Keep the hard part out of the walls. */
  private push() {
    for (let i = 0; i < 3; i++) {
      const w = this.world.probe(this.pos, this.t);
      if (w.d >= BODY.beak) return;
      add(this.pos, w.n, BODY.beak - w.d + 0.001);
      const into = dot(this.vel, w.n);
      if (into < 0) add(this.vel, w.n, -into);
    }
  }

  private measure(dt: number) {
    // Room on the far side: how close is the ceiling to its back?
    const over = this.world.ray(this.pos, this.n, 0.4, true, 0);
    this.room = over;
    const want = 1 - smooth(0.03, BODY.tight, over);
    this.squeeze += (want - this.squeeze) * Math.min(1, dt * 12);
  }

  private letGo(push: number) {
    const { vel, n } = this;
    const down = n.y < -0.4;
    if (this.depth > 0.05) {
      copy(this.a, this.dir);
      scale(this.a, push ? 1 : 0);
      add(this.a, n, 0.9);
      this.a.y += 0.5;
      norm(this.a);
      add(vel, this.a, BODY.jet * 0.8);
      this.mode = "swim";
      this.jetWait = BODY.jetEvery;
      this.events.push({ kind: "jet" });
    } else {
      const from = this.hold?.vel;
      if (from) add(vel, from);
      add(vel, n, down ? BODY.drop : BODY.leap * (0.75 + 0.25 * Math.max(0, n.y)));
      if (!down) {
        vel.y += n.y > 0.6 ? 0 : 1.9;
        if (push) add(vel, this.dir, 1.15);
      }
      this.mode = "air";
      this.events.push({ kind: down ? "drop" : "leap" });
    }
    this.airTime = 0;
    this.hold0 = 0;
    this.hold = null;
    this.steering = false;
  }

  private look(out: V3, inp: Input) {
    const p = (inp.pitch - 0.3) * 1.25;
    return set(
      out,
      -Math.sin(inp.yaw) * Math.cos(p),
      -Math.sin(p),
      -Math.cos(inp.yaw) * Math.cos(p),
    );
  }

  /** The stick as a push through open water or air. */
  private free(out: V3, inp: Input, deep: boolean): V3 {
    this.look(this.b, inp);
    if (!deep) norm(set(this.b, this.b.x, 0, this.b.z));
    return set(
      out,
      Math.cos(inp.yaw) * inp.mx + this.b.x * inp.my,
      this.b.y * inp.my,
      -Math.sin(inp.yaw) * inp.mx + this.b.z * inp.my,
    );
  }

  private fly(inp: Input, press: boolean, dt: number) {
    const { pos, vel, t } = this;
    this.airTime += dt;
    this.hold0 = inp.jump ? this.hold0 + dt : 0;
    this.squeeze += (0 - this.squeeze) * Math.min(1, dt * 8);
    this.free(this.a, inp, false);
    if (press) this.hooked = 0;
    if (this.mode === "air" && inp.jump && (press ? this.airTime > 0.1 : this.hold0 > 0.16)) {
      this.hooked -= dt;
      if (this.hooked <= 0) {
        this.hooked = 0.07;
        if (this.findHook(inp)) {
          this.mode = "swing";
          this.events.push({ kind: "grab" });
        }
      }
    }
    if (this.mode === "swing") {
      if (!inp.jump) {
        this.mode = "air";
        this.airTime = 0.05;
        scale(vel, BODY.fling);
        vel.y += 0.9;
        this.anchorOff();
        this.events.push({ kind: "fling" });
      } else add(vel, this.a, BODY.pump * dt);
    } else add(vel, this.a, BODY.airSteer * dt);
    vel.y -= BODY.gravity * dt;
    add(vel, this.wind, dt);
    scale(vel, 1 - 0.06 * dt);
    const fast = len(vel);
    if (fast > 11) scale(vel, 11 / fast);
    if (this.mode === "swing") {
      // Reel in a little, then hang on a line that only pulls.
      this.rope += (Math.max(0.85, this.rope * 0.8) - this.rope) * Math.min(1, dt * 1.6);
      copy(this.b, pos);
      add(this.b, vel, dt);
      const l = dist(this.b, this.anchor);
      if (l > this.rope) {
        set(
          this.c,
          (this.b.x - this.anchor.x) / l,
          (this.b.y - this.anchor.y) / l,
          (this.b.z - this.anchor.z) / l,
        );
        const out = dot(vel, this.c);
        if (out > 0) add(vel, this.c, -out);
        add(vel, this.c, -Math.min(4, (l - this.rope) * 9));
      }
    }
    const parts = Math.max(1, Math.ceil((len(vel) * dt) / 0.06));
    for (let i = 0; i < parts; i++) {
      add(pos, vel, dt / parts);
      this.world.probe(pos, t);
      const catching =
        this.airTime > 0.13 && this.mode === "air" && t.d < 0.27 && dot(vel, t.n) < 0.4;
      if (catching && t.solid) {
        this.land(t.n, t.solid);
        return;
      }
      if (t.d < 0.12) {
        // Brush along, without letting go of the swing.
        add(pos, t.n, 0.12 - t.d);
        const into = dot(vel, t.n);
        if (into < 0) add(vel, t.n, -into * 1.2);
      }
    }
    const up =
      this.mode === "swing"
        ? norm(set(this.c, this.anchor.x - pos.x, this.anchor.y - pos.y, this.anchor.z - pos.z))
        : set(this.c, 0, 1, 0);
    norm(ease(this.n, up, Math.min(1, dt * 6)));
    const h = Math.hypot(vel.x, vel.z);
    if (h > 0.5)
      norm(
        flatten(
          ease(this.heading, set(this.c, vel.x / h, 0, vel.z / h), Math.min(1, dt * 7)),
          this.n,
        ),
      );
    this.pace = len(vel);
  }

  private land(n: V3, s: Solid) {
    const hit = Math.max(0, -dot(this.vel, n));
    this.mode = "grip";
    copy(this.n, n);
    this.hold = s;
    flatten(this.vel, n);
    scale(this.vel, 0.62);
    norm(flatten(this.heading, n));
    if (len(this.heading) < 0.5) norm(flatten(set(this.heading, 0.3, 1, 0.2), n));
    this.steering = false;
    this.anchorOff();
    this.events.push({ kind: "land", force: hit });
  }

  /** Something overhead, ahead, for one arm to catch. */
  private findHook(inp: Input): boolean {
    const yaw = Math.hypot(inp.mx, inp.my) > 0.2 ? inp.yaw - Math.atan2(inp.mx, inp.my) : inp.yaw;
    const fx = -Math.sin(yaw);
    const fz = -Math.cos(yaw);
    let best = 0;
    for (const [ahead, side] of [
      [0.75, 0],
      [0.35, 0],
      [1.2, 0],
      [0.7, 0.45],
      [0.7, -0.45],
      [0, 0],
    ]) {
      set(this.c, fx * ahead - fz * side, 1, fz * ahead + fx * side);
      norm(this.c);
      const far = this.world.ray(this.pos, this.c, BODY.rope, true, 0);
      if (far >= BODY.rope - 0.01 || far < 0.55) continue;
      const score = 1 + ahead - Math.abs(side) - Math.abs(far - 1.9) * 0.3;
      if (score > best) {
        best = score;
        copy(this.anchor, this.pos);
        add(this.anchor, this.c, far);
        this.rope = far;
      }
    }
    return best > 0;
  }

  private swim(inp: Input, press: boolean, dt: number) {
    const { pos, vel, t } = this;
    this.squeeze += (0 - this.squeeze) * Math.min(1, dt * 6);
    const push = Math.min(1, Math.hypot(inp.mx, inp.my));
    this.free(this.a, inp, true);
    const slow = inp.hide ? 0.2 : 1;
    copy(this.want, this.a);
    scale(this.want, BODY.swim * slow * this.load);
    const fast = len(vel);
    ease(
      vel,
      this.want,
      Math.min(1, dt * (fast > BODY.swim * 1.15 ? BODY.drag * 0.75 : BODY.drag * 1.5)),
    );
    if (press && this.jetWait <= 0) {
      copy(this.c, this.a);
      this.c.y += push > 0.2 ? 0.55 : 1;
      norm(this.c);
      add(vel, this.c, BODY.jet);
      const l = len(vel);
      if (l > 7.4) scale(vel, 7.4 / l);
      this.jetWait = BODY.jetEvery;
      this.events.push({ kind: "jet" });
    }
    const parts = Math.max(1, Math.ceil((len(vel) * dt) / 0.06));
    for (let i = 0; i < parts; i++) {
      add(pos, vel, dt / parts);
      this.world.probe(pos, t);
      const top = this.depth < 0.35;
      if (t.d < BODY.ride + 0.04 && t.solid && push > 0.15 && this.jetWait < BODY.jetEvery - 0.25) {
        const into = dot(this.a, t.n) / push;
        if (into < (top ? 0.1 : -0.45)) {
          this.land(t.n, t.solid);
          return;
        }
      }
      if (t.d < 0.15) {
        add(pos, t.n, 0.15 - t.d);
        const into = dot(vel, t.n);
        if (into < 0) add(vel, t.n, -into);
      }
    }
    const h = len(vel);
    this.pace = h;
    if (h > 0.4) {
      set(this.c, vel.x / h, vel.y / h, vel.z / h);
      norm(ease(this.heading, this.c, Math.min(1, dt * 5)));
    }
    set(this.c, 0, 1, 0);
    flatten(this.c, this.heading);
    if (len(this.c) > 0.1) norm(ease(this.n, norm(this.c), Math.min(1, dt * 5)));
  }

  private water(dt: number) {
    const was = this.depth > 0;
    this.pool = this.poolAt(this.pos);
    this.depth = this.pool ? this.pool.hi.y - this.pos.y : -1;
    const now = this.depth > 0;
    if (now && !was) {
      const hit = Math.max(0, -this.vel.y);
      this.events.push({ kind: "splash", force: hit });
      if (this.mode === "air") {
        this.mode = "swim";
        this.jetWait = 0.12;
        scale(this.vel, 0.6);
      }
    } else if (was && !now && this.mode === "swim") {
      if (this.vel.y > 2.2) {
        this.mode = "air";
        this.airTime = 0;
        this.events.push({ kind: "surface", force: this.vel.y });
      } else {
        // Bob at the top until it jets out or takes hold of the side.
        this.depth = 0.01;
        const pool = this.pools.find(
          (w) =>
            this.pos.x > w.lo.x &&
            this.pos.x < w.hi.x &&
            this.pos.z > w.lo.z &&
            this.pos.z < w.hi.z &&
            Math.abs(this.pos.y - w.hi.y) < 0.4,
        );
        if (pool) {
          this.pos.y = pool.hi.y - 0.02;
          this.vel.y = Math.min(0, this.vel.y);
          this.pool = pool;
        } else {
          this.mode = "air";
          this.airTime = 0.1;
        }
      }
    }
    // Sitting on the edge with a few arms in will do, only slower.
    copy(this.c, this.pos);
    this.c.y -= 0.32;
    this.soaking = this.depth > 0 ? this.pool : this.poolAt(this.c);
    if (this.depth > 0) this.wet = Math.min(1, this.wet + dt / BODY.soak);
    else if (this.soaking) this.wet = Math.min(1, this.wet + dt / (BODY.soak * 2));
    else if (this.rain) this.wet = Math.min(1, this.wet + dt / 25);
    else this.wet = Math.max(0, this.wet - dt / BODY.dry);
    this.parched = this.wet <= 0 ? this.parched + dt : 0;
    if (this.parched > 7) {
      this.parched = 0;
      this.events.push({ kind: "faint" });
    }
  }

  private skin(inp: Input, dt: number) {
    const still = this.pace < 0.2 && this.mode !== "swing" && this.mode !== "air";
    const was = this.match;
    if (still && !this.hold) {
      // Afloat there's nothing to copy, unless she means to be something.
      const near = inp.hide ? this.world.probe(this.pos, this.t) : null;
      if (near?.solid && near.d < 0.7) {
        this.mat = near.solid.mat;
        this.tint = near.solid.tint ?? 0xffffff;
        this.match = Math.min(1, this.match + dt / BODY.hideFast);
      } else this.match = Math.max(0, this.match - dt * 3);
    } else if (still) {
      if (this.hold && this.match < 0.15) {
        this.mat = this.hold.mat;
        this.tint = this.hold.tint ?? 0xffffff;
      }
      this.match = Math.min(1, this.match + dt / (inp.hide ? BODY.hideFast : BODY.settle));
    } else if (inp.hide && this.pace < BODY.creep * 1.2 && this.mode === "grip") {
      // Creeping: the skin keeps up, nearly.
      this.match += (0.62 - this.match) * Math.min(1, dt * 3);
      if (this.hold) {
        this.mat = this.hold.mat;
        this.tint = this.hold.tint ?? 0xffffff;
      }
    } else this.match = Math.max(0, this.match - dt * 5);
    if (this.match >= 1 && was < 1) this.events.push({ kind: "become" });
  }

  /** Where it can see from. */
  eye(): V3 {
    return add(clone(this.pos), this.n, 0.12);
  }

  /** Right-hand side of the body, along the surface. */
  right(out: V3): V3 {
    return norm(cross(out, this.face, this.n));
  }
}

export const near = (a: V3, b: V3, r: number) => dist(a, b) < r;
export { clamp };
