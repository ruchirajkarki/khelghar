/**
 * One night in the building: the octopus, everything its arms can work, and
 * everyone who might find it. `step` is the whole game, 60 times a second.
 */
import { Crab, type Gull, Penguins, SeaLion, WhaleShark } from "./animals";
import { Arms } from "./arms";
import { building } from "./building";
import { FloorMap } from "./floor";
import { BODY, type Input, idle, Octo, STEP } from "./octo";
import { Person, type PersonEvent } from "./people";
import type { AreaId, Building, Double, Fixture, ItemKind, Walk } from "./plan";
import { rng } from "./random";
import { type SolidDef, World } from "./solids";
import {
  add,
  clamp,
  clone,
  copy,
  dist,
  dot,
  len,
  norm,
  scale,
  set,
  smooth,
  turn,
  type V3,
  v3,
} from "./vec";

/** How far an arm will start for something, and how far it holds on. */
export const REACH = { take: 1.95, hold: 2.75 };

export const FRIENDS = ["seahorses", "lobster", "crab", "gerald", "puffer", "turtle"] as const;
export type FriendId = (typeof FRIENDS)[number];

export interface FixtureState {
  def: Fixture;
  done: boolean;
  /** 0 to 1 through the turning. */
  turn: number;
  /** Which arm has it, or -1. */
  arm: number;
}

export interface Item {
  id: string;
  kind: ItemKind;
  pos: V3;
  vel: V3;
  spin: V3;
  resting: boolean;
  gone: boolean;
}

export type Target =
  | { kind: "fixture"; id: string; at: V3; label: string }
  | { kind: "item"; id: string; at: V3; label: string }
  | { kind: "crab"; id: "crab"; at: V3; label: string };

export type NightEvent =
  | { kind: "body"; what: string; force?: number; at: V3 }
  | { kind: "say"; who: "guard" | "cleaner"; what: PersonEvent; at: V3 }
  | { kind: "done" | "grab" | "release" | "locked"; id: string; at: V3 }
  | { kind: "take" | "throw" | "clatter" | "eat"; id: string; item: ItemKind; at: V3 }
  | { kind: "friend"; id: FriendId; at: V3 }
  | { kind: "coin"; n: number; at: V3 }
  | { kind: "find"; n: number; at: V3 }
  | { kind: "area"; id: AreaId; first: boolean }
  | { kind: "caught"; by: "guard" | "cleaner" | "dry"; note: string }
  | { kind: "honk" | "pinch" | "fan" | "steam" | "gull" | "sealion" | "flood" | "pop"; at: V3 }
  | { kind: "over" };

interface Fan {
  id: string;
  at: V3;
  axis: "x" | "y";
  stop: string;
  speed: number;
  turn: number;
}

interface Jet {
  at: V3;
  dir: V3;
  far: number;
  every: number;
  on: number;
  phase: number;
  /** Blowing now, 0 to 1. */
  now: number;
}

/** What the building does differently after you've been carried back. */
const CHANGES: { area: AreaId; note: string; done?: string; open?: string; extra?: string }[] = [
  {
    area: "hall",
    note: "The guard has put out another wet floor sign. Two, now.",
    extra: "sign-extra",
  },
  { area: "kitchen", note: "Somebody has left the serving hatch open.", open: "hatch" },
  { area: "penguins", note: "The guard has topped up the fish.", extra: "fish-extra" },
  {
    area: "shop",
    note: "The guard went out for air and left the plant room unlocked.",
    open: "door-plant",
  },
  {
    area: "plant",
    note: "The guard has turned one of the valves for you. He thinks he's helping.",
    done: "valve-c",
  },
  {
    area: "tank",
    note: "There's a fish on the deck. The sea lion has seen it too.",
    extra: "deck-fish",
  },
  { area: "roof", note: "The guard has gone back for his umbrella.", extra: "umbrella" },
];

/** What the fixtures open when they're done. */
const OPENS: Record<string, string> = {
  "grille-hall": "grille-hall",
  "grille-shop": "grille-shop",
  "hatch-chain": "hatch",
  lock: "door-plant",
  shutter: "door-shop",
  skylight: "skylight",
};

export interface Saved {
  v: 1;
  at: string;
  done: string[];
  open: string[];
  friends: FriendId[];
  coins: number[];
  seen: AreaId[];
  time: number;
  caught: number;
  spotted: number;
  changes: number[];
  sea: boolean;
}

export interface Errand {
  seed: number;
  start: string;
  finds: { area: AreaId; at: V3 }[];
  people: { kind: "guard" | "cleaner"; walk: string; start: number; keen: number }[];
}

export class Night {
  readonly plan: Building;
  readonly world: World;
  readonly body: Octo;
  readonly arms: Arms;
  readonly fixtures = new Map<string, FixtureState>();
  readonly items: Item[] = [];
  readonly fans: Fan[];
  readonly jets: Jet[];
  people: Person[] = [];
  penguins: Penguins;
  crab = new Crab();
  sealion = new SeaLion();
  shark: WhaleShark;
  gulls: Gull[] = [];
  area: AreaId = "hall";
  readonly seen = new Set<AreaId>();
  readonly friends = new Set<FriendId>();
  readonly coins = new Set<number>();
  readonly open = new Set<string>();
  readonly changes = new Set<number>();
  /** The last water it could live in. */
  home = "home";
  time = 0;
  caught = 0;
  /** Times somebody was sure. */
  spotted = 0;
  /** Item in its arms; and the bowl on its head. */
  carry: Item | null = null;
  carryArm = -1;
  bowl = false;
  target: Target | null = null;
  events: NightEvent[] = [];
  /** Water level in the plant room, and whether it's rising. */
  flood = -4.05;
  flooding = false;
  /** Seconds of rain left in the shop. */
  sprinkle = 0;
  /** 0 to 1 while somebody has it in a bucket. */
  bucket = 0;
  over = false;
  /** How brightly lit it is, 0 to 1. */
  light = 0;
  winch = 0;
  /** Speed of the water in the intake pipe, when it's in it. */
  flow = 0;
  gate = 0;
  /** The nightly errand, if this is one. */
  readonly errand: Errand | null;
  readonly found = new Set<number>();
  private random = rng(7);
  private maps = new Map<string, FloorMap>();
  private lightWait = 0;
  private summon = 0;
  private a = v3();
  private b = v3();

  constructor(options: { errand?: Errand; saved?: Saved } = {}) {
    this.errand = options.errand ?? null;
    this.plan = building();
    const extra: SolidDef[] = (["shark-head", "shark-mid", "shark-tail"] as const).map(
      (tag, i) => ({
        shape: "ball",
        at: [8, 2, 22],
        half: i === 1 ? [0.82, 0.7, 2] : i === 0 ? [0.78, 0.55, 1.35] : [0.4, 0.42, 1.7],
        mat: 4,
        tint: 0x5f7a8c,
        area: "tank",
        tag,
        live: true,
      }),
    );
    this.world = new World([...this.plan.solids, ...extra]);
    this.body = new Octo(
      this.world,
      this.plan.pools.map((p) => ({ ...p, lo: clone(p.lo), hi: clone(p.hi) })),
    );
    this.arms = new Arms(this.world, this.body);
    this.shark = new WhaleShark(this.world);
    for (const def of this.plan.fixtures)
      this.fixtures.set(def.id, { def, done: false, turn: 0, arm: -1 });
    for (const def of this.plan.items) this.drop(def.id, def.kind, def.at);
    this.fans = [
      { id: "hood", at: v3(22, 3, 1), axis: "y", stop: "hood-switch", speed: 1, turn: 0 },
      { id: "duct", at: v3(26.6, 5.75, 4), axis: "x", stop: "fan-lever", speed: 1, turn: 0 },
    ];
    this.jets = [
      {
        at: v3(34.7, -0.9, 19.42),
        dir: v3(0, 0, -1),
        far: 1.7,
        every: 3.4,
        on: 1.5,
        phase: 0,
        now: 0,
      },
      {
        at: v3(32.3, -0.9, 19.42),
        dir: v3(0, 0, -1),
        far: 1.7,
        every: 3.4,
        on: 1.5,
        phase: 1.7,
        now: 0,
      },
      {
        at: v3(38.6, 1.72, 14.6),
        dir: v3(0, -1, 0),
        far: 1.6,
        every: 4.2,
        on: 1.4,
        phase: 0.8,
        now: 0,
      },
    ];
    this.penguins = new Penguins(
      this.map("penguins", 0, 0.2, [0.25, 0.5]),
      [
        [31.2, 5],
        [28.5, 5],
        [30, 6.2],
        [31, 2.6],
        [29.6, 3.6],
      ],
      this.random,
    );
    for (const [x, y, z, yaw] of [
      [4.2, 9.75, 16, 1],
      [9, 8.75, 30.6, 2],
      [0, 9.2, 22.6, -1.2],
      [-13.6, 0.3, 15.4, 0.4],
    ])
      this.gulls.push({ pos: v3(x, y, z), yaw, awake: 0 });
    if (this.errand) this.setErrand(this.errand);
    else if (options.saved) this.restore(options.saved);
    else this.enter("hall");
    this.wake();
  }

  // --- Setting out ------------------------------------------------------------

  private map(area: AreaId, floor: number, radius = 0.26, heights = [0.3, 0.9, 1.5]): FloorMap {
    const key = `${area}:${floor}:${radius}`;
    let m = this.maps.get(key);
    if (!m) {
      const lo = v3(1e9, 0, 1e9);
      const hi = v3(-1e9, 0, -1e9);
      if (area === "roof") {
        set(lo, -12, 0, 6);
        set(hi, -0.2, 0, 38);
      } else {
        const r = this.plan.rooms.find((q) => q.area === area) as { lo: V3; hi: V3 };
        copy(lo, r.lo);
        copy(hi, r.hi);
      }
      m = new FloorMap(this.world, lo, hi, floor, radius, heights);
      this.maps.set(key, m);
    }
    return m;
  }

  private person(kind: "guard" | "cleaner", walkId: string, keen = 1, start = 0): Person {
    const walk = this.plan.walks.find((w) => w.id === walkId) as Walk;
    return new Person(
      kind,
      walk.area,
      walk,
      this.world,
      this.map(walk.area, walk.floor),
      keen,
      start,
    );
  }

  /** Who is on duty, given where the octopus has got to. */
  private staff(area: AreaId) {
    if (this.errand) return;
    const has = (id: string) => this.people.some((p) => p.walk.id === id);
    if (area === "hall" && !has("hall"))
      this.people = [this.person("guard", "hall", this.seen.has("kitchen") ? 1.1 : 0.8)];
    if (area === "kitchen" && !has("kitchen"))
      this.people = [
        ...this.people.filter((p) => p.kind === "guard"),
        this.person("cleaner", "kitchen", 0.9),
      ];
    if ((area === "vents" || area === "shop") && !has("desk") && !has("shop"))
      this.people = [
        ...this.people.filter((p) => p.kind === "cleaner"),
        this.person("guard", "desk").sleep(),
      ];
    if (area === "plant" && !has("plant")) this.people = [this.person("guard", "plant", 1)];
    if (area === "tank" && !has("tank")) this.people = [this.person("guard", "tank", 1)];
    if (area === "roof" && !has("quay"))
      this.people = this.changes.has(6)
        ? [this.person("guard", "quay", 0.7)]
        : [this.person("guard", "quay", 1.1), this.person("cleaner", "bus-stop", 0.7)];
  }

  private setErrand(e: Errand) {
    for (const f of this.fixtures.values()) if (f.def.kind !== "hold") f.done = true;
    for (const id of [
      "grille-hall",
      "grille-shop",
      "hatch",
      "drain",
      "door-plant",
      "door-shop",
      "sluice",
      "skylight",
    ])
      this.openUp(id);
    this.home = e.start;
    this.people = e.people.map((p) => this.person(p.kind, p.walk, p.keen, p.start));
    this.bowl = false;
    this.crab.friend = true;
    this.enter(this.areaAt((this.body.pools.find((p) => p.id === e.start) as { lo: V3 }).lo));
  }

  /** Put it in its home water. */
  wake() {
    const p = this.body.pools.find((q) => q.id === this.home) ?? this.body.pools[0];
    const at = v3((p.lo.x + p.hi.x) / 2, p.hi.y - 0.2, (p.lo.z + p.hi.z) / 2);
    if (p.id === "home") set(at, 2.7, 2.2, 5.6);
    if (p.id === "great") set(at, 14.5, -1.8, 14.6);
    if (p.id === "penguin-pool") set(at, 34.6, -0.6, 4);
    if (p.id === "sea") set(at, -14, -1, 24);
    if (p.id === "fountain") set(at, 17.75, 0.3, 17.8);
    if (p.id === "touch-pool") set(at, 13.7, 0.5, 9.2);
    this.body.put(at);
    this.body.wet = 1;
    this.arms.reset();
    this.area = this.areaAt(at);
  }

  areaAt(p: V3): AreaId {
    // Hold on to the room it's in while it is still inside, so doorways don't flicker.
    for (const r of this.plan.rooms)
      if (
        r.area === this.area &&
        p.x > r.lo.x - 0.3 &&
        p.x < r.hi.x + 0.3 &&
        p.y > r.lo.y - 0.3 &&
        p.y < r.hi.y + 0.25 &&
        p.z > r.lo.z - 0.3 &&
        p.z < r.hi.z + 0.3 &&
        r.hi.x < 50
      )
        return r.area;
    for (const r of this.plan.rooms)
      if (
        p.x > r.lo.x &&
        p.x < r.hi.x &&
        p.y > r.lo.y &&
        p.y < r.hi.y &&
        p.z > r.lo.z &&
        p.z < r.hi.z
      )
        return r.area;
    return "roof";
  }

  private enter(area: AreaId) {
    const first = !this.seen.has(area);
    this.staff(area);
    this.area = area;
    this.seen.add(area);
    this.events.push({ kind: "area", id: area, first });
  }

  private openUp(tag: string) {
    if (this.open.has(tag)) return;
    this.open.add(tag);
    if (this.world.has(tag)) this.world.tag(tag).on = false;
    for (const m of this.maps.values()) m.forget();
  }

  private drop(id: string, kind: ItemKind, at: V3) {
    this.items.push({
      id,
      kind,
      pos: clone(at),
      vel: v3(),
      spin: v3(),
      resting: false,
      gone: false,
    });
  }

  // --- Saving -----------------------------------------------------------------

  save(): Saved {
    return {
      v: 1,
      at: this.home,
      done: [...this.fixtures.values()].filter((f) => f.done).map((f) => f.def.id),
      open: [...this.open],
      friends: [...this.friends],
      coins: [...this.coins],
      seen: [...this.seen],
      time: Math.round(this.time),
      caught: this.caught,
      spotted: this.spotted,
      changes: [...this.changes],
      sea: this.gate > 0,
    };
  }

  private restore(s: Saved) {
    for (const id of s.done) {
      const f = this.fixtures.get(id);
      if (f) {
        f.done = true;
        f.turn = 1;
      }
    }
    for (const t of s.open) this.openUp(t);
    for (const f of s.friends) this.friends.add(f);
    if (this.friends.has("crab")) this.crab.friend = true;
    if (this.friends.has("gerald")) this.penguins.list[0].fed = 2;
    for (const c of s.coins) this.coins.add(c);
    for (const a of s.seen) this.seen.add(a);
    for (const c of s.changes) {
      this.changes.add(c);
      this.extra(c);
    }
    if (s.done.includes("pin")) {
      this.sealion.mood = "proud";
      this.sealion.fed = 2;
    }
    if (this.open.has("sluice")) this.flood = 0.3;
    this.flooding = ["valve-a", "valve-b", "valve-c"].every((v) => this.fixtures.get(v)?.done);
    if (s.sea) {
      this.gate = 1;
      this.openUp("sea-gate");
      this.shark.leaving = 20;
      set(this.shark.pos, -22, -1.1, 21.6);
    }
    this.home = s.at;
    this.time = s.time;
    this.caught = s.caught;
    this.spotted = s.spotted;
    const p = this.body.pools.find((q) => q.id === s.at) ?? this.body.pools[0];
    this.enter(p.area as AreaId);
  }

  // --- The step ---------------------------------------------------------------

  step(inp: Input, pick: string | null = null, dt = STEP) {
    this.events.length = 0;
    if (this.over) return;
    this.time += dt;
    const { body, arms } = this;
    if (this.bucket > 0) {
      this.bucket -= dt;
      if (this.bucket <= 0) this.wake();
      return;
    }
    this.machines(dt);
    this.shark.step(dt);
    body.load = this.carry && this.carry.kind !== "keys" && this.carry.kind !== "spoon" ? 0.9 : 1;
    body.rain =
      (this.area === "roof" && body.pos.y > -0.4) || (this.area === "shop" && this.sprinkle > 0);
    const gust =
      this.area === "roof" && body.pos.y > 8.5 && !body.pool
        ? smooth(0.55, 1, Math.sin(this.time * 0.5) * Math.sin(this.time * 0.17 + 1))
        : 0;
    set(body.wind, -gust * 2.2, 0, gust * 0.8);
    if (body.pool?.id === "intake") set(body.wind, 0, 0, 0);
    const wet = body.wet;
    const freeze = inp.hide && body.mode === "swim";
    body.step(freeze ? { ...inp, mx: inp.mx * 0.4, my: inp.my * 0.4 } : inp, dt);
    if (this.bowl && body.wet < wet) body.wet = wet - (wet - body.wet) * 0.35;
    if (body.pool?.id === "intake") {
      // The current does the work.
      const run = body.pos.x > 17 ? 5.2 : 2.4;
      this.flow += (run - this.flow) * Math.min(1, dt * 1.4);
      // West, to the Great Tank; on an errand, whichever way she swims.
      const way = this.errand ? Math.sign(body.vel.x || -1) : -1;
      body.pos.x += way * this.flow * dt;
      body.pos.y += (-2.85 - body.pos.y) * Math.min(1, dt * 1.5);
      body.pos.z += (13.45 - body.pos.z) * Math.min(1, dt * 1.5);
      if (body.mode === "grip") body.mode = "swim";
    } else this.flow = 0;
    for (const e of body.events) {
      this.events.push({
        kind: "body",
        what: e.kind,
        force: "force" in e ? e.force : undefined,
        at: body.pos,
      });
      if (e.kind === "land" && e.force > 4.5)
        this.noise(body.pos, clamp((e.force - 4) / 9, 0, 0.55));
      if (e.kind === "faint") this.carried("dry");
    }
    if (body.pos.y < -14 || body.pos.x > 70 || body.pos.z < -30) this.carried("dry");
    if (body.pool?.home && body.depth > 0 && body.pool.id !== "sea") this.home = body.pool.id;
    this.shapes(inp);
    const area = this.areaAt(body.pos);
    if (area !== this.area) this.enter(area);
    this.lightWait -= dt;
    if (this.lightWait <= 0) {
      this.lightWait = 0.12;
      this.light = this.lightAt(body.pos);
    }
    this.aim(inp);
    if (inp.act || pick) this.act(inp, pick);
    this.work(dt);
    this.things(dt);
    this.animals(dt);
    this.watchers(dt);
    this.collect();
    arms.update(dt);
    for (const at of arms.pops) this.events.push({ kind: "pop", at });
    if (this.errand) {
      if (
        this.found.size === this.errand.finds.length &&
        body.pool?.id === this.errand.start &&
        body.depth > 0
      )
        this.finish();
    } else if (body.pool?.id === "sea" && body.depth > 0.1) this.finish();
  }

  private finish() {
    this.over = true;
    this.events.push({ kind: "over" });
  }

  /** What hiding turns it into. */
  private shapes(inp: Input) {
    const { body } = this;
    if (!inp.hide || body.pace > BODY.creep * 1.3) {
      if (body.match < 0.5) body.shape = null;
      return;
    }
    if (body.shape) return;
    const d = this.doubleNear(1.35);
    body.shape = d?.shape ?? null;
  }

  doubleNear(far: number): Double | null {
    let best: Double | null = null;
    let l = far;
    for (const d of this.plan.doubles) {
      if (d.area !== this.area) continue;
      if (d.id === "sign-extra" && !this.changes.has(0)) continue;
      const q = dist(d.at, this.body.pos);
      if (q < l) {
        l = q;
        best = d;
      }
    }
    return best;
  }

  lightAt(p: V3): number {
    let sum = 0;
    for (const l of this.plan.lamps) {
      if (l.area !== this.area) continue;
      const dx = p.x - l.at[0];
      const dy = p.y - l.at[1];
      const dz = p.z - l.at[2];
      const d2 = dx * dx + dy * dy + dz * dz;
      const d = Math.sqrt(d2) + 1e-6;
      const face = Math.max(
        0.12,
        (dx * l.aim[0] + dy * l.aim[1] + dz * l.aim[2]) / (d * Math.hypot(...l.aim)),
      );
      sum += (l.power / (26 * (1.2 + d2))) * face;
    }
    return 1 - Math.exp(-sum * 2.4);
  }

  noise(at: V3, loud: number) {
    for (const p of this.people) p.hear({ at, loud, area: this.area });
  }

  // --- Arms at work -----------------------------------------------------------

  /** What it is pointing at: near, and in front of the camera. */
  private aim(inp: Input) {
    const { body } = this;
    this.target = null;
    let best = 0;
    const look = set(this.a, -Math.sin(inp.yaw), 0, -Math.cos(inp.yaw));
    const consider = (t: Target, bonus = 0) => {
      const d = dist(t.at, body.pos);
      if (d > REACH.take) return;
      const dx = (t.at.x - body.pos.x) / (d + 0.01);
      const dz = (t.at.z - body.pos.z) / (d + 0.01);
      const s =
        2.2 -
        d +
        0.35 * (dx * look.x + dz * look.z) +
        0.25 * (dx * body.heading.x + dz * body.heading.z) +
        bonus;
      if (
        s > best &&
        this.canReach(t.at, t.kind === "fixture" ? (this.fixtures.get(t.id)?.def.n ?? null) : null)
      ) {
        best = s;
        this.target = t;
      }
    };
    for (const f of this.fixtures.values()) {
      if (f.done || f.arm >= 0 || f.def.area !== this.area) continue;
      if (f.def.needs && this.carry?.kind !== f.def.needs && dist(f.def.at, body.pos) > 1.2)
        continue;
      consider({ kind: "fixture", id: f.def.id, at: f.def.at, label: f.def.label }, 0.25);
    }
    if (!this.crab.friend && this.area === "vents" && this.carry && this.shiny(this.carry.kind))
      consider({ kind: "crab", id: "crab", at: this.crab.pos, label: "Give it to him" }, 0.8);
    if (!this.carry)
      for (const i of this.items) {
        if (i.gone || (i.kind === "bowl" && this.bowl)) continue;
        consider({ kind: "item", id: i.id, at: i.pos, label: LABEL[i.kind] });
      }
  }

  private shiny(k: ItemKind) {
    return k === "spoon" || k === "keys" || k === "jar" || k === "duck";
  }

  /** An arm bends: it can go straight there, or round one corner. */
  private canReach(at: V3, n: V3 | null = null) {
    const { body, world } = this;
    set(this.a, body.pos.x - at.x, body.pos.y - at.y, body.pos.z - at.z);
    norm(this.a);
    copy(this.b, at);
    add(this.b, this.a, 0.16);
    if (world.sees(body.pos, this.b, 0.2) || world.sees(body.eye(), this.b, 0.2)) return true;
    if (!n) return false;
    const via = clone(at);
    add(via, n, 0.22);
    add(via, body.n, 0.5);
    copy(this.b, at);
    add(this.b, n, 0.1);
    return world.sees(body.eye(), via, 0.1) && world.sees(via, this.b, 0.1);
  }

  private act(inp: Input, pick: string | null) {
    const { body } = this;
    let t = this.target;
    if (pick) {
      const f = this.fixtures.get(pick);
      const i = this.items.find((q) => q.id === pick && !q.gone);
      if (f && f.arm >= 0) {
        this.release(f);
        return;
      }
      if (f && !f.done && dist(f.def.at, body.pos) < REACH.hold && this.canReach(f.def.at, f.def.n))
        t = { kind: "fixture", id: pick, at: f.def.at, label: "" };
      else if (i && dist(i.pos, body.pos) < REACH.hold && this.canReach(i.pos))
        t = { kind: "item", id: pick, at: i.pos, label: "" };
      else return;
    }
    if (t?.kind === "fixture") {
      const f = this.fixtures.get(t.id) as FixtureState;
      if (f.def.needs && this.carry?.kind !== f.def.needs) {
        this.events.push({ kind: "locked", id: f.def.id, at: f.def.at });
        return;
      }
      const arm = this.arms.pick(f.def.at, (i) => i === this.carryArm);
      if (arm < 0) return;
      f.arm = arm;
      this.arms.list[arm].job = f.def.at;
      this.events.push({ kind: "grab", id: f.def.id, at: f.def.at });
      return;
    }
    if (t?.kind === "crab") {
      const i = this.carry as Item;
      i.gone = true;
      this.letGo();
      this.crab.friend = true;
      this.crab.prize = true;
      this.befriend("crab", this.crab.pos);
      return;
    }
    if (t?.kind === "item" && !this.carry) {
      const i = this.items.find((q) => q.id === t.id) as Item;
      if (i.kind === "bowl") {
        this.bowl = true;
        i.gone = true;
      } else {
        this.carry = i;
        i.resting = false;
        this.carryArm = this.arms.pick(i.pos, () => false);
        if (this.carryArm >= 0) {
          this.held = this.held ?? v3();
          copy(this.held, i.pos);
          this.arms.list[this.carryArm].job = this.held;
        }
      }
      this.events.push({ kind: "take", id: i.id, item: i.kind, at: i.pos });
      for (const p of this.people)
        if (p.mood === "asleep" && dist(p.pos, i.pos) < 2.2 && body.pace > 1.2) p.wake(i.pos);
      return;
    }
    if (this.carry) this.throwIt(inp);
  }

  private held: V3 | null = null;

  private letGo() {
    if (this.carryArm >= 0) this.arms.list[this.carryArm].job = null;
    this.carryArm = -1;
    this.carry = null;
  }

  private throwIt(inp: Input) {
    const i = this.carry as Item;
    const { body } = this;
    this.letGo();
    const up = clamp(0.42 - (inp.pitch - 0.35) * 0.8, 0.1, 1.1);
    let yaw = inp.yaw;
    // Someone hungry nearly in line gets it thrown right to them.
    if (i.kind === "fish") {
      const eaters = [
        ...(this.area === "penguins" ? this.penguins.list.map((p) => p.pos) : []),
        ...(this.area === "tank" ? [this.sealion.pos] : []),
      ];
      let off = 0.6;
      for (const e of eaters) {
        const want = Math.atan2(-(e.x - body.pos.x), -(e.z - body.pos.z));
        if (Math.abs(turn(inp.yaw, want)) < off && dist(e, body.pos) < 7) {
          off = Math.abs(turn(inp.yaw, want));
          yaw = want;
        }
      }
    }
    set(i.vel, -Math.sin(yaw) * Math.cos(up), Math.sin(up), -Math.cos(yaw) * Math.cos(up));
    scale(i.vel, 6.4);
    add(i.vel, body.vel, 0.5);
    copy(i.pos, body.pos);
    add(i.pos, body.n, 0.22);
    set(i.spin, this.random() * 9, this.random() * 9, this.random() * 9);
    i.resting = false;
    this.events.push({ kind: "throw", id: i.id, item: i.kind, at: i.pos });
  }

  private release(f: FixtureState) {
    if (f.arm >= 0) this.arms.list[f.arm].job = null;
    f.arm = -1;
    this.events.push({ kind: "release", id: f.def.id, at: f.def.at });
  }

  private work(dt: number) {
    let cranks = 0;
    for (const f of this.fixtures.values()) {
      if (f.arm < 0) {
        if (!f.done && f.def.kind === "twist" && f.turn > 0)
          f.turn = Math.max(0, f.turn - dt * 0.05);
        continue;
      }
      if (dist(f.def.at, this.body.pos) > REACH.hold) {
        this.release(f);
        continue;
      }
      if (this.arms.list[f.arm].reach < 1) continue;
      if (f.def.kind === "hold") {
        f.turn = Math.min(1, f.turn + dt * 5);
        if (f.def.secs) cranks++;
        continue;
      }
      f.turn += dt / f.def.secs;
      if (f.turn >= 1) {
        f.turn = 1;
        f.done = true;
        this.release(f);
        this.events.pop();
        this.events.push({ kind: "done", id: f.def.id, at: f.def.at });
        this.effect(f.def.id);
      }
    }
    for (const f of this.fixtures.values())
      if (f.def.kind === "hold" && f.arm < 0) f.turn = Math.max(0, f.turn - dt * 4);
    if (cranks === 2 && this.gate === 0) {
      if (this.is("pin")) this.winch += dt / 4;
      else if (this.winch < 0.12) this.winch += dt / 8;
      if (this.winch >= 1) {
        this.gate = 0.001;
        this.openUp("sea-gate");
        this.shark.leaving = 0.01;
        for (const id of ["winch-a", "winch-b"]) {
          const f = this.fixtures.get(id) as FixtureState;
          this.release(f);
          f.done = true;
        }
        this.events.push({ kind: "done", id: "winch", at: v3(1.6, 9.3, 27.4) });
        this.noise(this.body.pos, 1);
      }
    } else if (this.gate === 0) this.winch = Math.max(0, this.winch - dt * 0.4);
    if (this.gate > 0) this.gate = Math.min(1, this.gate + dt / 5);
  }

  is(id: string) {
    return !!this.fixtures.get(id)?.done;
  }

  private befriend(id: FriendId, at: V3) {
    if (this.friends.has(id)) return;
    this.friends.add(id);
    this.events.push({ kind: "friend", id, at: clone(at) });
  }

  private effect(id: string) {
    const at = (this.fixtures.get(id) as FixtureState).def.at;
    if (OPENS[id]) this.openUp(OPENS[id]);
    if (id === "seahorses") this.befriend("seahorses", at);
    if (id === "puffer") this.befriend("puffer", at);
    if (this.is("strap-a") && this.is("strap-b") && id.startsWith("strap"))
      this.befriend("lobster", at);
    if (this.is("latch-a") && this.is("latch-b") && id.startsWith("latch"))
      this.befriend("turtle", at);
    if (this.is("drain-l") && this.is("drain-r")) this.openUp("drain");
    if (id === "sprinklers") {
      this.sprinkle = 40;
      this.openUp("door-plant");
      for (const p of this.people) p.wake(at);
      this.noise(at, 1);
    }
    if (id === "lock") this.letGo();
    if (id === "hatch-chain" || id === "shutter") this.noise(at, 0.55);
    if (!this.flooding && this.is("valve-a") && this.is("valve-b") && this.is("valve-c")) {
      this.flooding = true;
      this.events.push({ kind: "flood", at });
    }
  }

  // --- Machines and loose things ----------------------------------------------

  private machines(dt: number) {
    const { body } = this;
    for (const f of this.fans) {
      // On errand nights somebody has left the fans switched off.
      const held =
        !!this.errand ||
        ((this.fixtures.get(f.stop)?.arm ?? -1) >= 0 &&
          (this.fixtures.get(f.stop)?.turn ?? 0) > 0.6);
      f.speed = clamp(f.speed + (held ? -dt / 0.45 : dt / 0.9), 0, 1);
      f.turn += f.speed * dt * 17;
      if (f.speed < 0.35 || this.area === "roof") continue;
      const along = f.axis === "x" ? body.pos.x - f.at.x : body.pos.y - f.at.y;
      const across =
        f.axis === "x"
          ? Math.hypot(body.pos.y - f.at.y, body.pos.z - f.at.z)
          : Math.hypot(body.pos.x - f.at.x, body.pos.z - f.at.z);
      if (Math.abs(along) < 0.26 && across < 0.75) {
        // Not hurt: flapped back the way it came.
        const s = along < 0 ? -1 : 1;
        body.mode = "air";
        set(body.vel, f.axis === "x" ? s * 4.2 : 0, f.axis === "y" ? s * 4 : 1.4, 0);
        if (f.axis === "x") body.pos.x = f.at.x + s * 0.28;
        else body.pos.y = f.at.y + s * 0.28;
        this.events.push({ kind: "fan", at: f.at });
      }
    }
    for (const j of this.jets) {
      const k = (this.time + j.phase) % j.every;
      j.now = smooth(0, 0.25, k) * smooth(j.on, j.on - 0.25, k);
      if (this.area !== "plant" || j.now < 0.3) continue;
      set(this.a, body.pos.x - j.at.x, body.pos.y - j.at.y, body.pos.z - j.at.z);
      const along = dot(this.a, j.dir);
      if (along < 0 || along > j.far || body.depth > 0) continue;
      add(this.a, j.dir, -along);
      if (len(this.a) > 0.2 + along * 0.18) continue;
      if (this.bowl) continue;
      body.wet = Math.max(0, body.wet - dt * 0.45);
      body.mode = "air";
      add(body.vel, j.dir, dt * 26);
      if (this.random() < dt * 6) this.events.push({ kind: "steam", at: j.at });
    }
    this.sprinkle = Math.max(0, this.sprinkle - dt);
    if (this.flooding && this.flood < 0.3) {
      this.flood = Math.min(0.3, this.flood + dt * 0.3);
      if (this.flood > -1.2) this.openUp("sluice");
    }
    const pool = body.pools.find((p) => p.id === "flood");
    if (pool) pool.hi.y = this.flood;
  }

  private things(dt: number) {
    const { body } = this;
    if (this.carry && this.held) {
      const spot = set(this.a, body.pos.x, body.pos.y, body.pos.z);
      add(spot, body.heading, 0.3);
      add(spot, body.n, 0.26);
      this.held.x += (spot.x - this.held.x) * Math.min(1, dt * 14);
      this.held.y += (spot.y - this.held.y) * Math.min(1, dt * 14);
      this.held.z += (spot.z - this.held.z) * Math.min(1, dt * 14);
      copy(this.carry.pos, this.held);
    }
    for (const i of this.items) {
      if (i.gone || i.resting || i === this.carry) continue;
      const pool = body.poolAt(i.pos);
      i.vel.y -= (pool ? 1.6 : 9.6) * dt;
      if (pool) scale(i.vel, 1 - 2.2 * dt);
      add(i.pos, i.vel, dt);
      const w = this.world.probe(i.pos, this.probe);
      const r = SIZE[i.kind];
      if (w.d < r) {
        add(i.pos, w.n, r - w.d);
        const into = dot(i.vel, w.n);
        if (into < 0) {
          add(i.vel, w.n, -into * (1 + BOUNCE[i.kind]));
          scale(i.vel, 0.72);
          scale(i.spin, 0.7);
          if (into < -1.4) {
            this.events.push({ kind: "clatter", id: i.id, item: i.kind, at: i.pos });
            this.noise(i.pos, LOUD[i.kind] * clamp(-into / 5, 0.3, 1));
          }
        }
        if (len(i.vel) < 0.35 && w.n.y > 0.5) {
          i.resting = true;
          set(i.vel, 0, 0, 0);
          set(i.spin, 0, 0, 0);
        }
      }
      if (i.pos.y < -20) i.gone = true;
    }
  }
  private probe = { d: 0, n: v3(), solid: null } as Parameters<World["probe"]>[1];

  // --- Everyone else ----------------------------------------------------------

  private animals(dt: number) {
    const { body } = this;
    const fish = this.items.filter((i) => i.kind === "fish" && !i.gone && i !== this.carry);
    if (this.area === "penguins") {
      const loose = fish.filter(
        (f) =>
          f.pos.x > 26.3 &&
          f.pos.x < 38 &&
          f.pos.z < 8.2 &&
          !(f.pos.x < 27.9 && f.pos.z > 6.4 && f.resting),
      );
      const eat = (id: string, p: { wary: boolean; fed: number; pos: V3 }) => {
        const f = fish.find((q) => q.id === id);
        if (f) f.gone = true;
        this.events.push({ kind: "eat", id, item: "fish", at: clone(p.pos) });
        if (p.wary && p.fed >= 1) this.befriend("gerald", p.pos);
      };
      const honker = this.penguins.step(body, true, loose, eat, dt);
      if (honker) {
        this.events.push({ kind: "honk", at: clone(honker.pos) });
        this.noise(honker.pos, 1);
        if (!this.errand && !this.people.some((p) => p.area === "penguins") && this.summon <= 0)
          this.summon = 3.5;
      }
      if (this.summon > 0) {
        this.summon -= dt;
        if (this.summon <= 0) {
          const g = this.person("guard", "penguins", 0.85);
          g.hear({ at: clone(body.pos), loud: 1.2, area: "penguins" });
          this.people = [...this.people.filter((p) => p.kind === "cleaner"), g];
        }
      }
    }
    if (this.area === "vents" && this.crab.step(body, dt)) {
      this.events.push({ kind: "pinch", at: clone(this.crab.pos) });
      const dx = body.pos.x - this.crab.pos.x;
      const dz = body.pos.z - this.crab.pos.z;
      const l = Math.hypot(dx, dz) + 0.01;
      body.mode = "air";
      set(body.vel, (dx / l) * 3.6, 2.4, (dz / l) * 3.6);
    }
    if (this.area === "tank") {
      const out = this.sealion.step(
        body,
        fish.filter((f) => f.pos.x < 5 && !(f.resting && f.pos.z < 15 && f.pos.y > 5)),
        (id) => {
          const f = fish.find((q) => q.id === id);
          if (f) f.gone = true;
          this.events.push({ kind: "eat", id, item: "fish", at: clone(this.sealion.pos) });
        },
        dt,
      );
      if (out && !this.is("pin")) {
        const f = this.fixtures.get("pin") as FixtureState;
        if (f.arm >= 0) this.release(f);
        f.done = true;
        f.turn = 1;
        this.events.push(
          { kind: "sealion", at: clone(this.sealion.pos) },
          { kind: "done", id: "pin", at: f.def.at },
        );
      }
    }
    if (this.area === "roof")
      for (const g of this.gulls) {
        g.awake = Math.max(0, g.awake - dt);
        if (g.awake <= 0 && dist(g.pos, body.pos) < 1.5 && body.pace > 0.8 && body.match < 0.6) {
          g.awake = 12;
          this.events.push({ kind: "gull", at: g.pos });
          this.noise(g.pos, 0.8);
        }
      }
  }

  private watchers(dt: number) {
    for (const p of this.people) {
      const was = p.mood;
      const here = p.area === this.area;
      if (!here && this.area !== "vents" && p.mood !== "asleep" && p.mood !== "chase") {
        p.step(this.body, 0, false, dt);
        continue;
      }
      const lit = this.torchOn(p);
      const got = p.step(this.body, Math.max(this.light, lit), here, dt);
      if (p.mood === "chase" && was !== "chase") this.spotted++;
      for (const e of p.events)
        this.events.push({ kind: "say", who: p.kind, what: e, at: clone(p.pos) });
      if (got) this.carried(p.kind);
    }
  }

  /** Someone else's torch can light it up for the cleaner. */
  private torchOn(p: Person) {
    return p.kind === "cleaner" && this.people.some((q) => q.kind === "guard" && q.sight > 0.3)
      ? 1
      : 0;
  }

  private carried(by: "guard" | "cleaner" | "dry") {
    this.caught++;
    if (this.carry) {
      this.carry.resting = false;
      this.letGo();
    }
    for (const f of this.fixtures.values()) if (f.arm >= 0) this.release(f);
    let note =
      by === "dry"
        ? "Somebody found you dry as a biscuit and put you in the nearest water."
        : "“Back you go, love.”";
    if (!this.errand && by !== "dry") {
      const k = CHANGES.findIndex((c, i) => c.area === this.area && !this.changes.has(i));
      if (k >= 0) {
        this.changes.add(k);
        this.extra(k);
        note = CHANGES[k].note;
      }
    }
    // The nearest place with water: the one in this room, if it has one.
    const near = this.body.pools.find((p) => p.home && p.area === this.area && p.id !== "sea");
    if (near && this.area !== "hall") this.home = near.id;
    this.events.push({ kind: "caught", by, note });
    this.bucket = 1.7;
    this.body.wet = 1;
    this.arms.reset();
    for (const p of this.people) {
      p.doubt = 0;
      if (p.mood !== "asleep") p.mood = "back";
    }
  }

  private extra(k: number) {
    const c = CHANGES[k];
    if (c.open) this.openUp(c.open);
    if (c.done) {
      const f = this.fixtures.get(c.done) as FixtureState;
      f.done = true;
      f.turn = 1;
    }
    if (c.extra === "fish-extra")
      for (let i = 0; i < 3; i++) this.drop(`more-fish-${i}`, "fish", v3(27.5 + i * 0.15, 0.06, 7));
    if (c.extra === "deck-fish") this.drop("deck-fish", "fish", v3(1.4, 4.56, 24.6));
    if (c.extra === "umbrella") this.people = this.people.filter((p) => p.kind === "guard");
  }

  private collect() {
    const { body } = this;
    const at = body.pos;
    if (this.errand) {
      this.errand.finds.forEach((f, i) => {
        if (!this.found.has(i) && dist(f.at, at) < 0.62) {
          this.found.add(i);
          this.events.push({ kind: "find", n: this.found.size, at: f.at });
        }
      });
      return;
    }
    this.plan.coins.forEach((c, i) => {
      if (c.area === this.area && !this.coins.has(i) && dist(c.at, at) < 0.55) {
        this.coins.add(i);
        this.events.push({ kind: "coin", n: this.coins.size, at: c.at });
      }
    });
  }
}

const LABEL: Record<ItemKind, string> = {
  keys: "Take the keys",
  fish: "Take a fish",
  shoe: "Take the shoe",
  bowl: "Wear the bowl",
  spoon: "Take the spoon",
  duck: "Take the duck",
  jar: "Take the jar",
  coin: "",
};
const SIZE: Record<ItemKind, number> = {
  keys: 0.03,
  fish: 0.05,
  shoe: 0.07,
  bowl: 0.16,
  spoon: 0.02,
  duck: 0.08,
  jar: 0.09,
  coin: 0.02,
};
const BOUNCE: Record<ItemKind, number> = {
  keys: 0.2,
  fish: 0.05,
  shoe: 0.2,
  bowl: 0.3,
  spoon: 0.35,
  duck: 0.55,
  jar: 0.3,
  coin: 0.3,
};
const LOUD: Record<ItemKind, number> = {
  keys: 0.8,
  fish: 0.3,
  shoe: 0.8,
  bowl: 0.9,
  spoon: 0.95,
  duck: 0.75,
  jar: 0.95,
  coin: 0.4,
};

export { idle, STEP };
