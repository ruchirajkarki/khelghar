/**
 * How Juno moves. One controller for all three sizes: only the numbers change.
 * Her speed, in metres a second, is hers to keep whenever she changes.
 */
import { BODY, type Body, HUGE, NORMAL, type Size, STEP, TINY, TUNING } from "./tuning";
import { F, nearby, overlaps, pushOut, type Shape, topAt, type Water, type World } from "./world";

export interface Input {
  /** Which way to go, in the world, up to length 1. */
  mx: number;
  mz: number;
  jump: boolean;
  /** Ask to grow (1) or shrink (-1) this tick. */
  size: -1 | 0 | 1;
  /** The hand: let go of a ride, pick up, throw. */
  hand: boolean;
}
export const still = (): Input => ({ mx: 0, mz: 0, jump: false, size: 0, hand: false });

export type Mode = "ground" | "air" | "climb" | "mantle" | "swim" | "tumble" | "ride" | "held";

export type HeroEvent =
  | { type: "jump" | "leap" | "climb" | "splash" | "skip" | "bounce" | "mantle"; power: number }
  | { type: "land"; power: number; heavy: boolean }
  | { type: "size"; from: Size; to: Size; dart: boolean; air: boolean }
  | { type: "blocked" }
  | { type: "lift" | "kick"; shape: Shape }
  | { type: "step"; foot: number };

export class Hero {
  x = 0;
  y = 0;
  z = 0;
  vx = 0;
  vy = 0;
  vz = 0;
  size: Size = NORMAL;
  h = BODY[NORMAL].h;
  r = BODY[NORMAL].r;
  /** Height as drawn: it catches up with h over a moment. */
  shown = BODY[NORMAL].h;
  face = 0;
  mode: Mode = "air";
  /** What she stands on or climbs. */
  on: Shape | null = null;
  nx = 0;
  nz = 0;
  dart = 0;
  heavy = false;
  gliding = false;
  tumble = 0;
  /** Largest size she may use, so the first lessons come one at a time. */
  allowed: [boolean, boolean, boolean] = [true, true, true];
  readonly events: HeroEvent[] = [];
  stride = 0;
  blocked = 0;
  water: Water | null = null;

  private coyote = 0;
  private buffer = 0;
  private wasJump = false;
  private rising = false;
  private gap = 0;
  private ask: -1 | 0 | 1 = 0;
  private askFor = 0;
  private mantleT = 0;
  private mx0 = 0;
  private my0 = 0;
  private mz0 = 0;
  private mx1 = 0;
  private my1 = 0;
  private mz1 = 0;
  private noClimb = 0;
  private kicked = new Map<Shape, number>();
  private clock = 0;

  get body(): Body {
    return BODY[this.size];
  }
  get speed() {
    return Math.hypot(this.vx, this.vz);
  }
  /** The middle of her, as drawn. */
  get feetShown() {
    return this.mode === "ground" || this.mode === "climb" || this.mode === "mantle"
      ? this.y
      : this.y + (this.h - this.shown) / 2;
  }

  place(x: number, y: number, z: number, size: Size = this.size) {
    this.x = x;
    this.y = y;
    this.z = z;
    this.vx = this.vy = this.vz = 0;
    this.setSize(size);
    this.shown = this.h;
    this.mode = "air";
    this.on = null;
    this.dart = this.tumble = this.coyote = this.buffer = this.blocked = 0;
    this.heavy = this.gliding = false;
    this.ask = 0;
    this.water = null;
  }

  private setSize(size: Size) {
    this.size = size;
    this.h = BODY[size].h;
    this.r = BODY[size].r;
  }

  knock(vx: number, vy: number, vz: number) {
    this.vx = vx;
    this.vy = vy;
    this.vz = vz;
    this.mode = "tumble";
    this.tumble = TUNING.tumble;
    this.on = null;
    this.heavy = this.gliding = false;
    this.dart = 0;
  }

  /** Whether a shape matters to someone this big. */
  private solid(s: Shape, size: Size = this.size) {
    return !(size === HUGE && s.flags & F.MINOR);
  }

  /**
   * Find room for a body of this size near a spot. Returns where its feet go,
   * or null. She may be shoved a little, never through a wall.
   */
  private room(w: World, x: number, y: number, z: number, size: Size) {
    const b = BODY[size];
    const list = nearby(w, x, z, b.r * 2.4).slice();
    let px = x;
    let py = Math.max(y, w.ground(x, z));
    let pz = z;
    const lifted: Shape[] = [];
    for (let i = 0; i < 10; i++) {
      let worst: { nx: number; nz: number; depth: number } | null = null;
      let floor = w.ground(px, pz);
      for (const s of list) {
        if (!this.solid(s, size)) continue;
        const top = topAt(s, px, pz);
        if (top <= py + b.step * 0.9) {
          if (top > floor && top > py && overlaps(s, px, pz, b.r * 0.7)) floor = top;
          continue;
        }
        if (s.y0 >= py + b.h) continue;
        const p = pushOut(s, px, pz, b.r + 1e-4);
        if (!p) continue;
        if (s.flags & F.LOOSE && size > this.size) {
          if (!lifted.includes(s)) lifted.push(s);
          continue;
        }
        if (!worst || p.depth > worst.depth) worst = { nx: p.nx, nz: p.nz, depth: p.depth };
      }
      if (floor > py) {
        py = floor;
        if (py - y > b.h * 0.75) return null;
        continue;
      }
      if (!worst) return { x: px, y: py, z: pz, lifted };
      px += worst.nx * (worst.depth + 1e-4);
      pz += worst.nz * (worst.depth + 1e-4);
      if (Math.hypot(px - x, pz - z) > b.r * 1.35) return null;
    }
    return null;
  }

  /** Whether she could be this size here, for the marks on screen. */
  fits(w: World, size: Size) {
    return !!this.room(w, this.x, this.airborne ? this.middle(size) : this.y, this.z, size);
  }
  private get airborne() {
    return this.mode === "air" || this.mode === "tumble" || this.mode === "swim";
  }
  private middle(size: Size) {
    return this.y + (this.h - BODY[size].h) / 2;
  }

  private change(w: World, by: -1 | 1) {
    const to = (this.size + by) as Size;
    if (to < 0 || to > 2 || !this.allowed[to]) return true;
    const air = this.airborne;
    const from = this.size;
    const spot = this.room(w, this.x, air ? this.middle(to) : this.y, this.z, to);
    if (!spot) {
      this.blocked = TUNING.blockedPause;
      this.gap = TUNING.blockedPause;
      this.events.push({ type: "blocked" });
      return true;
    }
    this.x = spot.x;
    this.y = spot.y;
    this.z = spot.z;
    this.setSize(to);
    for (const shape of spot.lifted) this.events.push({ type: "lift", shape });
    this.vy = Math.min(this.vy, TUNING.carryUp[to]);
    this.gap = TUNING.changeGap;
    let dart = false;
    if (by < 0) {
      this.heavy = false;
      if (this.speed > Math.max(TUNING.dartFrom, BODY[to].run * 1.6)) {
        this.dart = TUNING.dart;
        dart = true;
      }
    } else {
      this.dart = 0;
      this.gliding = false;
      if (air && this.mode !== "swim") {
        this.heavy = true;
        // Swelling up gives a hop, so there is always something to come down from.
        const b = BODY[to];
        if (this.vy > -0.3 * b.jump) this.vy = Math.max(this.vy, b.jump * TUNING.pop);
      }
    }
    this.rising = false;
    if (this.mode === "swim") this.mode = "air";
    if (this.mode === "climb") {
      this.mode = "air";
      this.noClimb = 0.2;
    }
    this.events.push({ type: "size", from, to, dart, air });
    return true;
  }

  step(input: Input, w: World) {
    const dt = STEP;
    this.clock += dt;
    const press = input.jump && !this.wasJump;
    const release = !input.jump && this.wasJump;
    this.wasJump = input.jump;
    this.buffer = press ? TUNING.buffer : Math.max(0, this.buffer - dt);
    this.coyote = Math.max(0, this.coyote - dt);
    this.gap = Math.max(0, this.gap - dt);
    this.dart = Math.max(0, this.dart - dt);
    this.noClimb = Math.max(0, this.noClimb - dt);
    this.blocked = Math.max(0, this.blocked - dt);
    if (input.size) {
      this.ask = input.size;
      this.askFor = 0.18;
    } else {
      this.askFor -= dt;
      if (this.askFor <= 0) this.ask = 0;
    }
    // Drawn height follows on a log scale, so each change looks the same.
    const rate = this.h > this.shown ? TUNING.growTime : TUNING.shrinkTime * 1.6;
    const gapLog = Math.log(this.h / this.shown);
    this.shown =
      Math.abs(gapLog) < 0.004
        ? this.h
        : this.shown * Math.exp(gapLog * Math.min(1, (dt / rate) * 3.2));

    if (this.mode === "held" || this.mode === "ride") return;
    if (this.mode === "mantle") {
      this.mantleT += dt / TUNING.mantle;
      const t = Math.min(1, this.mantleT);
      const up = Math.min(1, t * 1.7);
      const over = Math.max(0, (t - 0.35) / 0.65);
      this.y = this.my0 + (this.my1 - this.my0) * (1 - (1 - up) ** 2);
      this.x = this.mx0 + (this.mx1 - this.mx0) * over;
      this.z = this.mz0 + (this.mz1 - this.mz0) * over;
      if (t >= 1) {
        this.mode = "ground";
        this.vy = 0;
        this.vx = -this.nx * this.body.run * 0.5;
        this.vz = -this.nz * this.body.run * 0.5;
      }
      return;
    }
    if (this.ask && this.gap <= 0 && this.mode !== "tumble") {
      this.change(w, this.ask);
      this.ask = 0;
    }
    if (this.mode === "climb") {
      this.climb(input, w, press);
      return;
    }

    // Carried along by whatever she stands on.
    if (this.mode === "ground" && this.on) {
      const s = this.on;
      if (s.spin) {
        const c = Math.cos(s.spin * dt);
        const n = Math.sin(s.spin * dt);
        const dx = this.x - s.x;
        const dz = this.z - s.z;
        this.x = s.x + dx * c + dz * n;
        this.z = s.z - dx * n + dz * c;
        this.face += s.spin * dt;
      }
      this.x += s.vx * dt;
      this.z += s.vz * dt;
      this.y += s.vy * dt;
    }

    const b = this.body;
    let mx = input.mx;
    let mz = input.mz;
    const len = Math.hypot(mx, mz);
    if (len > 1) {
      mx /= len;
      mz /= len;
    }
    if (this.mode === "tumble") {
      mx = mz = 0;
      this.tumble -= dt;
      if (this.tumble <= 0) this.mode = "air";
    }

    this.findWater(w);
    this.steer(mx, mz, w);

    // Jumping.
    const canJump =
      this.mode === "ground" || this.mode === "swim" || (this.mode === "air" && this.coyote > 0);
    if (this.buffer > 0 && canJump) {
      const sticky = this.mode === "ground" && this.on && this.on.flags & F.STICKY ? 0.6 : 1;
      const s = this.mode === "ground" ? this.on : null;
      this.vy = b.jump * (this.mode === "swim" ? 0.86 : 1) * sticky + Math.max(0, s?.vy ?? 0);
      if (s) {
        this.vx += s.vx;
        this.vz += s.vz;
      }
      this.mode = "air";
      this.on = null;
      this.buffer = this.coyote = 0;
      this.rising = true;
      this.events.push({ type: "jump", power: 1 });
    }
    if (release && this.rising && this.vy > 0) {
      this.vy *= TUNING.cut;
      this.rising = false;
    }
    if (this.vy <= 0) this.rising = false;

    // Falling, floating and being blown about.
    if (this.mode === "air" || this.mode === "tumble") {
      let g = this.vy > 0 ? b.rise : b.fall;
      if (this.heavy) g *= TUNING.heavy;
      if (this.dart > 0 && this.size === TINY) g *= 0.45;
      this.vy -= g * dt;
      if (this.vy < -b.sink * (this.heavy ? 1.35 : 1)) this.vy = -b.sink * (this.heavy ? 1.35 : 1);
      this.gliding =
        this.size === TINY &&
        input.jump &&
        !this.rising &&
        (this.gliding || this.vy < 0.1) &&
        this.mode === "air";
      if (this.gliding && this.vy < -TUNING.glideSink)
        this.vy += (-TUNING.glideSink - this.vy) * Math.min(1, dt * 14);
      if (this.size === TINY) this.blow(w, dt);
    } else this.gliding = false;

    this.move(w, mx, mz);

    if (this.mode === "ground") {
      this.stride += this.speed * dt;
      const pace = b.h * (0.75 + 0.35 * Math.min(1, this.speed / b.run));
      if (this.stride > pace) {
        this.stride -= pace;
        this.events.push({ type: "step", foot: 0 });
      }
    }
    const { bounds } = w;
    this.x = Math.min(bounds.x1 - this.r, Math.max(bounds.x0 + this.r, this.x));
    this.z = Math.min(bounds.z1 - this.r, Math.max(bounds.z0 + this.r, this.z));
  }

  private blow(w: World, dt: number) {
    for (const v of w.winds) {
      if (this.y < v.y0 || this.y > v.y1) continue;
      const d = Math.hypot(this.x - v.x, this.z - v.z);
      if (d > v.r) continue;
      const k = (this.gliding ? 1 : 0.25) * Math.min(1, (1 - d / v.r) * 3);
      this.vx += v.ux * k * dt;
      this.vz += v.uz * k * dt;
      if (this.gliding && v.uy) {
        // A rising column carries her at its own speed, fading near the top.
        const near = Math.min(1, (v.y1 - this.y) / (0.18 * (v.y1 - v.y0)));
        const want = v.uy * near - TUNING.glideSink * (1 - near);
        if (this.vy < want) this.vy += (want - this.vy) * Math.min(1, dt * 26 * k);
      }
    }
  }

  private findWater(w: World) {
    const b = this.body;
    let at: Water | null = null;
    for (const q of w.waters)
      if (this.x > q.x0 && this.x < q.x1 && this.z > q.z0 && this.z < q.z1 && this.y < q.y) {
        if (!at || q.y > at.y) at = q;
      }
    if (at && !this.water) {
      if (this.vy < -0.4 || this.speed > b.run * 0.5)
        this.events.push({ type: "splash", power: Math.min(1, Math.abs(this.vy) / b.jump) });
      // Fast and flat, the smallest skips like a stone.
      if (this.size === TINY && this.speed > 2.2 && this.vy < 0) {
        this.vy = 0.9;
        this.vx *= 0.9;
        this.vz *= 0.9;
        this.y = at.y;
        this.mode = "air";
        this.events.push({ type: "skip", power: 1 });
        at = null;
      }
    }
    this.water = at;
    if (!at) {
      if (this.mode === "swim") this.mode = "air";
      return;
    }
    const float = at.y - TUNING.float * b.h;
    if (this.y < float - b.h * 0.02 && this.vy <= b.jump * 0.3) {
      if (this.mode === "ground" || this.mode === "air") {
        this.mode = "swim";
        this.on = null;
        this.heavy = false;
      }
    }
    if (this.mode === "swim") {
      const want = (float - this.y) * 7;
      this.vy += (want - this.vy) * Math.min(1, STEP * 9);
      if (this.y > float + b.h * 0.2) this.mode = "air";
    }
  }

  private steer(mx: number, mz: number, w: World) {
    const b = this.body;
    const dt = STEP;
    const ground = this.mode === "ground";
    const flags = ground && this.on ? this.on.flags : 0;
    let run = b.run;
    let accel = ground ? b.accel : b.air;
    let brake = ground ? b.brake : b.air * 0.55;
    if (flags & F.STICKY) run *= 0.38;
    if (flags & F.SLICK) {
      accel *= 0.16;
      brake *= 0.05;
      run *= 1.35;
    }
    if (this.gliding) run *= TUNING.glideRun;
    if (this.mode === "swim") {
      run = TUNING.swim[this.size];
      accel = run * 5;
      brake = run * 3;
    }
    let fx = 0;
    let fz = 0;
    if (this.water) {
      const deep = Math.min(1, (this.water.y - this.y) / b.h / TUNING.float);
      if (ground) run *= 1 - 0.35 * deep;
      const k =
        this.size === TINY ? Math.min(1, deep * 1.6) : this.size === NORMAL ? 0.2 * deep : 0;
      fx = this.water.fx * k;
      fz = this.water.fz * k;
    }
    if (this.mode === "tumble") {
      accel = brake =
        w.ground(this.x, this.z) >= this.y - 0.01 * b.h ? b.brake * 0.4 : b.brake * 0.05;
    }
    // Speed over the ground she'd have if she just stood in the current.
    const ux = this.vx - fx;
    const uz = this.vz - fz;
    const v = Math.hypot(ux, uz);
    const push = Math.hypot(mx, mz);
    const into = v > 1e-6 && push > 0.05 ? (ux * mx + uz * mz) / (v * push) : 0;
    if (v > run * 1.04 && into > -0.35) {
      // Carrying speed from another size: it fades, and she can bend it.
      const fade = this.dart > 0 ? TUNING.dartFade : ground ? b.fade : b.fade * 0.45;
      const keep = Math.max(run, v * Math.exp(-fade * dt * (push < 0.05 && ground ? 2.6 : 1)));
      let a = Math.atan2(uz, ux);
      if (push > 0.05) {
        let da = Math.atan2(mz, mx) - a;
        da = Math.atan2(Math.sin(da), Math.cos(da));
        const turn = (this.dart > 0 ? 3.4 : ground ? 5.5 : 2.6) * dt;
        a += Math.min(turn, Math.max(-turn, da));
      }
      this.vx = Math.cos(a) * keep + fx;
      this.vz = Math.sin(a) * keep + fz;
    } else {
      const tx = mx * run;
      const tz = mz * run;
      let dx = tx - ux;
      let dz = tz - uz;
      const d = Math.hypot(dx, dz);
      const rate =
        (push > 0.05 ? (into < -0.2 && ground ? accel + brake * 0.6 : accel) : brake) * dt;
      if (d > rate) {
        dx *= rate / d;
        dz *= rate / d;
      }
      this.vx += dx;
      this.vz += dz;
    }
    if (push > 0.05) {
      const want = Math.atan2(mx, mz);
      let da = want - this.face;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      this.face += da * Math.min(1, dt * (this.size === HUGE ? 7 : 16));
    }
  }

  private move(w: World, mx: number, mz: number) {
    const b = this.body;
    const dt = STEP;
    const far = Math.hypot(this.vx, this.vy, this.vz) * dt;
    const n = Math.min(28, Math.max(1, Math.ceil(far / (b.r * 0.6))));
    const list = nearby(w, this.x, this.z, b.r + far + b.r).slice();
    const h = dt / n;
    const wasGround = this.mode === "ground";
    for (let i = 0; i < n; i++) {
      const x0 = this.x;
      const z0 = this.z;
      this.x += this.vx * h;
      this.z += this.vz * h;
      const rising = this.vy > 0;
      this.y += this.vy * h;
      // Heads: stop under anything overhead.
      if (rising)
        for (const s of list) {
          if (!this.solid(s)) continue;
          const head = this.y + b.h;
          if (
            head > s.y0 &&
            head - this.vy * h <= s.y0 + b.h * 0.08 &&
            overlaps(s, this.x, this.z, b.r * 0.8)
          ) {
            this.y = s.y0 - b.h - 1e-5;
            this.vy = Math.min(0, this.vy);
          }
        }
      // Walls.
      const lip = this.mode === "air" ? b.step * 1.5 : b.step;
      for (let pass = 0; pass < 3; pass++) {
        let hit = false;
        for (const s of list) {
          if (!this.solid(s)) {
            if (this.y < s.y1 && overlaps(s, this.x, this.z, b.r * 0.8)) this.kick(s);
            continue;
          }
          if (s.y0 >= this.y + b.h - 1e-6 || topAt(s, this.x, this.z) <= this.y + lip) continue;
          const p = pushOut(s, this.x, this.z, b.r);
          if (!p) continue;
          const { nx, nz, depth } = p;
          if (depth > b.r * 1.5) {
            // Deep inside something: never squeeze out of the far side.
            this.x = x0;
            this.z = z0;
            this.vx = this.vz = 0;
            continue;
          }
          this.x += nx * depth;
          this.z += nz * depth;
          const into = (this.vx - s.vx) * nx + (this.vz - s.vz) * nz;
          if (into < 0) {
            this.vx -= into * nx;
            this.vz -= into * nz;
          }
          hit = true;
          if (this.grab(s, nx, nz, mx, mz, w)) return;
        }
        // The ground itself can be a wall: a bank or a cliff.
        const g = w.ground(this.x, this.z);
        if (g > this.y + lip) {
          const e = b.r * 0.5;
          let gx = w.ground(this.x + e, this.z) - w.ground(this.x - e, this.z);
          let gz = w.ground(this.x, this.z + e) - w.ground(this.x, this.z - e);
          const gl = Math.hypot(gx, gz);
          if (gl > 1e-6) {
            gx /= gl;
            gz /= gl;
            this.x -= gx * b.r * 0.5;
            this.z -= gz * b.r * 0.5;
            const into = this.vx * gx + this.vz * gz;
            if (into > 0) {
              this.vx -= into * gx;
              this.vz -= into * gz;
            }
            hit = true;
          }
        }
        if (!hit) break;
      }
      // Floors.
      if (this.vy <= 0 || wasGround) this.floor(w, list, b, wasGround);
    }
    if (this.size === TINY && b.drag && this.dart <= 0) {
      const k = Math.exp(-b.drag * dt * this.speed);
      this.vx *= k;
      this.vz *= k;
    }
  }

  private floor(w: World, list: Shape[], b: Body, was: boolean) {
    let top = w.ground(this.x, this.z);
    let on: Shape | null = null;
    // Forgiving edges: her toes are enough to stand on.
    for (const s of list) {
      if (!this.solid(s)) continue;
      const t = topAt(s, this.x, this.z);
      if (t <= top || t > this.y + b.step * 1.5) continue;
      if (overlaps(s, this.x, this.z, b.r * 0.75) && this.headroom(list, s, t)) {
        top = t;
        on = s;
      }
    }
    const stick = this.mode === "ground" ? b.step * 1.1 : 0;
    if (this.vy <= 0 && this.y <= top + stick) {
      const hard = -this.vy;
      this.y = top;
      this.vy = 0;
      const landed = this.mode === "air" || (this.mode === "tumble" && hard > b.jump * 0.4);
      if (on && on.flags & F.BOUNCE && this.size !== HUGE && this.mode !== "tumble") {
        this.vy = Math.max(b.jump * 1.75, hard * 0.8);
        this.mode = "air";
        this.on = null;
        this.events.push({ type: "bounce", power: 1 });
        return;
      }
      if (this.mode !== "tumble") {
        if (this.mode === "swim" && this.water && this.water.y - top > TUNING.float * b.h) {
          this.y = top;
          return;
        }
        this.mode = "ground";
      }
      this.on = on;
      if (landed && hard > 0.12 * b.jump) {
        this.events.push({ type: "land", power: hard / b.jump, heavy: this.heavy });
        if (on && !was) {
          // Match a moving floor instead of sliding on it.
          this.vx -= on.vx;
          this.vz -= on.vz;
        }
      }
      this.heavy = false;
      this.gliding = false;
    } else if (this.mode === "ground") {
      if (this.on) {
        this.vx += this.on.vx;
        this.vz += this.on.vz;
      }
      this.mode = "air";
      this.on = null;
      this.coyote = TUNING.coyote;
    }
  }

  /** Stepping up onto something must not put her head through the ceiling. */
  private headroom(list: Shape[], on: Shape, top: number) {
    if (top < this.y + 1e-3) return true;
    for (const s of list)
      if (
        s !== on &&
        this.solid(s) &&
        s.y0 < top + this.h * 0.98 &&
        s.y0 > this.y + this.h * 0.6 &&
        overlaps(s, this.x, this.z, this.r * 0.75)
      )
        return false;
    return true;
  }

  private kick(s: Shape) {
    const t = this.kicked.get(s) ?? -9;
    if (this.clock - t < 2) return;
    this.kicked.set(s, this.clock);
    this.events.push({ type: "kick", shape: s });
  }

  /** Take hold of a wall, or pull up onto a ledge. */
  private grab(s: Shape, nx: number, nz: number, mx: number, mz: number, w: World): boolean {
    const b = this.body;
    if (this.noClimb > 0 || this.dart > 0 || this.mode === "tumble" || s.flags & F.SHEER)
      return false;
    const into = -(mx * nx + mz * nz);
    if (into < 0.35) return false;
    const top = topAt(s, this.x - nx * b.r, this.z - nz * b.r);
    const up = top - this.y;
    const air = this.mode === "air" || this.mode === "swim";
    // A ledge within reach of her arms. The smallest climbs instead.
    if (
      air &&
      this.vy < b.jump * 0.55 &&
      up > b.step &&
      up < b.h * (this.size === TINY ? 0.8 : 1.02)
    ) {
      if (this.pullUp(w, top, nx, nz)) return true;
    }
    const holds = this.size === TINY ? F.CLIMB | F.LADDER : this.size === NORMAL ? F.LADDER : 0;
    if (s.flags & holds && up > b.step * 2 && s.y0 < this.y + b.h * 0.6 && this.vy < b.jump * 0.8) {
      this.mode = "climb";
      this.on = s;
      this.nx = nx;
      this.nz = nz;
      this.vx = this.vy = this.vz = 0;
      this.heavy = this.gliding = false;
      this.events.push({ type: "climb", power: 1 });
      return true;
    }
    return false;
  }

  private pullUp(w: World, top: number, nx: number, nz: number): boolean {
    const b = this.body;
    const x = this.x - nx * b.r * 1.9;
    const z = this.z - nz * b.r * 1.9;
    // Is there space to stand up there?
    for (const s of nearby(w, x, z, b.r)) {
      if (!this.solid(s)) continue;
      if (s.y0 < top + b.h && topAt(s, x, z) > top + b.step && overlaps(s, x, z, b.r * 0.8))
        return false;
    }
    this.mode = "mantle";
    this.mantleT = 0;
    this.mx0 = this.x;
    this.my0 = this.y;
    this.mz0 = this.z;
    this.mx1 = x;
    this.my1 = top + 1e-4;
    this.mz1 = z;
    this.nx = nx;
    this.nz = nz;
    this.on = null;
    this.vx = this.vy = this.vz = 0;
    this.heavy = this.gliding = false;
    this.events.push({ type: "mantle", power: 1 });
    return true;
  }

  private climb(input: Input, w: World, press: boolean) {
    const b = this.body;
    const s = this.on;
    const dt = STEP;
    if (!s || s.off) {
      this.mode = "air";
      this.on = null;
      return;
    }
    this.x += s.vx * dt;
    this.y += s.vy * dt;
    this.z += s.vz * dt;
    const into = -(input.mx * this.nx + input.mz * this.nz);
    const side = input.mx * -this.nz + input.mz * this.nx;
    this.vy = into * b.climb;
    const vs = side * b.climb * 0.8;
    this.vx = -this.nz * vs;
    this.vz = this.nx * vs;
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    this.y += this.vy * dt;
    if (press) {
      this.mode = "air";
      this.on = null;
      // Off the wall, or off a rope towards wherever she's pushing.
      let ox = this.nx;
      let oz = this.nz;
      if (into < 0.3) {
        ox = this.nx * 0.4 + input.mx;
        oz = this.nz * 0.4 + input.mz;
        const o = Math.hypot(ox, oz) || 1;
        ox /= o;
        oz /= o;
      }
      this.vx = ox * b.run * 0.95;
      this.vz = oz * b.run * 0.95;
      this.vy = b.jump * 0.92;
      this.noClimb = 0.22;
      this.rising = true;
      this.buffer = 0;
      this.face = Math.atan2(ox, oz);
      this.events.push({ type: "leap", power: 1 });
      return;
    }
    this.face = Math.atan2(-this.nx, -this.nz);
    // Stay on the face, and turn with it round a pole.
    const p = pushOut(s, this.x, this.z, b.r * 1.6);
    if (!p) {
      this.mode = "air";
      this.on = null;
      return;
    }
    this.nx = p.nx;
    this.nz = p.nz;
    const d = p.depth - b.r * 0.6;
    this.x += this.nx * d;
    this.z += this.nz * d;
    // Others in the way: walls in the corner, things overhead, the floor.
    for (const q of nearby(w, this.x, this.z, b.r * 1.5)) {
      if (q === s || !this.solid(q)) continue;
      const top = topAt(q, this.x, this.z);
      if (
        this.vy > 0 &&
        q.y0 > this.y + b.h * 0.6 &&
        q.y0 < this.y + b.h &&
        overlaps(q, this.x, this.z, b.r * 0.6)
      ) {
        this.y = q.y0 - b.h;
        continue;
      }
      if (q.y0 < this.y + b.h * 0.9 && top > this.y + b.step) {
        const o = pushOut(q, this.x, this.z, b.r * 0.9);
        if (o) {
          // Climb straight on over a face that stands proud of this one.
          const facing = o.nx * this.nx + o.nz * this.nz;
          this.x += o.nx * o.depth;
          this.z += o.nz * o.depth;
          if (facing > 0.7 && q.flags & (F.CLIMB | F.LADDER) && top > this.y + b.h * 0.3) {
            this.on = q;
            return;
          }
        }
      }
    }
    const top = topAt(s, this.x - this.nx * b.r, this.z - this.nz * b.r);
    if (this.y + b.h * 0.55 > top) {
      if (into > 0.1 && this.pullUp(w, top, this.nx, this.nz)) return;
      this.y = Math.min(this.y, top - b.h * 0.55);
    }
    let floor = w.ground(this.x, this.z);
    for (const q of nearby(w, this.x, this.z, b.r * 0.6)) {
      const t = topAt(q, this.x, this.z);
      if (q !== s && t > floor && t < this.y + b.step) floor = t;
    }
    if (this.y <= floor) {
      this.y = floor;
      if (into < 0) {
        this.mode = "ground";
        this.on = null;
        this.vx = this.nx * b.run * 0.4;
        this.vz = this.nz * b.run * 0.4;
        this.noClimb = 0.15;
      }
    } else if (this.y + b.h * 0.7 < s.y0) {
      this.mode = "air";
      this.on = null;
    }
  }
}
