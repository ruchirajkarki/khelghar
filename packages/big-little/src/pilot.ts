/**
 * Simulated players. They see the game a little late, aim a little wrong and
 * press the same buttons a person has: a stick, jump, grow and shrink.
 */
import type { Game } from "./game";
import { type Input, still } from "./hero";
import { Random } from "./random";
import { BODY, HUGE, NORMAL, type Size, TINY } from "./tuning";

export interface Skill {
  name: string;
  /** Ticks between seeing and doing. */
  late: number;
  /** Radians the stick wanders. */
  wobble: number;
  /** How far off a jump is timed, in ticks. */
  mistime: number;
  /** How often it sees an attack coming in time. */
  wary: number;
  /** How often it uses the size tricks in a duel. */
  clever: number;
  /** How hard it pushes the stick. */
  push: number;
  /** Seconds it stands about working out what to do at each new beat. */
  think: number;
}

export const SKILLS: Record<"beginner" | "average" | "expert", Skill> = {
  beginner: {
    name: "beginner",
    late: 20,
    wobble: 0.3,
    mistime: 7,
    wary: 0.45,
    clever: 0.12,
    push: 0.86,
    think: 4.5,
  },
  average: {
    name: "average",
    late: 12,
    wobble: 0.14,
    mistime: 4,
    wary: 0.75,
    clever: 0.4,
    push: 1,
    think: 2,
  },
  expert: {
    name: "expert",
    late: 6,
    wobble: 0.04,
    mistime: 1,
    wary: 0.97,
    clever: 0.9,
    push: 1,
    think: 0.4,
  },
};

export class Pilot {
  private i = 0;
  private beat = -1;
  private rnd: Random;
  private wander = 0;
  private hold = 0;
  private jumpIn = -1;
  private jumped = -1;
  private stuck = 0;
  private bestD = 1e9;
  private think = 0;
  private gap = 0;
  private dodge = 0;
  private dodgeX = 0;
  private dodgeZ = 0;
  private seen = "";
  private plan = 0;
  private planFor = "";
  private start = { x: 0, z: 0 };
  private rest = 0;
  private legT = 0;

  constructor(
    readonly skill: Skill,
    seed = 1,
  ) {
    this.rnd = new Random(seed * 7919 + 13);
  }

  act(g: Game): Input {
    const input = still();
    const h = g.hero;
    if (g.cutLeft > 0 || g.out > 0) {
      this.i = 0;
      this.bestD = 1e9;
      this.stuck = 0;
      this.jumpIn = -1;
      this.jumped = -1;
      return input;
    }
    if (this.beat !== g.beat) {
      this.beat = g.beat;
      this.i = 0;
      this.jumped = -1;
      this.jumpIn = -1;
      this.think = this.skill.think * (0.5 + this.rnd.next());
      this.start = { x: h.x, z: h.z };
      this.stuck = 0;
      this.bestD = 1e9;
    }
    this.gap -= 1 / 60;
    this.wander += (this.rnd.range(-1, 1) * this.skill.wobble * 2.4 - this.wander) * 0.06;
    if (g.ride) return this.steer(g, input);
    if (this.think > 0 && !g.duel) {
      this.think -= 1 / 60;
      return input;
    }
    if (g.duel) return this.fight(g, input);
    return this.follow(g, input);
  }

  private aim(input: Input, dx: number, dz: number, push = this.skill.push) {
    const d = Math.hypot(dx, dz) || 1;
    const a = Math.atan2(dz, dx) + this.wander;
    void d;
    input.mx = Math.cos(a) * push;
    input.mz = Math.sin(a) * push;
  }

  private want(g: Game, input: Input, size: Size) {
    if (g.hero.size === size || this.gap > 0) return;
    input.size = size > g.hero.size ? 1 : -1;
    this.gap = 0.2 + this.skill.late / 90;
  }

  private steer(g: Game, input: Input): Input {
    const r = g.ride;
    if (!r) return input;
    const sight = r.spec.speed * (1.1 - this.skill.late / 60);
    let u = 0;
    let v = 0;
    let hop = false;
    let near = 1e9;
    for (const [s, ru, rv, rr] of r.spec.rocks) {
      const ahead = s - r.s;
      if (ahead < -0.1 || ahead > sight || ahead > near) continue;
      near = ahead;
      const clear = rr + r.spec.radius * 1.5;
      const side = r.u >= ru ? 1 : -1;
      u = ru + side * clear;
      if (Math.abs(u) > r.spec.wide) u = ru - side * clear;
      v = r.spec.tall ? (rv > 0 ? rv - clear : rv + clear) : 0;
      hop = !!r.spec.hop && ahead < r.spec.speed * 0.28 && Math.abs(r.u - ru) < clear;
    }
    if (near > 1e8)
      for (const [s, hu, hv] of r.spec.hoops ?? []) {
        const ahead = s - r.s;
        if (ahead > 0 && ahead < sight * 1.4 && ahead < near) {
          near = ahead;
          u = hu;
          v = hv;
        }
      }
    const du = Math.max(-1, Math.min(1, ((u - r.u) / r.spec.wide) * 2.6)) + this.wander;
    const dv = r.spec.tall ? Math.max(-1, Math.min(1, ((v - r.v) / r.spec.tall) * 2.6)) : 0;
    input.mx = -r.dz * du + r.dx * dv;
    input.mz = r.dx * du + r.dz * dv;
    input.jump = hop;
    return input;
  }

  private follow(g: Game, input: Input): Input {
    const h = g.hero;
    const way = g.route();
    if (!way.length) return input;
    this.i = Math.min(this.i, way.length - 1);
    // Something chasing her: the small and slow get big.
    const cat = g.cat;
    if (
      cat &&
      h.size === TINY &&
      (cat.state === "watch" || cat.state === "pounce") &&
      h.y < 1.6 &&
      !cat.hidden(h)
    ) {
      if (this.seen !== cat.state) {
        this.seen = cat.state;
        this.plan = this.rnd.next();
        this.rest = 0;
      }
      this.rest++;
      if (this.rest > this.skill.late && this.plan < this.skill.wary) {
        this.want(g, input, NORMAL);
        this.rest = 0;
        this.hold = 40;
      }
    } else if (cat && this.seen && h.size === TINY) this.seen = "";
    if (this.hold > 0 && cat && h.size === NORMAL) {
      // Wait for the cat to lose interest, by walking on big.
      this.hold--;
    }
    while (this.i < way.length && way[this.i].skip?.(g)) this.i++;
    if (this.i >= way.length) this.i = way.length - 1;
    const q = way[this.i];
    const b = BODY[h.size];
    const dx = q.x - h.x;
    const dz = q.z - h.z;
    const d = Math.hypot(dx, dz);
    const tol = q.near ?? Math.max(0.05, b.h * 0.42);
    const high = q.y === undefined || Math.abs(h.y - q.y) < (q.tall ?? Math.max(b.h * 0.7, 0.06));
    const stood = q.y === undefined || h.mode === "ground" || h.mode === "climb" || !!q.touch;
    const sized = q.size === undefined || q.size === h.size;
    this.legT++;
    if (d < tol && high && stood && sized && this.i < way.length - 1) {
      this.i++;
      this.jumped = -1;
      this.jumpIn = -1;
      this.start = { x: h.x, z: h.z };
      this.bestD = 1e9;
      this.stuck = 0;
      this.legT = 0;
      return this.follow(g, input);
    }
    // Fell off the way: go back to the last point near this height.
    if (
      q.y !== undefined &&
      h.mode === "ground" &&
      h.y < q.y - Math.max(b.h * 1.4, 0.1) &&
      this.i > 0 &&
      this.legT > 50
    ) {
      let k = this.i;
      while (k > 0) {
        k--;
        const p = way[k];
        if ((p.y === undefined || Math.abs(p.y - h.y) < b.h) && !p.skip?.(g)) break;
      }
      if (this.stuck > 30 || d < tol * 1.5) {
        this.i = k;
        this.jumped = -1;
        this.jumpIn = -1;
        this.stuck = 0;
        this.legT = 0;
        this.start = { x: h.x, z: h.z };
      }
    }
    const whole = Math.hypot(q.x - this.start.x, q.z - this.start.z) || 1;
    const t = Math.min(1, Math.hypot(h.x - this.start.x, h.z - this.start.z) / whole);
    // Sizes: at once, or part way along.
    if (q.size !== undefined && q.size !== h.size) {
      if (q.at === undefined || t >= q.at) this.want(g, input, q.size);
      else if (q.jump && h.mode === "ground" && this.jumped >= 0) this.want(g, input, q.size);
    }
    if (
      q.when &&
      this.jumped < 0 &&
      h.mode === "ground" &&
      (t < 0.35 || (h.on && (h.on.vx || h.on.vy)))
    ) {
      if (!q.when(g)) {
        this.stuck = 0;
        // Hold position against the current or a turning floor.
        const back = Math.hypot(this.start.x - h.x, this.start.z - h.z);
        const on = h.on;
        const from = way[this.i - 1];
        if (from?.y !== undefined && h.y < from.y - Math.max(b.h * 1.4, 0.2)) {
          this.i = 0;
          this.start = { x: h.x, z: h.z };
          return input;
        }
        if (back > b.h * 0.25 && !(on && (on.spin || on.vx || on.vy || on.vz)))
          this.aim(input, this.start.x - h.x, this.start.z - h.z, 0.4);
        return input;
      }
      this.jumped = -2;
    }
    let push = this.skill.push;
    // Ease up close to a small target.
    const above = q.y !== undefined && q.y > h.y + b.step;
    if (h.mode === "ground" && d < b.run * 0.12 && tol < b.h * 0.5 && !q.jump && !above)
      push = Math.max(0.3, (d / (b.run * 0.12)) * push);
    if (h.mode === "air" && q.jump && q.y !== undefined) {
      // In the air, aim to come down on it.
      const g2 = b.fall;
      const drop = Math.max(0, h.y - q.y);
      const left =
        h.vy > 0
          ? h.vy / b.rise + Math.sqrt((2 * (drop + (h.vy * h.vy) / 2 / b.rise)) / g2)
          : (h.vy + Math.sqrt(h.vy * h.vy + 2 * g2 * drop)) / g2;
      const need = d / Math.max(0.05, left);
      push = Math.min(this.skill.push, need / b.run);
    }
    this.aim(input, dx, dz, push);
    if (h.mode === "climb" && q.y !== undefined && !q.jump) {
      // Up is into the wall.
      const up = q.y > h.y + b.h * 0.1;
      const side = dx * -h.nz + dz * h.nx;
      const k = up ? 1 : d < tol ? 0 : 1;
      input.mx = -h.nx * k + -h.nz * Math.max(-0.7, Math.min(0.7, side / (b.h * 0.8)));
      input.mz = -h.nz * k + h.nx * Math.max(-0.7, Math.min(0.7, side / (b.h * 0.8)));
    }
    if (q.jump) {
      if (this.jumped < 0 && (h.mode === "ground" || h.mode === "climb")) {
        const ready = sized || q.at !== undefined;
        if (ready) {
          if (this.jumpIn < 0)
            this.jumpIn = Math.max(0, Math.round(this.rnd.range(0, this.skill.mistime)));
          if (this.jumpIn-- === 0) {
            this.jumped = 0;
            this.jumpIn = -1;
          }
        }
      }
      if (q.jump === "far" && this.jumped < 0 && h.mode === "air") this.jumped = 2;
      if (this.jumped >= 0) {
        this.jumped++;
        input.jump = q.jump === "far" ? this.jumped > 1 : this.jumped < 26 || h.vy > 0;
        if (q.jump !== "far" && this.jumped > 10 && h.mode === "ground") {
          this.jumped = -1;
          this.legT = 60;
        }
        if (q.jump === "far" && h.mode === "ground" && this.jumped > 30) this.jumped = -1;
      }
    }
    // Stuck: hop, then start the beat's way again.
    if (d < this.bestD - b.h * 0.1 || h.mode === "climb" || h.mode === "mantle") {
      this.bestD = Math.min(d, this.bestD);
      this.stuck = 0;
    } else this.stuck++;
    if (this.stuck > 70 && this.stuck % 60 < 20) input.jump = true;
    if (this.stuck > 260) {
      this.i = Math.max(0, this.i - 1 - this.rnd.int(3));
      this.stuck = 0;
      this.bestD = 1e9;
      this.jumped = -1;
      this.legT = 0;
      this.start = { x: h.x, z: h.z };
    }
    // The hand from above: swerve while the shadow darkens.
    if (g.space === "model" && g.n.hand > 0.55 && g.n.hand < 1.1) {
      if (this.seen !== "hand") {
        this.seen = "hand";
        this.plan = this.rnd.next();
      }
      if (this.plan < this.skill.wary && g.n.hand > 0.55 + this.skill.late / 60) {
        const ex = g.n.hx - h.x;
        const ez = g.n.hz - h.z;
        // Coming down in front: swing to one side of it.
        if (Math.hypot(ex, ez) < 3.4 && (ex * dx + ez * dz) / (d || 1) > 0.9)
          this.aim(
            input,
            dx / (d || 1) - (dz / (d || 1)) * 1.4,
            dz / (d || 1) + (dx / (d || 1)) * 1.4,
          );
      }
    } else if (this.seen === "hand") this.seen = "";
    // Litter thrown in the way.
    if (g.runner)
      for (const l of g.runner.litter) {
        const ex = l.x - h.x;
        const ez = l.z - h.z;
        const e = Math.hypot(ex, ez);
        if (l.hit || e > b.run * 0.45 || (ex * dx + ez * dz) / (e * (d || 1)) < 0.8) continue;
        const roll = ((Math.sin(l.x * 91.7 + l.z * 37.1) + 1) / 2 + this.rnd.next() * 0.02) % 1;
        if (roll < this.skill.wary && h.mode === "ground" && e < b.run * 0.3) input.jump = true;
      }
    return input;
  }

  private fight(g: Game, input: Input): Input {
    const d = g.duel;
    const h = g.hero;
    if (!d || d.beaten || h.mode === "tumble") return input;
    const b = BODY[h.size];
    const dx = d.x - h.x;
    const dz = d.z - h.z;
    const far = Math.hypot(dx, dz) || 1;
    // Which size still needs a hit?
    const todo = ([NORMAL, HUGE, TINY] as Size[]).filter((s) => d.left(s) > 0);
    const goal = todo[0] ?? NORMAL;
    const key = `${d.state}${d.hits.join("")}${Math.floor(d.t / 9)}`;
    if (key !== this.planFor) {
      this.planFor = key;
      this.plan = this.rnd.next();
      this.rest = 0;
    }
    this.rest++;
    const aware = this.rest > this.skill.late;
    // The trick: shrink as it lunges, let it go over, grow beneath it.
    const trick = this.plan < this.skill.clever;
    if (d.state === "wind" || d.state === "lunge") {
      if (
        trick &&
        goal !== TINY &&
        d.size === goal &&
        aware &&
        h.size === goal &&
        d.state === "lunge" &&
        far < d.wide * 2.4
      ) {
        this.want(g, input, (goal - 1) as Size);
      }
      if (trick && h.size === goal - 1 && far < d.wide * 1.1) {
        this.gap = 0;
        this.want(g, input, goal);
      }
      if (this.plan < this.skill.wary && aware) {
        if (this.dodge <= 0) {
          const s = this.rnd.next() < 0.5 ? 1 : -1;
          // Sidestep, keeping inside the ground they fight on.
          this.dodgeX = (-dz / far) * s;
          this.dodgeZ = (dx / far) * s;
          const ox = h.x + this.dodgeX * b.h * 4 - d.spec.x;
          const oz = h.z + this.dodgeZ * b.h * 4 - d.spec.z;
          if (Math.hypot(ox, oz) > d.spec.r) {
            this.dodgeX *= -1;
            this.dodgeZ *= -1;
          }
          this.dodge = 50;
        }
        this.dodge--;
        this.aim(input, this.dodgeX, this.dodgeZ);
      }
      return input;
    }
    this.dodge = 0;
    if (d.state === "stamp") {
      if (d.ringOn && this.plan < this.skill.wary) {
        const until = (far - d.ring) / (b.h * 6.5);
        input.jump = until < 0.14 && until > -0.2;
      }
      return input;
    }
    if (d.state === "stuck") {
      if (aware) {
        if (h.size !== d.size && Math.abs(h.size - d.size) > 0) this.want(g, input, d.size);
        this.aim(input, dx, dz);
      }
      return input;
    }
    // Between attacks: be the size that still needs a hit, and keep a little way off.
    if (h.size !== goal && d.size !== goal)
      this.want(g, input, h.size < goal ? ((h.size + 1) as Size) : ((h.size - 1) as Size));
    else if (h.size !== goal && d.size === goal) this.want(g, input, goal);
    const keep = b.h * 3.4;
    const ox = h.x - d.spec.x;
    const oz = h.z - d.spec.z;
    if (Math.hypot(ox, oz) > d.spec.r * 0.9) this.aim(input, -ox, -oz, 0.6);
    else if (far < keep) this.aim(input, -dx, -dz, 0.7);
    else if (far > b.h * 9) this.aim(input, dx, dz, 0.8);
    return input;
  }
}

export interface Run {
  time: number;
  falls: number;
  ticks: number;
  done: boolean;
  beat: string;
  log: { id: string; time: number; falls: number }[];
  counts: Record<string, number>;
}

/** Play a chapter through with a simulated player. */
export function play(g: Game, skill: Skill, seed = 1, limit = 900): Run {
  const p = new Pilot(skill, seed);
  const log: Run["log"] = [];
  const counts: Record<string, number> = {};
  let beat = g.beat;
  let at = 0;
  let falls = 0;
  let ticks = 0;
  while (!g.done && g.clock < limit) {
    g.step(p.act(g));
    ticks++;
    for (const e of g.events) counts[e.type] = (counts[e.type] ?? 0) + 1;
    if (g.beat !== beat || g.done) {
      log.push({
        id: g.chapter.beats[beat].id,
        time: +(g.clock - at).toFixed(1),
        falls: g.falls - falls,
      });
      beat = g.beat;
      at = g.clock;
      falls = g.falls;
    }
  }
  return { time: g.clock, falls: g.falls, ticks, done: g.done, beat: g.now.id, log, counts };
}
export { HUGE };
