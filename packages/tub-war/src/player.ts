/**
 * Pretend players. They see what a person sees and have one hand, with a
 * person's delays and wobbles, and work it through the same touch, move and
 * lift as the real controls. The tests use them to show every battle can be
 * won, and tuning uses them to see how hard each one is.
 */
import { type Battle, HAND, type Ship, STEP } from "./battle";
import { clamp, type Rng, rng } from "./random";

export type Skill = "beginner" | "average" | "expert";

interface Habits {
  /** Seconds between strokes, and before noticing something. */
  pause: number;
  /** How far off the mark, in units, and in turns. */
  miss: number;
  wander: number;
  /** Looks out for friends in the way of the wave. */
  care: number;
  /** Uses set pieces: bombs, ice, fuses. */
  wise: boolean;
  /** How much of a full stroke. */
  long: number;
  fast: number;
}

const HABITS: Record<Skill, Habits> = {
  beginner: {
    pause: 1.7,
    miss: 1.5,
    wander: 0.09,
    care: 0.25,
    wise: false,
    long: 0.65,
    fast: 0.65,
  },
  average: { pause: 1.05, miss: 0.8, wander: 0.045, care: 0.7, wise: true, long: 0.85, fast: 0.85 },
  expert: { pause: 0.62, miss: 0.25, wander: 0.015, care: 1, wise: true, long: 1, fast: 1 },
};

interface Stroke {
  x: number;
  z: number;
  dx: number;
  dz: number;
  long: number;
  fast: number;
  /** Lean on the water for this long instead. */
  hold: number;
}

export class Player {
  private wait = 0.8;
  private go: Stroke | null = null;
  private t = 0;
  private readonly r: Rng;
  private readonly h: Habits;

  constructor(
    readonly skill: Skill,
    seed = 1,
  ) {
    this.r = rng(seed * 7919 + skill.length);
    this.h = HABITS[skill];
    this.wait = 0.4 + this.h.pause * 0.5;
  }

  /** Call once before every battle step. */
  play(b: Battle) {
    if (b.state !== "on") {
      if (b.hand.down) b.lift();
      return;
    }
    const s = this.go;
    if (s) {
      this.t += STEP;
      if (s.hold) {
        if (this.t >= s.hold) this.done(b);
        return;
      }
      const d = this.t * s.fast;
      if (d >= s.long) this.done(b);
      else b.move(s.x + s.dx * d, s.z + s.dz * d);
      return;
    }
    this.wait -= STEP;
    if (this.wait > 0 || b.hand.strength < 0.3 + 0.4 * this.h.care) return;
    const next = this.choose(b);
    if (!next) {
      this.wait = 0.25;
      return;
    }
    this.go = next;
    this.t = 0;
    b.touch(next.x, next.z);
  }

  private done(b: Battle) {
    b.lift();
    this.go = null;
    this.wait = this.h.pause * (0.7 + this.r() * 0.6);
  }

  private choose(b: Battle): Stroke | null {
    const ours = b.ships.filter((s) => s.side === "tin" && !s.body.sunk && !s.gone && !s.home);
    const foes = b.ships.filter((s) => s.side === "pirate" && !s.body.sunk && !s.gone);
    const { goal } = b.def;
    let best: Stroke | null = null;
    let most = 0.05;
    const offer = (s: Stroke | null, worth: number) => {
      if (!s) return;
      const v = worth - this.danger(b, s, ours) * this.h.care;
      if (v > most) {
        most = v;
        best = s;
      }
    };
    const near = (s: Ship) =>
      ours.reduce((d, o) => Math.min(d, Math.hypot(o.body.x - s.body.x, o.body.z - s.body.z)), 99);
    for (const f of foes) {
      if (f.kind === "whale") {
        this.boss(b, f, ours, offer);
        continue;
      }
      const d = near(f);
      const lit = f.fuse.some((x) => x > 0.25) || f.windup > 0;
      let worth = 1 + 2.4 / (2 + d) + f.body.flood * 0.8 + (lit && this.h.wise ? 0.7 : 0);
      if (goal.type === "stop") worth += clamp((8 - (f.body.z - goal.z)) * 0.1, 0, 1);
      // From each side of it, away from friends if possible.
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2;
        const beam = Math.abs(Math.sin(a) * f.body.r[0] + Math.cos(a) * f.body.r[6]);
        offer(
          this.stroke(b, f.body.x, f.body.z, Math.sin(a), Math.cos(a), 1),
          worth * (0.72 + 0.28 * beam),
        );
      }
      if (this.h.wise)
        for (const t of b.ships) {
          // Something hard or fizzy behind it.
          if (t.gone || (t.kind !== "ice" && t.kind !== "bomb" && t.kind !== "duck")) continue;
          const dx = f.body.x - t.body.x;
          const dz = f.body.z - t.body.z;
          const l = Math.hypot(dx, dz);
          if (l > 7 || l < 0.5) continue;
          offer(this.stroke(b, t.body.x, t.body.z, dx / l, dz / l, 0.3), 1.5 + 2 / l);
        }
    }
    // Help our own along when that's the job.
    if (goal.type === "escort" || goal.type === "plug") {
      for (const o of ours) {
        const plug = b.ships.find((s) => s.kind === "plug");
        const mine = goal.type === "escort" ? o.kind === "duckling" : o.kind === "tug";
        if (!mine || (o.body.sunk as boolean)) continue;
        const gx = plug ? 0 : goal.x;
        const gz = goal.type === "plug" && plug ? goal.homeZ + 2 : goal.z;
        const dx = gx - o.body.x;
        const dz = gz - o.body.z;
        const l = Math.hypot(dx, dz);
        if (l < 2.5 || o.body.speed > 2.4) continue;
        const s = this.stroke(b, o.body.x, o.body.z, dx / l, dz / l, 2.2, 0.55);
        offer(s, goal.type === "plug" ? 1.75 : 1.35);
      }
    }
    // Stuck behind something: lift them over.
    for (const o of ours) {
      const stuck = foes.length > 0 && near2(o, foes) > 6.5 && o.body.speed < 0.5;
      const f = foes[0];
      if (stuck && f && this.h.wise) {
        const dx = f.body.x - o.body.x;
        const dz = f.body.z - o.body.z;
        const l = Math.hypot(dx, dz);
        offer(this.stroke(b, o.body.x, o.body.z, dx / l, dz / l, 2.4, 0.6), 1.25);
      }
      const dr = b.def.forces?.drain;
      if (dr && b.drainOn > 0) {
        const dx = o.body.x - dr.x;
        const dz = o.body.z - dr.z;
        const l = Math.hypot(dx, dz) + 0.01;
        if (l < 8 && o.kind !== "duckling")
          offer(this.stroke(b, o.body.x, o.body.z, dx / l, dz / l, 1.8, 0.7), 1.2 + (8 - l) * 0.35);
      }
      // Fizzing trouble close by: wash it off.
      if (this.h.wise)
        for (const t of b.ships) {
          if (t.kind !== "bomb" || t.gone) continue;
          const dx = t.body.x - o.body.x;
          const dz = t.body.z - o.body.z;
          const l = Math.hypot(dx, dz);
          if (l < 3.4) offer(this.stroke(b, t.body.x, t.body.z, dx / l, dz / l, 0.2, 0.7), 1.3);
        }
    }
    return best;
  }

  private boss(
    b: Battle,
    f: Ship,
    _ours: Ship[],
    offer: (s: Stroke | null, worth: number) => void,
  ) {
    const w = b.whale;
    if (!w || !this.h.wise) return;
    const fx = f.body.r[2];
    const fz = f.body.r[8];
    const mx = f.body.x + fx * 5.2;
    const mz = f.body.z + fz * 5.2;
    for (const t of b.ships) {
      if (t.kind !== "bomb" || t.gone) continue;
      const dx = mx - t.body.x;
      const dz = mz - t.body.z;
      const l = Math.hypot(dx, dz) + 0.01;
      const ready = w.mood === "gape" || (w.mood === "rise" && w.next === "gape");
      // Bring them near while it circles; send them in when it opens.
      if (ready) offer(this.stroke(b, t.body.x, t.body.z, dx / l, dz / l, 0.4), 3.2 - l * 0.1);
      else if (t.body.z > -1 && l > 6)
        offer(this.stroke(b, t.body.x, t.body.z, dx / l, dz / l, 0.5, 0.5), 0.8);
    }
  }

  /** A stroke that ends `short` of a spot, moving along (dx, dz). */
  private stroke(
    b: Battle,
    x: number,
    z: number,
    dx: number,
    dz: number,
    short: number,
    soft = 1,
  ): Stroke | null {
    const { h, r } = this;
    const a = Math.atan2(dx, dz) + (r() + r() - 1) * h.wander * Math.PI * 2;
    dx = Math.sin(a);
    dz = Math.cos(a);
    const long = 5.6 * h.long;
    const tx = x + (r() + r() - 1) * h.miss - dx * (short + long);
    const tz = z + (r() + r() - 1) * h.miss - dz * (short + long);
    // Room to swing: shorten the stroke when the wall is in the way.
    let cut = 0;
    while (cut < long - 1.6 && b.water.roomAt(tx + dx * cut, tz + dz * cut) < 0.3) cut += 0.5;
    if (b.water.roomAt(tx + dx * cut, tz + dz * cut) < 0.3) return null;
    return {
      x: tx + dx * cut,
      z: tz + dz * cut,
      dx,
      dz,
      long: long - cut,
      fast: HAND.fast * h.fast * soft,
      hold: 0,
    };
  }

  /** How much a stroke would hurt our own. */
  private danger(b: Battle, s: Stroke, ours: Ship[]): number {
    let bad = 0;
    for (const o of ours) {
      const px = o.body.x - s.x;
      const pz = o.body.z - s.z;
      const along = px * s.dx + pz * s.dz;
      const off = Math.abs(px * s.dz - pz * s.dx);
      if (along < -1 || along > s.long + 9 || off > 3.4) continue;
      const beam = Math.abs(s.dx * o.body.r[0] + s.dz * o.body.r[6]);
      const tough = o.kind === "tug" ? 0.35 : 1;
      const past = Math.max(0, along - s.long);
      bad +=
        (1 - off / 3.4) *
        (1 - past / 12) *
        (0.5 + beam * 0.8) *
        tough *
        (s.fast / HAND.fast) ** 2 *
        1.5;
    }
    // Hardly any water left to push.
    if (b.water.bedAt(s.x, s.z) > -0.3) bad += 1;
    return bad;
  }
}

function near2(o: Ship, foes: Ship[]): number {
  return foes.reduce(
    (d, f) => Math.min(d, Math.hypot(o.body.x - f.body.x, o.body.z - f.body.z)),
    99,
  );
}
