/**
 * One ride, in fixed steps of 1/60 s. Hands in, events out. Everything the
 * picture needs can be read from here, and nothing here knows about pictures.
 */
import * as aboard from "./aboard";
import { Beast, type Frame, frame } from "./beast";
import { BEASTS, type Trick } from "./beasts";
import { BOARDS, Board, type BoardSpec, RIDE } from "./board";
import type { RideEvent } from "./events";
import { apart, EYE, GLASS, Land, type Post, WORLD, wayAt } from "./land";
import {
  clamp,
  copy,
  ease,
  flat,
  gap,
  lerp,
  type Random,
  random,
  set,
  toward,
  type V3,
  v3,
  wrap,
  yawOf,
} from "./maths";
import * as mount from "./mount";
import { furnish } from "./places";
import { CROSSING, type Quest } from "./quests";
import { Raider } from "./raider";
import { ROPE, Rope } from "./rope";
import * as sleeper from "./sleeper";

export const DT = 1 / 60;

/** The whole of the controls: lean, hold, and how far back you haul. */
export interface Hands {
  /** -1 left to 1 right. */
  steer: number;
  hold: boolean;
  /** 0..1. Half is enough; more is quicker. */
  pull: number;
}

export type Mode = "board" | "vault" | "back" | "heave" | "glory" | "thrown" | "mount" | "done";

export interface Hooked {
  kind: "beast" | "raider" | "iron";
  i: number;
}

export interface Options {
  board?: BoardSpec;
  /** 1 plain rope. The camp makes it stronger and longer. */
  strong?: number;
  reach?: number;
  /** Slower warnings and a rope that forgives. */
  gentle?: boolean;
  seed?: number;
  /** Relics already at home. */
  have?: readonly string[];
}

export interface Tally {
  time: number;
  snaps: number;
  falls: number;
  style: number;
  flags: number;
  best: number;
  iron: number;
  topSpeed: number;
  longest: number;
}

export interface Flag {
  x: number;
  z: number;
  yaw: number;
  done: 0 | 1 | 2;
}

export interface Bolt {
  at: V3;
  /** Seconds until it strikes. */
  wait: number;
}

/** Above this much puff a beast shies away from anyone trying to climb on. */
export const SHY = 0.5;

export const FLAG_HALF = 7;

export class Ride {
  readonly quest: Quest;
  readonly land: Land;
  readonly board = new Board();
  readonly rope = new Rope();
  readonly beasts: Beast[] = [];
  /** The tame one you called, if you did: an index into beasts. */
  friend = -1;
  readonly raiders: Raider[] = [];
  readonly flags: Flag[] = [];
  readonly relics: { id: string; at: V3; got: boolean }[] = [];
  readonly bolts: Bolt[] = [];
  readonly events: RideEvent[] = [];
  readonly rng: Random;
  readonly gentle: boolean;
  readonly tally: Tally = {
    time: 0,
    snaps: 0,
    falls: 0,
    style: 0,
    flags: 0,
    best: 0,
    iron: 0,
    topSpeed: 0,
    longest: 0,
  };

  mode: Mode = "board";
  time = 0;
  /** Where the rider is, whatever they're on. */
  readonly me = v3();
  /** Where the rider's head points, on foot or board. */
  facing = 0;
  hooked: Hooked | null = null;
  /** What a throw would catch now. */
  target: Hooked | null = null;
  readonly ring = v3();
  /** Where the flying hook is. */
  readonly hook = v3();
  canVault = false;
  /** Can call a friend here. */
  canCall = false;
  calling = 0;
  held = false;
  /** Seconds in this mode. */
  clock = 0;
  /** Seconds after the last thing that had to be done. */
  after = -1;
  flagRun = 0;

  // On a back.
  on = 0;
  s = 0;
  a = 0;
  grip = 0;
  arms = 1;
  running = 0;
  blocked = 0;
  trick: { kind: Trick; phase: "rest" | "tell" | "act"; t: number; side: number } = {
    kind: "buck",
    phase: "rest",
    t: 2,
    side: 1,
  };
  tricks = 0;
  readonly from = v3();
  readonly fall = v3();
  vaultFor = 0.8;
  /** Hauling: how far out it is, whether the hide is soft, and for how long. */
  out = 0;
  soft = true;
  softFor = 1.6;
  stun = 0;
  crash = 0;
  readonly mount: mount.Mount = mount.start();
  readonly great: sleeper.Great | null = null;
  readonly f: Frame = frame();
  private side = v3();
  private raiderAt = 0;
  private boltIn = 6;
  private vel2 = v3();

  constructor(quest: Quest, options: Options = {}) {
    this.quest = quest;
    this.land = new Land(quest.land);
    this.rng = random((options.seed ?? 1) * 7919 + quest.land.seed);
    this.board.spec = options.board ?? BOARDS[0];
    this.rope.strong = (options.strong ?? 1) * (options.gentle ? 1.35 : 1);
    this.rope.reach = ROPE.reach * (options.reach ?? 1);
    this.gentle = options.gentle ?? false;
    furnish(this.land, quest);
    const mid = WORLD / 2;
    if (quest.kind === "hunt" && quest.beast) {
      const shape = BEASTS[quest.beast];
      const main = new Beast(
        quest.hard
          ? {
              ...shape,
              cruise: shape.cruise * quest.hard,
              sprint: shape.sprint * quest.hard,
              beat: shape.beat / quest.hard,
            }
          : shape,
        this.rng,
      );
      this.beasts.push(main);
      if (quest.land.style === "canyon") {
        const z = mid + wayAt("canyon", 60);
        const yaw = Math.atan2(wayAt("canyon", 80) - wayAt("canyon", 60), 20);
        this.board.place(this.land, 60, z, yaw, 14);
        main.put(this.land, 96, mid + wayAt("canyon", 96), yaw);
      } else if (quest.land.style === "storm") {
        this.board.place(this.land, EYE.x + EYE.r + 26, EYE.z, Math.PI / 2, 14);
        main.put(this.land, EYE.x + EYE.r, EYE.z + 34, Math.PI / 2);
      } else {
        this.board.place(this.land, mid, mid, 0, 14);
        main.put(this.land, mid + 34, mid + 15, 0.1);
      }
      if (quest.beast === "moller") {
        // The first thing anyone sees: it comes up out of the sand right beside you.
        main.depth = 1;
        main.go("under", 1.3);
        main.put(this.land, mid + 34, mid + 15, 0.1);
      }
      if (quest.beast === "tarrow") {
        const calm = { ...shape, spikes: [], length: 17 };
        for (const [x, z] of [
          [2, -9.5],
          [-3, 9.5],
          [5, -19],
          [-7, -18],
          [3, 19],
          [-8, 18.5],
        ]) {
          const b = new Beast(calm, this.rng);
          b.place = { x, z };
          b.put(this.land, main.pos.x + x, main.pos.z + z, 0.1);
          this.beasts.push(b);
        }
      }
    } else {
      this.board.place(this.land, 40, mid + wayAt("open", 40), 0, 13);
      if (quest.flags) {
        for (let x = 40 + quest.flags; x < CROSSING - 40; x += quest.flags) {
          if (quest.bands?.some((b) => x > b.from - 50 && x < b.to + 45)) continue;
          const z = mid + wayAt("open", x) + (this.rng() - 0.5) * 34;
          this.flags.push({ x, z, yaw: 0, done: 0 });
        }
      }
    }
    for (const r of quest.relics) {
      const at = v3();
      if (quest.kind === "hunt" && quest.land.style !== "canyon")
        set(at, mid + Math.cos(r.z) * r.x, 0, mid + Math.sin(r.z) * r.x);
      else
        set(at, r.x, 0, mid + wayAt(quest.land.style === "canyon" ? "canyon" : "open", r.x) + r.z);
      at.y = this.land.height(at.x, at.z) + 1.4;
      this.relics.push({ id: r.id, at, got: options.have?.includes(r.id) ?? false });
    }
    if (quest.kind === "sleeper") this.great = sleeper.begin(this);
    copy(this.me, this.board.pos);
    this.facing = this.board.yaw;
  }

  say(e: RideEvent) {
    this.events.push(e);
  }

  /** The beast that matters most right now. */
  get beast(): Beast | undefined {
    return this.friend >= 0 ? this.beasts[this.friend] : this.beasts[0];
  }

  /** 0 at the start of a crossing, 1 at its end. */
  get along() {
    return clamp(this.me.x / CROSSING, 0, 1);
  }

  go(mode: Mode) {
    this.mode = mode;
    this.clock = 0;
  }

  /** One step of 1/60 s. */
  step(hands: Hands) {
    const dt = DT;
    this.time += dt;
    this.clock += dt;
    if (this.land.swell) this.land.phase += dt / this.land.swell.period;
    if (this.after < 0) this.tally.time += dt;
    const letGo = !hands.hold && this.held;
    this.held = hands.hold;

    this.moveBeasts(dt);
    switch (this.mode) {
      case "board":
        this.onBoard(hands, letGo, dt);
        break;
      case "vault":
        aboard.vault(this, dt);
        break;
      case "back":
        aboard.back(this, hands, letGo, dt);
        break;
      case "heave":
        aboard.heave(this, hands, dt);
        break;
      case "glory":
        aboard.glory(this, letGo, dt);
        break;
      case "thrown":
        this.tumble(dt);
        break;
      case "mount":
        if (this.great) sleeper.tow(this, hands, dt);
        else mount.step(this, hands, letGo, dt);
        break;
      case "done":
        break;
    }
    if (this.great) sleeper.step(this, dt);
    this.world(dt);
    if (this.after >= 0) {
      this.after += dt;
      if (this.after > 4 && this.mode !== "done") {
        this.go("done");
        this.say({ type: "done" });
      }
    }
  }

  finish() {
    if (this.after < 0) this.after = 0;
  }

  // --- Beasts ---------------------------------------------------------------------

  private moveBeasts(dt: number) {
    const { beasts, land } = this;
    for (let i = 0; i < beasts.length; i++) {
      const b = beasts[i];
      if (
        b.mood === "tame" ||
        b.mood === "free" ||
        (!b.place && this.on === i && (this.mode === "back" || this.mode === "heave"))
      ) {
        if (b.mood === "free") this.comeAlong(b, dt);
      } else if (b.place) {
        const m = beasts[0];
        const c = Math.cos(m.yaw);
        const s = Math.sin(m.yaw);
        const px = b.place.x + Math.sin(this.time * 0.5 + i * 2) * 1.5;
        const pz = b.place.z * (1 + 0.2 * Math.sin(this.time * 0.85 + i * 1.7));
        const dx = m.pos.x + c * px - s * pz - b.pos.x;
        const dz = m.pos.z + s * px + c * pz - b.pos.z;
        const ahead = dx * c + dz * s;
        const beside = -dx * s + dz * c;
        b.aim = wrap(m.yaw + clamp(beside * 0.09, -0.6, 0.6));
        b.speed += (m.speed + clamp(ahead * 0.8, -6, 7) - b.speed) * ease(3, dt);
        b.depth = toward(b.depth, 0, dt);
        if (b.clock > b.until && !b.flying && this.on !== i) {
          b.go("swim", 3 + this.rng() * 5);
          b.leap(3.5 + this.rng() * 2.5);
        }
      } else {
        const held = this.hooked?.kind === "beast" && (this.hooked.i === i || i === 0);
        const began = b.live(land, this.me, this.board.speed, held, this.rope.tension, dt);
        if (began === "tell") this.say({ type: "warn", beast: i });
        else if (began === "under") this.say({ type: "dive", beast: i });
        else if (began === "leap") this.say({ type: "leap", beast: i });
        else if (began === "winded") this.say({ type: "winded", beast: i });
        if (began && b.flying && began !== "leap") this.say({ type: "breach", beast: i });
      }
      const fell = b.vel.y;
      if (b.step(land, dt)) {
        this.say({ type: "splash", beast: i, hard: -fell });
        if (this.mode === "back" && this.on === i) aboard.jolt(this);
      }
      b.shake(b.mood === "tell" ? 0.6 : b.mood === "sprint" ? 0.35 : 0, dt);
      b.roll += (0 - b.roll) * ease(3, dt) * (this.on === i && this.mode === "back" ? 0 : 1);
    }
  }

  /** A freed beast swims along beside you because it wants to. */
  private comeAlong(b: Beast, dt: number) {
    if (this.mode === "glory") return;
    const c = Math.cos(this.board.yaw);
    const s = Math.sin(this.board.yaw);
    const ax = this.me.x + c * 16 - s * 13;
    const az = this.me.z + s * 16 + c * 13;
    const dx = ax - b.pos.x;
    const dz = az - b.pos.z;
    b.aim = Math.atan2(dz, dx);
    const far = Math.hypot(dx, dz);
    if (far < 12) b.aim = this.board.yaw;
    b.speed += (clamp(this.board.speed + (far - 6) * 0.5, 8, 26) - b.speed) * ease(1.5, dt);
    b.depth = toward(b.depth, 0, dt);
  }

  /** Where the hook goes on, and how fast that spot is moving. */
  ringOf(o: V3, h: Hooked): V3 {
    if (h.kind === "raider") return this.raiders[h.i].mast(o, this.land);
    if (h.kind === "iron") return sleeper.ring(this, o, h.i);
    const b = this.beasts[h.i];
    const n = b.next;
    if (n >= 0) return b.skin(o, this.f, b.shape.spikes[n].s, b.shape.spikes[n].a, 1.3);
    return b.skin(o, this.f, b.shape.length * 0.42, 0, 0.4);
  }

  private velOf(h: Hooked): V3 {
    if (h.kind === "raider") return this.raiders[h.i].vel;
    if (h.kind === "iron") return set(this.vel2, 0, 0, 0);
    return this.beasts[h.i].vel;
  }

  private look() {
    this.target = null;
    if (this.hooked || this.rope.flying > 0 || this.after >= 0) return;
    let best = 1e9;
    const { pos, yaw } = this.board;
    const consider = (kind: Hooked["kind"], i: number, bias: number) => {
      const h = { kind, i };
      const at = this.ringOf(this.side, h);
      const d = gap(at, pos);
      if (d > this.rope.reach) return;
      const off = Math.abs(wrap(yawOf(at.x - pos.x, at.z - pos.z) - yaw));
      if (off > 2.1) return;
      const score = d + off * 9 + bias;
      if (score < best) {
        best = score;
        this.target = h;
      }
    };
    for (let i = 0; i < this.beasts.length; i++) {
      const b = this.beasts[i];
      if (b.mood === "tame" || b.mood === "free" || b.shown < 0.35) continue;
      consider("beast", i, i === 0 ? 0 : 5);
    }
    for (let i = 0; i < this.raiders.length; i++)
      if (!this.raiders[i].over) consider("raider", i, -4);
    if (this.great) for (const i of sleeper.open(this)) consider("iron", i, 0);
  }

  // --- On the board -----------------------------------------------------------------

  private onBoard(hands: Hands, letGo: boolean, dt: number) {
    const { board, rope, land } = this;
    rope.wait = Math.max(0, rope.wait - dt);
    if (!rope.held) rope.strain = Math.max(0, rope.strain - ROPE.heal * dt);
    this.look();
    if (hands.hold && this.target && rope.wait <= 0 && !this.canCall) {
      this.hooked = this.target;
      this.target = null;
      rope.flying = 1e-3;
      copy(this.hook, board.pos);
      this.say({ type: "throw" });
    }
    let steer = clamp(hands.steer, -1, 1);
    this.canVault = false;
    if (this.hooked) {
      this.ringOf(this.ring, this.hooked);
      const far = gap(this.ring, board.pos);
      if (rope.flying > 0) {
        rope.flying += dt / (0.12 + far * ROPE.flight);
        const t = Math.min(1, rope.flying);
        set(
          this.hook,
          lerp(board.pos.x, this.ring.x, t),
          lerp(board.pos.y + 1.2, this.ring.y, t) + Math.sin(t * Math.PI) * far * 0.09,
          lerp(board.pos.z, this.ring.z, t),
        );
        if (rope.flying >= 1) {
          rope.flying = 0;
          rope.hold(far);
          this.say({ type: "hook", far });
        }
      }
      if (rope.held) {
        copy(this.hook, this.ring);
        const tired = this.hooked.kind === "beast" && this.beasts[this.hooked.i].mood === "winded";
        if (tired) rope.length = Math.max(ROPE.shortest, rope.length - 2.4 * dt);
        if (rope.step(board, this.ring, this.velOf(this.hooked), dt)) return this.snap();
        // A tight rope turns the nose towards what pulls it.
        const off = wrap(yawOf(this.ring.x - board.pos.x, this.ring.z - board.pos.z) - board.yaw);
        const own = 1 - Math.min(1, Math.abs(steer) * 1.6);
        steer = clamp(
          steer + clamp(off * 1.4, -0.7, 0.7) * own * clamp(rope.tension / 9, 0, 1),
          -1,
          1,
        );
        this.pullOn(this.hooked, dt);
        if (this.hooked) this.canVault = this.near(this.hooked);
      }
      if (letGo && this.hooked) {
        if (this.canVault && this.hooked.kind === "beast") return aboard.start(this, this.hooked.i);
        this.say({ type: "drop", tension: rope.tension, speed: board.speed });
        this.letGo();
      }
    } else if (letGo && board.crouch > 0.3 && board.grounded) {
      const p = board.crouch;
      board.hop(0.35 + p * 0.65);
      this.say({ type: "hop", power: p });
    }
    if (land.spec.style === "storm") this.wind();
    const landed = board.step(land, steer, hands.hold, dt);
    if (landed) this.landed(landed.clean, landed.hard, landed.air, landed.spin, hands.hold);
    if (this.mode !== "board") return;
    this.knock();
    copy(this.me, board.pos);
    this.facing = board.yaw;
    this.tally.topSpeed = Math.max(this.tally.topSpeed, board.speed);
    if (this.quest.kind === "crossing") this.course(hands, dt);
  }

  private wind() {
    const dx = apart(this.board.pos.x, EYE.x);
    const dz = apart(this.board.pos.z, EYE.z);
    const d = Math.max(20, Math.hypot(dx, dz));
    const gust = 1.4 + Math.sin(this.time * 0.7) * 0.8;
    this.board.tug((-dz / d) * gust, 0, (dx / d) * gust);
  }

  /** What pulling on something does to it. */
  private pullOn(h: Hooked, dt: number) {
    if (h.kind === "raider") {
      const r = this.raiders[h.i];
      if (r.pulled(this, dt)) this.letGo(0.3);
      return;
    }
    if (h.kind === "iron") return;
    const b = this.beasts[h.i];
    if (b.depth > 0.35) {
      // It has gone under and is taking the rope with it.
      this.rope.strain += dt * (this.gentle ? 0.28 : 0.48);
      this.board.tug(0, -4, 0);
    }
  }

  letGo(wait = 0.12) {
    this.rope.drop(wait);
    this.hooked = null;
    this.canVault = false;
  }

  private snap() {
    this.tally.snaps += 1;
    this.rope.strain = 0;
    this.letGo(ROPE.respool);
    this.say({ type: "snap" });
  }

  /** Close enough to jump across. */
  private near(h: Hooked): boolean {
    if (h.kind !== "beast") return false;
    const b = this.beasts[h.i];
    // A fresh one won't have you near it. Tire it first.
    if (b.shown < 0.6 || this.beasts[0].puff > SHY) return false;
    if (this.rope.length > 11) return false;
    return this.flank(b) < 6.5;
  }

  /** Metres from the board to the nearest bit of its side. */
  flank(b: Beast): number {
    let best = 1e9;
    const L = b.shape.length;
    for (let k = 0; k < 7; k++) {
      const s = L * (0.24 + k * 0.08);
      b.spine(this.side, s);
      const d =
        gap(this.side, this.board.pos) -
        b.shape.girth[Math.round((s / L) * (b.shape.girth.length - 1))];
      if (d < best) best = d;
    }
    return best;
  }

  private landed(clean: number, hard: number, air: number, spin: number, holding: boolean) {
    const { board } = this;
    this.say({ type: "land", clean: Math.max(0, clean), hard, air });
    this.tally.longest = Math.max(this.tally.longest, air);
    if (clean < 0 && air > 0.35 && hard > 3) {
      this.fallOff("land");
      return;
    }
    const halves = Math.round(Math.abs(spin) / Math.PI);
    if (air < 0.75 && halves === 0) return;
    if (this.hooked && halves === 0 && air < 1.2) return;
    const names: string[] = [];
    if (halves) names.push(`${halves * 180}`);
    if (holding && !this.hooked) names.push("grab");
    if (air > 1.9) names.push("big air");
    if (!names.length) names.push(clean > 0.8 ? "clean air" : "air");
    const points = Math.round((air * 60 + halves * 90 + (holding ? 30 : 0)) * (0.5 + clean * 0.7));
    this.tally.style += points;
    board.boost = clamp(board.boost + 0.18 + points / 700, 0, 1);
    this.say({ type: "trick", name: names.join(" "), points, air });
  }

  /** Off the board in a cloud of sand. */
  fallOff(why: "land" | "post" | "wave" | "bolt") {
    if (this.mode === "done") return;
    this.tally.falls += 1;
    this.letGo(0.5);
    this.say({ type: "crash", why });
    copy(this.me, this.mode === "board" ? this.board.pos : this.me);
    const { vel } = this.board;
    set(this.fall, vel.x * 0.55, Math.max(4.5, vel.y * 0.4 + 5), vel.z * 0.55);
    this.crash = 1.05;
    this.go("thrown");
  }

  /** Thrown from a back, or let go badly. */
  toss(up = 8) {
    const b = this.beasts[this.on];
    this.tally.falls += 1;
    this.say({ type: "thrown" });
    const s = this.a >= 0 ? 1 : -1;
    b.frame(this.f, this.s);
    set(
      this.fall,
      b.vel.x * 0.6 + this.f.right.x * 7 * s,
      up,
      b.vel.z * 0.6 + this.f.right.z * 7 * s,
    );
    this.crash = 1.1;
    this.go("thrown");
  }

  private tumble(dt: number) {
    const { me, fall, land } = this;
    fall.y -= RIDE.gravity * dt;
    me.x += fall.x * dt;
    me.y += fall.y * dt;
    me.z += fall.z * dt;
    const floor = land.height(me.x, me.z);
    if (me.y < floor) {
      me.y = floor;
      const k = 1 - ease(2.2, dt);
      fall.y = fall.y < -5 ? -fall.y * 0.32 : 0;
      fall.x *= k;
      fall.z *= k;
    }
    if (this.clock < this.crash || me.y > floor + 1.5) return;
    const { beast } = this;
    // Up again, facing where the trouble went.
    const wild = beast && beast.mood !== "tame" && this.quest.kind === "hunt";
    const yaw = this.great?.waking
      ? 0
      : wild
        ? yawOf(beast.pos.x - me.x, beast.pos.z - me.z)
        : flat(fall) > 1
          ? yawOf(fall.x, fall.z)
          : this.board.yaw;
    this.board.place(land, me.x, me.z, this.quest.kind === "crossing" ? 0 : yaw, 13);
    this.board.boost = 0.8;
    this.rope.wait = 0.2;
    this.go("board");
  }

  /** Solid things: posts, and the beasts' own flanks. */
  private knock() {
    const { board, land } = this;
    const { pos, vel } = board;
    const p = land.hit(pos.x, pos.y, pos.z, 0.55);
    if (p) this.bang(p);
    for (const b of this.beasts) {
      if (b.shown < 0.5 || this.mode !== "board") continue;
      const dx = pos.x - b.pos.x;
      const dz = pos.z - b.pos.z;
      if (dx * dx + dz * dz > (b.shape.length + 8) ** 2) continue;
      for (let k = 0; k < 9; k++) {
        const s = b.shape.length * (0.02 + k * 0.1);
        b.spine(this.side, s);
        const ex = pos.x - this.side.x;
        const ez = pos.z - this.side.z;
        const reach =
          b.shape.girth[
            Math.min(
              b.shape.girth.length - 1,
              Math.round((s / b.shape.length) * (b.shape.girth.length - 1)),
            )
          ] + 0.7;
        const d = Math.hypot(ex, ez);
        if (d >= reach || pos.y > this.side.y + reach) continue;
        const nx = ex / Math.max(d, 1e-3);
        const nz = ez / Math.max(d, 1e-3);
        // A soft shoulder: it moves you over, and carries you along a little.
        pos.x += nx * (reach - d) * 0.5;
        pos.z += nz * (reach - d) * 0.5;
        const into = (vel.x - b.vel.x) * nx + (vel.z - b.vel.z) * nz;
        if (into < 0) {
          vel.x -= nx * into * 1.05;
          vel.z -= nz * into * 1.05;
          if (into < -3.5) this.say({ type: "bump", hard: -into });
        }
        break;
      }
    }
  }

  private bang(p: Post) {
    const { pos, vel } = this.board;
    let nx = apart(pos.x, p.x);
    let nz = apart(pos.z, p.z);
    const d = Math.max(1e-3, Math.hypot(nx, nz));
    nx /= d;
    nz /= d;
    const into = -(vel.x * nx + vel.z * nz);
    pos.x += nx * (p.r + 0.56 - d);
    pos.z += nz * (p.r + 0.56 - d);
    if (into <= 0) return;
    if (into > 11) {
      vel.x += nx * into * 1.5;
      vel.z += nz * into * 1.5;
      this.fallOff("post");
      return;
    }
    vel.x += nx * into * 1.25;
    vel.z += nz * into * 1.25;
    this.board.yaw = wrap(yawOf(vel.x, vel.z));
    this.say({ type: "bump", hard: into });
  }

  /** Flags, and the places a board can't cross. */
  private course(hands: Hands, dt: number) {
    const { me, board } = this;
    for (const f of this.flags) {
      if (f.done || me.x < f.x) continue;
      const hit = Math.abs(me.z - f.z) < FLAG_HALF;
      f.done = hit ? 1 : 2;
      if (hit) {
        this.flagRun += 1;
        this.tally.flags += 1;
        this.tally.best = Math.max(this.tally.best, this.flagRun);
        this.tally.style += 20 * Math.min(5, this.flagRun);
        board.boost = clamp(board.boost + 0.3, 0, 1);
        this.say({ type: "flag", run: this.flagRun });
      } else this.flagRun = 0;
    }
    this.canCall = false;
    if (this.friend < 0 && this.quest.friend && this.after < 0) {
      const band = this.quest.bands?.[0];
      if (band && me.x > band.from - 95 && me.x < band.to) {
        this.canCall = true;
        this.calling = hands.hold ? this.calling + dt : 0;
        if (this.calling > 0.45 || me.x > band.from - 22) mount.call(this);
      }
    }
    if (me.x > CROSSING) this.finish();
  }

  // --- The rest of the world ----------------------------------------------------------

  private world(dt: number) {
    const { quest, me } = this;
    for (const r of this.relics) {
      if (r.got || gap(r.at, me) > 4.5) continue;
      r.got = true;
      this.say({ type: "relic", id: r.id });
    }
    // Raiders.
    const due = quest.raiders?.[this.raiderAt];
    if (
      due !== undefined &&
      this.after < 0 &&
      (quest.kind === "crossing" ? me.x > due : this.time > due) &&
      this.mode === "board"
    ) {
      this.raiderAt += 1;
      const r = new Raider(this);
      this.raiders.push(r);
      this.say({ type: "raider", at: r.pos });
    }
    for (const r of this.raiders) r.step(this, dt);
    // Lightning.
    if (quest.land.style === "storm" && this.after < 0) {
      this.boltIn -= dt;
      if (this.boltIn <= 0 && this.mode === "board") {
        this.boltIn = 5 + this.rng() * 3;
        const lead = 1.25;
        const at = v3(
          me.x + this.board.vel.x * lead + (this.rng() - 0.5) * 16,
          0,
          me.z + this.board.vel.z * lead + (this.rng() - 0.5) * 16,
        );
        at.y = this.land.height(at.x, at.z);
        this.bolts.push({ at, wait: lead });
        this.say({ type: "mark", at });
      }
    }
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i];
      b.wait -= dt;
      if (b.wait > 0) continue;
      this.bolts.splice(i, 1);
      this.say({ type: "bolt", at: b.at });
      this.fuse(b.at);
      if (this.mode === "board" && gap(b.at, this.board.pos) < 3.8) this.fallOff("bolt");
    }
  }

  /** Lightning leaves glass. */
  private fuse(at: V3) {
    const i = Math.round(at.x / 4) & 511;
    const j = Math.round(at.z / 4) & 511;
    this.land.ground[j * 512 + i] = GLASS;
  }
}
