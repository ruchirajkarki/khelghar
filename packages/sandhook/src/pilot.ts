/**
 * Pretend riders. They see what a player sees and have a player's controls:
 * lean, hold, haul. A clumsy one is late and shaky, a good one swings wide.
 * They tune the game and prove that every ride can be won.
 */
import { apart, WORLD, wayAt } from "./land";
import { clamp, gap, type Random, random, wrap, yawOf } from "./maths";
import { ahead } from "./mount";
import type { Hands, Ride } from "./ride";

export interface Skill {
  name: string;
  /** Seconds late with the thumb, and with the lean. */
  late: number;
  lateLean: number;
  /** Wobble in the lean, and how often it changes. */
  shaky: number;
  /** 0 just hangs on, 1 swings hard from side to side. */
  swing: number;
  /** Lets the rope sing up to here before easing off. */
  brave: number;
  /** Chance of missing a warning altogether. */
  dozy: number;
  /** How far back they haul. */
  haul: number;
}

export const SKILLS: Record<"beginner" | "average" | "expert", Skill> = {
  beginner: {
    name: "beginner",
    late: 0.42,
    lateLean: 0.26,
    shaky: 0.42,
    swing: 0.25,
    brave: 1.2,
    dozy: 0.2,
    haul: 0.6,
  },
  average: {
    name: "average",
    late: 0.27,
    lateLean: 0.16,
    shaky: 0.2,
    swing: 0.65,
    brave: 0.7,
    dozy: 0.06,
    haul: 0.8,
  },
  expert: {
    name: "expert",
    late: 0.15,
    lateLean: 0.09,
    shaky: 0.05,
    swing: 1,
    brave: 0.55,
    dozy: 0,
    haul: 1,
  },
};

export class Pilot {
  readonly hands: Hands = { steer: 0, hold: false, pull: 0 };
  readonly skill: Skill;
  private rng: Random;
  private leans: number[] = [];
  private holds: boolean[] = [];
  private wobble = 0;
  private wobbleFor = 0;
  private side = 1;
  private missed = false;
  private lastTrick = -1;
  private easeOff = 0;

  constructor(skill: Skill, seed = 1) {
    this.skill = skill;
    this.rng = random(seed * 977 + 13);
  }

  play(r: Ride, dt = 1 / 60): Hands {
    let lean = 0;
    let hold = false;
    switch (r.mode) {
      case "board":
        [lean, hold] = this.ride(r, dt);
        break;
      case "vault":
        break;
      case "back":
        [lean, hold] = this.back(r);
        break;
      case "heave":
        hold = r.soft && r.softFor > this.skill.late * 0.5;
        break;
      case "glory": {
        const v = r.beasts[r.on].vel.y;
        hold = !(r.beasts[r.on].flying && v < 1 + this.skill.late * 17);
        break;
      }
      case "mount":
        [lean, hold] = r.great ? this.tow(r) : this.mount(r);
        break;
    }
    // Slow thumbs.
    this.wobbleFor -= dt;
    if (this.wobbleFor <= 0) {
      this.wobbleFor = 0.25 + this.rng() * 0.6;
      this.wobble = (this.rng() * 2 - 1) * this.skill.shaky;
    }
    this.leans.push(clamp(lean + this.wobble, -1, 1));
    this.holds.push(hold);
    if (this.leans.length > this.skill.lateLean / dt) this.hands.steer = this.leans.shift() ?? 0;
    if (this.holds.length > this.skill.late / dt) this.hands.hold = this.holds.shift() ?? false;
    this.hands.pull = this.skill.haul;
    return this.hands;
  }

  /** Lean needed to point at a place. */
  private to(r: Ride, x: number, z: number) {
    return clamp(wrap(yawOf(x - r.board.pos.x, z - r.board.pos.z) - r.board.yaw) * 2.2, -1, 1);
  }

  /** Round whatever stands in the way. */
  private dodge(r: Ride, lean: number): number {
    const { pos, vel } = r.board;
    const v = Math.hypot(vel.x, vel.z);
    if (v < 4) return lean;
    const c = vel.x / v;
    const s = vel.z / v;
    let out = lean;
    let near = 1e9;
    const see = (x: number, z: number, rad: number, wait: number) => {
      const dx = apart(x, pos.x);
      const dz = apart(z, pos.z);
      const front = dx * c + dz * s;
      const beside = -dx * s + dz * c;
      if (front < -1 || front > v * wait || front > near) return;
      const room = rad + 2.6;
      if (Math.abs(beside) > room) return;
      near = front;
      out = beside > 0 ? -1 : 1;
    };
    for (const p of r.land.posts)
      if (!p.gone && Math.abs(apart(p.x, pos.x)) < 50) see(p.x, p.z, p.r, 1.15);
    for (const b of r.bolts) see(b.at.x, b.at.z, 4.2, 1.6);
    return out;
  }

  private ride(r: Ride, dt: number): [number, boolean] {
    const { board, rope } = r;
    if (r.after >= 0) return [0, true];
    // Raiders: get a line on the mast and lean out.
    if (r.hooked?.kind === "raider") {
      const m = r.raiders[r.hooked.i];
      const away = yawOf(board.pos.x - m.pos.x, board.pos.z - m.pos.z);
      const want = wrap(m.yaw + clamp(wrap(away - m.yaw), -0.9, 0.9));
      return [this.dodge(r, clamp(wrap(want - board.yaw) * 2, -1, 1)), rope.strain < 0.8];
    }
    if (r.great) return this.sleeper(r);
    if (r.quest.kind === "crossing") return this.cross(r);
    const b = r.beasts[0];
    this.easeOff = Math.max(0, this.easeOff - dt);
    if (!r.hooked) {
      // Aim for where its shoulder will be.
      const d = gap(b.pos, board.pos);
      const t = clamp(d / 40, 0, 1.4);
      const off = b.depth > 0.5 ? 0 : 7;
      const s =
        Math.sign(
          -(b.pos.x - board.pos.x) * Math.sin(b.yaw) + (b.pos.z - board.pos.z) * Math.cos(b.yaw),
        ) || 1;
      const x = b.pos.x + b.vel.x * t + Math.sin(b.yaw) * off * s;
      const z = b.pos.z + b.vel.z * t - Math.cos(b.yaw) * off * s;
      return [this.dodge(r, this.to(r, x, z)), this.easeOff <= 0];
    }
    const h = r.hooked;
    const mine = r.beasts[h.i];
    if (r.canVault && rope.held) return [0, false];
    // Let go before it drags you under, or the rope goes.
    const wornBy = mine.depth > 0.35 ? 0.35 : this.skill.brave;
    if (rope.strain > wornBy) {
      this.easeOff = 0.25;
      return [this.to(r, r.ring.x, r.ring.z), false];
    }
    // Where am I behind it, and how far round?
    const dx = board.pos.x - r.ring.x;
    const dz = board.pos.z - r.ring.z;
    const back = wrap(yawOf(dx, dz) - wrap(mine.yaw + Math.PI));
    if (Math.abs(back) > 0.95) this.side = back > 0 ? 1 : -1;
    if (rope.length < 13 || this.rng() < 0.002) {
      // Close: just come alongside.
      const s = back > 0 ? 1 : -1;
      const sx = r.ring.x + Math.sin(mine.yaw) * 5 * s + mine.vel.x * 0.5;
      const sz = r.ring.z - Math.cos(mine.yaw) * 5 * s + mine.vel.z * 0.5;
      return [this.dodge(r, this.to(r, sx, sz)), true];
    }
    // Swing: head across its path, one way and then the other.
    const across = this.side * (0.35 + 0.75 * this.skill.swing);
    const want = wrap(mine.yaw + across);
    const lean = clamp(wrap(want - board.yaw) * 2, -1, 1);
    return [this.dodge(r, lean * (0.4 + 0.6 * this.skill.swing)), true];
  }

  private cross(r: Ride): [number, boolean] {
    const { board } = r;
    const f = r.flags.find((g) => !g.done && g.x > board.pos.x + 4);
    let x = board.pos.x + 60;
    let z = WORLD / 2 + wayAt("open", x);
    if (f && f.x < board.pos.x + 130) {
      x = f.x;
      z = f.z;
    }
    // Crouch down the slopes, stand up them; and hold to call.
    return [this.dodge(r, this.to(r, x, z)), r.canCall || board.vel.y < 0.6];
  }

  private back(r: Ride): [number, boolean] {
    const { trick, skill } = { trick: r.trick, skill: this.skill };
    const b = r.beasts[r.on];
    if (r.tricks !== this.lastTrick) {
      this.lastTrick = r.tricks;
      this.missed = this.rng() < skill.dozy;
    }
    let lean = 0;
    const spike = b.next >= 0 ? b.shape.spikes[b.next] : null;
    // The ridge in front of you, not the one after it.
    const w = b.shape.ridges
      .filter((o) => r.s > o.from - 0.2 && r.s < o.to + 4.5)
      .sort((p, q) => q.to - p.to)[0];
    if (w) {
      if (r.a > w.left - 0.14 && r.a < w.right + 0.14) {
        const left = w.left > -0.95 ? w.left - 0.2 : -9;
        const right = w.right < 0.95 ? w.right + 0.2 : 9;
        const go = Math.abs(r.a - left) < Math.abs(r.a - right) ? left : right;
        lean = clamp((go - r.a) * 4, -1, 1);
      }
    }
    if (!lean && spike && r.s - spike.s < 2.5) lean = clamp((spike.a - r.a) * 2, -1, 1);
    if (Math.abs(r.a) > 0.75) lean = -Math.sign(r.a);
    if (this.missed) return [lean, false];
    if (r.canVault && trick.phase !== "act") {
      return [0, r.clock % 0.8 < 0.4];
    }
    if (trick.phase === "act") {
      if (trick.kind === "roll") return [-trick.side, true];
      if (trick.kind === "arc") return [lean, b.vel.y < 1 || !b.flying];
      return [lean, true];
    }
    if (trick.phase === "tell") return [lean, trick.kind !== "arc" && trick.t < 0.55 + skill.late];
    return [lean, false];
  }

  private mount(r: Ride): [number, boolean] {
    const h = ahead(r);
    const b = r.beasts[r.friend];
    const m = r.mount;
    if (!h) return [0, false];
    const x = r.me.x;
    const late = this.skill.late * b.speed;
    if (h.kind === "bar") return [0, x + late > h.x - 26 && x < h.x + 1];
    if (h.kind === "gap") {
      const nose = b.pos.x - 3 + late;
      return [0, nose > h.x - 55 && nose < h.x - 7 && !b.flying];
    }
    if (h.kind === "cable") return [0, x + late > h.x - 14 && x < h.x + 2];
    if (h.kind === "net") {
      const next = r.quest.hazards?.[m.at + 1];
      if (m.lane !== h.at || x + this.skill.lateLean * b.speed < h.x - 45) return [0, false];
      const other = next?.kind === "net" ? next.at : 9;
      const options = [-1, 1].filter((s) => Math.abs(m.lane + s) <= 1);
      const s = options.find((o) => m.lane + o !== other) ?? options[0];
      // One push, then centre.
      return [r.clock % 0.9 < 0.35 ? s : 0, false];
    }
    const z = WORLD / 2 + wayAt("open", h.x) + h.at;
    const want = yawOf(h.x - b.pos.x, z - b.pos.z);
    return [clamp(wrap(want - b.yaw) * 2.5, -1, 1), h.x - b.pos.x < 58 + late];
  }

  private tow(r: Ride): [number, boolean] {
    const g = r.great;
    if (!g) return [0, false];
    const off = wrap(g.want - g.round);
    return [clamp(off * 3, -1, 1), g.soft && g.softFor > this.skill.late * 0.5];
  }

  private sleeper(r: Ride): [number, boolean] {
    const g = r.great;
    if (!g) return [0, false];
    const { board } = r;
    if (g.waking || g.n >= g.irons.length) {
      const x = board.pos.x + 60;
      return [this.dodge(r, this.to(r, x, WORLD / 2)), true];
    }
    const at = g.irons[g.n].at;
    // Not straight at it: past its side.
    const d = Math.hypot(at.x - board.pos.x, at.z - board.pos.z);
    const s = board.pos.z > at.z ? 1 : -1;
    return [this.dodge(r, this.to(r, at.x, at.z + s * Math.min(12, d * 0.4))), true];
  }
}

export interface Played {
  won: boolean;
  time: number;
  falls: number;
  snaps: number;
  style: number;
  top: number;
}

/** Play one ride through. Gives up after `most` seconds. */
export function playThrough(
  r: Ride,
  skill: Skill,
  seed = 1,
  most = 900,
  watch?: (r: Ride) => void,
): Played {
  const p = new Pilot(skill, seed);
  while (r.mode !== "done" && r.time < most) {
    r.step(p.play(r));
    watch?.(r);
    r.events.length = 0;
  }
  return {
    won: r.mode === "done",
    time: r.tally.time,
    falls: r.tally.falls,
    snaps: r.tally.snaps,
    style: r.tally.style,
    top: r.tally.topSpeed,
  };
}
