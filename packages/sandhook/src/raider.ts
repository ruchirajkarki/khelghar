/**
 * Raiders: people on sand yachts who want the iron. They come alongside, wind
 * up, and throw a cutting line. Hook the mast and lean away and over they go,
 * sitting in the sand and shouting. Nobody is hurt.
 */
import type { Land } from "./land";
import { clamp, ease, flat, gap, set, toward, type V3, v3, wrap, yawOf } from "./maths";
import type { Ride } from "./ride";

export const RAID = { fast: 25, near: 13, wind: 1.15, every: 4.5, tips: 21 };

export class Raider {
  readonly pos = v3();
  readonly vel = v3();
  yaw = 0;
  speed = 20;
  /** 0 upright, 1 over. */
  tip = 0;
  tipSide = 1;
  over = false;
  since = 0;
  side = 1;
  /** Winding up a throw, seconds left; 0 when not. */
  winding = 0;
  rest = 2.5;
  gone = false;

  constructor(r: Ride) {
    this.side = r.rng() < 0.5 ? -1 : 1;
    const c = Math.cos(r.facing);
    const s = Math.sin(r.facing);
    const back = -46;
    const out = this.side * 24;
    set(this.pos, r.me.x + c * back - s * out, 0, r.me.z + s * back + c * out);
    this.pos.y = r.land.height(this.pos.x, this.pos.z);
    this.yaw = r.facing;
    this.speed = r.board.speed + 8;
  }

  /** The masthead ring, where a hook catches. */
  mast(o: V3, land: Land): V3 {
    void land;
    const lean = this.tip * 1.35 * this.tipSide;
    const h = 6.2;
    return set(
      o,
      this.pos.x - Math.sin(this.yaw) * Math.sin(lean) * h,
      this.pos.y + Math.cos(lean) * h,
      this.pos.z + Math.cos(this.yaw) * Math.sin(lean) * h,
    );
  }

  /** You're on its mast and leaning. Returns true when it goes over. */
  pulled(r: Ride, dt: number): boolean {
    const b = r.board;
    const dx = b.pos.x - this.pos.x;
    const dz = b.pos.z - this.pos.z;
    const across =
      (-dx * Math.sin(this.yaw) + dz * Math.cos(this.yaw)) / Math.max(1, Math.hypot(dx, dz));
    this.tipSide = across >= 0 ? 1 : -1;
    this.tip += ((Math.abs(across) * r.rope.tension) / RAID.tips) * 0.75 * dt;
    if (this.tip < 1) return false;
    this.tip = 1;
    this.over = true;
    r.tally.iron += 1;
    r.tally.style += 150;
    r.say({ type: "capsize", at: this.pos, iron: 1 });
    r.board.boost = 1;
    return true;
  }

  step(r: Ride, dt: number) {
    if (this.gone) return;
    this.since += dt;
    const { land } = r;
    if (this.over) {
      this.speed *= 1 - ease(1.3, dt);
      if (this.since > 90) this.gone = true;
    } else {
      this.tip =
        r.hooked?.kind === "raider" && r.raiders[r.hooked.i] === this
          ? this.tip
          : toward(this.tip, 0, dt * 0.5);
      const c = Math.cos(r.facing);
      const s = Math.sin(r.facing);
      const quit = r.after >= 0 || r.mode === "mount" || this.since > 55;
      const out = quit ? this.side * 90 : this.side * (this.winding > 0 ? 9.5 : RAID.near);
      const ahead = quit ? -40 : 5;
      const tx = r.me.x + c * ahead - s * out;
      const tz = r.me.z + s * ahead + c * out;
      const dx = tx - this.pos.x;
      const dz = tz - this.pos.z;
      const far = Math.hypot(dx, dz);
      const front = dx * Math.cos(this.yaw) + dz * Math.sin(this.yaw);
      const want = far < 9 ? r.facing : yawOf(dx, dz);
      this.yaw = wrap(this.yaw + clamp(wrap(want - this.yaw) * 2, -1.15, 1.15) * dt);
      const mine = Math.hypot(r.board.vel.x, r.board.vel.z);
      this.speed += (clamp(mine + front * 0.5, 5, RAID.fast) - this.speed) * ease(1.6, dt);
      this.attack(r, dt);
      if (quit && far > 80) this.gone = true;
    }
    // Pushed off its line by posts, like everything else.
    const p = land.hit(this.pos.x, this.pos.y, this.pos.z, 2);
    if (p) {
      const nx = this.pos.x - p.x;
      const nz = this.pos.z - p.z;
      const d = Math.max(0.1, Math.hypot(nx, nz));
      if (d < p.r + 3) {
        this.pos.x += (nx / d) * 14 * dt;
        this.pos.z += (nz / d) * 14 * dt;
      }
    }
    const px = this.pos.x;
    const pz = this.pos.z;
    this.pos.x += Math.cos(this.yaw) * this.speed * dt;
    this.pos.z += Math.sin(this.yaw) * this.speed * dt;
    this.pos.y += (land.broad(this.pos.x, this.pos.z, 2) - this.pos.y) * ease(9, dt);
    set(this.vel, (this.pos.x - px) / dt, 0, (this.pos.z - pz) / dt);
  }

  private attack(r: Ride, dt: number) {
    if (r.mode !== "board" || r.after >= 0) {
      this.winding = 0;
      return;
    }
    const d = gap(this.pos, r.me);
    this.rest -= dt;
    if (this.winding > 0) {
      this.winding -= dt;
      if (this.winding > 0) return;
      this.winding = 0;
      this.rest = RAID.every;
      // It only lands if you're still beside it: brake, surge or swing wide and it falls short.
      if (d > 15) {
        r.say({ type: "miss" });
        return;
      }
      if (r.hooked && r.rope.held && r.hooked.kind === "beast") {
        r.letGo(1);
        r.say({ type: "cut" });
      } else {
        const push = this.side * -7;
        r.board.vel.x += -Math.sin(r.facing) * push;
        r.board.vel.z += Math.cos(r.facing) * push;
        r.say({ type: "bump", hard: 7 });
      }
      return;
    }
    if (this.rest <= 0 && d < 17 && flat(r.board.vel) > 6) {
      this.winding = RAID.wind * (r.gentle ? 1.5 : 1);
      r.say({ type: "cutter" });
    }
  }
}
