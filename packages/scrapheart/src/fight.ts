/**
 * One fight, sixty steps a second. The player and every foe obey the same
 * rules: bodies are made of parts, blows land on parts, parts come off, and
 * whatever is on the ground belongs to whoever pulls it in first.
 */

import {
  type Dims,
  dims,
  makePart,
  type Part,
  type Plan,
  placeFor,
  type SlotId,
  startClamp,
} from "./body";
import { type Devices, makeDevices, stepDevices } from "./devices";
import { type Brain, FOES, type FoeId, think } from "./foes";
import { type Landing, type Loose, lay, stepLoose, tumble } from "./loose";
import {
  clamp,
  copy,
  ease,
  flat,
  pick,
  quat,
  type Rng,
  rng,
  set,
  turnTo,
  type V3,
  v3,
  wrap,
} from "./math";
import { type Mods, NO_MODS } from "./mods";
import { has, PIECES, type PieceId } from "./pieces";
import { PLACES, type Place, type PlaceId } from "./places";
import { type Phase, type PoseId, type PoseInput, Posture } from "./pose";

export const DT = 1 / 60;

export interface Input {
  /** The way to go, in the world, up to length 1. */
  x: number;
  z: number;
  swing: boolean;
  magnet: boolean;
  dash: boolean;
}
export const still = (): Input => ({ x: 0, z: 0, swing: false, magnet: false, dash: false });

export interface Move {
  id: string;
  pose: PoseId;
  wind: number;
  hit: number;
  rest: number;
  /** From the middle of the body to the end of the blow. */
  range: number;
  /** Half angle it covers, in radians. 0 = touch only (charges). */
  arc: number;
  dmg: number;
  knock: number;
  /** Speed forward while striking. */
  lunge?: number;
  /** How fast it can still turn towards its target while winding up (radians a second). */
  track?: number;
  ring?: { max: number; v: number; dmg: number; from?: number };
  shots?: { kind: ShotKind; n: number; spread: number; v: number; dmg: number; lob?: boolean };
  /** Doesn't flinch while doing it. */
  armour?: boolean;
  /** Strikes low, at the legs. */
  low?: boolean;
  /** Tears off a part and keeps it. */
  steal?: boolean;
  sharp?: boolean;
  hot?: boolean;
  notes?: number[];
  /** A throw lets go of the piece in this hand. */
  throws?: boolean;
}

export interface Act {
  move: Move;
  pose: PoseId;
  phase: Phase;
  t: number;
  /** 0 to 1 through the phase. */
  k: number;
  arm: 0 | 1 | 2;
  struck: number[];
}

export interface Fighter extends PoseInput {
  idx: number;
  /** 0 is the player's side. */
  team: number;
  kind: "player" | FoeId;
  parts: Part[];
  d: Dims;
  act: Act | null;
  heart: number;
  heartMax: number;
  /** The knock still carrying it. */
  push: V3;
  look: V3;
  aim: number;
  stun: number;
  /** Seconds left on its back, then getting up. */
  floor: number;
  safe: number;
  poise: number;
  dash: number;
  dashX: number;
  dashZ: number;
  dashWait: number;
  pulling: boolean;
  /** Seconds the magnet has been held. */
  hold: number;
  pulseWait: number;
  /** Rush of strength after coming back from nothing. */
  surge: number;
  bareFor: number;
  /** Just shook off a stun: hard to stagger again for a moment. */
  steady: number;
  pry: { uid: number; by: number; t: number };
  combo: number;
  comboT: number;
  buffer: number;
  clampWait: number;
  pose: Posture;
  brain: Brain | null;
  /** Lost parts, for the score. */
  lost: number;
  /** A stolen piece on the end of the crane's magnet. */
  held: number;
  swingWas: boolean;
  magnetWas: boolean;
  dashWas: boolean;
  charge: number;
}

export type ShotKind = "toast" | "key" | "brick" | "coal";
export interface Shot {
  id: number;
  kind: ShotKind;
  p: V3;
  v: V3;
  dmg: number;
  team: number;
  life: number;
  lob: boolean;
}
export interface Ring {
  x: number;
  z: number;
  r: number;
  max: number;
  v: number;
  dmg: number;
  team: number;
  hit: number[];
}

export type EventType =
  | "step"
  | "swing"
  | "hit"
  | "block"
  | "heart"
  | "tear"
  | "shatter"
  | "clamp"
  | "catch"
  | "pulse"
  | "parry"
  | "dash"
  | "throw"
  | "land"
  | "ring"
  | "shot"
  | "pop"
  | "stun"
  | "down"
  | "bare"
  | "surge"
  | "note"
  | "warn"
  | "press"
  | "pour"
  | "tide"
  | "signal"
  | "crane"
  | "splash"
  | "steal"
  | "bump"
  | "roar"
  | "friend"
  | "keepsake"
  | "phase"
  | "won"
  | "lost";
export interface FightEvent {
  type: EventType;
  p: V3;
  /** Strength, 0 to about 2. */
  k: number;
  /** The fighter it happened to, or who did it. */
  who: number;
  piece?: PieceId;
  other?: PieceId | null;
  n?: number;
}

export interface FightSpec {
  place: PlaceId;
  foe: FoeId;
  seed: number;
  /** What the player walks in wearing. */
  body?: PieceId[];
  /** Extra heart after losing here, 0 to 1. */
  mercy?: number;
  mods?: Mods;
  /** A lost thing that hasn't been found here yet. */
  lost?: { x: number; z: number };
}

/** One thing a blow can land on. */
interface Body {
  x: number;
  z: number;
  r: number;
  part: Part | null;
}

export const HEART = 100;
/** How hard a piece hits: a little for having one, more for its weight. */
/** How much quicker parts come off you than off them: building again is half the fun. */
const STRIP = 2.6;
/** What the heart has left each time its body bursts. */
const LAST = [30, 22, 15, 10];
const FORCE = { base: 4.5, mass: 1.25 };
let shotId = 1;

export class Fight {
  place: Place;
  fighters: Fighter[] = [];
  loose: Loose[] = [];
  shots: Shot[] = [];
  rings: Ring[] = [];
  events: FightEvent[] = [];
  devices: Devices;
  r: Rng;
  time = 0;
  /** Steps left frozen on a hard hit. */
  stop = 0;
  /** Seconds of slowed time left. */
  slow = 0;
  over: "won" | "lost" | null = null;
  /** Seconds since it ended. */
  after = 0;
  mods: Mods;
  spec: FightSpec;
  /** The lost thing in this place: how far it has been coaxed out, 0 to 1. */
  keepsake: { x: number; z: number; t: number; found: boolean } | null = null;
  private bursts = 0;
  private landings: Landing[] = [];
  private feedWait = 2;
  /** The player's record of the fight. */
  stats = { torn: 0, comebacks: 0, parries: 0, hits: 0, worst: HEART };

  constructor(spec: FightSpec) {
    this.spec = spec;
    this.mods = spec.mods ?? NO_MODS;
    this.place = PLACES[spec.place];
    this.r = rng(spec.seed);
    this.devices = makeDevices(this.place);
    const def = FOES[spec.foe];
    const you = this.add("player", 0, "biped", spec.body ?? [], HEART * (1 + (spec.mercy ?? 0)));
    const mz = this.place.hz * (this.place.open ? 0.55 : 0.5);
    set(you.p, 0, 0, mz * (this.place.id === "belts" ? 0.2 : 1));
    if (this.place.id === "belts") you.p.x = -5;
    you.yaw = Math.PI;
    const foe = this.add(spec.foe, 1, def.plan, [], def.heart * this.mods.foe);
    foe.brain = def.brain();
    for (const [slot, id] of def.body) {
      const part = makePart(id, slot);
      part.max *= def.tough;
      part.hp = part.max;
      foe.parts.push(part);
    }
    set(foe.p, this.place.id === "belts" ? 5 : 0, 0, this.place.id === "belts" ? 0 : -mz * 0.8);
    if (spec.lost) this.keepsake = { ...spec.lost, t: 0, found: false };
    this.scatter(this.place.start);
    for (const f of this.fighters) {
      f.d = dims(f.parts, f.plan);
      f.yaw = Math.atan2(this.other(f).p.x - f.p.x, this.other(f).p.z - f.p.z);
      f.pose.reset(f);
    }
  }

  get you() {
    return this.fighters[0];
  }
  get foe() {
    return this.fighters[1];
  }
  other(f: Fighter) {
    return this.fighters[1 - f.idx];
  }

  private add(
    kind: Fighter["kind"],
    team: number,
    plan: Plan,
    ids: PieceId[],
    heart: number,
  ): Fighter {
    const parts: Part[] = [];
    for (const id of ids) {
      const at = placeFor(parts, plan, id);
      if (at && !at.out) parts.push(makePart(id, at.slot));
    }
    const f: Fighter = {
      idx: this.fighters.length,
      team,
      kind,
      plan,
      parts,
      d: dims(parts, plan),
      p: v3(),
      v: v3(),
      yaw: 0,
      aim: 0,
      look: v3(0, 1, 0),
      act: null,
      down: 0,
      stunned: false,
      grounded: true,
      heart,
      heartMax: heart,
      push: v3(),
      stun: 0,
      floor: 0,
      safe: 0,
      poise: 30,
      dash: 0,
      dashX: 0,
      dashZ: 0,
      dashWait: 0,
      pulling: false,
      hold: 0,
      pulseWait: 0,
      surge: 0,
      bareFor: 0,
      steady: 0,
      pry: { uid: 0, by: -1, t: 0 },
      combo: 0,
      comboT: 0,
      buffer: 0,
      clampWait: 0,
      pose: new Posture(),
      brain: null,
      lost: 0,
      held: -1,
      swingWas: false,
      magnetWas: false,
      dashWas: false,
      charge: 0,
    };
    this.fighters.push(f);
    return f;
  }

  say(type: EventType, p: V3, k = 1, who = 0, more?: Partial<FightEvent>) {
    this.events.push({ type, p: { x: p.x, y: p.y, z: p.z }, k, who, ...more });
  }

  // ---- Junk ----------------------------------------------------------------

  drop(id: PieceId, x: number, y: number, z: number, vx = 0, vy = 0, vz = 0): Loose {
    const l: Loose = {
      uid: makePart(id, "chest").uid,
      id,
      hp: PIECES[id].hp,
      wear: 0,
      heat: 0,
      p: v3(x, y, z),
      q: quat(),
      v: v3(vx, vy, vz),
      w: v3(),
      still: 0,
      pulled: -1,
      thrown: null,
      shy: 0,
      age: 0,
    };
    lay(l, this.r);
    l.p.y += y;
    this.loose.push(l);
    return l;
  }

  deck(): PieceId {
    return pick(this.r, this.mods.deck ?? this.place.deck);
  }

  private scatter(n: number) {
    const { place, r } = this;
    for (let i = 0; i < n; i++) {
      for (let tries = 0; tries < 12; tries++) {
        const a = r() * Math.PI * 2;
        const d = Math.sqrt(r()) * 0.86;
        const x = place.round ? Math.cos(a) * d * place.hx : (r() * 2 - 1) * 0.86 * place.hx;
        const z = place.round ? Math.sin(a) * d * place.hz : (r() * 2 - 1) * 0.86 * place.hz;
        if (place.blocks.some((b) => Math.hypot(x - b.x, z - b.z) < b.r + 0.8)) continue;
        if (this.loose.some((l) => Math.hypot(x - l.p.x, z - l.p.z) < 1.1)) continue;
        // Keep the two of them clear of clutter, but leave good things within reach.
        if (this.fighters.some((f) => Math.hypot(x - f.p.x, z - f.p.z) < 1.5)) continue;
        const l = this.drop(this.deck(), x, 0, z);
        l.still = 1;
        break;
      }
    }
    // The first things you can reach always make a body.
    const you = this.you;
    if (you.parts.length === 0) {
      const first: PieceId[] = ["pipe", "shock", "pan", "drum"];
      first.forEach((id, i) => {
        const l = this.drop(id, you.p.x - 1.8 + i * 1.2, 0, you.p.z - 2.2 - (i % 2) * 0.7);
        l.still = 1;
      });
    }
  }

  private feed(dt: number) {
    this.feedWait -= dt;
    if (this.feedWait > 0) return;
    const { place, r } = this;
    // A bare heart is never far from something.
    const you = this.you;
    const near = this.loose.filter(
      (l) => flat(l.p, you.p) < 6 && placeFor(you.parts, "biped", l.id),
    ).length;
    const few = this.loose.length < place.keep || (you.parts.length < 4 && near < 3);
    if (!few || this.loose.length > place.keep + 14) {
      this.feedWait = 0.6;
      return;
    }
    this.feedWait = you.parts.length < 4 ? 0.7 : 1.6;
    const id = this.deck();
    if (place.belts) {
      const b = pick(r, place.belts);
      this.drop(id, b.x - Math.sign(b.vx) * (b.hx - 0.5), 3, b.z + (r() - 0.5));
      return;
    }
    if (place.tide && this.devices.tide > 0) {
      this.drop(id, (r() - 0.5) * 16, 0.5, place.hz * 0.8, 0, 3, -7);
      return;
    }
    // Thrown in from the edge towards the middle.
    const a = place.open ? (r() < 0.5 ? 0 : Math.PI) : r() * Math.PI * 2;
    const nearYou = near < 3 && you.parts.length < 4;
    const tx = nearYou ? you.p.x + (r() - 0.5) * 6 : (r() - 0.5) * place.hx;
    const tz = nearYou ? you.p.z + (r() - 0.5) * 6 : (r() - 0.5) * place.hz;
    const x = Math.cos(a) * place.hx * 0.9;
    const z = place.open ? tz : Math.sin(a) * place.hz * 0.9;
    const l = this.drop(id, x, 4, z, (tx - x) * 0.9, 4, (tz - z) * 0.9);
    tumble(l, r, 8);
  }

  /** Knock or pull a part off a body. */
  tear(
    f: Fighter,
    part: Part,
    dx: number,
    dz: number,
    power: number,
    breakable = true,
  ): Loose | null {
    const at = f.parts.indexOf(part);
    if (at < 0) return null;
    f.parts.splice(at, 1);
    f.d = dims(f.parts, f.plan);
    f.lost++;
    this.say("tear", part.p, power, f.idx, { piece: part.id });
    for (const p of f.parts) f.pose.rattle(p, 6);
    // A lamp can't stand on its own.
    if (f.plan === "chain" && f.parts.length === 1 && f.parts[0].slot === "head") {
      this.tear(f, f.parts[0], dx, dz, power, breakable);
    }
    if (f.parts.length === 0) {
      f.act = null;
      f.bareFor = 0;
      f.safe = Math.max(f.safe, 0.7);
      f.push.y = 5;
      this.say("bare", f.p, 1, f.idx);
      if (f.idx === 0) this.slow = Math.max(this.slow, 0.35);
    }
    if (breakable && part.wear >= (f.team === 0 ? 3 : 2)) {
      this.say("shatter", part.p, 1, f.idx, { piece: part.id });
      return null;
    }
    const l: Loose = {
      uid: part.uid,
      id: part.id,
      hp: part.max * [0.62, 0.45, 0.32, 0.25][Math.min(3, part.wear)],
      wear: part.wear + 1,
      heat: part.heat,
      p: { ...part.p },
      q: { ...part.q },
      v: v3(
        dx * (3 + power * 4) + (this.r() - 0.5) * 2,
        4 + power * 2.4 + this.r() * 2,
        dz * (3 + power * 4) + (this.r() - 0.5) * 2,
      ),
      w: v3(),
      still: 0,
      pulled: -1,
      thrown: null,
      shy: 0.25,
      age: 0,
    };
    tumble(l, this.r, 14);
    this.loose.push(l);
    return l;
  }

  attach(f: Fighter, l: Loose): boolean {
    const at = placeFor(f.parts, f.plan, l.id);
    if (!at) return false;
    if (at.out) {
      const old = at.out;
      this.tear(f, old, -Math.sin(f.yaw), -Math.cos(f.yaw), 0.1, false);
      f.lost--;
    }
    const part = makePart(l.id, at.slot, l.uid, l.hp);
    part.wear = l.wear;
    part.heat = l.heat;
    startClamp(part, l.p, l.q);
    const wasBare = f.parts.length === 0;
    f.parts.push(part);
    f.d = dims(f.parts, f.plan);
    this.loose.splice(this.loose.indexOf(l), 1);
    this.say(l.thrown ? "catch" : "clamp", l.p, clamp(PIECES[l.id].mass / 14, 0.3, 2), f.idx, {
      piece: l.id,
    });
    if (wasBare && f.bareFor > 0.5 && f.idx === 0) this.comeback(f);
    return true;
  }

  /** A piece flies in from someone who remembers you, straight to its place. */
  friend(f: Fighter, slot: SlotId, id: PieceId, i: number) {
    const old = f.parts.find((p) => p.slot === slot);
    if (old) f.parts.splice(f.parts.indexOf(old), 1);
    const part = makePart(id, slot);
    const a = i * 2.4;
    startClamp(part, v3(f.p.x + Math.sin(a) * 5, 5, f.p.z + Math.cos(a) * 5), quat());
    f.parts.push(part);
    f.d = dims(f.parts, f.plan);
    f.bareFor = 0;
    this.say("friend", part.p, 1, f.idx, { piece: id, n: i });
  }

  /** From nothing to something: the yard answers. */
  private comeback(f: Fighter) {
    f.surge = 2.6;
    f.heart = Math.max(f.heart, Math.min(f.heartMax, f.heart + 16));
    f.safe = Math.max(f.safe, 0.9);
    this.slow = Math.max(this.slow, 0.4);
    this.stats.comebacks++;
    this.say("surge", f.p, 1, f.idx);
    this.pulse(f, 1.6, true);
  }

  // ---- Blows ---------------------------------------------------------------

  /** Everything on a fighter that a blow can land on. */
  bodies(f: Fighter): Body[] {
    if (f.parts.length && (f.plan === "chain" || f.plan === "swarm")) {
      return f.parts
        .filter((p) => p.slot !== "head")
        .map((part) => ({ x: part.p.x, z: part.p.z, r: f.plan === "chain" ? 0.5 : 0.34, part }));
    }
    return [{ x: f.p.x, z: f.p.z, r: f.d.radius, part: null }];
  }

  /** A blow lands. Returns whether it counted. */
  strike(
    f: Fighter,
    dmg: number,
    from: { x: number; z: number },
    by: Fighter | null,
    opt: {
      knock?: number;
      low?: boolean;
      sharp?: boolean;
      hot?: boolean;
      part?: Part | null;
      high?: number;
      piece?: PieceId | null;
      crush?: boolean;
    } = {},
  ): boolean {
    if (f.safe > 0 || f.heart <= 0 || this.over) return false;
    if (by && by.team === 0) dmg *= this.mods.you;
    else if (f.team === 0) dmg *= this.mods.hurt * FOES[this.spec.foe].might;
    let dx = f.p.x - from.x;
    let dz = f.p.z - from.z;
    const l = Math.hypot(dx, dz) || 1;
    dx /= l;
    dz /= l;
    const angle = Math.abs(wrap(Math.atan2(-dx, -dz) - f.yaw));
    const front = angle < 1.25;
    let knock = opt.knock ?? 1;
    const bare = f.parts.length === 0;
    let part = opt.part ?? null;
    let blocked = false;
    if (!part && !bare) {
      // A shield in hand takes it, if it's facing the right way and not mid-swing.
      const shield = f.parts.find(
        (p) => (p.slot === "armR" || p.slot === "armL") && has(p.id, "shield"),
      );
      if (shield && front && !opt.crush && !f.act && f.stun <= 0 && f.floor <= 0 && !f.pulling) {
        part = shield;
        blocked = true;
        dmg *= 0.5;
        knock *= 0.5;
      } else part = this.aimPart(f, front, opt.low ?? false, opt.high ?? 99);
    }
    if (part?.heat && part.heat > 0) dmg *= 1.4;
    const point = part ? part.p : f.pose.heart;
    const k = clamp(dmg / 22, 0.2, 2);
    this.say(blocked ? "block" : "hit", point, k, f.idx, {
      piece: part?.id,
      other: opt.piece ?? null,
    });
    if (by?.idx === 0) this.stats.hits++;
    // Springs throw it back.
    if (part && has(part.id, "spring") && by && !by.act?.move.throws) {
      by.push.x -= dx * -6;
      by.push.z -= dz * -6;
      dmg *= 0.75;
    }

    // The heart feels a little of everything, and all of it with nothing in the way.
    const chest = f.parts.some((p) => p.slot === "chest");
    const open = f.plan === "quad" && !front && !part?.slot.startsWith("sh");
    let leak = bare
      ? f.team === 0
        ? 1
        : 2
      : f.plan === "swarm" || f.plan === "chain"
        ? 0.16
        : open
          ? 0.5
          : chest || blocked
            ? 0.13
            : 0.45;
    if (f.plan === "swarm" && part && part.uid === f.brain?.lit) leak = 1;
    if (blocked) leak *= 0.5;
    const cap = f.team === 0 ? 24 : 40;
    this.wound(f, Math.min(cap, dmg * leak));
    if (part) {
      part.hp -= dmg * (opt.sharp ? 1.25 : 1) * (f.team === 0 ? STRIP : 1);
      if (opt.hot) part.heat = Math.max(part.heat, 3);
      f.pose.rattle(part, 12 + dmg * 0.4);
      if (part.hp <= 0) {
        const loose = this.tear(f, part, dx, dz, clamp(knock, 0.4, 2));
        if (by?.idx === 0) this.stats.torn++;
        if (loose && opt.crush) loose.wear++;
      } else if (knock >= 1.5 && f.team === 0 && !blocked) {
        // A really big blow takes the most battered piece with it.
        const worn = f.parts.find((p) => p !== part && p.hp < p.max * 0.45);
        if (worn) this.tear(f, worn, dx, dz, knock);
      }
    }
    // Weight decides who gives way.
    const give = (knock * 38) / (16 + f.d.mass);
    f.push.x += dx * give * 5.2;
    f.push.z += dz * give * 5.2;
    f.pose.shove(f, dx, dz, dmg * 0.9);
    if (!f.act?.move.armour) {
      f.poise -= dmg * (blocked ? 0.4 : 1) * (bare || f.steady > 0 ? 0 : 1);
      if (f.poise <= 0 && f.floor <= 0 && f.parts.length) {
        f.poise = this.poise(f);
        f.act = null;
        f.charge = 0;
        f.steady = f.idx === 0 ? 1.2 : 3.2;
        if ((dmg > 20 + f.d.mass * 0.3 || opt.crush) && f.plan === "biped" && !bare) {
          f.floor = f.idx === 0 ? 0.95 : 1.5;
          this.say("down", f.p, 1, f.idx);
        } else {
          f.stun = f.idx === 0 ? 0.32 : 0.75;
          this.say("stun", f.p, 1, f.idx);
        }
      }
    }
    if (f.idx === 0) f.safe = Math.max(f.safe, bare ? 0.75 : 0.22);
    this.stop = Math.max(this.stop, clamp(0.02 + dmg * 0.0024, 0.03, 0.13));
    return true;
  }

  poise(f: Fighter) {
    return f.idx === 0 ? 26 + f.d.mass * 0.35 : (FOES[f.kind as FoeId]?.poise ?? 40);
  }

  /** Hurt the heart itself. */
  wound(f: Fighter, n: number) {
    if (n <= 0 || this.over) return;
    f.heart -= n;
    if (n > 5) this.say("heart", f.pose.heart, clamp(n / 20, 0.2, 1.5), f.idx);
    if (f.idx === 0) this.stats.worst = Math.min(this.stats.worst, f.heart);
    if (f.heart > 0) return;
    if (f.idx === 0 && f.parts.length) {
      this.burst(f);
      return;
    }
    f.heart = 0;
    f.brain?.end?.(f, this);
    if (f.heart > 0) return;
    this.over = f.idx === 0 ? "lost" : "won";
    this.say(this.over, f.p, 1, f.idx);
    this.slow = 0.9;
    f.act = null;
    // The body comes apart; the heart is left where it stood.
    for (const p of [...f.parts]) {
      const a = this.r() * Math.PI * 2;
      this.tear(f, p, Math.sin(a), Math.cos(a), 0.7 + this.r() * 0.5, false);
    }
    if (f.idx === 1) this.fighters[0].safe = 99;
  }

  /** The last blow takes the body, not the heart: you're left bare, with one chance to build again. */
  private burst(f: Fighter) {
    f.heart = LAST[Math.min(LAST.length - 1, this.bursts++)];
    f.act = null;
    f.stun = 0;
    f.floor = 0;
    f.safe = 1.3;
    this.slow = 0.6;
    for (const p of [...f.parts]) {
      const a = this.r() * Math.PI * 2;
      this.tear(f, p, Math.sin(a), Math.cos(a), 0.9 + this.r() * 0.6);
    }
    f.safe = 1.3;
  }

  private aimPart(f: Fighter, front: boolean, low: boolean, high: number): Part | null {
    let sum = 0;
    const w: number[] = [];
    for (const p of f.parts) {
      const s = p.slot;
      let k = front
        ? s === "chest"
          ? 2.6
          : s.startsWith("arm")
            ? 2
            : s === "back"
              ? 0.2
              : s.startsWith("leg")
                ? 1
                : 1.4
        : s === "back"
          ? 5
          : s === "chest"
            ? 1.4
            : 1;
      if (low)
        k *=
          s.startsWith("leg") || s.startsWith("hind")
            ? 6
            : s.startsWith("th") || s === "hip"
              ? 3
              : 0.3;
      // Can't hit what you can't reach.
      if (p.p.y - PIECES[p.id].size[1] * 0.5 > high) k = 0;
      // Worn parts catch blows: what's rattling comes off.
      if (p.hp < p.max * 0.5) k *= 1.5;
      w.push(k);
      sum += k;
    }
    if (sum <= 0) return f.parts[0] ?? null;
    let at = this.r() * sum;
    for (let i = 0; i < w.length; i++) {
      at -= w[i];
      if (at <= 0) return f.parts[i];
    }
    return f.parts[f.parts.length - 1];
  }

  /** How high a fighter can reach. */
  high(f: Fighter) {
    return f.parts.length
      ? f.d.hipH +
          f.d.ch * 0.8 +
          Math.max(f.d.upper[0] + f.d.fore[0], f.d.upper[1] + f.d.fore[1]) * 0.75
      : 0.9;
  }

  start(f: Fighter, move: Move, arm: 0 | 1 | 2 = 0) {
    f.act = { move, pose: move.pose, phase: "wind", t: 0, k: 0, arm, struck: [] };
    f.poise = Math.max(f.poise, this.poise(f) * 0.5);
  }

  private runAct(f: Fighter, dt: number) {
    const a = f.act;
    if (!a) return;
    const m = a.move;
    a.t += dt;
    const len = a.phase === "wind" ? m.wind : a.phase === "hit" ? m.hit : m.rest;
    a.k = Math.min(1, a.t / Math.max(0.01, len));
    if (a.phase === "wind" && m.track) {
      const o = this.other(f);
      f.yaw = turnTo(f.yaw, Math.atan2(o.p.x - f.p.x, o.p.z - f.p.z), m.track * dt);
    }
    if (a.phase === "hit") this.sweep(f, a);
    if (a.t < len) return;
    if (f.act !== a) return;
    a.t = 0;
    a.k = 0;
    if (a.phase === "wind") {
      a.phase = "hit";
      this.say("swing", f.pose.tips[a.arm === 1 ? 1 : 0], clamp(m.dmg / 18, 0.3, 2), f.idx, {
        piece: f.parts.find((p) => p.slot === (a.arm === 1 ? "armL" : "armR"))?.id,
      });
      if (m.notes) for (const n of m.notes) this.say("note", f.p, 1, f.idx, { n });
      const s = Math.sin(f.yaw);
      const c = Math.cos(f.yaw);
      if (m.shots) this.fire(f, m.shots);
      if (m.throws) this.letGo(f, a);
      if (m.ring) {
        const o = m.ring.from ?? 0;
        this.rings.push({
          x: f.p.x + s * o,
          z: f.p.z + c * o,
          r: 0.4,
          max: m.ring.max,
          v: m.ring.v,
          dmg: m.ring.dmg,
          team: f.team,
          hit: [],
        });
        this.say(
          "ring",
          { x: f.p.x + s * o, y: 0, z: f.p.z + c * o },
          clamp(m.ring.max / 5, 0.5, 2),
          f.idx,
        );
      }
    } else if (a.phase === "hit") a.phase = "rest";
    else f.act = null;
  }

  /** The blow itself: whatever is in reach and in front gets it, once. */
  private sweep(f: Fighter, a: Act) {
    const m = a.move;
    if (m.dmg <= 0 && !m.steal) return;
    const o = this.other(f);
    if (o.heart <= 0) return;
    const bodies = this.bodies(o);
    let near: Body | null = null;
    let best = 1e9;
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i];
      const id = b.part ? b.part.uid : -1 - o.idx;
      if (a.struck.includes(id)) continue;
      const dx = b.x - f.p.x;
      const dz = b.z - f.p.z;
      const d = Math.hypot(dx, dz) - b.r;
      const range = m.arc === 0 ? f.d.radius + 0.25 : m.range;
      if (d > range) continue;
      if (m.arc > 0 && d > 0.2 && Math.abs(wrap(Math.atan2(dx, dz) - f.yaw)) > m.arc) continue;
      if (m.arc === 0 && Math.abs(wrap(Math.atan2(dx, dz) - f.yaw)) > 1.5) continue;
      if (d < best) {
        best = d;
        near = b;
      }
    }
    // A wide enough blow takes two of a crowd.
    if (!near || (o.plan === "swarm" ? a.struck.length > 1 : a.struck.length > 0)) return;
    if (m.steal) {
      a.struck.push(-1 - o.idx);
      this.steal(f, o);
      return;
    }
    const armPart = f.parts.find((p) => p.slot === (a.arm === 1 ? "armL" : "armR"));
    a.struck.push(near.part ? near.part.uid : -1 - o.idx);
    const hit = this.strike(o, m.dmg, f.p, f, {
      knock: m.knock,
      low: m.low,
      sharp: m.sharp,
      hot: m.hot || (armPart?.heat ?? 0) > 0,
      part: near.part,
      high: this.high(f),
      piece: armPart?.id ?? null,
    });
    if (!hit && o.safe > 0 && o.dash > 0) a.struck.pop();
    if (hit && armPart) f.pose.rattle(armPart, 5);
  }

  /** The crane's trick: takes an arm, and keeps it to throw at you. */
  private steal(f: Fighter, o: Fighter) {
    if (o.safe > 0 || o.parts.length === 0) return;
    const part =
      o.parts.find((p) => p.slot === "armR") ??
      o.parts.find((p) => p.slot === "armL") ??
      o.parts[Math.floor(this.r() * o.parts.length)];
    const l = this.tear(o, part, 0, 0, 0.2, false);
    if (!l) return;
    l.wear--;
    l.hp = Math.max(4, part.hp);
    l.pulled = f.idx;
    l.shy = 0;
    f.held = l.uid;
    this.say("steal", part.p, 1, o.idx, { piece: part.id });
  }

  fire(f: Fighter, s: NonNullable<Move["shots"]>) {
    const o = this.other(f);
    const base = Math.atan2(o.p.x - f.p.x, o.p.z - f.p.z);
    const yaw = Math.abs(wrap(base - f.yaw)) < 0.8 ? base : f.yaw;
    for (let i = 0; i < s.n; i++) {
      const a = yaw + (s.n > 1 ? (i / (s.n - 1) - 0.5) * s.spread : 0);
      const from = f.plan === "swarm" ? f.p : f.pose.heart;
      const shot: Shot = {
        id: shotId++,
        kind: s.kind,
        p: v3(
          from.x + Math.sin(a) * f.d.radius * 0.6,
          Math.max(0.7, from.y),
          from.z + Math.cos(a) * f.d.radius * 0.6,
        ),
        v: v3(Math.sin(a) * s.v, 0, Math.cos(a) * s.v),
        dmg: s.dmg,
        team: f.team,
        life: 3,
        lob: !!s.lob,
      };
      if (s.lob)
        this.lob(
          shot,
          o.p.x + (this.r() - 0.5) * s.spread * 6,
          o.p.z + (this.r() - 0.5) * s.spread * 6,
          0.95 + this.r() * 0.35,
        );
      this.shots.push(shot);
    }
    this.say("shot", f.p, 1, f.idx);
  }

  lob(shot: Shot, x: number, z: number, t: number) {
    set(shot.v, (x - shot.p.x) / t, (0.2 - shot.p.y + 0.5 * 16 * t * t) / t, (z - shot.p.z) / t);
    shot.lob = true;
  }

  /** Throw what's in the hand, or the next best thing. */
  private letGo(f: Fighter, a: Act) {
    const slot: SlotId = a.arm === 1 ? "armL" : "armR";
    const part = f.parts.find((p) => p.slot === slot);
    if (!part) return;
    const o = this.other(f);
    const l = this.tear(f, part, 0, 0, 0, false);
    if (!l) return;
    f.lost--;
    l.wear = part.wear;
    l.hp = part.hp;
    l.shy = 0.35;
    this.hurl(l, f, o, (FORCE.base + PIECES[l.id].mass ** 0.7 * FORCE.mass) * 2.5);
  }

  hurl(l: Loose, f: Fighter, o: Fighter, dmg: number) {
    const targets = this.bodies(o);
    let t = targets[0];
    for (const b of targets)
      if (Math.hypot(b.x - f.p.x, b.z - f.p.z) < Math.hypot(t.x - f.p.x, t.z - f.p.z)) t = b;
    const to = Math.atan2(t.x - l.p.x, t.z - l.p.z);
    const yaw = Math.abs(wrap(to - f.yaw)) < 0.9 ? to : f.yaw;
    const v = 21;
    const y = o.parts.length ? Math.min(1.3, o.d.height * 0.5) : 0.4;
    const time = Math.max(0.12, Math.hypot(t.x - l.p.x, t.z - l.p.z) / v);
    set(l.v, Math.sin(yaw) * v, clamp((y - l.p.y) / time + 12 * time, -8, 8), Math.cos(yaw) * v);
    set(l.w, Math.cos(yaw) * 17, 0, -Math.sin(yaw) * 17);
    l.still = 0;
    l.pulled = -1;
    l.thrown = { by: f.idx, dmg, aim: o.idx, t: 0, hit: [] };
    this.say("throw", l.p, clamp(PIECES[l.id].mass / 12, 0.4, 2), f.idx, { piece: l.id });
  }

  // ---- The magnet ----------------------------------------------------------

  pulse(f: Fighter, k = 1, free = false) {
    if (!free) f.pulseWait = f.d.traits.loud ? 1.3 : 2;
    const range = (3.6 + f.d.radius) * (f.d.traits.loud ? 1.35 : 1) * (k > 1 ? 1.4 : 1);
    this.say("pulse", f.p, range / 4, f.idx);
    if (!free) f.act = { move: PULSE, pose: "pulse", phase: "hit", t: 0, k: 0, arm: 2, struck: [] };
    for (const s of this.shots) {
      if (s.team === f.team || flat(s.p, f.p) > range) continue;
      // Sent back where they came from.
      const o = this.other(f);
      s.team = f.team;
      s.life = 2;
      s.lob = false;
      const d = flat(o.p, s.p) || 1;
      set(s.v, ((o.p.x - s.p.x) / d) * 17, 0.5, ((o.p.z - s.p.z) / d) * 17);
      s.dmg *= 1.6;
    }
    for (const l of this.loose) {
      const d = flat(l.p, f.p);
      if (d > range || (l.pulled === f.idx && !l.thrown)) continue;
      if (l.pulled >= 0 && l.pulled !== f.idx) this.fighters[l.pulled].held = -1;
      l.pulled = -1;
      l.still = 0;
      if (l.thrown && l.thrown.by !== f.idx) {
        l.thrown = null;
        l.shy = 0;
      }
      const g = (1 - d / range) * 7 + 2;
      l.v.x += ((l.p.x - f.p.x) / (d || 1)) * g;
      l.v.z += ((l.p.z - f.p.z) / (d || 1)) * g;
      l.v.y += 3;
    }
    const o = this.other(f);
    for (const b of this.bodies(o)) {
      const d = Math.hypot(b.x - f.p.x, b.z - f.p.z) - b.r;
      if (d > range) continue;
      const a = o.act;
      const dx = (b.x - f.p.x) / (Math.hypot(b.x - f.p.x, b.z - f.p.z) || 1);
      const dz = (b.z - f.p.z) / (Math.hypot(b.x - f.p.x, b.z - f.p.z) || 1);
      // Caught as the blow comes in: it flies apart.
      const parry =
        a &&
        a.pose !== "pulse" &&
        a.pose !== "pull" &&
        ((a.phase === "wind" && a.t > a.move.wind - 0.24) || (a.phase === "hit" && a.t < 0.1));
      const give = (k * 46) / (22 + o.d.mass);
      o.push.x += dx * give * 5;
      o.push.z += dz * give * 5;
      o.pose.shove(o, dx, dz, 14 * k);
      if (parry && !free) {
        o.act = null;
        o.stun = Math.max(o.stun, o.idx === 0 ? 0.6 : 1.35);
        this.stop = 0.12;
        this.stats.parries += f.idx === 0 ? 1 : 0;
        this.say("parry", o.pose.tips[a.arm === 1 ? 1 : 0], 1, o.idx);
        const arm =
          o.parts.find((p) => p.slot === (a.arm === 1 ? "armL" : "armR")) ??
          o.parts.find((p) => p.hp < p.max * 0.6);
        if (arm) {
          arm.hp -= 24;
          if (arm.hp <= 0) this.tear(o, arm, dx, dz, 1);
        }
      } else if (o.act && !o.act.move.armour && d < range * 0.6) o.act = null;
      if (f.d.traits.shock) o.stun = Math.max(o.stun, 0.5);
      break;
    }
  }

  /** Draw junk in, pry at what's loose, and clamp on whatever arrives. */
  private magnet(f: Fighter, dt: number) {
    f.clampWait -= dt;
    const on = f.pulling || f.surge > 0;
    const range = f.surge > 0 ? 11 : 7.2;
    const most = f.surge > 0 ? 5 : f.parts.length === 0 ? 3 : 2;
    let n = 0;
    for (const l of this.loose) {
      if (l.pulled !== f.idx || l.uid === f.held) continue;
      if (!on || !placeFor(f.parts, f.plan, l.id)) l.pulled = -1;
      else n++;
    }
    if (!on) return;
    const face = f.yaw;
    while (n < most) {
      let best: Loose | null = null;
      let top = 1e9;
      for (const l of this.loose) {
        if (l.pulled >= 0 || l.shy > 0) continue;
        const d = flat(l.p, f.p);
        if (d > range) continue;
        const off = Math.abs(wrap(Math.atan2(l.p.x - f.p.x, l.p.z - f.p.z) - face));
        let score = d + (d > 1.6 ? off * 1.7 : 0) - Math.min(3, PIECES[l.id].mass * 0.06);
        if (l.thrown?.by === f.idx) score -= 5;
        if (score >= top) continue;
        if (!placeFor(f.parts, f.plan, l.id)) continue;
        top = score;
        best = l;
      }
      if (!best) break;
      best.pulled = f.idx;
      best.still = 0;
      n++;
    }
    const heart = f.pose.heart;
    for (let i = this.loose.length - 1; i >= 0; i--) {
      const l = this.loose[i];
      if (l.pulled !== f.idx || l.uid === f.held) continue;
      const dx = heart.x - l.p.x;
      const dy = heart.y - l.p.y;
      const dz = heart.z - l.p.z;
      const d = Math.hypot(dx, dy, dz) || 1;
      const want = 19 / (1 + PIECES[l.id].mass / 90);
      const e = ease(6.5, dt);
      l.v.x += ((dx / d) * want - l.v.x) * e;
      l.v.y += ((dy / d) * want + Math.min(3, d) - l.v.y) * e;
      l.v.z += ((dz / d) * want - l.v.z) * e;
      const size = PIECES[l.id].size;
      if (d < f.d.radius + 0.55 + Math.max(size[0], size[1]) * 0.35 && f.clampWait <= 0) {
        if (this.attach(f, l)) {
          f.clampWait = f.surge > 0 ? 0.07 : 0.1;
          l.thrown = null;
        } else l.pulled = -1;
      }
    }
    // What rattles can be pulled right off somebody else.
    if (!f.pulling) return;
    const o = this.other(f);
    if (o.heart <= 0) return;
    const reach = 3.4 + f.d.radius + o.d.radius;
    let weak: Part | null = null;
    for (const p of o.parts) {
      if (p.hp > p.max * 0.34 || Math.hypot(p.p.x - f.p.x, p.p.z - f.p.z) > reach) continue;
      if (!weak || p.hp / p.max < weak.hp / weak.max) weak = p;
    }
    const held = o.held >= 0 ? this.loose.find((l) => l.uid === o.held) : undefined;
    if (held && flat(held.p, f.p) < 6.5) {
      o.pry.t += dt * 1.6;
      if (o.pry.t > 0.55) {
        o.held = -1;
        o.pry.t = 0;
        held.pulled = f.idx;
        held.shy = 0;
      }
      return;
    }
    if (!weak) {
      o.pry.uid = 0;
      return;
    }
    if (o.pry.uid !== weak.uid) {
      o.pry.uid = weak.uid;
      o.pry.t = 0;
    }
    o.pry.by = f.idx;
    o.pry.t += dt;
    o.pose.rattle(weak, 3);
    if (o.pry.t > 0.5) {
      o.pry.uid = 0;
      const dx = f.p.x - weak.p.x;
      const dz = f.p.z - weak.p.z;
      const d = Math.hypot(dx, dz) || 1;
      weak.hp = weak.max * 0.35;
      const l = this.tear(o, weak, dx / d, dz / d, 0.8);
      this.wound(o, 4);
      if (f.idx === 0) this.stats.torn++;
      if (l) {
        l.shy = 0;
        l.pulled = f.idx;
      }
      f.pose.shove(f, -dx / d, -dz / d, 8);
    }
  }

  // ---- The player's hands ----------------------------------------------------

  /** Turn stick and buttons into what a body does. The rival heart uses it too. */
  control(f: Fighter, i: Input, dt: number) {
    const o = this.other(f);
    const swingDown = i.swing && !f.swingWas;
    const magnetUp = !i.magnet && f.magnetWas;
    const dashDown = i.dash && !f.dashWas;
    if (swingDown) f.buffer = 0.24;
    f.buffer -= dt;
    f.comboT -= dt;
    if (f.comboT <= 0) f.combo = 0;
    if (i.magnet) f.hold += dt;
    const tapped = magnetUp && f.hold < 0.2;
    if (!i.magnet) f.hold = 0;
    f.swingWas = i.swing;
    f.magnetWas = i.magnet;
    f.dashWas = i.dash;

    const able = f.stun <= 0 && f.floor <= 0 && f.heart > 0;
    if (!able) {
      f.pulling = false;
      f.charge = 0;
      f.v.x *= 1 - 8 * dt;
      f.v.z *= 1 - 8 * dt;
      return;
    }
    if (tapped && f.pulseWait <= 0) this.pulse(f);
    f.pulling =
      i.magnet &&
      f.hold > 0.14 &&
      f.dash <= 0 &&
      (!f.act || f.act.phase === "rest" || f.act.pose === "pulse");
    if (f.pulling && f.act?.pose !== "pulse") f.act = null;

    const mag = Math.min(1, Math.hypot(i.x, i.z));
    if (dashDown && f.dashWait <= 0 && f.dash <= 0 && (!f.act || f.act.phase !== "hit")) {
      const heavy = f.d.mass > 95;
      f.dash = heavy ? 0.34 : 0.24;
      f.dashWait = heavy ? 1.1 : 0.62;
      f.safe = Math.max(f.safe, heavy ? 0.16 : 0.26);
      const a = mag > 0.2 ? Math.atan2(i.x, i.z) : f.yaw + Math.PI;
      f.dashX = Math.sin(a);
      f.dashZ = Math.cos(a);
      f.act = null;
      f.charge = 0;
      this.say("dash", f.p, heavy ? 1.5 : 0.8, f.idx);
      if (f.d.traits.spring) f.push.y = 4.5;
    }

    const toFoe = Math.atan2(o.p.x - f.p.x, o.p.z - f.p.z);
    const gap = this.gap(f, o);
    // Swing.
    const busy = f.act && !(f.act.phase === "rest" && f.act.k > 0.45) && f.act.pose !== "pulse";
    if (f.buffer > 0 && !busy && f.dash <= 0.08) {
      f.buffer = 0;
      f.pulling = false;
      const [move, arm] = this.swing(f);
      // Blows find the nearest foe if it's roughly where you're going.
      const want = mag > 0.3 ? Math.atan2(i.x, i.z) : toFoe;
      f.yaw = gap < 5 && Math.abs(wrap(want - toFoe)) < 1.4 ? toFoe : want;
      this.start(f, move, arm);
      f.combo = (f.combo + 1) % 3;
      f.comboT = 0.9;
      f.charge = 0;
    } else if (i.swing && !f.act && f.parts.some((p) => p.slot === "armR" || p.slot === "armL")) {
      // Still holding: the arm goes back to be thrown.
      f.charge += dt;
    } else if (!i.swing && f.charge > 0) {
      if (f.charge > 0.14) {
        const right = f.parts.find((p) => p.slot === "armR");
        const left = f.parts.find((p) => p.slot === "armL");
        // Shields stay on if there's anything else to throw.
        const arm = right && (!left || !has(right.id, "shield") || has(left.id, "shield")) ? 0 : 1;
        f.yaw = Math.abs(wrap(toFoe - f.yaw)) < 1.6 || mag < 0.3 ? toFoe : Math.atan2(i.x, i.z);
        this.start(f, THROW, arm);
        f.act!.t = THROW.wind * 0.6;
      }
      f.charge = 0;
    }

    // Move.
    let speed = f.d.speed * (f.surge > 0 ? 1.12 : 1);
    if (f.pulling) speed *= f.parts.length === 0 ? 0.75 : 0.5;
    if (f.charge > 0) speed *= 0.55;
    if (f.act) speed *= f.act.phase === "rest" ? 0.6 : 0.3;
    const e = ease((f.parts.length ? 13 : 9) / (1 + f.d.mass / 160), dt);
    f.v.x += (i.x * speed - f.v.x) * e;
    f.v.z += (i.z * speed - f.v.z) * e;
    if (!f.act || f.act.phase === "rest") {
      // Face the fight when it's near; otherwise face the way you're going.
      const near = gap < 4.2 && !f.pulling && f.parts.length > 0;
      const want =
        near || f.charge > 0
          ? toFoe
          : mag > 0.15
            ? Math.atan2(i.x, i.z)
            : f.pulling
              ? f.yaw
              : toFoe;
      f.yaw = turnTo(f.yaw, want, (11 / (1 + f.d.mass / 120)) * dt);
    }
  }

  gap(f: Fighter, o: Fighter) {
    let best = 1e9;
    for (const b of this.bodies(o))
      best = Math.min(best, Math.hypot(b.x - f.p.x, b.z - f.p.z) - b.r);
    return best - f.d.radius;
  }

  /** The next swing for the body as it is: right, left, then both together. */
  swing(f: Fighter): [Move, 0 | 1 | 2] {
    const right = f.parts.find((p) => p.slot === "armR");
    const left = f.parts.find((p) => p.slot === "armL");
    const body = 1 + clamp((f.d.mass - 30) / 260, 0, 0.8);
    const boost = (f.surge > 0 ? 1.3 : 1) * body;
    if (f.parts.length === 0) {
      return [
        {
          id: "bash",
          pose: "charge",
          wind: 0.05,
          hit: 0.2,
          rest: 0.16,
          range: 0.8,
          arc: 0,
          dmg: 6,
          knock: 0.5,
          lunge: 13,
        },
        2,
      ];
    }
    const both = f.combo === 2;
    let arm: 0 | 1 = f.combo === 1 ? 1 : 0;
    if (!both && !(arm ? left : right) && (arm ? right : left)) arm = arm ? 0 : 1;
    const main = arm ? left : right;
    const mass = main ? PIECES[main.id].mass : 0;
    const force = (id: Part | undefined) =>
      id ? FORCE.base + PIECES[id.id].mass ** 0.7 * FORCE.mass : 4;
    const reach = (n: number) => f.d.upper[n] + f.d.fore[n] + f.d.radius * 0.35 + 0.15;
    const sharp = !!main && has(main.id, "sharp");
    const hot = !!main && has(main.id, "hot");
    if (both) {
      const heavy = Math.min(
        40,
        (right ? PIECES[right.id].mass : 0) + (left ? PIECES[left.id].mass : 0),
      );
      return [
        {
          id: "slam",
          pose: "slam",
          wind: 0.17 + heavy * 0.0045,
          hit: 0.1,
          rest: 0.26 + heavy * 0.004,
          range: Math.max(reach(0), reach(1)),
          arc: 0.8,
          dmg: (force(right) + force(left)) * 0.85 * boost,
          knock: 1.7,
          lunge: 5,
          sharp,
          hot,
        },
        2,
      ];
    }
    return [
      {
        id: "hook",
        pose: "hook",
        wind: 0.08 + Math.min(40, mass) * 0.0055,
        hit: 0.09,
        rest: 0.2 + Math.min(40, mass) * 0.005,
        range: reach(arm),
        arc: 1.05,
        dmg: force(main) * boost,
        knock: 0.8,
        lunge: 5.5,
        sharp,
        hot,
      },
      arm,
    ];
  }

  // ---- A step ----------------------------------------------------------------

  step(input: Input) {
    if (this.stop > 0) {
      this.stop -= DT;
      // A tap during the freeze still counts.
      if (input.swing && !this.you.swingWas) this.you.buffer = 0.24;
      return;
    }
    let dt = DT;
    if (this.slow > 0) {
      this.slow -= DT;
      dt *= 0.35;
    }
    this.time += dt;
    if (this.over) this.after += DT;
    this.landings.length = 0;

    for (const f of this.fighters) this.timers(f, dt);
    if (!this.over) {
      this.control(this.you, input, dt);
      think(this.foe, this, dt);
      this.feed(dt);
    } else {
      this.you.pulling = false;
      this.you.v.x *= 0.9;
      this.you.v.z *= 0.9;
      this.foe.v.x *= 0.9;
      this.foe.v.z *= 0.9;
    }
    stepDevices(this, dt);
    for (const f of this.fighters) {
      this.runAct(f, dt);
      this.travel(f, dt);
    }
    this.apart(dt);
    for (const f of this.fighters)
      if (f.plan !== "swarm" || f.parts.length === 0) this.magnet(f, dt);
    this.junk(dt);
    this.waves(dt);
    const k = this.keepsake;
    if (k && !k.found) {
      const near = this.you.pulling && Math.hypot(this.you.p.x - k.x, this.you.p.z - k.z) < 4.2;
      k.t = clamp(k.t + (near ? dt / 1.6 : -dt), 0, 1);
      if (k.t >= 1) {
        k.found = true;
        this.say("keepsake", { x: k.x, y: 1, z: k.z }, 1, 0);
      }
    }
    for (const f of this.fighters) {
      f.stunned = f.stun > 0;
      f.grounded = f.p.y < 0.02;
      const o = this.other(f);
      copy(f.look, o.pose.heart);
      f.pose.update(f, dt, this.view(f));
      for (const s of f.pose.steps)
        this.say("step", s.p, clamp(s.weight / 60, 0.15, 2.5), f.idx, { piece: f.parts[0]?.id });
    }
  }

  private shown = { pose: "pull" as PoseId, arm: 2 as const, phase: "hit" as Phase, k: 1 };
  private aiming = { pose: "throw" as PoseId, arm: 0 as 0 | 1, phase: "wind" as Phase, k: 1 };
  /** What the posture shows: mostly the act, or the magnet held out, or an arm drawn back to throw. */
  private view(f: Fighter): PoseInput["act"] {
    if (f.act || f.parts.length === 0) return f.act;
    if (f.charge > 0.05) {
      this.aiming.arm = f.parts.some((p) => p.slot === "armR") ? 0 : 1;
      this.aiming.k = Math.min(1, f.charge / 0.2);
      return this.aiming;
    }
    return f.pulling ? this.shown : null;
  }

  private timers(f: Fighter, dt: number) {
    if (f.safe > 0) f.safe -= dt;
    if (f.stun > 0) f.stun -= dt;
    if (f.steady > 0) f.steady -= dt;
    if (f.pulseWait > 0) f.pulseWait -= dt;
    if (f.dashWait > 0) f.dashWait -= dt;
    if (f.surge > 0) f.surge -= dt;
    f.poise = Math.min(this.poise(f), f.poise + 9 * dt);
    if (f.floor > 0) {
      f.floor -= dt;
      f.safe = Math.max(f.safe, f.idx === 0 ? 0.35 : 0);
      if (f.floor <= 0 && f.idx === 0) f.safe = 0.5;
    }
    // Falls quickly, gets up at its own pace.
    const to = f.floor > 0.35 ? 1 : 0;
    f.down = clamp(f.down + (to ? 6 : -3.2) * dt, 0, 1);
    if (f.parts.length === 0) f.bareFor += dt;
    for (const p of f.parts) if (p.heat > 0) p.heat -= dt;
  }

  private travel(f: Fighter, dt: number) {
    const a = f.act;
    let vx = f.v.x;
    let vz = f.v.z;
    if (f.dash > 0) {
      f.dash -= dt;
      const v = (f.d.mass > 95 ? 11 : 14.5) * (f.d.traits.spring ? 1.18 : 1);
      vx = f.dashX * v;
      vz = f.dashZ * v;
      if (f.dash <= 0) {
        f.v.x = f.dashX * f.d.speed;
        f.v.z = f.dashZ * f.d.speed;
      }
      // A heavy body goes through things.
      if (f.d.mass > 95 && f.idx === 0) {
        const o = this.other(f);
        if (this.gap(f, o) < 0.3 && o.safe <= 0 && f.dash > 0) {
          this.strike(o, 16 + f.d.mass * 0.08, f.p, f, { knock: 2, high: this.high(f) });
          f.dash = 0;
        }
      }
    } else if (a?.phase === "hit" && a.move.lunge) {
      const o = this.other(f);
      const close =
        a.move.arc > 0 && this.gap(f, o) < Math.max(0.15, (a.move.range - f.d.radius) * 0.45);
      const v = close ? 0 : a.move.lunge;
      vx = Math.sin(f.yaw) * v;
      vz = Math.cos(f.yaw) * v;
    } else if (a?.phase === "wind" && a.move.lunge && f.idx === 0) {
      const o = this.other(f);
      if (this.gap(f, o) > 0.8 && this.gap(f, o) < 4) {
        vx += Math.sin(f.yaw) * a.move.lunge * 0.8;
        vz += Math.cos(f.yaw) * a.move.lunge * 0.8;
      }
    } else if (f.floor > 0) {
      vx = 0;
      vz = 0;
    }
    f.p.x += (vx + f.push.x) * dt;
    f.p.z += (vz + f.push.z) * dt;
    if (a?.phase === "hit" && a.move.lunge) {
      f.v.x = vx * 0.5;
      f.v.z = vz * 0.5;
    }
    const drag = Math.exp(-5.2 * dt);
    f.push.x *= drag;
    f.push.z *= drag;
    if (f.p.y > 0 || f.push.y > 0) {
      f.push.y -= 24 * dt;
      f.p.y += f.push.y * dt;
      if (f.p.y <= 0) {
        f.p.y = 0;
        if (f.push.y < -4) this.say("land", f.p, clamp(f.d.mass / 40, 0.3, 2), f.idx);
        f.push.y = 0;
      }
    }
    this.walls(f);
  }

  private walls(f: Fighter) {
    const { place } = this;
    const r = Math.min(f.d.radius, 1.6);
    let bump = 0;
    for (const b of place.blocks) {
      const dx = f.p.x - b.x;
      const dz = f.p.z - b.z;
      const d = Math.hypot(dx, dz) || 0.01;
      const gap = b.r + r - d;
      if (gap <= 0) continue;
      f.p.x += (dx / d) * gap;
      f.p.z += (dz / d) * gap;
      bump = 1;
    }
    if (place.round) {
      const d = Math.hypot(f.p.x, f.p.z);
      const max = place.hx - r;
      if (d > max) {
        f.p.x *= max / d;
        f.p.z *= max / d;
        bump = 1;
      }
    } else if (place.open) {
      if (Math.abs(f.p.z) > place.hz - r) {
        f.p.z = clamp(f.p.z, -place.hz + r, place.hz - r);
        bump = 1;
      }
      // Off the side: walking stops at the edge, being thrown doesn't.
      if (Math.abs(f.p.x) > place.hx - 0.3) {
        if (
          Math.abs(f.push.x) > 5.5 &&
          Math.sign(f.push.x) === Math.sign(f.p.x) &&
          f.p.y >= 0 &&
          f.safe <= 0 &&
          f.d.mass < 160
        )
          this.fall(f);
        else {
          f.p.x = clamp(f.p.x, -place.hx + 0.3, place.hx - 0.3);
          if (Math.abs(f.push.x) > 5.5) f.push.x = 0;
        }
      }
    } else {
      const mx = place.hx - r;
      const mz = place.hz - r;
      if (Math.abs(f.p.x) > mx || Math.abs(f.p.z) > mz) bump = 1;
      f.p.x = clamp(f.p.x, -mx, mx);
      f.p.z = clamp(f.p.z, -mz, mz);
    }
    if (bump && f.act?.phase === "hit" && f.act.move.arc === 0 && f.act.move.lunge && f.idx !== 0) {
      // Ran into something solid.
      this.say("bump", f.p, clamp(f.d.mass / 40, 0.5, 2), f.idx);
      f.act = null;
      f.stun = 1.7;
      f.pose.shove(f, -Math.sin(f.yaw), -Math.cos(f.yaw), 40);
      const part = this.aimPart(f, true, false, 99);
      if (part) {
        part.hp -= 22;
        if (part.hp <= 0) this.tear(f, part, -Math.sin(f.yaw), -Math.cos(f.yaw), 1);
      }
    }
  }

  /** Off the train and dragged back up by the magnet, lighter than before. */
  private fall(f: Fighter) {
    const s = Math.sign(f.p.x);
    this.say("splash", f.p, 1, f.idx);
    const parts = [...f.parts]
      .sort((a, b) => a.hp / a.max - b.hp / b.max)
      .slice(0, f.plan === "biped" && f.idx ? 1 : 2);
    for (const p of parts) this.tear(f, p, -s, 0, 0.6, false);
    this.wound(f, f.idx === 0 ? 9 : 14);
    f.p.x = s * (this.place.hx - 1);
    f.p.y = 1.5;
    f.push.x = -s * 4;
    f.push.y = 7;
    f.safe = 1;
    f.stun = f.idx === 0 ? 0.3 : 1;
    f.act = null;
  }

  private apart(dt: number) {
    const [a, b] = this.fighters;
    if (b.plan === "swarm" && b.parts.length) return;
    if (a.dash > 0 && a.d.mass <= 95) return;
    for (const c of this.bodies(b)) {
      const dx = c.x - a.p.x;
      const dz = c.z - a.p.z;
      const d = Math.hypot(dx, dz) || 0.01;
      const gap = a.d.radius * 0.85 + c.r * 0.85 - d;
      if (gap <= 0) continue;
      const share = c.part ? 1 : b.d.mass / (a.d.mass + b.d.mass);
      const k = Math.min(1, 14 * dt);
      a.p.x -= (dx / d) * gap * share * k;
      a.p.z -= (dz / d) * gap * share * k;
      if (!c.part) {
        b.p.x += (dx / d) * gap * (1 - share) * k;
        b.p.z += (dz / d) * gap * (1 - share) * k;
      }
    }
  }

  private junk(dt: number) {
    const { place } = this;
    for (let i = this.loose.length - 1; i >= 0; i--) {
      const l = this.loose[i];
      if (l.thrown) this.flying(l, dt);
      stepLoose(l, place, dt, this.landings);
      if (l.p.y < -6 || (place.belts && Math.abs(l.p.x) > place.hx + 1.5)) {
        this.loose.splice(i, 1);
        continue;
      }
      if (l.pulled >= 0) continue;
      // Kicked aside by whoever walks through it.
      for (const f of this.fighters) {
        const dx = l.p.x - f.p.x;
        const dz = l.p.z - f.p.z;
        const near = f.d.radius + 0.3;
        const d2 = dx * dx + dz * dz;
        if (d2 > near * near || l.p.y > 1.2 || l.thrown) continue;
        const v = Math.hypot(f.v.x, f.v.z);
        if (v < 1 && f.dash <= 0) continue;
        const d = Math.sqrt(d2) || 0.1;
        const g = (Math.min(5, v * 0.7) + (f.dash > 0 ? 4 : 0)) / (1 + PIECES[l.id].mass / 25);
        l.still = 0;
        l.v.x += ((dx / d) * g - l.v.x) * 0.3;
        l.v.z += ((dz / d) * g - l.v.z) * 0.3;
        if (l.v.y < 0.6) {
          l.v.y += 0.8;
          l.w.x += (this.r() - 0.5) * 3;
          l.w.z += (this.r() - 0.5) * 3;
        }
      }
    }
    for (const a of this.landings)
      this.say("land", a.p, clamp((a.speed / 14) * (0.4 + PIECES[a.id].mass / 20), 0.1, 2), -1, {
        piece: a.id,
      });
    // Never let the yard fill up.
    if (this.loose.length > place.keep + 22) {
      const old = this.loose.find(
        (l) => l.pulled < 0 && !l.thrown && l.still > 1 && flat(l.p, this.you.p) > 7,
      );
      if (old) this.loose.splice(this.loose.indexOf(old), 1);
    }
  }

  private flying(l: Loose, dt: number) {
    const t = l.thrown!;
    t.t += dt;
    const o = this.fighters[t.aim];
    for (const b of this.bodies(o)) {
      if (t.hit.includes(o.idx)) break;
      const reach = b.r + Math.min(0.7, PIECES[l.id].size[0] * 0.5) + 0.1;
      if (Math.hypot(b.x - l.p.x, b.z - l.p.z) > reach || l.p.y > Math.max(1.2, o.d.height))
        continue;
      const from = { x: l.p.x - l.v.x * 0.2, z: l.p.z - l.v.z * 0.2 };
      const by = this.fighters[t.by];
      if (
        !this.strike(o, t.dmg, from, by, {
          knock: 1.6,
          part: b.part,
          high: l.p.y + 1.5,
          sharp: has(l.id, "sharp"),
          hot: l.heat > 0,
          piece: l.id,
        })
      )
        break;
      t.hit.push(o.idx);
      l.hp -= 5;
      // Glances up and off, ready to be called back.
      set(l.v, -l.v.x * 0.22, 6.5, -l.v.z * 0.22);
      break;
    }
    if (t.t > 1.6 || (l.p.y < 0.4 && t.t > 0.25 && l.pulled < 0 && l.v.y <= 0)) {
      if (l.pulled < 0) l.thrown = null;
    }
  }

  private waves(dt: number) {
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i];
      // The King clears the air when he begins to breathe in.
      if (!s) continue;
      s.life -= dt;
      if (s.lob) s.v.y -= 16 * dt;
      s.p.x += s.v.x * dt;
      s.p.y += s.v.y * dt;
      s.p.z += s.v.z * dt;
      let gone = s.life <= 0 || s.p.y < 0.05;
      for (const f of this.fighters) {
        if (gone || f.team === s.team || f.heart <= 0) continue;
        for (const b of this.bodies(f)) {
          if (Math.hypot(b.x - s.p.x, b.z - s.p.z) > b.r + 0.3 || s.p.y > f.d.height + 0.4)
            continue;
          if (f.dash > 0) break;
          this.strike(f, s.dmg, { x: s.p.x - s.v.x, z: s.p.z - s.v.z }, this.fighters[1 - f.idx], {
            knock: 0.4,
            part: b.part,
            hot: s.kind === "coal" || s.kind === "toast",
          });
          gone = true;
          break;
        }
      }
      if (gone) {
        this.say("pop", s.p, 0.5, -1, { n: ["toast", "key", "brick", "coal"].indexOf(s.kind) });
        this.shots.splice(i, 1);
      }
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const w = this.rings[i];
      if (!w) continue;
      const was = w.r;
      w.r += w.v * dt;
      for (const f of this.fighters) {
        if (f.team === w.team || w.hit.includes(f.idx)) continue;
        const d = Math.hypot(f.p.x - w.x, f.p.z - w.z);
        if (d < was - 0.5 || d > w.r + f.d.radius * 0.6) continue;
        if (f.dash > 0 || f.p.y > 0.5) {
          // Rolled under or jumped over it.
          if (f.safe > 0) w.hit.push(f.idx);
          continue;
        }
        w.hit.push(f.idx);
        this.strike(f, w.dmg, w, this.fighters[1 - f.idx], { knock: 1.1, low: true });
      }
      if (w.r > w.max) this.rings.splice(i, 1);
    }
  }
}

const PULSE: Move = {
  id: "pulse",
  pose: "pulse",
  wind: 0,
  hit: 0.14,
  rest: 0.12,
  range: 0,
  arc: 0,
  dmg: 0,
  knock: 0,
};
export const THROW: Move = {
  id: "throw",
  pose: "throw",
  wind: 0.2,
  hit: 0.08,
  rest: 0.2,
  range: 0,
  arc: 0,
  dmg: 0,
  knock: 0,
  throws: true,
};
