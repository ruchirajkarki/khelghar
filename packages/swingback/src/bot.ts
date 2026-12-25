/**
 * Simulated players. They see what a person sees and only use the finger:
 * down, up and lean. Used to tune the swinging and to prove every course can
 * be finished.
 */
import type { Hold } from "./course";
import type { Game, Input } from "./game";
import { STEP } from "./giant";
import { gauss, type Rng, rng } from "./random";
import { DT, TUNING } from "./tuning";
import { clamp, vec } from "./vec";

export interface Skill {
  name: string;
  /** How far off a release can be, in seconds, and how slow to press again. */
  slip: number;
  late: number;
  /** How wrong the steering is. */
  wander: number;
  /** Thinks the jump through before letting go. */
  thinks: boolean;
  /** Knows to let go as the weight comes off. */
  feelsSteps: boolean;
  /** How long they'll swing on, waiting for a better moment. */
  patience: number;
}

export const SKILLS: Record<"clumsy" | "average" | "expert", Skill> = {
  clumsy: {
    name: "clumsy",
    slip: 0.13,
    late: 0.32,
    wander: 0.45,
    thinks: false,
    feelsSteps: false,
    patience: 0,
  },
  average: {
    name: "average",
    slip: 0.055,
    late: 0.2,
    wander: 0.2,
    thinks: true,
    feelsSteps: true,
    patience: 2.5,
  },
  expert: {
    name: "expert",
    slip: 0.014,
    late: 0.1,
    wander: 0.05,
    thinks: true,
    feelsSteps: true,
    patience: 4,
  },
};

export class Bot {
  private r: Rng;
  private pressAt = 0;
  private letGoAt = -1;
  private nextThink = 0;
  private wobble = 0;
  private wobbleAt = 0;
  private aim = 0.6;
  private mode = "";
  private since = 0;
  private out: Input = { hold: false, x: 0, y: 0 };
  private a = vec();
  /** Falls at the gap being tried, for a player who learns from them. */
  private tries = 0;
  private triedAt = 0;

  constructor(
    readonly game: Game,
    readonly skill: Skill,
    seed: number,
    /** A side way to take where there is one. */
    readonly way = "main",
  ) {
    this.r = rng(seed);
    this.pressAt = 0.4 + this.r() * 0.5;
  }

  /** What to go for next from here. */
  private next(from: Hold | null, skip = 0): Hold | null {
    const { holds } = this.game.course;
    const s = from && this.game.mode === "hang" ? from.s : this.game.s;
    let n = 0;
    let main: Hold | null = null;
    for (let i = this.game.near(s + 2.5); i < holds.length; i++) {
      const h = holds[i];
      if (h.s > s + 42) break;
      if (h === from || this.game.gone(h)) continue;
      if (h.way === this.way && this.way !== "main") return h;
      if (h.way !== "main") continue;
      if (n++ === skip) main ??= h;
    }
    return main;
  }

  /** Steer toward a hold. */
  private lean(h: Hold | null): number {
    const g = this.game;
    if (!h) return 0;
    if (this.way !== "main" && g.hold?.way !== "main") {
      const sun = g.course.fruit.find(
        (f) => f.kind === "sun" && !g.eaten[f.id] && f.s > g.s + 0.5 && f.s < g.s + 12,
      );
      if (sun) {
        const u = g.course.path.across(sun.at, g.s) - g.course.path.across(g.p, g.s);
        return clamp(Math.atan2(u, sun.s - g.s) / 0.5, -1, 1);
      }
    }
    const wall = g.course.walls.find((w) => w.from > g.s - 4 && w.from < h.s && w.from < g.s + 14);
    if (wall) {
      const u = wall.u - g.course.path.across(g.p, g.s);
      return clamp(Math.atan2(u, 9) / (g.mode === "hang" ? TUNING.steer : 0.35), -1, 1);
    }
    g.handhold(this.a, h, g.p);
    const u = g.course.path.across(this.a, g.s) - g.course.path.across(g.p, g.s);
    const ahead = Math.max(4, h.s - g.s);
    return clamp(Math.atan2(u, ahead) / (g.mode === "hang" ? TUNING.steer : 0.35), -1, 1);
  }

  /** Try letting go now: how far along would the next hold be? */
  private imagine(x: number): { got: Hold | null; clean: boolean; slide: boolean; sun: boolean } {
    const f = this.game.fork();
    f.step({ hold: false, x, y: 0 });
    const from = this.game.hold;
    const wait = Math.round(this.skill.late / DT);
    for (let i = 0; i < 330; i++) {
      f.step({ hold: i > wait, x: i > wait ? x * 0.5 : 0, y: 0 });
      const sun = f.suns.length > this.game.suns.length;
      if (f.mode === "down") return { got: null, clean: false, slide: false, sun };
      if (f.mode === "slide" || f.mode === "wall" || f.mode === "done")
        return { got: from, clean: true, slide: true, sun };
      if (f.mode === "hang") {
        const e = f.events.find((q) => q.type === "grab");
        return { got: f.hold, clean: e?.type === "grab" && e.clean, slide: false, sun };
      }
    }
    return { got: null, clean: false, slide: false, sun: false };
  }

  private sunNear(): boolean {
    const g = this.game;
    return (
      this.way !== "main" &&
      g.hold?.way === this.way &&
      g.course.fruit.some(
        (f) => f.kind === "sun" && !g.eaten[f.id] && f.s > g.s - 2 && f.s < g.s + 12,
      )
    );
  }

  step(): Input {
    const g = this.game;
    const { skill, r } = this;
    const now = g.time;
    if (g.mode !== this.mode) {
      if (g.mode === "air") {
        this.pressAt = now + skill.late * (0.6 + r() * 0.8);
        this.out.hold = false;
      }
      if (g.mode === "hang") {
        this.aim = 0.62 + gauss(r) * skill.slip * 1.6;
        this.letGoAt = -1;
        this.nextThink = now + 0.1;
        // Lying dazed, the finger comes up; then it presses again.
        if (this.mode === "toss") {
          this.out.hold = false;
          this.pressAt = now + 0.15 + r() * 0.3;
        }
      }
      if (g.mode === "down") {
        if (Math.abs(g.farthest - this.triedAt) < 12) this.tries++;
        else this.tries = 1;
        this.triedAt = g.farthest;
      }
      if (g.mode === "slide" || g.mode === "wall") this.letGoAt = -1;
      this.mode = g.mode;
      this.since = now;
    }
    if (now > this.wobbleAt) {
      this.wobble = gauss(r) * skill.wander;
      this.wobbleAt = now + 0.35;
    }
    this.out.y = 0;
    const here = now - this.since;

    if (g.mode === "hang") {
      const next = this.next(g.hold);
      const x = clamp(this.lean(next) + this.wobble, -1, 1);
      this.out.x = x;
      if (!this.out.hold) {
        if (now >= this.pressAt) this.out.hold = true;
        return this.out;
      }
      if (this.letGoAt >= 0) {
        if (now >= this.letGoAt) {
          this.out.hold = false;
          this.letGoAt = -1;
        }
        return this.out;
      }
      const f = g.v.x * g.fwd.x + g.v.z * g.fwd.z;
      const flat = Math.hypot(g.v.x, g.v.z);
      const rising = f > 2 && Math.atan2(g.v.y, flat) > 0.08;
      const slip = Math.max(0, gauss(r) * skill.slip + skill.slip * 0.5);
      if (skill.thinks) {
        const far = next ? next.s - g.hold!.s : 0;
        const big = far > 14.5;
        const light = !!g.gait.every && g.sinceStep > STEP.press && g.sinceStep < STEP.fall - 0.4;
        if ((rising || (big && light)) && now >= this.nextThink && here > 0.25) {
          this.nextThink = now + 0.045;
          if (big && g.gait.every && !light && here < 9) return this.out;
          const a = this.imagine(x);
          const settled = a.clean || light || here > skill.patience;
          const on = !!a.got && !!next && a.got.s >= next.s - 0.5;
          // Tired of waiting for the next one: anything farther on will do.
          const any = !!a.got && here > skill.patience && a.got.s > g.hold!.s + 3;
          const good = a.slide || (on && settled) || any;
          // Off the main way for the sun fig: worth a few swings to line up.
          const worth = a.sun || here > 9 || !this.sunNear();
          if (good && worth) this.letGoAt = now + slip;
        } else if (here > 14 && rising) this.letGoAt = now;
      } else {
        const at = Math.atan2(g.v.y, flat);
        const learned = this.tries >= 2 && g.gait.every > 0 && here < 9;
        const light = g.sinceStep > STEP.press && g.sinceStep < STEP.fall - 0.4;
        if (here > 0.5 && f > 2.5 && at > this.aim - here * 0.08 && (!learned || light))
          this.letGoAt = now + slip;
      }
      return this.out;
    }

    if (g.mode === "air") {
      const target = g.target ?? this.next(null);
      this.out.x = clamp(this.lean(target) + this.wobble, -1, 1);
      if (now >= this.pressAt) this.out.hold = true;
      return this.out;
    }
    if (g.mode === "slide" || g.mode === "wall") {
      this.out.x = 0;
      if (g.mode === "slide") {
        // Ride it out.
        this.out.hold = true;
        return this.out;
      }
      this.out.hold = true;
      const w = g.wall!;
      if (this.letGoAt < 0) {
        const next = this.next(null);
        const soon = next && next.s - g.s < 9.5;
        if ((soon && next.s > w.to - 6) || here > TUNING.wallTime)
          this.letGoAt = now + Math.abs(gauss(r) * skill.slip);
      } else if (now >= this.letGoAt) {
        this.out.hold = false;
        this.letGoAt = -1;
      }
      return this.out;
    }
    this.out.x = 0;
    return this.out;
  }
}

export interface Run {
  finished: boolean;
  seconds: number;
  falls: number;
  score: number;
  bestChain: number;
  suns: number;
  /** Where each fall happened. */
  fellAt: number[];
  releases: number;
  sweet: number;
  thrown: number;
  tossedPast: number;
}

/** Play a whole course. */
export function play(game: Game, skill: Skill, seed: number, limit = 900, way = "main"): Run {
  const bot = new Bot(game, skill, seed, way);
  const run: Run = {
    finished: false,
    seconds: 0,
    falls: 0,
    score: 0,
    bestChain: 0,
    suns: 0,
    fellAt: [],
    releases: 0,
    sweet: 0,
    thrown: 0,
    tossedPast: 0,
  };
  const n = limit * TUNING.hz;
  for (let i = 0; i < n && game.mode !== "done"; i++) {
    const before = game.stuck;
    game.step(bot.step());
    if (before > 5 && game.stuck === 0 && game.mode === "toss") run.tossedPast++;
    for (const e of game.events) {
      if (e.type === "down") run.fellAt.push(Math.round(game.s));
      if (e.type === "release") {
        run.releases++;
        if (e.sweet) run.sweet++;
        if (e.thrown) run.thrown++;
      }
    }
    game.events.length = 0;
  }
  run.finished = game.mode === "done";
  run.seconds = game.clock;
  run.falls = game.falls;
  run.score = game.score;
  run.bestChain = game.bestChain;
  run.suns = game.suns.length;
  return run;
}
