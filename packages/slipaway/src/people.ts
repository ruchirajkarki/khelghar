/** The night shift: a sleepy guard with a torch and a cleaner with headphones. */
import type { FloorMap } from "./floor";
import type { Octo } from "./octo";
import type { AreaId, Walk } from "./plan";
import type { World } from "./solids";
import { clamp, dist, flat, set, smooth, turn, type V3, v3 } from "./vec";

export type Mood = "walk" | "asleep" | "look" | "search" | "chase" | "reach" | "scold" | "back";

export const EYES = {
  /** Half angle of the torch, and of what they notice at all. */
  torch: 0.3,
  side: 0.95,
  far: 10.5,
  stroll: 0.78,
  hurry: 1.35,
  chase: 2.15,
  /** How high up a wall a hand can get. */
  reach: 2.3,
  grab: 0.72,
};

export interface Noise {
  at: V3;
  loud: number;
  area: AreaId;
}

export type PersonEvent = "hm" | "huh" | "there" | "lost" | "wake" | "tank" | "high" | "grab";

export class Person {
  pos = v3();
  yaw = 0;
  /** Where the torch points, on top of the body's turn, and down. */
  sway = 0;
  dip = 0.32;
  mood: Mood = "walk";
  /** 0 calm, 1 sure. */
  doubt = 0;
  speed = 0;
  lastSeen = v3();
  /** Sees the octopus this step, and how plainly. */
  sight = 0;
  events: PersonEvent[] = [];
  private i = 0;
  private wait = 0;
  private path: [number, number][] = [];
  private repath = 0;
  private timer = 0;
  private lost = 0;
  private t = 0;
  private eyeAt = v3();
  private drowse = 0;
  private held = 0;
  private bored = 12;

  constructor(
    readonly kind: "guard" | "cleaner",
    readonly area: AreaId,
    public walk: Walk,
    private world: World,
    private map: FloorMap,
    /** Quicker to notice, later in the night. */
    public keen = 1,
    start = 0,
  ) {
    this.i = start % walk.points.length;
    const p = walk.points[this.i];
    set(this.pos, p[0], walk.floor, p[1]);
    this.yaw = p[3] ?? 0;
    this.t = start * 3.7;
  }

  sleep() {
    this.mood = "asleep";
    this.drowse = 0;
    return this;
  }

  eye(out = this.eyeAt): V3 {
    return set(out, this.pos.x, this.pos.y + (this.mood === "asleep" ? 1.1 : 1.62), this.pos.z);
  }

  /** The way the torch points. */
  beam(out: V3): V3 {
    const y = this.yaw + this.sway;
    const c = Math.cos(this.dip);
    return set(out, -Math.sin(y) * c, -Math.sin(this.dip), -Math.cos(y) * c);
  }

  /** How plainly it sees the octopus: 0 not at all, 1 can't miss it. */
  notice(o: Octo, light: number): number {
    if (this.mood === "asleep") return 0;
    const e = this.eye();
    const dx = o.pos.x - e.x;
    const dy = o.pos.y - e.y;
    const dz = o.pos.z - e.z;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const far = this.kind === "guard" ? EYES.far : 5.5;
    if (d > far) return 0;
    const off = Math.abs(turn(this.yaw, Math.atan2(-dx, -dz)));
    const b = this.beam(v3());
    const lit =
      this.kind === "guard"
        ? smooth(
            EYES.torch * 1.35,
            EYES.torch * 0.8,
            Math.acos(clamp((b.x * dx + b.y * dy + b.z * dz) / d, -1, 1)),
          )
        : 0;
    const field = Math.max(lit, d < 1 ? 1 : smooth(EYES.side, EYES.side * 0.6, off));
    if (field <= 0) return 0;
    const plain = 1 - o.match;
    let show: number;
    if (o.match >= 0.97) show = o.shape || d > 1.5 ? 0 : 0.12;
    else show = 0.25 + 0.75 * plain;
    if (show <= 0) return 0;
    show *= 0.55 + 0.45 * smooth(0.2, 2, o.pace);
    const bright = Math.max(lit, light * (this.kind === "cleaner" ? 1 : 0.62));
    const close = 1 / (0.6 + (d / 4.2) ** 2);
    const v = field * show * bright * Math.min(1.6, close);
    if (v < 0.015) return 0;
    return this.world.sees(e, o.pos, 0.3) ? v : 0;
  }

  hear(n: Noise) {
    if (this.kind === "cleaner" || n.area !== this.area) return;
    const d = dist(n.at, this.pos);
    const heard = n.loud * smooth(13, 2, d);
    if (this.mood === "asleep") {
      this.drowse += heard * 0.8;
      if (this.drowse > 1) this.wake(n.at);
      return;
    }
    if (heard < 0.25 || this.mood === "chase") return;
    this.doubt = Math.max(this.doubt, 0.45);
    set(this.lastSeen, n.at.x, n.at.y, n.at.z);
    this.go("search", "huh");
    this.timer = 4;
  }

  wake(at: V3) {
    if (this.mood !== "asleep") return;
    this.doubt = 0.5;
    set(this.lastSeen, at.x, at.y, at.z);
    this.go("search", "wake");
    this.timer = 4;
  }

  private go(m: Mood, say?: PersonEvent) {
    if (this.mood === m) return;
    this.mood = m;
    this.path = [];
    this.repath = 0;
    this.held = 0;
    if (say) this.events.push(say);
  }

  step(o: Octo, light: number, sameArea: boolean, dt: number): boolean {
    this.events.length = 0;
    this.t += dt;
    if (this.mood === "asleep") {
      this.speed = 0;
      this.drowse = Math.max(0, this.drowse - dt * 0.09);
      // Scrabbling about right beside a sleeper wakes him.
      if (sameArea && dist(o.pos, this.pos) < 2.4 && o.pace > 1.5 && o.mode === "grip")
        this.drowse += dt * 0.55;
      if (this.drowse > 1) this.wake(o.pos);
      return false;
    }
    const s = sameArea ? this.notice(o, light) : 0;
    this.sight = s;
    // An octopus in a tank is where an octopus should be.
    const safe = !!o.pool?.home && o.depth > 0;
    this.bored = Math.max(0, this.bored - dt);
    if (s > 0 && safe && this.mood !== "chase" && this.mood !== "look") {
      // Now and then he looks in, to say goodnight.
      this.doubt = Math.max(0, this.doubt - dt * 0.2);
      if (this.bored <= 0 && s > 0.12 && (this.mood === "walk" || this.mood === "search")) {
        this.bored = 40;
        set(this.lastSeen, o.pos.x, o.pos.y, o.pos.z);
        this.go("look", "tank");
        this.timer = 1.8;
        this.doubt = 0;
      }
    } else if (s > 0) {
      this.doubt = Math.min(
        safe ? 0.3 : 1,
        this.doubt + s * this.keen * dt * (this.mood === "walk" ? 0.95 : 1.35),
      );
      set(this.lastSeen, o.pos.x, o.pos.y, o.pos.z);
      this.lost = 0;
    } else {
      this.lost += dt;
      this.doubt = Math.max(0, this.doubt - dt * (this.mood === "walk" ? 0.13 : 0.08));
    }
    let grabbed = false;
    const m = this.mood;
    if (m === "walk" || m === "back") {
      this.stroll(dt);
      if (this.doubt > 0.3) {
        this.go("look", "hm");
        this.timer = 2.4;
      }
    } else if (m === "look") {
      this.speed = 0;
      this.face(this.lastSeen, dt, 3);
      this.timer -= dt;
      if (this.doubt >= 1) this.go("chase", "there");
      else if (this.doubt > 0.62 && !safe) {
        this.go("search");
        this.timer = 3.5;
      } else if (this.timer < 0) {
        this.go("back", this.doubt > 0.2 && !safe ? "lost" : undefined);
        this.doubt = Math.min(this.doubt, 0.2);
      }
    } else if (m === "search") {
      const there = this.travel(this.lastSeen.x, this.lastSeen.z, EYES.hurry, dt, 1.1);
      this.face(this.lastSeen, dt, 3);
      if (there) this.sway = Math.sin(this.t * 1.9) * 0.6;
      if (there) this.timer -= dt;
      if (this.doubt >= 1) this.go("chase", "there");
      else if (this.timer < 0) {
        this.go("back", safe ? undefined : "lost");
        this.doubt = 0.12;
      }
    } else if (m === "chase") {
      const up = o.pos.y - this.pos.y;
      const near = this.travel(this.lastSeen.x, this.lastSeen.z, EYES.chase, dt, 0.35);
      this.face(this.lastSeen, dt, 7);
      const d = flat(this.pos, o.pos);
      if (safe) this.go("scold", "tank");
      else if (d < EYES.grab && up < EYES.reach && up > -0.6 && sameArea) {
        this.held += dt;
        if (this.held > 0.22 && this.world.sees(this.eye(), o.pos, 0.4)) {
          grabbed = true;
          this.events.push("grab");
        }
      } else {
        this.held = 0;
        if (near && up >= EYES.reach && s > 0) this.go("scold", "high");
        else if (this.lost > 3.2 || (near && this.lost > 1.1) || (!sameArea && this.lost > 1.6)) {
          this.go("search", "lost");
          this.doubt = 0.5;
          this.timer = 3;
        }
      }
      if (this.mood === "scold") this.timer = 3.2;
    } else if (m === "scold") {
      this.speed = 0;
      this.face(this.lastSeen, dt, 5);
      this.timer -= dt;
      const up = o.pos.y - this.pos.y;
      if (!safe && s > 0 && up < EYES.reach - 0.15 && this.timer < 2) this.go("chase");
      else if (this.timer < 0) {
        this.doubt = safe ? 0 : 0.3;
        this.go("back");
        if (!safe) {
          this.timer = 0;
          this.wait = 0;
        }
      }
    }
    if (this.mood === "walk" || this.mood === "back") {
      // A slow, sleepy sweep of the torch.
      this.sway +=
        (Math.sin(this.t * 0.62) * 0.55 + Math.sin(this.t * 0.23) * 0.2 - this.sway) *
        Math.min(1, dt * 2);
      this.dip += (0.3 + Math.sin(this.t * 0.41) * 0.14 - this.dip) * Math.min(1, dt * 2);
    }
    return grabbed;
  }

  private stroll(dt: number) {
    const p = this.walk.points[this.i];
    if (this.wait > 0) {
      this.wait -= dt;
      this.speed = 0;
      if (p[3] !== undefined) this.yaw += turn(this.yaw, p[3]) * Math.min(1, dt * 1.6);
      if (this.wait <= 0) this.i = (this.i + 1) % this.walk.points.length;
      return;
    }
    if (this.travel(p[0], p[1], this.kind === "guard" ? EYES.stroll : 0.6, dt, 0.12)) {
      this.wait = p[2];
      this.mood = "walk";
    }
  }

  /** Step toward a spot, round the furniture. True when there. */
  private travel(x: number, z: number, speed: number, dt: number, close: number): boolean {
    if (Math.hypot(x - this.pos.x, z - this.pos.z) < close) {
      this.speed = 0;
      return true;
    }
    this.repath -= dt;
    if (this.repath <= 0 || !this.path.length) {
      this.repath = this.mood === "chase" ? 0.35 : 1.5;
      this.path = this.map.path(this.pos.x, this.pos.z, x, z);
      if (this.path.length && this.map.clear(this.pos.x, this.pos.z, x, z)) this.path = [[x, z]];
    }
    const to = this.path[0];
    if (!to) {
      this.speed = 0;
      return true;
    }
    const dx = to[0] - this.pos.x;
    const dz = to[1] - this.pos.z;
    const l = Math.hypot(dx, dz);
    if (l < 0.1) {
      this.path.shift();
      if (!this.path.length) {
        this.speed = 0;
        return true;
      }
      return false;
    }
    const want = Math.atan2(-dx, -dz);
    this.yaw += turn(this.yaw, want) * Math.min(1, dt * (this.mood === "chase" ? 7 : 3.2));
    const facing = Math.cos(turn(this.yaw, want));
    this.speed += (speed * clamp(facing, 0.15, 1) - this.speed) * Math.min(1, dt * 5);
    const go = Math.min(l, this.speed * dt);
    this.pos.x += (dx / l) * go;
    this.pos.z += (dz / l) * go;
    return false;
  }

  private face(at: V3, dt: number, rate: number) {
    const e = this.eye();
    const dx = at.x - e.x;
    const dz = at.z - e.z;
    if (this.speed < 0.1) this.yaw += turn(this.yaw, Math.atan2(-dx, -dz)) * Math.min(1, dt * rate);
    this.sway +=
      (clamp(turn(this.yaw, Math.atan2(-dx, -dz)), -0.9, 0.9) - this.sway) *
      Math.min(1, dt * rate * 1.5);
    this.dip +=
      (clamp(Math.atan2(e.y - at.y, Math.hypot(dx, dz)), -1.1, 1.2) - this.dip) *
      Math.min(1, dt * rate * 1.5);
  }
}
