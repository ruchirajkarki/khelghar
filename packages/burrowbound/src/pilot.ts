/**
 * Simulated drivers. They see what a player sees (the marker, what's in front,
 * how hot it is) and use the same stick and buttons, with a slower or shakier
 * hand. The tests play the whole game with them.
 */
import type { Game } from "./game";
import {
  at,
  cross,
  dist,
  dot,
  len,
  mad,
  mul,
  norm,
  type Random,
  randomFrom,
  sub,
  type V3,
} from "./math";
import { facingFrame, SITE as S } from "./planet";
import { above, ahead, IDLE, type Input, RIG, steerTo } from "./rig";
import { crusted, drowned } from "./story";

export interface Skill {
  name: string;
  /** Seconds between looking and doing. */
  late: number;
  /** Shake of the hand, and how far off a guess can be, in radians. */
  shaky: number;
  /** Lets the heat run up to this before easing off. 0 never drives hard. */
  heat: number;
  /** Seconds spent stopping to look about, every so often. */
  dawdle: number;
  /** Uses tools well. */
  handy: boolean;
}
export const SKILLS: Record<"beginner" | "average" | "expert", Skill> = {
  beginner: { name: "beginner", late: 0.45, shaky: 0.5, heat: 0, dawdle: 1.6, handy: false },
  average: { name: "average", late: 0.25, shaky: 0.24, heat: 70, dawdle: 0.6, handy: true },
  expert: { name: "expert", late: 0.12, shaky: 0.06, heat: 90, dawdle: 0, handy: true },
};

interface Plan {
  to: V3;
  hard?: boolean;
  stop?: boolean;
  back?: boolean;
  tool?: boolean;
  pick?: Game["tool"];
  /** Look here without driving. */
  look?: boolean;
}

export class Pilot {
  private rnd: Random;
  private next = 0;
  private held: Input = IDLE;
  private wander: [number, number] = [0, 0];
  private easing = false;
  private pause = 0;
  private stuck = 0;
  private best = 1e9;
  private dodge: V3 | null = null;
  private dodgeTill = 0;
  private stage = 0;
  private low = false;
  private saw = 1e9;
  private sawAt = 0;
  private stageOf = "";
  constructor(
    readonly skill: Skill,
    seed = 1,
  ) {
    this.rnd = randomFrom(seed * 7919 + 13);
  }

  drive(g: Game): Input {
    if (g.time < this.next) return this.held;
    this.next = g.time + this.skill.late * (0.6 + this.rnd() * 0.8);
    const id = `${g.chapter.no}:${g.goal?.id}`;
    if (id !== this.stageOf) {
      this.stageOf = id;
      this.stage = 0;
      this.best = 1e9;
      this.stuck = 0;
      this.dodge = null;
    }
    const k = this.skill.shaky;
    this.wander[0] = this.wander[0] * 0.8 + (this.rnd() - 0.5) * k;
    this.wander[1] = this.wander[1] * 0.8 + (this.rnd() - 0.5) * k;
    const plan = this.think(g);
    if (plan.pick !== undefined && plan.pick !== null && g.rig.tools.includes(plan.pick))
      g.tool = plan.pick;
    const { rig } = g;
    let to = plan.to;
    // Round a thing that won't break, or off a wall that won't give.
    const gap = dist(rig.p, to);
    if (gap < this.best - 0.8) {
      this.best = gap;
      this.stuck = 0;
    } else if (!plan.stop && !plan.look) this.stuck += this.next - g.time;
    if (this.stuck > 4 && g.time > this.dodgeTill) {
      const f = norm(sub(to, rig.p));
      const s = norm(cross(f, above(rig)));
      const u = cross(s, f);
      const a = this.rnd() * 6.28;
      this.dodge = mad(mad(mad(rig.p, s, Math.cos(a) * 16), u, Math.sin(a) * 16), f, 3);
      this.dodgeTill = g.time + 2.6;
      this.stuck = 0;
      this.best = gap + 6;
    }
    if (this.dodge && g.time < this.dodgeTill) to = this.dodge;
    const dir = norm(sub(to, rig.p));
    const s = steerTo(rig, dir, 2.2);
    if (this.skill.dawdle && this.rnd() < 0.012 && !plan.hard)
      this.pause = g.time + this.skill.dawdle * (0.5 + this.rnd());
    if (this.easing ? rig.heat < 25 : rig.heat > this.skill.heat) this.easing = !this.easing;
    const facing = dot(dir, ahead(rig));
    const idle = plan.stop || plan.look || g.time < this.pause;
    this.held = {
      steer: [clamp1(s[0] + this.wander[0]), clamp1(s[1] + this.wander[1])],
      go: !idle && !plan.back && (facing > -0.35 || rig.held > 0.6),
      back: !!plan.back,
      hard:
        !idle &&
        !plan.back &&
        !this.easing &&
        (plan.hard ?? facing > 0.8) &&
        this.skill.heat > 0 &&
        facing > 0.4,
      tool: !!plan.tool,
    };
    if (plan.stop) this.held.steer = [0, 0];
    return this.held;
  }

  private think(g: Game): Plan {
    const { rig } = g;
    const mark = g.mark ?? rig.p;
    const quiet = this.skill.heat > 0;
    switch (`${g.chapter.no}:${g.goal?.id}`) {
      case "1:hook": {
        // Turn towards the hole, look up, hold, let go.
        if (g.hook) return { to: mark, look: true };
        if (rig.held > 0.3 || dist(rig.p, S.chasm) > 22) return { to: S.chasm };
        const a = Math.floor(g.stepClock / 0.7) % 3;
        return { to: mark, look: true, pick: "winch", tool: a === 1 };
      }
      case "2:lake":
        return { to: mark };
      case "2:drain": {
        if (this.stage < 2 && drowned(g) < 640) {
          this.stage = 2;
          this.saw = 1e9;
          this.sawAt = g.time;
        }
        const under = at(S.lake, facingFrame(S.lake, S.city), 3, -15, 4);
        if (this.stage === 0) {
          if (dist(rig.p, S.gallery) < 11) this.stage = 1;
          return { to: S.gallery };
        }
        if (this.stage === 1) {
          if (dist(rig.p, S.lake) < 13 || rig.under > 0.4) this.stage = 2;
          return { to: this.skill.handy ? under : S.lake };
        }
        if (this.stage === 3) {
          // Still some left: cut a lower way out, right beside the bell.
          const bed = at(S.lake, facingFrame(S.lake, S.city), 4, -11.5, 0);
          if (dist(rig.p, bed) < 3.5) this.stage = 4;
          return {
            to:
              dist(rig.p, S.gallery) > 14 && len(rig.p) > len(S.gallery) + 12 && !this.low
                ? S.gallery
                : ((this.low = true), bed),
          };
        }
        if (this.stage === 4) this.stage = 2;
        // It's running. Out of the way, up beside the hall, and wait there.
        const dry = at(S.lake, facingFrame(S.lake, S.city), 27, 7, 0);
        if (dist(rig.p, dry) < 6) {
          // Not moving? Go back and make the hole bigger.
          const w = drowned(g);
          if (g.time - this.sawAt > 9) {
            if (this.saw - w < 12) this.stage = 3;
            this.saw = w;
            this.sawAt = g.time;
          }
          return { to: dry, stop: true };
        }
        return { to: dry };
      }
      case "3:city":
        return { to: mark, hard: false };
      case "3:sela": {
        const d = g.diggers[0];
        const close = dist(mark, rig.p) < 7.5;
        if (close) return { to: mark, stop: true };
        if (
          quiet &&
          d &&
          (d.mood === "listening" || d.mood === "hunting") &&
          dist(d.p, rig.p) < 30 &&
          rig.cutting === null &&
          this.rnd() < 0.7
        )
          return { to: mark, stop: true };
        return { to: mark, hard: false };
      }
      case "3:roof":
        return { to: mark, hard: true };
      case "4:quench": {
        const f = facingFrame(S.lava, S.ledge);
        if (crusted(g) > 0.5) return { to: mark };
        const top = at(S.lava, f, 9, 11, -8);
        if (this.stage === 0) {
          if (dist(rig.p, S.coldLake) < 13 || rig.under > 0.3) this.stage = 1;
          return { to: S.coldLake };
        }
        if (this.stage === 1) {
          // Down through the floor, until the fire shows.
          if (g.ground.ray(rig.p, ahead(rig), 9) < 0 && len(rig.p) < 118) this.stage = 2;
          return { to: top, hard: true };
        }
        if (len(rig.p) < 110) return { to: mark, hard: true };
        return { to: mark, stop: g.stepClock % 6 < 3 };
      }
      case "4:run": {
        const gap = g.trail.length - g.surge.s;
        if (this.skill.handy && gap < 11 && g.surge.held <= 0 && rig.vent > 0)
          return { to: g.surge.p, look: true, tool: true, pick: "ice" };
        return { to: mark, hard: true };
      }
      case "5:jaw": {
        const k = g.gas[0];
        const f = facingFrame(S.nave, S.ledge);
        if (k.state === "lit") return { to: mad(k.at, f.z, 24), hard: true };
        return { to: at(k.at, f, 0, -7, 0.5), hard: true };
      }
      case "6:bolts": {
        const s = [...g.solids.values()]
          .filter((x) => x.id.startsWith("bolt") && !x.gone)
          .sort((a, b) => dist(a.c, rig.p) - dist(b.c, rig.p))[0];
        if (!s) return { to: mark };
        return { to: this.round(rig.p, s.c, 11.5), hard: true };
      }
      case "6:maro":
        return { to: this.round(rig.p, mul(mark, 1.6), 11), hard: dist(rig.p, mark) > 18 };
      case "6:leave":
      case "8:through":
        return { to: this.round(rig.p, mark, 11), hard: true };
      case "8:down":
      case "8:up":
        return { to: mark, hard: true };
      case "7:beacon":
      case "8:home": {
        // Along the ground, not through it.
        const up = norm(rig.p);
        const d = sub(mark, rig.p);
        const flat = norm(mad(d, up, -dot(d, up)));
        return { to: mad(mad(rig.p, flat, 12), up, 1.5 + rig.p.length * 0) };
      }
      default:
        return { to: mark };
    }
  }

  /** A way past the heart rather than through it. */
  private round(p: V3, to: V3, clear: number): V3 {
    const d = sub(to, p);
    const l = len(d);
    const f = mul(d, 1 / (l || 1));
    const t = Math.max(0, Math.min(l, -dot(p, f)));
    const c = mad(p, f, t);
    const off = len(c);
    if (off > clear || t <= 0 || t >= l) return to;
    // Pick one side and stay with it.
    const side: V3 = Math.abs(f[1]) < 0.8 ? [0, 1, 0] : [1, 0, 0];
    const out = norm(off > 5 ? c : mad(side, f, -dot(side, f)));
    return mul(out, clear + 4);
  }
}
const clamp1 = (x: number) => Math.max(-1, Math.min(1, x));

/** Play until the chapter given is finished, or time runs out. */
export function playThrough(
  g: Game,
  pilot: Pilot,
  until: number,
  most: number,
  watch?: (g: Game, input: Input) => void,
): boolean {
  while (!g.over && g.time < most) {
    if (g.chapter.no > until) return true;
    const i = pilot.drive(g);
    g.advance(i);
    watch?.(g, i);
  }
  return g.over;
}
export const noseGap = RIG.nose;
