/** The daily dig: a new small planet every day, three lost pods, and a clock. */
import { type Digger, newDigger, newWorm, type Worm } from "./creatures";
import type { Chapter, Game, Step, Story } from "./game";
import { type Feature, LOOSE } from "./ground";
import type { Gas } from "./hazards";
import { MAT, type Mat } from "./materials";
import {
  add,
  at,
  dist,
  dot,
  frameAt,
  len,
  mul,
  type Noise,
  norm,
  randomFrom,
  smooth,
  type V3,
} from "./math";
import type { Decor, Ember, Find, Item, Scene } from "./planet";
import { facingFrame } from "./planet";
import { ball, box, tube } from "./shapes";
import { type Solid, solid } from "./solids";

export const DAILY_RADIUS = 110;
/** Day 1 of the daily dig, as counted in Kathmandu. */
const FIRST = Date.UTC(2026, 11, 23);

/** The day's number by the clock in Kathmandu (UTC+5:45). */
export function dailyNumber(now: number): number {
  return Math.max(1, Math.floor((now + 345 * 60000 - FIRST) / 86400000) + 1);
}

export type Kind = "wet" | "hot" | "hungry" | "wormy" | "frozen";
export const KINDS: Record<Kind, { name: string; line: string }> = {
  wet: { name: "A wet one", line: "Lakes all through it. Mind what you open." },
  hot: { name: "A hot one", line: "Fire close under the skin. Watch the drill." },
  hungry: { name: "A hungry one", line: "Something blind is asleep in there." },
  wormy: { name: "A wormy one", line: "Lantern worms. Your tunnels won't stay open." },
  frozen: { name: "A frozen one", line: "Ice from side to side. Fast and slippery." },
};
const ORDER: Kind[] = ["wet", "hungry", "hot", "wormy", "frozen"];
export const dailyKind = (n: number): Kind => ORDER[(n * 3 + Math.floor(n / 5)) % 5];

export interface Daily {
  story: Story;
  number: number;
  kind: Kind;
  par: [number, number, number];
}

export function dailyDig(n: number): Daily {
  const kind = dailyKind(n);
  const rnd = randomFrom(n * 104729 + 17);
  const R = DAILY_RADIUS;
  const f: Feature[] = [];
  const solids: Solid[] = [];
  const decor: Decor[] = [];
  const embers: Ember[] = [];
  const finds: Find[] = [];
  const items: Item[] = [];
  const gas: Gas[] = [];
  const start = mul(norm([0.03, 1, 0.02]), R);
  const sf = frameAt(start, rnd() * 6);
  f.push({
    op: "cave",
    s: tube(at(start, sf, 0, 3, -5), at(start, sf, 0, -9, 13), 5, {
      r2: 3.3,
      rough: 0.6,
      grain: 5,
    }),
  });
  decor.push({
    model: "winchframe",
    at: at(start, sf, 6.2, 0, -4),
    up: sf.y,
    ahead: sf.z,
    size: 1,
  });

  // Three pods, well apart, at different depths.
  const pods: V3[] = [];
  const turn = rnd() * 6.28;
  for (let i = 0; i < 3; i++) {
    const down = 0.75 + i * 0.55 + rnd() * 0.35;
    const round = turn + i * 2.2 + rnd() * 0.7;
    const r = [76, 58, 42][(i + n) % 3] + rnd() * 9;
    pods.push([
      Math.sin(down) * Math.cos(round) * r,
      Math.cos(down) * r,
      Math.sin(down) * Math.sin(round) * r,
    ]);
  }
  pods.forEach((p, i) => {
    const fr = facingFrame(p, start);
    const wide = 9 + rnd() * 3;
    f.push({
      op: "cave",
      s: ball(p, wide, 6.5, wide, { rough: 1.7, grain: 7, beds: rnd() < 0.5 }),
    });
    const seat = at(p, fr, 0, -5.2, 0);
    if (i === 0 && (kind === "wet" || rnd() < 0.35))
      f.push({ op: "pool", s: ball(p, wide + 3), kind: LOOSE.water, level: len(p) + 1 });
    if (i === 2 && (kind === "hot" || rnd() < 0.3)) {
      f.push({
        op: "add",
        s: tube(at(p, fr, 0, -10, 0), at(p, fr, 0, -5.6, 0), 4.2, { rough: 0.6, grain: 4 }),
        mat: MAT.basalt,
      });
      f.push({ op: "pool", s: ball(p, wide + 3), kind: LOOSE.lava, level: len(p) - 5.4 });
    } else {
      f.push({
        op: "add",
        s: ball(at(p, fr, 0, -8.6, 0), 5, 3.6, 5, { rough: 0.5, grain: 4 }),
        mat: MAT.rubble,
      });
    }
    items.push({ id: `pod${i}`, model: "pod", at: seat, up: fr.y, got: false });
    embers.push({ at: at(p, fr, wide * 0.55, -3, 2), up: fr.y, got: false });
    if (rnd() < 0.5)
      gas.push({ id: `g${i}`, at: at(p, fr, -wide * 0.4, 3, -3), r: 3.6, state: "still", t: 0 });
  });

  // Halls and pockets between them.
  const all = [start, ...pods];
  let made = 0;
  for (let i = 0; i < 300 && made < 34; i++) {
    const u = norm([rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1]);
    const p = mul(u, 20 + Math.sqrt(rnd()) * 74);
    if (all.some((q) => dist(p, q) < 19)) continue;
    made++;
    const big = 4 + rnd() * 6;
    f.push({
      op: "cave",
      s: ball(p, big * 1.25, big * 0.8, big, { rough: 1.5, grain: 6, beds: rnd() < 0.4 }),
    });
    const roll = rnd();
    if (roll < (kind === "wet" ? 0.5 : 0.18))
      f.push({ op: "pool", s: ball(p, big * 1.6), kind: LOOSE.water, level: len(p) + big * 0.2 });
    else if (roll < (kind === "hot" ? 0.75 : 0.3) && len(p) < 74)
      f.push({ op: "pool", s: ball(p, big * 1.6), kind: LOOSE.lava, level: len(p) - big * 0.35 });
    else embers.push({ at: mul(u, len(p) - big * 0.5), up: u, got: false });
    if (rnd() < 0.3 && kind !== "frozen") {
      const q = add(p, mul(norm([rnd() - 0.5, rnd() - 0.5, rnd() - 0.5]), big + 8));
      f.push({ op: "mat", s: ball(q, 6, 5, 6, { rough: 1.5, grain: 5 }), mat: MAT.sand });
    }
  }
  // Old columns for company.
  for (let i = 0; i < 3; i++) {
    const p = pods[i];
    const fr = frameAt(p, 1);
    const q = at(p, fr, 6, -6.8, 3);
    solids.push(
      solid({
        id: `post${i}`,
        model: "column",
        at: q,
        s: { k: "tube", a: q, b: at(q, fr, 0, 13, 0), r: 1.2 },
        mat: MAT.brick,
        hp: 0.8,
      }),
    );
  }
  void box;
  finds.push({
    id: `d${n}`,
    at: mul(norm([rnd() - 0.5, rnd() - 0.5, rnd() - 0.5]), 12),
    got: false,
    chapter: 1,
  });
  f.push({ op: "cave", s: ball([0, 0, 0], 15, 15, 15, { rough: 2, grain: 7 }) });

  const diggers: Digger[] =
    kind === "hungry" ? [newDigger(mul(norm(add(pods[1], pods[2])), 50), 90)] : [];
  if (diggers[0]) f.push({ op: "cave", s: ball(diggers[0].home, 6, 4.5, 6, { rough: 1 }) });
  const worms: Worm[] =
    kind === "wormy"
      ? pods.map((p, i) => newWorm(i, add(p, mul(norm(p), 14)), 26, i * 1.3))
      : rnd() < 0.3
        ? [newWorm(0, add(pods[1], mul(norm(pods[1]), 14)), 20, 1)]
        : [];

  const land = (x: number, y: number, z: number, noise: Noise) => {
    const calm = 1 - smooth(14, 32, Math.hypot(x - start[0], y - start[1], z - start[2]));
    return (noise(x / 30, y / 30, z / 30) * 5 + noise(x / 11, y / 11, z / 11) * 1.4) * (1 - calm);
  };
  const cold = kind === "frozen";
  const layer = (r: number, x: number, y: number, z: number, noise: Noise, top: number): Mat => {
    const w = noise(x / 19, y / 19, z / 19);
    if (top - r < 1.6) return cold ? MAT.snow : MAT.turf;
    const s = r + w * 7;
    const v = noise(x / 8, y / 8, z / 8);
    if (cold) return s > 40 ? (v > 0.5 ? MAT.slate : MAT.ice) : v > 0.4 ? MAT.crystal : MAT.slate;
    if (s > 82) return v > 0.55 ? MAT.rubble : MAT.loam;
    if (s > 50) return v > 0.58 ? MAT.iron : MAT.sandstone;
    if (s > 24) return v > 0.5 ? MAT.crystal : kind === "hot" ? MAT.basalt : MAT.slate;
    return MAT.basalt;
  };

  const ids = items.map((i) => i.id);
  const left = (g: Game) =>
    g.items.filter((i) => !i.got).sort((a, b) => dist(a.at, g.rig.p) - dist(b.at, g.rig.p));
  const steps: Step[] = [
    {
      id: "pods",
      text: "Three pods are knocking. Bring them all in.",
      wants: ids,
      mark: (g) => left(g)[0]?.at ?? null,
      done: (g) => g.items.every((i) => i.got),
      start: (g) => g.say("ship", KINDS[kind].line),
    },
    {
      id: "home",
      text: "All three. Now back up to daylight.",
      mark: () => mul(start, 1.03),
      done: (g) =>
        len(g.rig.p) > R - 1 &&
        dot(norm(g.rig.p), norm(start)) > 0.8 &&
        g.ground.ray(g.rig.p, norm(g.rig.p), 12) < 0,
      start: (g) => g.say("odo", "That's the lot. Home before the tea goes cold."),
    },
  ];
  // Round trip through the three, nearest first, as a good driver would.
  let way = 0;
  let here = start;
  const rest = [...pods];
  while (rest.length) {
    rest.sort((a, b) => dist(a, here) - dist(b, here));
    const next = rest.shift()!;
    way += dist(here, next);
    here = next;
  }
  way += dist(here, start);
  const t = way / 5.4;
  const par: [number, number, number] = [
    Math.round(t * 1.15 + 8),
    Math.round(t * 1.7 + 15),
    Math.round(t * 2.6 + 30),
  ];
  const chapter: Chapter = {
    no: 1,
    name: `Daily dig ${n}`,
    from: { at: at(start, sf, 0, 1.8, -13), look: sf.z },
    steps,
    par,
  };
  const scene: Scene = {
    plan: { seed: n * 31 + 7, radius: R, land, layer, features: f },
    crew: [],
    finds,
    embers,
    items,
    solids,
    decor,
    roofs: [],
    gas,
    diggers,
    worms,
    arms: [],
  };
  return {
    number: n,
    kind,
    par,
    story: { scene, chapters: [chapter], first: 1, tools: ["winch", "pump", "sonar", "ice"] },
  };
}
