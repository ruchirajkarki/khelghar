/** One run of the game: the planet, the machine, everything that moves, and what happens when. */
import { type Digger, loudness, stepDigger, stepWorm, stun, type Worm } from "./creatures";
import { Flow } from "./flow";
import { type Block, Ground, LOOSE } from "./ground";
import {
  type Arm,
  type Gas,
  type Rock,
  type Roof,
  stepArm,
  stepGas,
  stepRock,
  stepRoof,
} from "./hazards";
import { MAT, type Mat } from "./materials";
import {
  add,
  clamp,
  cross,
  dist,
  dot,
  len,
  lookAlong,
  mad,
  mul,
  norm,
  type Quat,
  randomFrom,
  rotate,
  sub,
  type V3,
} from "./math";
import type { Crew, CrewId, Decor, Ember, Find, Item, Scene } from "./planet";
import {
  above,
  ahead,
  hurt,
  IDLE,
  type Input,
  newRig,
  RIG,
  type Rig,
  type RigEvent,
  stepRig,
  type ToolId,
} from "./rig";
import { type Solid, solidDistance } from "./solids";

export const TICK = 1 / 60;

export type Why =
  "digger" | "worm" | "rock" | "blast" | "arm" | "lava" | "water" | "fall" | "surge";
export type Speaker = CrewId | "ship";
export type GameEvent =
  | RigEvent
  | { kind: "say"; who: Speaker; text: string }
  | { kind: "knock"; at: V3; who: CrewId | "pod" }
  | { kind: "joined"; who: CrewId | "pod"; at: V3 }
  | { kind: "got"; what: "ember" | "find" | "item"; at: V3; id?: string }
  | { kind: "lamp"; at: V3 }
  | { kind: "towed"; why: Why }
  | { kind: "back" }
  | { kind: "goal"; text: string }
  | { kind: "chapter"; done: number; seconds: number }
  | { kind: "ending" }
  | { kind: "hurt"; much: number; why: Why }
  | { kind: "break"; id: string; at: V3; mat: Mat }
  | { kind: "groan"; at: V3 }
  | { kind: "fall"; at: V3; size: number }
  | { kind: "thud"; at: V3; power: number }
  | { kind: "hiss"; at: V3; t: number }
  | { kind: "boom"; at: V3; r: number }
  | { kind: "clang"; at: V3 }
  | { kind: "roar"; at: V3; how: "wake" | "hunt" | "sniff" | "wind" | "miss" | "hurt" | "buried" }
  | { kind: "churn"; at: V3; mat: Mat }
  | { kind: "chomp"; at: V3 }
  | { kind: "cast"; at: V3 }
  | { kind: "shove"; at: V3 }
  | { kind: "steam"; at: V3; power: number }
  | { kind: "hook"; from: V3; to: V3; hit: boolean }
  | { kind: "unhook" }
  | { kind: "glob"; at: V3 }
  | { kind: "freeze"; at: V3; r: number }
  | { kind: "ping"; at: V3; to: V3 }
  | { kind: "leap"; at: V3 }
  | { kind: "drink"; at: V3; much: number }
  | { kind: "wake" };

export interface Step {
  id: string;
  /** What to do, in a few words. */
  text: string;
  /** Where the marker points. */
  mark: (g: Game) => V3 | null;
  done: (g: Game) => boolean;
  start?: (g: Game) => void;
  tick?: (g: Game, dt: number) => void;
  /** Plant a lamp when it begins, to come back to. */
  lamp?: boolean;
  /** Things to pick up in this step. */
  wants?: string[];
  /** The tool that helps here. */
  tool?: ToolId;
}
export interface Chapter {
  no: number;
  name: string;
  /** Where it begins when it is picked on its own. */
  from: { at: V3; look: V3 };
  steps: Step[];
  /** Seconds for a gold, silver and bronze lamp. */
  par: [number, number, number];
}
export interface Story {
  scene: Scene;
  chapters: Chapter[];
  first: number;
  tools: ToolId[];
}

export interface Hook {
  at: V3;
  dir: V3;
  /** Metres of line out. */
  out: number;
  state: "flying" | "holding" | "coming";
  t: number;
}
export interface Glob {
  p: V3;
  v: V3;
  t: number;
}
/** Lava coming up the tunnel behind. */
export interface Surge {
  /** Metres along the machine's own trail. */
  s: number;
  p: V3;
  pace: number;
  held: number;
  on: boolean;
}

interface Keep {
  blocks: Block[];
  rig: Rig;
  solids: { hp: number; gone: boolean }[];
  roofs: Roof[];
  gas: Gas[];
  diggers: Digger[];
  worms: Worm[];
  arms: Arm[];
  step: number;
  crew: boolean[];
  embers: boolean[];
  items: boolean[];
  trail: number;
  vars: Record<string, number>;
}
const copy = <T>(x: T): T => structuredClone(x);

export const TOOL_OF: Partial<Record<CrewId, ToolId>> = {
  odo: "winch",
  bryn: "pump",
  sela: "sonar",
  iven: "ice",
  tamsin: "legs",
};

export class Game {
  readonly ground: Ground;
  readonly flow: Flow;
  readonly rig: Rig;
  readonly solids: Map<string, Solid>;
  readonly crew: Crew[];
  readonly finds: Find[];
  readonly embers: Ember[];
  readonly items: Item[];
  readonly decor: Decor[];
  roofs: Roof[];
  gas: Gas[];
  diggers: Digger[];
  worms: Worm[];
  arms: Arm[];
  rocks: Rock[] = [];
  globs: Glob[] = [];
  hook: Hook | null = null;
  surge: Surge = { s: 0, p: [0, 0, 0], pace: 0, held: 0, on: false };
  /** The machine's own way, a point every metre: where the camera follows and the lava comes. */
  trail: V3[] = [];
  noises: { at: V3; loud: number }[] = [];
  events: GameEvent[] = [];
  input: Input = IDLE;
  tool: ToolId | null = null;
  tick = 0;
  time = 0;
  /** Seconds in this chapter. */
  clock = 0;
  /** Seconds in the current step. */
  stepClock = 0;
  chapter: Chapter;
  step = 0;
  over = false;
  /** Seconds until the tow brings it back, or 0. */
  towing = 0;
  tows = 0;
  /** Shaking of the ground at the machine, 0 to about 1. */
  quake = 0;
  /** Seconds the sonar still shows things. */
  seeing = 0;
  cold = 100;
  private rested = 0;
  private toolWas = false;
  private keep: Keep | null = null;
  /** Free numbers for chapter scripts. */
  vars: Record<string, number> = {};
  readonly random = randomFrom(77);

  constructor(readonly story: Story) {
    const { scene } = story;
    this.ground = new Ground(scene.plan);
    this.flow = new Flow(this.ground);
    this.solids = new Map(scene.solids.map((s) => [s.id, s]));
    this.crew = scene.crew;
    this.finds = scene.finds;
    this.embers = scene.embers;
    this.items = scene.items;
    this.decor = scene.decor;
    this.roofs = scene.roofs;
    this.gas = scene.gas;
    this.diggers = scene.diggers;
    this.worms = scene.worms;
    this.arms = scene.arms;
    this.chapter = story.chapters.find((c) => c.no === story.first) ?? story.chapters[0];
    const { at, look } = this.chapter.from;
    this.rig = newRig(at, lookAlong(look, norm(at)));
    this.rig.tools = [...story.tools];
    this.tool = this.rig.tools.find((t) => t !== "legs") ?? null;
    for (const r of this.roofs)
      if (r.state === "down") {
        for (const id of r.posts) this.breakSolid(id, true);
      }
    this.trail = [mad(at, look, -9), mad(at, look, -6), mad(at, look, -3), [...at]];
    this.begin();
  }

  emit(e: GameEvent) {
    this.events.push(e);
  }
  say(who: Speaker, text: string) {
    this.emit({ kind: "say", who, text });
  }
  shake(at: V3, power: number, far: number) {
    this.quake = Math.max(this.quake, power * clamp(1 - dist(at, this.rig.p) / far, 0, 1));
  }
  wound(much: number, why: Why) {
    if (this.towing > 0 || this.over) return;
    hurt(this.rig, much);
    this.lastWhy = why;
    this.emit({ kind: "hurt", much, why });
  }
  lastWhy: Why = "fall";

  get goal(): Step | null {
    return this.chapter.steps[this.step] ?? null;
  }
  get mark(): V3 | null {
    return this.goal?.mark(this) ?? null;
  }

  has(id: CrewId) {
    return this.crew.find((c) => c.id === id)?.aboard ?? false;
  }
  /** Take someone aboard, and their tool with them. */
  join(id: CrewId) {
    const c = this.crew.find((x) => x.id === id);
    if (!c || c.aboard) return;
    c.aboard = true;
    this.emit({ kind: "joined", who: id, at: c.at });
    const t = TOOL_OF[id];
    if (t && !this.rig.tools.includes(t)) {
      this.rig.tools.push(t);
      if (t !== "legs") this.tool = t;
    }
    if (id === "maro") this.rig.bore = true;
    this.rig.fuel = 100;
    this.rig.hull = 100;
  }

  breakSolid(id: string, quiet = false) {
    const s = this.solids.get(id);
    if (!s || s.gone) return;
    s.gone = true;
    s.hp = 0;
    if (!quiet) {
      this.emit({ kind: "break", id, at: s.c, mat: s.mat });
      this.noises.push({ at: [...s.c], loud: 46 });
    }
  }

  /** The trail this many metres back. */
  behind(m: number): V3 | null {
    return this.trail[this.trail.length - 1 - Math.round(m)] ?? null;
  }
  /** Places worms leave alone: by lamps, crew and what's needed next. */
  keptOpen(p: V3): boolean {
    if (this.keep && dist(this.keep.rig.p, p) < 9) return true;
    return this.crew.some((c) => !c.aboard && dist(c.at, p) < 9);
  }

  /** Plant a lamp here: the place to come back to. */
  lamp() {
    this.rig.fuel = 100;
    this.rig.hull = 100;
    this.keep = {
      blocks: this.ground.snapshot(),
      rig: copy(this.rig),
      solids: [...this.solids.values()].map((s) => ({ hp: s.hp, gone: s.gone })),
      roofs: copy(this.roofs),
      gas: copy(this.gas),
      diggers: copy(this.diggers),
      worms: copy(this.worms),
      arms: copy(this.arms),
      step: this.step,
      crew: this.crew.map((c) => c.aboard),
      embers: this.embers.map((e) => e.got),
      items: this.items.map((e) => e.got),
      trail: this.trail.length,
      vars: { ...this.vars },
    };
    this.emit({ kind: "lamp", at: [...this.rig.p] });
  }

  private begin() {
    this.clock = 0;
    this.stepClock = 0;
    this.lamp();
    this.goal?.start?.(this);
    if (this.goal) this.emit({ kind: "goal", text: this.goal.text });
  }

  private tow(why: Why) {
    if (this.towing > 0) return;
    this.towing = 1.3;
    this.tows++;
    this.emit({ kind: "towed", why });
  }
  private comeBack() {
    const k = this.keep;
    if (!k) return;
    this.ground.restore(k.blocks);
    this.flow.clear();
    Object.assign(this.rig, copy(k.rig));
    this.rig.v = [0, 0, 0];
    [...this.solids.values()].forEach((s, i) => {
      Object.assign(s, k.solids[i]);
    });
    this.roofs = copy(k.roofs);
    this.gas = copy(k.gas);
    this.diggers = copy(k.diggers);
    for (const d of this.diggers) {
      if (d.mood === "buried") continue;
      // It has gone home in the meantime.
      d.p = [...d.home];
      d.v = [0, 0, 0];
      d.mood = "asleep";
      d.deaf = 6;
    }
    this.worms = copy(k.worms);
    this.arms = copy(k.arms);
    this.crew.forEach((c, i) => {
      c.aboard = k.crew[i];
    });
    this.embers.forEach((e, i) => {
      e.got = k.embers[i];
    });
    this.items.forEach((e, i) => {
      e.got = k.items[i];
    });
    this.rocks = [];
    this.globs = [];
    this.hook = null;
    this.trail.length = k.trail;
    this.surge = { s: 0, p: [0, 0, 0], pace: 0, held: 0, on: false };
    this.vars = { ...k.vars };
    this.step = k.step;
    this.stepClock = 0;
    this.goal?.start?.(this);
    this.emit({ kind: "back" });
  }

  nextStep() {
    this.step++;
    this.stepClock = 0;
    if (this.goal) {
      if (this.goal.lamp) this.lamp();
      this.goal.start?.(this);
      this.emit({ kind: "goal", text: this.goal.text });
      return;
    }
    this.emit({ kind: "chapter", done: this.chapter.no, seconds: this.clock });
    const next = this.story.chapters.find((c) => c.no === this.chapter.no + 1);
    if (!next) {
      this.over = true;
      this.emit({ kind: "ending" });
      return;
    }
    this.chapter = next;
    this.step = 0;
    this.begin();
  }

  /** Everything built near a place. */
  nearSolids(p: V3, far: number): Solid[] {
    const out: Solid[] = [];
    for (const s of this.solids.values()) {
      if (!s.gone && Math.hypot(p[0] - s.c[0], p[1] - s.c[1], p[2] - s.c[2]) < s.r + far)
        out.push(s);
    }
    return out;
  }

  /** One sixtieth of a second. */
  advance(input: Input) {
    const dt = TICK;
    this.tick++;
    this.time += dt;
    if (this.towing > 0) {
      this.towing -= dt;
      if (this.towing <= 0) {
        this.towing = 0;
        this.comeBack();
      }
      return;
    }
    if (!this.over) this.clock += dt;
    this.stepClock += dt;
    this.input = input;
    const { rig, ground, flow } = this;
    this.quake = Math.max(0, this.quake - dt * 0.9);
    this.seeing = Math.max(0, this.seeing - dt);
    this.rested = Math.max(0, this.rested - dt);
    this.cold = Math.min(100, this.cold + dt * 14);

    this.useTool(input, dt);
    const close = this.nearSolids(rig.p, 6);
    const evs: RigEvent[] = [];
    stepRig(rig, ground, flow, input, dt, evs, this.climate(), close);
    for (const e of evs) {
      if (e.kind === "burn") this.emit({ kind: "hurt", much: 4, why: "lava" });
      if (e.kind === "burn") this.lastWhy = "lava";
      this.emit(e);
    }
    for (const s of close) {
      s.shake = Math.max(0, s.shake - dt * 3);
      if (s.hp <= 0) this.breakSolid(s.id);
    }
    const last = this.trail[this.trail.length - 1];
    if (input.back && this.trail.length > 6 && dist(this.trail[this.trail.length - 2], rig.p) < 1.4)
      this.trail.pop();
    else if (!last || dist(last, rig.p) > 1) this.trail.push([...rig.p]);

    if (this.tick % (flow.busy > 5200 ? 3 : 2) === 0) {
      flow.focus = rig.p;
      flow.step();
      for (const s of flow.steam.splice(0, 6)) this.emit({ kind: "steam", ...s });
      flow.steam.length = 0;
    }
    this.noises.push({ at: [...rig.p], loud: loudness(this) });
    for (const d of this.diggers) if (dist(d.p, rig.p) < 140) stepDigger(this, d, dt);
    this.noises.length = 0;
    for (const w of this.worms) if (dist(w.home, rig.p) < 75) stepWorm(this, w, dt);
    for (const r of this.roofs) stepRoof(this, r, dt);
    for (const k of this.gas) stepGas(this, k, dt);
    if (this.arms.length && len(rig.p) < 60) for (const a of this.arms) stepArm(this, a, dt);
    this.rocks = this.rocks.filter((k) => stepRock(this, k, dt));
    this.stepGlobs(dt);
    this.stepSurge(dt);

    for (const e of this.embers) {
      if (e.got || dist(e.at, rig.p) > 3.6) continue;
      e.got = true;
      rig.fuel = Math.min(100, rig.fuel + 30);
      this.emit({ kind: "got", what: "ember", at: e.at });
    }
    for (const e of this.items) {
      if (e.got || dist(e.at, rig.p) > 5) continue;
      // Only what this chapter is after, so nothing goes missing early.
      if (this.goal?.wants && !this.goal.wants.includes(e.id)) continue;
      if (!this.goal?.wants) continue;
      e.got = true;
      if (e.model === "ember_big") rig.fuel = 100;
      this.emit({ kind: "got", what: "item", at: e.at, id: e.id });
    }
    for (const k of this.finds) {
      if (k.got || dist(k.at, rig.p) > 3.8) continue;
      k.got = true;
      this.emit({ kind: "got", what: "find", at: k.at, id: k.id });
    }

    const s = this.goal;
    if (s && !this.over) {
      s.tick?.(this, dt);
      const m = this.tick % 240 === 60 ? s.mark(this) : null;
      if (m) {
        const c = this.crew.find((x) => !x.aboard && dist(x.at, m) < 2);
        if (c) this.emit({ kind: "knock", at: m, who: c.id });
        else if (this.items.some((i) => i.model === "pod" && !i.got && dist(i.at, m) < 1))
          this.emit({ kind: "knock", at: m, who: "pod" });
      }
      if (s.done(this)) this.nextStep();
    }
    if (rig.hull <= 0 && !this.over) this.tow(rig.air <= 0 ? "water" : this.lastWhy);
  }

  /** Heat of the place itself: hot by the fire, cold in the ice. */
  private climate(): number {
    if (this.tick % 12 === 0) {
      const r = len(this.rig.p);
      let c = 0;
      if (this.story.scene.plan.radius > 150)
        c = r < 90 && r > 34 ? 2.5 * clamp((90 - r) / 40, 0, 1) : 0;
      if (this.ground.matAt(this.rig.p) === MAT.ice) c -= 2;
      this.warmth = c;
    }
    return this.warmth;
  }
  private warmth = 0;

  // --- Tools ---

  /** Where the winch or the cannon would go if let off now. */
  aim(): { dir: V3; hit: V3 | null; far: number } {
    const { rig } = this;
    const f = ahead(rig);
    let best = { dir: f, hit: null as V3 | null, far: 0 };
    let worth = -1;
    const mark = this.mark;
    const to = mark ? norm(sub(mark, rig.p)) : f;
    const up = above(rig);
    const from = mad(rig.p, up, 1.4);
    // It looks a little up as well as straight on, and takes what helps most.
    for (const lift of this.tool === "winch" ? [0, 0.3, 0.6, 0.95] : [0]) {
      const dir = norm(add(mul(f, Math.cos(lift)), mul(up, Math.sin(lift))));
      const t = this.cast(from, dir, 34);
      if (t < 0 || t < 5) continue;
      const w =
        1 + dot(dir, to) + (lift === 0 ? 0.25 : 0) + (dot(norm(rig.p), dir) > 0.2 ? 0.2 : 0);
      if (w > worth) {
        worth = w;
        best = { dir, hit: mad(from, dir, t), far: t };
      }
    }
    return best;
  }
  /** A line through the open until ground or something built. */
  cast(from: V3, dir: V3, far: number): number {
    let t = this.ground.ray(from, dir, far);
    for (const s of this.nearSolids(mad(from, dir, far / 2), far / 2)) {
      let k = 0;
      for (let i = 0; i < 40 && k < far; i++) {
        const d = solidDistance(s, mad(from, dir, k));
        if (d < 0.1) {
          if (t < 0 || k < t) t = k;
          break;
        }
        k += Math.max(0.15, d);
      }
    }
    return t;
  }

  private useTool(input: Input, dt: number) {
    const { rig } = this;
    const pressed = input.tool && !this.toolWas;
    const let_go = !input.tool && this.toolWas;
    this.toolWas = input.tool;
    const h = this.hook;
    if (h) {
      if (h.state === "flying") {
        h.out += 60 * dt;
        h.t -= dt;
        if (h.t <= 0) {
          if (h.out < 34.5) {
            h.state = "holding";
            h.t = 4;
            this.emit({ kind: "hook", from: [...rig.p], to: h.at, hit: true });
          } else h.state = "coming";
        }
      } else if (h.state === "holding") {
        h.t -= dt;
        const d = sub(h.at, rig.p);
        const l = len(d);
        if (l < 3.4 || h.t < 0 || pressed || input.back) {
          h.state = "coming";
          rig.loose = 0;
          this.emit({ kind: "unhook" });
        } else {
          const n = mul(d, 1 / l);
          const vn = dot(rig.v, n);
          // Reel: strong and springy, and swinging is allowed.
          rig.v = mad(rig.v, n, clamp(15 - vn, 0, 60 * dt));
          rig.v = mad(
            rig.v,
            norm(rig.p),
            RIG.pull * Math.min(1, len(rig.p) / this.ground.radius) * 0.55 * dt,
          );
          rig.loose = 0.2;
        }
      } else {
        h.out -= 70 * dt;
        if (h.out <= 0) this.hook = null;
      }
      if (this.tool === "winch") return;
    }
    switch (this.tool) {
      case "winch":
        // Hold to look where it would go; let go to fire.
        if (let_go && !this.hook) {
          const a = this.aim();
          const l = a.hit ? a.far : 35;
          this.hook = {
            at: a.hit ?? mad(rig.p, a.dir, 34),
            dir: a.dir,
            out: 0,
            state: "flying",
            t: l / 60,
          };
          if (!a.hit) this.hook.t = 0.6;
          this.emit({ kind: "hook", from: [...rig.p], to: this.hook.at, hit: false });
        }
        break;
      case "pump":
        if (input.tool && this.tick % 3 === 0) {
          const f = ahead(rig);
          const a = mad(rig.p, f, 1);
          const b = mad(rig.p, f, 8);
          const water = this.flow.drink(a, b, 3, LOOSE.water, 4.5);
          const sand = water < 1 ? this.flow.drink(a, b, 3, LOOSE.sand, 4.5) : 0;
          if (water > 0) rig.heat = Math.max(0, rig.heat - water * 3);
          if (water + sand > 0.05) this.emit({ kind: "drink", at: b, much: water + sand });
          rig.air = Math.min(1, rig.air + 0.01);
        }
        break;
      case "ice":
        if (input.tool && this.rested <= 0 && this.cold >= 9) {
          this.rested = 0.24;
          this.cold -= 9;
          const f = ahead(rig);
          const p = mad(mad(rig.p, f, 3), above(rig), 0.9);
          this.globs.push({ p, v: add(mul(f, 30), mul(rig.v, 0.5)), t: 1.6 });
          this.emit({ kind: "glob", at: p });
        }
        break;
      case "sonar":
        if (pressed && this.rested <= 0) {
          this.rested = 2.2;
          this.seeing = 8;
          const f = ahead(rig);
          const t = this.cast(rig.p, f, 46);
          const to = mad(rig.p, f, t < 0 ? 46 : t);
          this.emit({ kind: "ping", at: [...rig.p], to });
          // It rings where it lands, and that is where ears will turn.
          this.noises.push({ at: to, loud: 75 });
          for (const d of this.diggers) {
            if (dist(d.p, to) < 75 && d.mood !== "buried" && d.mood !== "stunned") {
              d.ear = [...to];
              d.keen = 1;
              if (d.mood === "winding" || d.mood === "asleep" || d.mood === "leaving") {
                d.mood = "listening";
                d.t = 0.4;
              }
            }
          }
        }
        break;
      case "legs":
        if (pressed && rig.tools.includes("legs") && rig.down) {
          rig.v = add(rig.v, add(mul(rig.out, 11), mul(ahead(rig), 4)));
          rig.loose = 0.4;
          this.emit({ kind: "leap", at: [...rig.p] });
        }
        break;
    }
  }

  private stepGlobs(dt: number) {
    this.globs = this.globs.filter((k) => {
      k.t -= dt;
      k.v = mad(k.v, norm(k.p), -5 * dt);
      k.p = mad(k.p, k.v, dt);
      let hit = this.ground.solid(k.p) > -0.2;
      const l = this.ground.looseAt(k.p);
      if (l.kind && l.fill > 0.3) hit = true;
      for (const w of this.worms)
        for (const b of w.body)
          if (dist(b, k.p) < 2.4) {
            w.cold = 7;
            hit = true;
          }
      for (const d of this.diggers)
        if (dist(d.p, k.p) < 3.6 && d.mood !== "buried") {
          stun(this, d, 5);
          hit = true;
        }
      if (this.surge.on && dist(this.surge.p, k.p) < 5) {
        this.surge.held = 3.2;
        hit = true;
      }
      if (!hit && k.t > 0) return true;
      this.freeze(k.p, 3.6);
      return false;
    });
  }
  /** Set the loose stuff round a place hard: water to ice, lava to stone. */
  freeze(at: V3, r: number) {
    this.ground.fill(at, r, MAT.ice, LOOSE.water);
    this.ground.fill(at, r, MAT.basalt, LOOSE.lava);
    this.emit({ kind: "freeze", at: [...at], r });
  }

  startSurge(back: number, pace: number) {
    this.surge = {
      s: Math.max(0, this.trail.length - back),
      p: this.trail[Math.max(0, this.trail.length - back)] ?? this.rig.p,
      // It lets up a little each time it has caught you.
      pace: pace * 0.93 ** Math.min(5, this.tows),
      held: 0,
      on: true,
    };
  }
  private stepSurge(dt: number) {
    const u = this.surge;
    if (!u.on) return;
    u.held = Math.max(0, u.held - dt);
    const gap = this.trail.length - u.s;
    // Never so far behind that it is forgotten, never quite unfair.
    const k = gap > 34 ? 2.1 : gap > 20 ? 1.25 : gap < 9 ? 0.72 : 1;
    const was = Math.floor(u.s);
    if (u.held <= 0) u.s = Math.min(this.trail.length - 1, u.s + u.pace * k * dt);
    const i = Math.floor(u.s);
    const a = this.trail[i] ?? this.rig.p;
    const b = this.trail[i + 1] ?? a;
    const w = u.s - i;
    u.p = [a[0] + (b[0] - a[0]) * w, a[1] + (b[1] - a[1]) * w, a[2] + (b[2] - a[2]) * w];
    if (i > was || this.tick % 20 === 0) this.pour(a, 2.6);
    const near = dist(u.p, this.rig.p);
    if (near < 4.2 && u.held <= 0) {
      hurt(this.rig, 42 * dt, true);
      this.lastWhy = "surge";
      if (this.tick % 20 === 0) this.emit({ kind: "burn", at: [...this.rig.p] });
    }
    this.quake = Math.max(this.quake, clamp(0.35 - near / 90, 0, 0.3));
  }
  /** Put lava in whatever is open here. */
  private pour(c: V3, r: number) {
    // It fills the tunnel as it comes rather than running ahead downhill.
    this.ground.pour(c, r, LOOSE.lava, true);
  }

  /** Where the drill's nose is. */
  nose(): V3 {
    return mad(this.rig.p, ahead(this.rig), RIG.nose);
  }
  turnBy(q: Quat, v: V3) {
    return rotate(q, v);
  }
  sideOf(v: V3): number {
    return dot(v, cross(ahead(this.rig), above(this.rig)));
  }
}
