/**
 * One call-out, in fixed steps of 1/60 s. The page sends what the player's
 * hands are doing and draws what comes back; the tests send it from pilots.
 */
import { Fire, FUELS, type Spot } from "./fire";
import { Folk } from "./folk";
import { Hose } from "./hose";
import type { DoorDef, Look, Place, PropDef, TankDef, WheelDef } from "./place";
import { type Hit, type Solid, Solids } from "./solids";
import {
  aimOf,
  clamp,
  copy,
  dist,
  dist2,
  ease,
  flat,
  hash,
  len,
  norm,
  Rng,
  turnTo,
  type Vec,
  vec,
} from "./vec";

export const DT = 1 / 60;

export const TUNING = {
  gravity: 18,
  run: 6.4,
  runGrip: 11,
  /** On a wet floor boots only half hold. */
  wetGrip: 2.6,
  airSteer: 5,
  /** The jet pointed down. */
  fly: 31,
  /** Tilt of the nozzle at full stick (tangent). */
  lean: 0.78,
  flyDrag: 1.75,
  airDrag: 0.55,
  sideDrag: 1.5,
  fall: 15,
  kick: 3.4,
  kickEvery: 0.35,
  /** Kick of the jet when it is fighting the fire. */
  spray: 15,
  sprayGround: 17,
  whirl: 21,
  whirlLasts: 2.1,
  thrash: 26,
  /** Pressure used per second, out of 1. */
  flyUse: 0.29,
  sprayUse: 0.1,
  whirlUse: 0.4,
  refill: 1.15,
  drip: 0.05,
  /** What is left of the push when the pressure is gone. */
  limp: 0.42,
  /** Water. */
  water: 25,
  waterFall: 12,
  waterLife: 1.25,
  burnHeat: 0.62,
  burnCool: 0.42,
  grab: 1.45,
  throwOut: 10,
  throwUp: 5.5,
  blanket: 1.75,
  hand: 2.7,
  bounce: 13.5,
} as const;

export const BODY = { r: 0.32, low: 0.34, high: 0.78, hand: 0.62 } as const;

export interface Input {
  /** Stick: right and forward as the camera sees it, -1 to 1. */
  x: number;
  y: number;
  yaw: number;
  pitch: number;
  fly: boolean;
  spray: boolean;
  whirl: boolean;
  toss: boolean;
}

export const idle = (): Input => ({
  x: 0,
  y: 0,
  yaw: 0,
  pitch: 0,
  fly: false,
  spray: false,
  whirl: false,
  toss: false,
});

export interface Parcel {
  p: Vec;
  v: Vec;
  age: number;
  live: boolean;
  foam: boolean;
  /** 0 spray, 1 fly, 2 let loose. */
  from: number;
  /** Counts up; neighbours in number were neighbours in the jet. */
  n: number;
}

export interface Door {
  def: DoorDef;
  open: boolean;
  /** 0 shut, 1 open: eased for the picture. */
  swing: number;
  shut: Solid;
  leaf: Solid;
  push: number;
  rooms: number[];
}

export interface Wheel {
  def: WheelDef;
  turn: number;
  done: boolean;
}

export interface Tank {
  def: TankDef;
  p: Vec;
  hits: number;
  /** Seconds since it was let go, or -1. */
  gone: number;
  leg: number;
}

export interface Loose {
  model: string;
  name?: string;
  tint?: string;
  p: Vec;
  v: Vec;
  r: number;
  heavy: number;
  yaw: number;
  /** Turned about x and z by rolling. */
  roll: Vec;
  spin: Vec;
  awake: boolean;
}

export interface Shove {
  name: string;
  model: string;
  solid: Solid;
  v: Vec;
  yaw: number;
  heavy: number;
  goal?: { at: Vec; r: number };
  home: boolean;
}

export interface Mover {
  name: string;
  solids: Solid[];
  from: Vec[];
  path: Vec[];
  speed: number;
  rest: number;
  leg: number;
  along: number;
  still: number;
  going: boolean;
  waits: boolean;
  /** Where it is now, from its first point. */
  at: Vec;
  model?: string;
}

export interface Shell {
  at: Vec;
  spot: Spot;
  fuse: number;
  power: number;
  colour: string;
  gone: boolean;
}

export type GameEvent =
  | { do: "kick" | "land" | "bump" | "step"; p: Vec; hard: number }
  | { do: "couple" | "snag"; p: Vec }
  | { do: "splash"; p: Vec; n: Vec; solid: Solid | null; foam: boolean }
  | { do: "steam"; p: Vec; much: number }
  | { do: "catch" | "out" | "back" | "spit"; p: Vec }
  | { do: "yow" | "thrash" | "fell" | "again"; p: Vec }
  | { do: "grab" | "toss" | "safe" | "caught" | "tumble" | "cross" | "found"; folk: Folk }
  | { do: "bounce"; p: Vec }
  | { do: "door"; p: Vec; open: boolean }
  | { do: "backdraft"; p: Vec; n: Vec }
  | { do: "smash"; p: Vec; solid: Solid }
  | { do: "wheel"; p: Vec }
  | { do: "drench"; p: Vec }
  | { do: "groan" | "crash"; p: Vec; name: string }
  | { do: "bang"; p: Vec; power: number; colour: string }
  | { do: "foam" | "sneeze" | "cold"; p: Vec }
  | { do: "bread" | "content" | "wave"; p: Vec }
  | { do: "say"; who: string; text: string }
  | { do: "glimpse"; n: number }
  | { do: "won" | "lost" };

export interface Result {
  time: number;
  /** Share of the place still standing. */
  kept: number;
  cross: number;
  /** Tossed and caught. */
  catches: number;
  tortoise: boolean;
  /** 0 to 3 brass helmets. */
  brass: number;
}

/** Under this it is past saving. */
const LOST_AT = 0.06;

export class Game {
  readonly place: Place;
  solids = new Solids();
  fire: Fire;
  hose: Hose;
  rng: Rng;
  time = 0;
  tick = 0;
  phase: "play" | "won" | "lost" = "play";
  events: GameEvent[] = [];

  // --- You
  p: Vec;
  v = vec();
  /** Which way you face. */
  yaw: number;
  grounded = false;
  ground: Solid | null = null;
  air = 0;
  pressure = 1;
  heat = 0;
  soot = 0;
  wet = 0;
  foam = 0;
  /** The nozzle: the way water leaves it. */
  nozzle = vec(0, -1, 0);
  /** 0 to 1, how hard it is blowing. */
  jet = 0;
  mode: "off" | "fly" | "spray" | "whirl" | "thrash" = "off";
  whirl = 0;
  thrash = 0;
  /** Counts down while you are being fetched back. */
  gone = 0;
  look = { yaw: 0, pitch: 0 };
  target = vec();
  wall = vec();
  walled = 0;
  held: Folk[] = [];
  bread: "none" | "held" | "given" = "none";
  hydrant = 0;
  private kickWait = 0;
  private grabWait = 0;
  private spin = 0;
  private was: Input = idle();
  yows = 0;
  falls = 0;

  // --- The place
  parcels: Parcel[] = [];
  private nextParcel = 0;
  private count = 0;
  folk: Folk[] = [];
  crew: { p: Vec; along: number; yaw: number; squash: number };
  doors: Door[] = [];
  wheels: Wheel[] = [];
  tanks: Tank[] = [];
  loose: Loose[] = [];
  shoves: Shove[] = [];
  movers: Mover[] = [];
  shells: Shell[] = [];
  weak: { solid: Solid; name: string; load: number; holds: number; fell: boolean }[] = [];
  sprinkle: { lo: Vec; hi: Vec; left: number }[] = [];
  foams: { p: Vec; taken: boolean }[] = [];
  glimpses: { n: number; seen: boolean; t: number }[] = [];
  props: PropDef[];
  looks: Look[] = [];
  glass = new Map<number, number>();
  names = new Map<string, Solid>();
  gust = vec();
  catches = 0;
  /** Finale: how warm the little one is. */
  warmth = 1;
  private said = new Set<number>();
  private hit: Hit = { t: 0, n: vec(), solid: null as unknown as Solid };
  private endWait = 0;
  waves = 0;

  constructor(place: Place) {
    this.place = place;
    this.rng = new Rng(hash(place.id));
    this.fire = new Fire(place.rooms, place.wind, this.rng, place.pace);
    this.props = place.props;
    for (const d of place.solids) {
      const s = this.solids.add({
        shape: d.shape,
        c: { ...d.c },
        h: { ...d.h },
        yaw: d.yaw,
        tip: d.tip,
        belt: d.belt,
        thin: d.thin,
      });
      this.looks.push(d.look);
      if (d.name) this.names.set(d.name, s);
      if (d.glass) this.glass.set(s.id, 0);
    }
    for (const def of place.doors) this.doors.push(this.hang(def));
    for (const def of place.movers) {
      const solids = def.solids.map((q) => {
        const s = this.solids.add({
          shape: "box",
          c: { ...q.c },
          h: { ...q.h },
          yaw: 0,
          tip: 0,
          moving: true,
        });
        this.looks.push(q.look);
        return s;
      });
      this.movers.push({
        name: def.name,
        solids,
        from: solids.map((s) => ({ ...s.c })),
        path: def.path,
        speed: def.speed,
        rest: def.rest,
        leg: 0,
        along: 0,
        still: 0,
        going: !def.waits,
        waits: !!def.waits,
        at: vec(),
        model: def.model,
      });
    }
    for (const d of place.push) {
      const solid = this.solids.add({
        shape: "box",
        c: { ...d.at },
        h: { ...d.h },
        yaw: d.yaw,
        tip: 0,
        moving: true,
      });
      this.looks.push({ mat: "painted", unseen: true });
      this.shoves.push({
        name: d.name,
        model: d.model,
        solid,
        v: vec(),
        yaw: d.yaw,
        heavy: d.heavy,
        goal: d.goal,
        home: false,
      });
    }
    this.scatter();
    for (const s of place.shells) {
      const spot = this.fire.add({ ...s.at }, vec(0, 1, 0), "powder", -1, this.shells.length);
      this.shells.push({
        at: s.at,
        spot,
        fuse: s.fuse,
        power: s.power,
        colour: s.colour,
        gone: false,
      });
    }
    this.fire.link((a, b) => this.solids.clear(a, b));
    for (const f of place.fires)
      this.fire.around(f.at, f.r, (s) => {
        if (s.shell < 0) this.fire.light(s, 0.75);
      });
    if (!place.scene) this.fire.foresee(place.waves.map((w) => ({ time: w.time, fires: w.fires })));
    this.fire.step(0);
    for (const d of place.weak) {
      const solid = this.names.get(d.solid);
      if (!solid) throw new Error(`${place.id}: no floor called ${d.solid}`);
      this.weak.push({ solid, name: d.solid, load: 0, holds: d.holds, fell: false });
    }
    this.folk = place.folk.map((d, i) => new Folk(i, d));
    this.loose = place.loose.map((d) => ({
      model: d.model,
      name: d.name,
      tint: d.tint,
      p: { ...d.at },
      v: vec(),
      r: d.r,
      heavy: d.heavy,
      yaw: d.yaw ?? 0,
      roll: vec(),
      spin: vec(),
      awake: false,
    }));
    this.wheels = place.wheels.map((def) => ({ def, turn: 0, done: false }));
    this.tanks = place.tanks.map((def) => ({ def, p: { ...def.at }, hits: 0, gone: -1, leg: 0 }));
    this.foams = place.foam.map((p) => ({ p, taken: false }));
    this.glimpses = place.glimpses.map((_, n) => ({ n, seen: false, t: -1 }));
    this.p = { ...place.start.at };
    this.yaw = place.start.yaw;
    this.look.yaw = place.start.yaw;
    this.crew = { p: { ...place.blanket[0] }, along: 0, yaw: 0, squash: 0 };
    Object.assign(this.crew, this.onTrack(this.p));
    this.crew.along += 4;
    this.crew.p = this.trackPoint(this.crew.along);
    this.hose = new Hose(this.solids);
    this.hose.couple(this.hosePoint(0), place.hydrants[0].hose, this.waist());
    for (let i = 0; i < 110; i++)
      this.parcels.push({ p: vec(), v: vec(), age: 0, live: false, foam: false, from: 0, n: 0 });
  }

  // --- Building it ---------------------------------------------------------

  private hang(def: DoorDef): Door {
    const h = vec(def.wide / 2, def.tall / 2, 0.06);
    const mid = (yaw: number) =>
      vec(
        def.at.x + (Math.cos(yaw) * def.wide) / 2,
        def.at.y + def.tall / 2,
        def.at.z - (Math.sin(yaw) * def.wide) / 2,
      );
    const shut = this.solids.add({ shape: "box", c: mid(def.yaw), h, yaw: def.yaw, tip: 0 });
    const wide = def.yaw - 1.75;
    const leaf = this.solids.add({
      shape: "box",
      c: mid(wide),
      h: { ...h },
      yaw: wide,
      tip: 0,
      thin: true,
    });
    this.looks.push({ mat: "painted", unseen: true }, { mat: "painted", unseen: true });
    shut.off = def.open;
    leaf.off = !def.open;
    const rooms = def.rooms.map((n) => this.fire.rooms.findIndex((r) => r.name === n));
    if (def.open) for (const r of rooms) if (r >= 0) this.fire.rooms[r].open += 0.5;
    return { def, open: def.open, swing: def.open ? 1 : 0, shut, leaf, push: 0, rooms };
  }

  /** Put spots of fuel over everything that can burn. */
  private scatter() {
    const gap = 1.25;
    const probe = vec();
    this.place.solids.forEach((d, id) => {
      if (!d.fuel) return;
      const s = this.solids.list[id];
      const { m, h, c } = s;
      const put = (lx: number, ly: number, lz: number, nx: number, ny: number, nz: number) => {
        const n = vec(
          m[0] * nx + m[1] * ny + m[2] * nz,
          m[3] * nx + m[4] * ny + m[5] * nz,
          m[6] * nx + m[7] * ny + m[8] * nz,
        );
        const p = vec(
          c.x + m[0] * lx + m[1] * ly + m[2] * lz,
          c.y + m[3] * lx + m[4] * ly + m[5] * lz,
          c.z + m[6] * lx + m[7] * ly + m[8] * lz,
        );
        // Not where something else covers it.
        probe.x = p.x + n.x * 0.2;
        probe.y = p.y + n.y * 0.2;
        probe.z = p.z + n.z * 0.2;
        if (this.solids.blocked(probe, 0.08)) return;
        this.fire.add(p, n, d.fuel!, id);
      };
      if (d.shape === "cyl") {
        const around = Math.max(3, Math.round((Math.PI * 2 * h.x) / gap));
        const rows = Math.max(1, Math.round((h.y * 2) / gap));
        for (let i = 0; i < around; i++)
          for (let j = 0; j < rows; j++) {
            const a = ((i + (j % 2) / 2) / around) * Math.PI * 2;
            put(
              Math.cos(a) * h.x,
              -h.y + ((j + 0.5) / rows) * h.y * 2,
              Math.sin(a) * h.x,
              Math.cos(a),
              0,
              Math.sin(a),
            );
          }
        put(0, h.y, 0, 0, 1, 0);
        return;
      }
      const sides = d.burns ?? "xXYzZ";
      const face = (
        a: number,
        b: number,
        f: (u: number, v: number) => [number, number, number],
        n: [number, number, number],
      ) => {
        const i1 = Math.max(1, Math.round((a * 2) / gap));
        const j1 = Math.max(1, Math.round((b * 2) / gap));
        for (let i = 0; i < i1; i++)
          for (let j = 0; j < j1; j++) {
            const u = -a + ((i + 0.5) / i1) * a * 2;
            const v = -b + ((j + 0.5) / j1) * b * 2;
            const [x, y, z] = f(u, v);
            put(x, y, z, n[0], n[1], n[2]);
          }
      };
      const thick = (v: number) => v > 0.12;
      if (sides.includes("Y")) face(h.x, h.z, (u, v) => [u, h.y, v], [0, 1, 0]);
      if (sides.includes("y")) face(h.x, h.z, (u, v) => [u, -h.y, v], [0, -1, 0]);
      if (sides.includes("X") && thick(h.y) && thick(h.z))
        face(h.y, h.z, (u, v) => [h.x, u, v], [1, 0, 0]);
      if (sides.includes("x") && thick(h.y) && thick(h.z))
        face(h.y, h.z, (u, v) => [-h.x, u, v], [-1, 0, 0]);
      if (sides.includes("Z") && thick(h.x) && thick(h.y))
        face(h.x, h.y, (u, v) => [u, v, h.z], [0, 0, 1]);
      if (sides.includes("z") && thick(h.x) && thick(h.y))
        face(h.x, h.y, (u, v) => [u, v, -h.z], [0, 0, -1]);
    });
  }

  // --- Handy ---------------------------------------------------------------

  private tip = vec();
  waist(): Vec {
    return Object.assign(this.tip, { x: this.p.x, y: this.p.y + 0.5, z: this.p.z });
  }

  hosePoint(i: number): Vec {
    const { at } = this.place.hydrants[i];
    return vec(at.x, at.y + 0.6, at.z);
  }

  private emit(e: GameEvent) {
    this.events.push(e);
  }

  say(on: string, n?: number) {
    this.place.lines.forEach((l, i) => {
      if (l.on !== on || this.said.has(i)) return;
      if (n !== undefined && l.n !== undefined && n < l.n) return;
      if (on === "near" && l.at && dist(this.p, l.at) > (l.r ?? 6)) return;
      this.said.add(i);
      this.emit({ do: "say", who: l.who, text: l.text });
    });
  }

  /** Nearest spot on the blanket's track to p. */
  onTrack(p: Vec): { p: Vec; along: number } {
    const t = this.place.blanket;
    let best = 1e9;
    let at = 0;
    let q = t[0];
    let run = 0;
    for (let i = 0; i < t.length - 1; i++) {
      const a = t[i];
      const b = t[i + 1];
      const l = dist(a, b);
      const u = clamp(
        ((p.x - a.x) * (b.x - a.x) + (p.z - a.z) * (b.z - a.z)) /
          Math.max(1e-6, (b.x - a.x) ** 2 + (b.z - a.z) ** 2),
        0,
        1,
      );
      const w = vec(a.x + (b.x - a.x) * u, a.y + (b.y - a.y) * u, a.z + (b.z - a.z) * u);
      const d = flat(w, p);
      if (d < best) {
        best = d;
        q = w;
        at = run + l * u;
      }
      run += l;
    }
    return { p: { ...q }, along: at };
  }

  private trackPoint(along: number): Vec {
    const t = this.place.blanket;
    let left = along;
    for (let i = 0; i < t.length - 1; i++) {
      const l = dist(t[i], t[i + 1]);
      if (left <= l) {
        const u = l > 0 ? left / l : 0;
        return vec(
          t[i].x + (t[i + 1].x - t[i].x) * u,
          t[i].y + (t[i + 1].y - t[i].y) * u,
          t[i].z + (t[i + 1].z - t[i].z) * u,
        );
      }
      left -= l;
    }
    return { ...t[t.length - 1] };
  }

  /** Still to be got out (the tortoise is extra). */
  waiting(): Folk[] {
    return this.folk.filter((f) => !f.out && !f.def.secret);
  }

  // --- One step ------------------------------------------------------------

  step(input: Input) {
    if (this.phase !== "play") return;
    this.tick++;
    this.time += DT;
    if (this.tick === 1) this.say("start");
    this.moveThings();
    if (this.gone > 0) {
      this.gone -= DT;
      this.jet = 0;
      this.mode = "off";
      if (this.gone <= 0) this.back();
    } else this.you(input);
    this.water();
    this.people(input);
    this.roll();
    if (this.tick % 6 === 0) this.burn();
    this.ending();
    Object.assign(this.was, input);
  }

  private back() {
    const h = this.place.hydrants[this.hydrant];
    this.p = vec(h.at.x, h.at.y + 1.5, h.at.z);
    this.solids.push(this.p, BODY.r);
    // Set down beside it, not inside it.
    this.p.x += 0.9;
    this.v = vec(0, 2, 0);
    this.heat = 0;
    this.pressure = 1;
    this.thrash = 0;
    this.whirl = 0;
    this.hose.couple(this.hosePoint(this.hydrant), h.hose, this.waist());
    this.emit({ do: "again", p: { ...this.p } });
  }

  private you(inp: Input) {
    const T = TUNING;
    const { p, v } = this;
    this.look.yaw = inp.yaw;
    this.look.pitch = inp.pitch;
    this.kickWait -= DT;
    this.grabWait -= DT;
    const sin = Math.sin(inp.yaw);
    const cos = Math.cos(inp.yaw);
    let sx = inp.x;
    let sy = inp.y;
    const sl = Math.hypot(sx, sy);
    if (sl > 1) {
      sx /= sl;
      sy /= sl;
    }
    // Stick, out in the world.
    const wx = sx * cos - sy * sin;
    const wz = -sx * sin - sy * cos;
    const push = Math.min(1, sl);
    this.push.x = wx;
    this.push.z = wz;

    let mode: Game["mode"] = "off";
    if (this.thrash > 0) {
      this.thrash -= DT;
      mode = "thrash";
    } else if (this.whirl > 0 && inp.whirl && this.held.length === 0) {
      this.whirl -= DT;
      mode = "whirl";
      if (this.whirl <= 0) {
        // Held on too long: now it has you.
        this.thrash = 0.75;
        this.emit({ do: "thrash", p: { ...p } });
      }
    } else if (inp.whirl && !this.was.whirl && this.held.length === 0 && this.pressure > 0.25) {
      this.whirl = T.whirlLasts;
      mode = "whirl";
    } else if (inp.fly) mode = "fly";
    else if (inp.spray) mode = "spray";
    if (mode !== "whirl") this.whirl = 0;

    const full = clamp(this.pressure / 0.14, T.limp, 1);
    this.jet = ease(this.jet, mode === "off" ? 0 : full, mode === "off" ? 22 : 16, DT);

    // Where the nozzle points.
    const n = this.nozzle;
    if (mode === "fly") {
      const w = vec(-wx * T.lean * push, -1, -wz * T.lean * push);
      norm(w);
      this.swing(w, 17);
    } else if (mode === "spray") {
      this.aim(inp.yaw, inp.pitch);
      const w = this.launch(this.target);
      this.swing(w, 26);
    } else if (mode === "whirl" || mode === "thrash") {
      this.spin += DT * (mode === "whirl" ? 15 : 19);
      const wild = mode === "thrash" ? 0.9 : 0.35;
      n.x = Math.cos(this.spin) * 0.8 + (this.rng.next() - 0.5) * wild;
      n.z = Math.sin(this.spin) * 0.8 + (this.rng.next() - 0.5) * wild;
      n.y = -0.62 + Math.sin(this.spin * 0.7) * 0.3;
      norm(n);
    } else if (sl > 0.1) this.swing(norm(vec(wx, -0.7, wz)), 6);

    // Pressure.
    if (mode === "fly") this.pressure -= T.flyUse * DT;
    else if (mode === "whirl" || mode === "thrash") this.pressure -= T.whirlUse * DT;
    else if (mode === "spray" && !this.grounded) this.pressure -= T.sprayUse * DT;
    if (this.grounded && mode !== "fly" && mode !== "whirl") this.pressure += T.refill * DT;
    else if (mode === "off") this.pressure += T.drip * DT;
    this.pressure = clamp(this.pressure, 0, 1);

    // Forces.
    let load = 1;
    for (const f of this.held) load *= f.stats.weight;
    const on = this.jet * load;
    let ay = -T.gravity;
    let ax = 0;
    let az = 0;
    if (mode === "fly") {
      const under = p.y - this.solids.floor(vec(p.x, p.y + 0.4, p.z), 3.4);
      const cushion = under < 3 ? 1 + 0.22 * (1 - under / 3) : 1;
      const f = T.fly * on * cushion;
      ax -= n.x * f;
      ay -= n.y * f;
      az -= n.z * f;
      if (!this.was.fly && this.kickWait <= 0 && this.pressure > 0.08) {
        this.kickWait = T.kickEvery;
        v.y = Math.max(v.y, 0) * 0.55 + T.kick * load + (this.grounded ? 1.2 : 0);
        v.x += wx * push * 1.6;
        v.z += wz * push * 1.6;
        this.pressure -= 0.03;
        this.emit({ do: "kick", p: { ...p }, hard: this.grounded ? 1 : 0.6 });
      }
    } else if (mode === "spray") {
      const f = (this.grounded ? T.sprayGround : T.spray) * on;
      ax -= n.x * f;
      ay -= n.y * f * 1.25;
      az -= n.z * f;
    } else if (mode === "whirl") {
      ay += T.whirl * on;
      ax += wx * push * 11 - n.x * 5;
      az += wz * push * 11 - n.z * 5;
    } else if (mode === "thrash") {
      ax -= n.x * T.thrash * 0.8;
      ay += T.gravity * 0.85 + Math.sin(this.spin * 1.3) * 9;
      az -= n.z * T.thrash * 0.8;
    }

    const wetFloor = this.floorWet();
    if (this.grounded) {
      const grip = (wetFloor > 0.35 ? T.wetGrip : T.runGrip) * (mode === "spray" ? 0.6 : 1);
      const slow = mode === "spray" ? 0.75 : 1;
      const belt = this.ground?.belt;
      const bx = (belt?.x ?? 0) + (this.ground?.v?.x ?? 0);
      const bz = (belt?.z ?? 0) + (this.ground?.v?.z ?? 0);
      const k = 1 - Math.exp(-grip * DT);
      v.x += (wx * T.run * slow * load + bx - v.x) * k;
      v.z += (wz * T.run * slow * load + bz - v.z) * k;
      v.x += ax * DT;
      v.z += az * DT;
      this.air = 0;
    } else {
      this.air += DT;
      const own = mode === "fly" ? 0 : T.airSteer;
      const h = this.place.gusts.length > 0 && p.y > this.place.gusts[0].above ? 1 : 0;
      v.x += (ax + wx * own + this.gust.x * h) * DT;
      v.z += (az + wz * own + this.gust.z * h) * DT;
      const drag = mode === "fly" ? T.sideDrag : T.airDrag;
      const k = Math.exp(-drag * DT);
      v.x *= k;
      v.z *= k;
    }
    v.y += ay * DT;
    if (mode === "fly" || mode === "whirl") v.y *= Math.exp(-T.flyDrag * DT * (v.y > 0 ? 1 : 0.4));
    if (v.y < -T.fall) v.y = -T.fall;
    // Sliding down a wall with your boots against it.
    if (
      this.walled > 0 &&
      !this.grounded &&
      v.y < -3.2 &&
      wx * this.wall.x + wz * this.wall.z < -0.3
    ) {
      v.y = ease(v.y, -3.2, 9, DT);
      this.pressure = Math.min(1, this.pressure + 0.12 * DT);
    }

    this.moveYou();
    const s = Math.hypot(v.x, v.z);
    if (mode === "spray") this.yaw += turnTo(this.yaw, inp.yaw) * (1 - Math.exp(-14 * DT));
    else if (sl > 0.15)
      this.yaw += turnTo(this.yaw, Math.atan2(-wx, -wz)) * (1 - Math.exp(-11 * DT));
    else if (s > 2.5 && !this.grounded)
      this.yaw += turnTo(this.yaw, Math.atan2(-v.x, -v.z)) * (1 - Math.exp(-3 * DT));

    // Hose, and the next hydrant.
    this.hose.follow(this.waist());
    if (this.hose.hold(this.tip, v)) {
      p.x = this.tip.x;
      p.y = this.tip.y - 0.5;
      p.z = this.tip.z;
      // Round one corner too many: the line pops off and they run you another.
      if (sl > 0.3 || inp.fly) this.tug += DT;
      if (this.tug > 1.3 && this.hose.bends.length > 2) this.reline();
    } else this.tug = Math.max(0, this.tug - DT * 0.12);
    this.place.hydrants.forEach((h, i) => {
      if (i === this.hydrant || dist(h.at, p) > 1.7) return;
      this.hydrant = i;
      this.pressure = 1;
      this.hose.couple(this.hosePoint(i), h.hose, this.waist());
      this.emit({ do: "couple", p: { ...h.at } });
    });
    for (const f of this.foams)
      if (!f.taken && dist(f.p, p) < 1.5) {
        f.taken = true;
        this.foam = 40;
        this.emit({ do: "foam", p: { ...f.p } });
      }

    this.hot();
    if (mode !== "off" && mode !== "thrash") {
      if (this.foam > 0) this.foam = Math.max(0, this.foam - DT);
    }
    if (mode !== "off") {
      this.squirt(mode === "fly" ? 1 : mode === "spray" ? 0 : 2);
      if (mode === "whirl" || mode === "thrash") this.squirt(2);
    }
    const { lo, hi, sea } = this.place;
    if (
      p.y < (sea ?? lo.y - 4) ||
      p.x < lo.x - 6 ||
      p.x > hi.x + 6 ||
      p.z < lo.z - 6 ||
      p.z > hi.z + 6
    ) {
      this.falls++;
      this.gone = 0.95;
      this.emit({ do: "fell", p: { ...p } });
    }
    this.say("near");
  }

  tug = 0;

  private reline() {
    this.tug = 0;
    let best = this.hydrant;
    let near = 1e9;
    this.place.hydrants.forEach((h, i) => {
      const d = dist(h.at, this.p);
      if (d < near) {
        near = d;
        best = i;
      }
    });
    this.hydrant = best;
    this.pressure = Math.min(this.pressure, 0.35);
    this.hose.couple(this.hosePoint(best), this.place.hydrants[best].hose, this.waist());
    this.emit({ do: "snag", p: { ...this.p } });
  }

  private swing(w: Vec, rate: number) {
    const k = 1 - Math.exp(-rate * DT);
    const n = this.nozzle;
    n.x += (w.x - n.x) * k;
    n.y += (w.y - n.y) * k;
    n.z += (w.z - n.z) * k;
    norm(n);
  }

  /** What the middle of the picture is on. */
  aim(yaw: number, pitch: number): Vec {
    const eye = eyeOf(this.p, yaw, pitch, 0.35);
    const d = aimOf(yaw, pitch);
    // Start level with you, so a wall behind you is not in the way.
    eye.x += d.x * 4.3;
    eye.y += d.y * 4.3;
    eye.z += d.z * 4.3;
    const far = 24;
    const t = this.solids.ray(eye, d, far, this.hit) ? this.hit.t : far;
    this.target.x = eye.x + d.x * t;
    this.target.y = eye.y + d.y * t;
    this.target.z = eye.z + d.z * t;
    this.help(eye, d);
    return this.target;
  }

  /** How far off a flame you may look and still hit it, radians. 0 for no help. */
  forgive = 0.16;
  /** The flame the water is being nudged towards. */
  locked: Spot | null = null;
  private seen = vec();

  private help(eye: Vec, d: Vec) {
    this.locked = null;
    if (this.forgive <= 0) return;
    const hand = this.hand();
    let first: Spot | null = null;
    let next: Spot | null = null;
    let best = this.forgive;
    for (const s of this.fire.spots) {
      if (s.flame <= 0 && !(s.burnt && s.heat > 0.5 && s.wet < 0.3 && s.left > 0)) continue;
      const x = s.p.x - eye.x;
      const y = s.p.y + 0.3 - eye.y;
      const z = s.p.z - eye.z;
      const l2 = x * x + y * y + z * z;
      if (l2 > 260) continue;
      const along = x * d.x + y * d.y + z * d.z;
      if (along < 0.4) continue;
      const off = Math.sqrt(Math.max(0, l2 - along * along));
      // Near things look bigger.
      const a = Math.atan2(Math.max(0, off - 0.5), along) + (s.flame <= 0 ? 0.05 : 0);
      if (a < best) {
        best = a;
        next = first;
        first = s;
      }
    }
    for (const s of [first, next] as (Spot | null)[]) {
      if (!s) continue;
      const q = this.seen;
      q.x = s.p.x + s.n.x * 0.3;
      q.y = s.p.y + s.n.y * 0.3;
      q.z = s.p.z + s.n.z * 0.3;
      if (!this.solids.clear(hand, q)) continue;
      this.locked = s;
      this.target.x = s.p.x;
      this.target.y = s.p.y + 0.12;
      this.target.z = s.p.z;
      return;
    }
  }

  private from = vec();
  hand(): Vec {
    return Object.assign(this.from, { x: this.p.x, y: this.p.y + BODY.hand, z: this.p.z });
  }

  /** Which way to point so that the arc of water lands on t. */
  launch(t: Vec): Vec {
    const o = this.hand();
    const dx = t.x - o.x;
    const dz = t.z - o.z;
    const dy = t.y - o.y;
    const d = Math.hypot(dx, dz);
    const s2 = TUNING.water * TUNING.water;
    const g = TUNING.waterFall;
    if (d < 0.4) return norm(vec(dx, dy, dz));
    const q = s2 * s2 - g * (g * d * d + 2 * dy * s2);
    const tan = q > 0 ? (s2 - Math.sqrt(q)) / (g * d) : 1;
    return norm(vec(dx / d, tan, dz / d));
  }

  private floorWet(): number {
    let w = 0;
    if (!this.grounded) return 0;
    const k = this.puddleKey(this.p);
    w = this.puddles.get(k) ?? 0;
    return w;
  }

  /** Wet floor, by metre squares. */
  puddles = new Map<number, number>();
  puddleKey(p: Vec) {
    return (
      (Math.floor(p.x) + 512) * 1048576 +
      (Math.floor((p.y + 0.3) / 2) + 512) * 1024 +
      (Math.floor(p.z) + 512)
    );
  }

  private moveYou() {
    const { p, v } = this;
    const speed = len(v) * DT;
    const parts = Math.max(1, Math.ceil(speed / 0.2));
    const wasGrounded = this.grounded;
    let ground = false;
    let on: Solid | null = null;
    this.walled = Math.max(0, this.walled - DT);
    const ball = vec();
    const fall = v.y;
    for (let i = 0; i < parts; i++) {
      p.x += (v.x * DT) / parts;
      p.y += (v.y * DT) / parts;
      p.z += (v.z * DT) / parts;
      for (const h of [BODY.low, BODY.high]) {
        ball.x = p.x;
        ball.y = p.y + h;
        ball.z = p.z;
        this.solids.push(ball, BODY.r, (n, s) => {
          if (this.glass.has(s.id)) {
            const hard = Math.abs(v.x * n.x + v.y * n.y + v.z * n.z);
            const lean = (this.glass.get(s.id) ?? 0) + 14 * DT;
            this.glass.set(s.id, lean);
            if (hard > 2.3 || lean > 14) {
              this.smash(s, 0);
              return;
            }
          }
          const door = this.doorOf(s);
          if (door && !door.open && !door.def.shut) {
            door.push += DT * 3;
            if (door.push > 0.25) this.openDoor(door);
          }
          const shove = this.shoves.find((q) => q.solid === s);
          if (shove && n.y < 0.5) {
            shove.v.x -= (n.x * 9 * DT) / shove.heavy;
            shove.v.z -= (n.z * 9 * DT) / shove.heavy;
          }
          const w = v.x * n.x + v.y * n.y + v.z * n.z;
          if (n.y > 0.55) {
            ground = true;
            on = s;
          } else if (Math.abs(n.y) < 0.4) {
            copy(this.wall, n);
            this.walled = 0.12;
          }
          if (w < 0) {
            if (w < -6 && n.y < 0.55) this.emit({ do: "bump", p: { ...p }, hard: -w });
            v.x -= n.x * w;
            v.y -= n.y * w;
            v.z -= n.z * w;
          }
        });
        p.x = ball.x;
        p.y = ball.y - h;
        p.z = ball.z;
      }
    }
    // Stay on the ground going down steps.
    if (!ground && wasGrounded && v.y <= 0.5 && this.mode !== "fly") {
      const f = this.solids.floor(vec(p.x, p.y + 0.3, p.z), 0.65);
      if (f > Number.NEGATIVE_INFINITY && f < p.y + 0.02) {
        p.y = f;
        ground = true;
        on = this.ground;
        v.y = 0;
      }
    }
    if (ground && !wasGrounded && fall < -2) this.emit({ do: "land", p: { ...p }, hard: -fall });
    this.grounded = ground;
    if (ground) this.ground = on;
    if (ground && on && (on as Solid).moving) {
      const s = on as Solid;
      p.y += (s.v?.y ?? 0) * DT;
    }
    // Running at something no higher than you are: over it, without thinking.
    if (
      ground &&
      this.walled > 0.05 &&
      this.push.x * this.wall.x + this.push.z * this.wall.z < -0.45
    ) {
      const x = p.x - this.wall.x * 0.55;
      const z = p.z - this.wall.z * 0.55;
      let up = 0;
      for (const h of [0.45, 0.75, 1.05])
        if (
          !this.solids.blocked(vec(x, p.y + h + BODY.low, z), 0.27) &&
          !this.solids.blocked(vec(x, p.y + h + BODY.high, z), 0.27)
        ) {
          up = h;
          break;
        }
      if (up > 0) {
        v.y = Math.sqrt(2 * TUNING.gravity * (up + 0.12));
        this.grounded = false;
        this.emit({ do: "kick", p: { ...p }, hard: 0.25 });
      }
    }
    // The blanket works for you too.
    if (
      !ground &&
      v.y < -4 &&
      flat(p, this.crew.p) < 1.7 &&
      p.y > this.crew.p.y + 0.2 &&
      p.y < this.crew.p.y + 1.25
    ) {
      v.y = TUNING.bounce;
      this.pressure = 1;
      this.crew.squash = 1;
      this.emit({ do: "bounce", p: { ...p } });
    }
  }

  /** Which way the stick pushes, out in the world. */
  private push = vec();

  private hot() {
    const T = TUNING;
    const h = this.fire.warmth(vec(this.p.x, this.p.y + 0.4, this.p.z), 1.35);
    this.wet = Math.max(0, this.wet - DT * 0.12);
    if (h > 0.05 && this.thrash <= 0) this.heat += h * T.burnHeat * (1 - this.wet * 0.45) * DT;
    else this.heat = Math.max(0, this.heat - T.burnCool * DT);
    if (this.heat < 1) return;
    // Trousers alight. The hose gets away from you.
    this.heat = 0.25;
    this.yows++;
    this.soot = Math.min(1, this.soot + 0.3);
    this.thrash = 0.9;
    this.v.y = Math.max(this.v.y, 7);
    this.pressure = Math.max(this.pressure, 0.5);
    this.emit({ do: "yow", p: { ...this.p } });
  }

  private squirt(from: number) {
    if (from !== 2 && this.tick % 1 !== 0) return;
    const q = this.parcels[this.nextParcel];
    this.nextParcel = (this.nextParcel + 1) % this.parcels.length;
    const n = this.nozzle;
    const o = this.hand();
    const s = TUNING.water * (0.55 + 0.45 * this.jet) * (from === 2 ? 0.55 : from === 1 ? 0.8 : 1);
    const loose = from === 0 ? 0.012 : 0.035;
    copy(q.p, o);
    q.p.x += n.x * 0.35;
    q.p.y += n.y * 0.35;
    q.p.z += n.z * 0.35;
    q.v.x = n.x * s + this.v.x * 0.35 + (this.rng.next() - 0.5) * s * loose;
    q.v.y = n.y * s + this.v.y * 0.35 + (this.rng.next() - 0.5) * s * loose;
    q.v.z = n.z * s + this.v.z * 0.35 + (this.rng.next() - 0.5) * s * loose;
    q.age = 0;
    q.live = true;
    q.foam = this.foam > 0;
    q.from = from;
    q.n = this.count++;
  }

  // --- Water ---------------------------------------------------------------

  private dir = vec();

  private water() {
    const g = TUNING.waterFall;
    for (const q of this.parcels) {
      if (!q.live) continue;
      q.age += DT;
      if (q.age > TUNING.waterLife) {
        q.live = false;
        continue;
      }
      q.v.y -= g * DT;
      const l = len(q.v);
      const d = this.dir;
      d.x = q.v.x / l;
      d.y = q.v.y / l;
      d.z = q.v.z / l;
      const much = q.age < 0.7 ? 1 : 1 - (q.age - 0.7) * 0.9;
      if ((q.n + this.tick) % 4 === 0) {
        // Through the flames on the way.
        const met = this.fire.pour(q.p, 1.05, 0.6 * much, q.foam);
        if (met > 0.4 && this.rng.next() < 0.3)
          this.emit({ do: "steam", p: { ...q.p }, much: met });
        this.splashOn(q, d);
        if (!q.live) continue;
      }
      if (this.solids.ray(q.p, d, l * DT, this.hit)) {
        const { n, solid, t } = this.hit;
        q.p.x += d.x * t;
        q.p.y += d.y * t;
        q.p.z += d.z * t;
        q.live = false;
        this.lands(q, n, solid, much);
      } else {
        q.p.x += q.v.x * DT;
        q.p.y += q.v.y * DT;
        q.p.z += q.v.z * DT;
        if (this.place.sea !== undefined && q.p.y < this.place.sea) q.live = false;
      }
    }
    for (const s of this.sprinkle) {
      s.left -= DT;
      for (let i = 0; i < 3; i++) {
        const p = vec(
          this.rng.range(s.lo.x, s.hi.x),
          this.rng.range(s.lo.y, s.hi.y),
          this.rng.range(s.lo.z, s.hi.z),
        );
        this.fire.pour(p, 1.9, 1.6, false);
      }
    }
    this.sprinkle = this.sprinkle.filter((s) => s.left > 0);
  }

  private lands(q: Parcel, n: Vec, solid: Solid, much: number) {
    const { p } = q;
    const met = this.fire.pour(p, 1.5, 1.15 * much, q.foam);
    if (met > 0.3 && this.rng.next() < 0.5) this.emit({ do: "steam", p: { ...p }, much: met });
    this.emit({ do: "splash", p: { ...p }, n: { ...n }, solid, foam: q.foam });
    if (n.y > 0.5) {
      const k = this.puddleKey(p);
      this.puddles.set(k, Math.min(1, (this.puddles.get(k) ?? 0) + 0.07));
      for (const w of this.weak)
        if (w.solid === solid && !w.fell) {
          const was = w.load;
          w.load += much;
          if (was < w.holds * 0.6 && w.load >= w.holds * 0.6)
            this.emit({ do: "groan", p: { ...solid.c }, name: w.name });
          if (w.load >= w.holds) this.drop(w);
        }
    }
    const glass = this.glass.get(solid.id);
    if (glass !== undefined && !solid.off) {
      this.glass.set(solid.id, glass + 1);
      if (glass > 14) this.smash(solid, 1);
    }
    const door = this.doorOf(solid);
    if (door) {
      door.push += 0.06;
      if (door.push > 0.5) {
        if (door.open) this.shutDoor(door);
        else if (!door.def.shut) this.openDoor(door);
      }
    }
    for (const s of this.shoves)
      if (s.solid === solid) {
        const l = Math.hypot(q.v.x, q.v.z) || 1;
        s.v.x += ((q.v.x / l) * 0.085 * (1 - Math.abs(n.y))) / s.heavy;
        s.v.z += ((q.v.z / l) * 0.085 * (1 - Math.abs(n.y))) / s.heavy;
      }
  }

  /** Things with no solid: wheels, tanks, loose things, people. */
  private splashOn(q: Parcel, d: Vec) {
    for (const w of this.wheels) {
      if (w.done || dist2(w.def.at, q.p) > 0.81) continue;
      w.turn += 0.06;
      q.live = false;
      this.emit({
        do: "splash",
        p: { ...q.p },
        n: vec(-d.x, -d.y, -d.z),
        solid: null,
        foam: q.foam,
      });
      if (w.turn >= 1) this.job(w);
      return;
    }
    for (const t of this.tanks) {
      if (t.gone >= 0 || dist2(t.p, q.p) > 2.2) continue;
      t.hits++;
      q.live = false;
      this.emit({
        do: "splash",
        p: { ...q.p },
        n: vec(-d.x, -d.y, -d.z),
        solid: null,
        foam: q.foam,
      });
      if (t.hits > 9) this.letGo(t);
      return;
    }
    for (const o of this.loose) {
      const r = o.r + 0.35;
      if (dist2(o.p, q.p) > r * r) continue;
      const k = 1.9 / o.heavy;
      o.v.x += d.x * k;
      o.v.y += d.y * k * 0.6 + k * 0.25;
      o.v.z += d.z * k;
      o.awake = true;
    }
    for (const f of this.folk) {
      if (f.out || f.state === "held") continue;
      if (Math.abs(q.p.y - f.p.y - f.stats.tall / 2) > f.stats.tall / 2 + 0.3) continue;
      if (flat(f.p, q.p) > 0.6) continue;
      f.wet = Math.min(1, f.wet + 0.12);
      f.nerve = Math.min(1, f.nerve + 0.015);
      const perches = f.def.perches;
      if (f.def.kind === "cat" && perches && f.state !== "dash" && f.wet > 0.2) {
        f.perch = (f.perch + 1) % perches.length;
        f.home = { ...perches[f.perch] };
        f.go("dash");
      }
    }
  }

  private letGo(t: Tank) {
    t.gone = 0;
    const { lo, hi, tour } = t.def;
    const a = tour ? vec(t.p.x - 5, -100, t.p.z - 5) : lo;
    const b = tour ? vec(t.p.x + 5, t.p.y, t.p.z + 5) : hi;
    this.emit({ do: "drench", p: { ...t.p } });
    for (const s of this.fire.spots) {
      if (s.p.x < a.x || s.p.x > b.x || s.p.y < a.y || s.p.y > b.y || s.p.z < a.z || s.p.z > b.z)
        continue;
      if (s.flame > 0) this.fire.events.push({ do: "out", spot: s });
      s.flame = 0;
      s.heat = 0;
      s.wet = 1;
    }
  }

  private job(w: Wheel) {
    w.done = true;
    w.turn = 1;
    this.emit({ do: "wheel", p: { ...w.def.at } });
    this.say("wheel");
    const j = w.def.job;
    if (j.do === "door") {
      const d = this.doors.find((q) => q.def.name === j.door);
      if (d) this.openDoor(d);
    } else if (j.do === "sprinkler") this.sprinkle.push({ lo: j.lo, hi: j.hi, left: 11 });
    else if (j.do === "curtain") {
      const m = this.movers.find((q) => q.name === j.mover);
      if (m) m.going = true;
    } else if (j.do === "stop") {
      const m = this.movers.find((q) => q.name === j.mover);
      if (m) m.going = false;
    } else if (j.do === "belt")
      for (const n of j.names) {
        const s = this.names.get(n);
        if (s) s.belt = undefined;
      }
  }

  private drop(w: (typeof this.weak)[number]) {
    w.fell = true;
    w.solid.off = true;
    this.emit({ do: "crash", p: { ...w.solid.c }, name: w.name });
    // The floor and all that water land on what is below.
    const e = this.solids.reach(w.solid);
    for (const s of this.fire.spots) {
      if (Math.abs(s.p.x - w.solid.c.x) > e.x || Math.abs(s.p.z - w.solid.c.z) > e.z) continue;
      if (s.p.y > w.solid.c.y + 0.6 || s.p.y < w.solid.c.y - 7) continue;
      if (s.solid === w.solid.id) {
        s.left = 0;
        s.flame = 0;
        s.heat = 0;
        continue;
      }
      s.flame = 0;
      s.heat = Math.min(s.heat, 0.2);
      s.wet = 1;
    }
    for (const o of this.loose) o.awake = true;
  }

  doorOf(s: Solid): Door | undefined {
    for (const d of this.doors) if (d.shut === s || d.leaf === s) return d;
    return undefined;
  }

  private openDoor(d: Door) {
    d.open = true;
    d.push = 0;
    d.shut.off = true;
    d.leaf.off = false;
    this.emit({ do: "door", p: { ...d.shut.c }, open: true });
    for (const i of d.rooms) {
      if (i < 0) continue;
      const r = this.fire.rooms[i];
      // Starved of air and full of hot smoke: now it gets its breath.
      if (r.smoke > 0.5 && r.heat > 2.5 && r.air + r.open < 0.4) {
        const mid = vec((r.lo.x + r.hi.x) / 2, 0, (r.lo.z + r.hi.z) / 2);
        const n = norm(vec(d.shut.c.x - mid.x, 0, d.shut.c.z - mid.z));
        this.emit({ do: "backdraft", p: { ...d.shut.c }, n });
        r.smoke *= 0.4;
        if (dist(this.p, d.shut.c) < 4.5) {
          this.v.x += n.x * 13;
          this.v.z += n.z * 13;
          this.v.y = Math.max(this.v.y, 6);
          this.soot = Math.min(1, this.soot + 0.35);
          this.grounded = false;
        }
      }
      r.open += 0.5;
    }
  }

  private shutDoor(d: Door) {
    d.open = false;
    d.push = 0;
    d.shut.off = false;
    d.leaf.off = true;
    this.emit({ do: "door", p: { ...d.shut.c }, open: false });
    for (const i of d.rooms) if (i >= 0) this.fire.rooms[i].open -= 0.5;
  }

  private smash(s: Solid, _by: number) {
    if (s.off) return;
    s.off = true;
    this.emit({ do: "smash", p: { ...s.c }, solid: s });
    for (const side of [0.6, -0.6]) {
      const m = s.m;
      const i = this.fire.roomAt(vec(s.c.x + m[2] * side, s.c.y, s.c.z + m[8] * side));
      if (i >= 0) this.fire.rooms[i].open += 0.35;
    }
  }

  // --- Things that move ----------------------------------------------------

  private moveThings() {
    for (const m of this.movers) {
      for (const s of m.solids) if (s.v) s.v.x = s.v.y = s.v.z = 0;
      if (!m.going || m.path.length < 2) continue;
      if (m.still > 0) {
        m.still -= DT;
        continue;
      }
      const back = m.leg >= m.path.length - 1;
      const i = back ? m.leg - (m.path.length - 1) : m.leg;
      const order = back ? [...m.path].reverse() : m.path;
      const a = order[i];
      const b = order[i + 1];
      const l = dist(a, b);
      m.along += m.speed * DT;
      const u = clamp(m.along / l, 0, 1);
      const e = u * u * (3 - 2 * u);
      const nx = a.x + (b.x - a.x) * e - m.path[0].x;
      const ny = a.y + (b.y - a.y) * e - m.path[0].y;
      const nz = a.z + (b.z - a.z) * e - m.path[0].z;
      m.solids.forEach((s, k) => {
        const f = m.from[k];
        if (s.v) {
          s.v.x = (f.x + nx - s.c.x) / DT;
          s.v.y = (f.y + ny - s.c.y) / DT;
          s.v.z = (f.z + nz - s.c.z) / DT;
        }
        s.c.x = f.x + nx;
        s.c.y = f.y + ny;
        s.c.z = f.z + nz;
      });
      m.at.x = nx;
      m.at.y = ny;
      m.at.z = nz;
      if (u >= 1) {
        m.along = 0;
        m.leg++;
        m.still = m.rest;
        const end = m.path.length - 1;
        if (m.waits && m.leg >= end) m.going = false;
        if (m.leg >= end * 2) m.leg = 0;
      }
    }
    for (const s of this.shoves) this.slide(s);
    for (const t of this.tanks) {
      if (t.gone >= 0) {
        t.gone += DT;
        if (t.def.tour && t.gone > 16) {
          t.gone = -1;
          t.hits = 0;
        }
      }
      if (t.def.tour) {
        const to = t.def.tour[t.leg];
        const l = dist(t.p, to);
        const s = 4.2 * DT;
        if (l < s) t.leg = (t.leg + 1) % t.def.tour.length;
        else {
          t.p.x += ((to.x - t.p.x) / l) * s;
          t.p.y += ((to.y - t.p.y) / l) * s;
          t.p.z += ((to.z - t.p.z) / l) * s;
        }
        if (t.gone < 0 && dist(t.p, this.p) < 1.9) this.letGo(t);
      }
    }
    for (const d of this.doors) {
      d.swing = ease(d.swing, d.open ? 1 : 0, 9, DT);
      d.push = Math.max(0, d.push - DT * 0.5);
    }
    for (const g of this.place.gusts) {
      const t = this.time % g.every;
      const on = t > g.every - g.lasts ? 1 : 0;
      this.gust.x = ease(this.gust.x, g.v.x * on, 3, DT);
      this.gust.z = ease(this.gust.z, g.v.z * on, 3, DT);
    }
    this.crew.squash = Math.max(0, this.crew.squash - DT * 2);
  }

  private slide(s: Shove) {
    const c = s.solid.c;
    const v = s.v;
    const sv = s.solid.v!;
    sv.x = sv.y = sv.z = 0;
    const l = Math.hypot(v.x, v.z);
    if (l < 0.02) {
      v.x = v.z = 0;
      return;
    }
    const k = Math.exp(-1.5 * DT);
    v.x *= k;
    v.z *= k;
    const can = (x: number, z: number) => {
      const h = s.solid.h;
      s.solid.off = true;
      let ok = true;
      const cy = Math.cos(s.yaw);
      const sy = Math.sin(s.yaw);
      for (const a of [-1, 0, 1])
        for (const b of [-1, 0, 1]) {
          const lx = a * (h.x - 0.15);
          const lz = b * (h.z - 0.15);
          if (this.solids.blocked(vec(x + cy * lx + sy * lz, c.y, z - sy * lx + cy * lz), 0.14))
            ok = false;
        }
      s.solid.off = false;
      return ok;
    };
    const nx = c.x + v.x * DT;
    const nz = c.z + v.z * DT;
    if (can(nx, c.z)) {
      sv.x = v.x;
      c.x = nx;
    } else v.x *= -0.2;
    if (can(c.x, nz)) {
      sv.z = v.z;
      c.z = nz;
    } else v.z *= -0.2;
    if (s.goal && !s.home && flat(c, s.goal.at) < s.goal.r) {
      s.home = true;
      this.emit({ do: "content", p: { ...c } });
      for (const f of this.folk) if (f.def.wants === "piano") f.content = true;
    }
  }

  private roll() {
    for (const o of this.loose) {
      if (o.name === "bread" && this.bread === "none" && dist(o.p, this.p) < 1.3) {
        this.bread = "held";
        this.emit({ do: "bread", p: { ...o.p } });
      }
      const near = dist2(o.p, this.p);
      if (near < (o.r + 0.4) ** 2) {
        o.awake = true;
        const l = Math.sqrt(near) || 1;
        o.v.x += ((o.p.x - this.p.x) / l) * 0.6 + this.v.x * 0.08;
        o.v.z += ((o.p.z - this.p.z) / l) * 0.6 + this.v.z * 0.08;
      }
      if (!o.awake) continue;
      o.v.y -= TUNING.gravity * DT;
      o.p.x += o.v.x * DT;
      o.p.y += o.v.y * DT;
      o.p.z += o.v.z * DT;
      let floor = false;
      this.solids.push(o.p, o.r, (n) => {
        const w = o.v.x * n.x + o.v.y * n.y + o.v.z * n.z;
        if (w < 0) {
          const e = w < -1.5 ? 1.35 : 1;
          o.v.x -= n.x * w * e;
          o.v.y -= n.y * w * e;
          o.v.z -= n.z * w * e;
        }
        if (n.y > 0.5) floor = true;
      });
      if (floor) {
        const k = Math.exp(-2.4 * DT);
        o.v.x *= k;
        o.v.z *= k;
        o.spin.x = o.v.z / o.r;
        o.spin.z = -o.v.x / o.r;
      }
      o.roll.x += o.spin.x * DT;
      o.roll.z += o.spin.z * DT;
      if (floor && len(o.v) < 0.12) o.awake = false;
      if (o.p.y < this.place.lo.y - 6) o.awake = false;
    }
  }

  // --- People --------------------------------------------------------------

  private people(inp: Input) {
    const T = TUNING;
    // The two with the blanket run underneath.
    const flying = this.folk.find((f) => f.state === "thrown");
    let want = this.p;
    if (flying) {
      const t = this.lands2(flying);
      want = t;
    }
    let to = this.onTrack(want).along;
    // Nobody to catch and you're on the ground: they keep out of your way.
    if (
      !flying &&
      this.held.length === 0 &&
      this.grounded &&
      Math.abs(this.p.y - this.crew.p.y) < 1.5
    )
      to += this.crew.along >= to ? 4 : -4;
    const c = this.crew;
    const go = clamp(to - c.along, -1, 1) * (flying ? 9.5 : 6.6) * DT;
    if (Math.abs(to - c.along) > 0.05) {
      c.along += Math.abs(go) > Math.abs(to - c.along) ? to - c.along : go;
      const q = this.trackPoint(c.along);
      if (dist2(q, c.p) > 1e-6) c.yaw = Math.atan2(-(q.x - c.p.x), -(q.z - c.p.z));
      copy(c.p, q);
    }

    if (inp.toss && !this.was.toss && this.held.length > 0 && this.gone <= 0) {
      const f = this.held.pop()!;
      const d = aimOf(inp.yaw, clamp(inp.pitch, -0.3, 0.6));
      f.v = vec(
        d.x * T.throwOut + this.v.x * 0.6,
        T.throwUp + d.y * T.throwOut * 0.6 + Math.max(0, this.v.y * 0.4),
        d.z * T.throwOut + this.v.z * 0.6,
      );
      f.p = vec(this.p.x, this.p.y + 1.1, this.p.z);
      f.go("thrown");
      this.grabWait = 0.7;
      this.emit({ do: "toss", folk: f });
    }

    this.folk.forEach((f) => {
      f.t += DT;
      f.wet = Math.max(0, f.wet - DT * 0.1);
      if (f.out) return;
      const d = flat(f.p, this.p);
      const dy = this.p.y - f.p.y;
      const close = d < T.grab && dy > -1.3 && dy < f.stats.tall + 0.5;
      switch (f.state) {
        case "hide":
          if (d < 2.6 && Math.abs(dy) < 2.4) {
            f.go("wait");
            this.emit({ do: "found", folk: f });
          }
          break;
        case "wait":
        case "sit":
          if (f.def.wants === "bread" && !f.content && this.bread === "held" && close) {
            this.bread = "given";
            f.content = true;
            this.emit({ do: "content", p: { ...f.p } });
          }
          if (f.def.wants === "piano" && !f.content) {
            // Stays at the keys, wherever they go.
            const s = this.shoves.find((q) => q.name === "piano");
            if (s) {
              f.p.x = s.solid.c.x + Math.sin(s.yaw) * 1.25;
              f.p.z = s.solid.c.z + Math.cos(s.yaw) * 1.25;
            }
          }
          if (close && f.content && f.t > 0.35 && this.canHold(f)) {
            this.held.push(f);
            f.go("held");
            this.grabWait = 0.25;
            this.emit({ do: "grab", folk: f });
          }
          break;
        case "held":
          f.p.x = this.p.x;
          f.p.y = this.p.y + 1.05;
          f.p.z = this.p.z;
          f.yaw = this.yaw;
          break;
        case "dash": {
          const l = dist(f.p, f.home);
          const s = 9 * DT;
          if (l < s || f.t > 3) {
            copy(f.p, f.home);
            f.go("wait");
          } else {
            f.p.x += ((f.home.x - f.p.x) / l) * s;
            f.p.y += ((f.home.y - f.p.y) / l) * s;
            f.p.z += ((f.home.z - f.p.z) / l) * s;
            f.yaw = Math.atan2(-(f.home.x - f.p.x), -(f.home.z - f.p.z));
          }
          break;
        }
        case "thrown":
          this.fling(f);
          break;
      }
      if (f.state !== "held" && f.state !== "thrown") this.bother(f);
    });

    // Handed over.
    if (this.held.length > 0 && this.gone <= 0 && !this.held.some((f) => f.def.kind === "spark")) {
      if (flat(this.p, c.p) < T.hand && Math.abs(this.p.y - c.p.y) < 2.4)
        for (const f of this.held.splice(0)) this.deliver(f, false);
    }
    if (this.place.finale) this.keepWarm();
  }

  /** The brazier the little one was last warm at. */
  lastWarm = 0;

  private keepWarm() {
    const end = this.place.finale!;
    const f = this.folk.find((q) => q.def.kind === "spark");
    if (!f || f.out) return;
    if (f.state === "thrown") return;
    const near = this.fire.warmth(vec(f.p.x, f.p.y + 0.2, f.p.z), 2.7);
    end.warmth.forEach((w, i) => {
      if (dist(w, f.p) < 3) this.lastWarm = i;
    });
    if (near > 0.08) this.warmth += DT * 0.42;
    else if (f.state === "held") this.warmth -= DT * (this.mode === "fly" ? 0.052 : 0.036);
    this.warmth = clamp(this.warmth, 0, 1);
    // It sneezes a doused brazier alight again.
    if (this.tick % 90 === 0 && this.warmth > 0.15)
      this.fire.around(f.p, 3.2, (s) => {
        if (s.flame <= 0) {
          s.wet = 0;
          this.fire.light(s, 0.5);
          this.emit({ do: "sneeze", p: { ...f.p } });
        }
      });
    if (this.warmth <= 0) this.homeAgain(f);
    if (f.state === "held" && dist(this.p, end.lamp) < 2.3) {
      this.held = [];
      f.p = { ...end.lamp };
      f.go("safe");
      this.phase = "won";
      this.say("end");
      this.emit({ do: "won" });
    }
  }

  /** Too cold, or in the sea: it wriggles off to the last fire it knew. */
  private homeAgain(f: Folk) {
    const w = this.place.finale!.warmth[this.lastWarm];
    this.held = this.held.filter((h) => h !== f);
    f.p = vec(w.x + 0.9, w.y - 0.8, w.z);
    f.v = vec();
    f.go("wait");
    this.warmth = 0.7;
    this.emit({ do: "cold", p: { ...f.p } });
  }

  private canHold(f: Folk): boolean {
    if (this.grabWait > 0 || this.gone > 0) return false;
    if (this.held.length === 0) return true;
    // Cats will share.
    return (
      f.def.kind === "cat" && this.held.every((h) => h.def.kind === "cat") && this.held.length < 4
    );
  }

  private deliver(f: Folk, caught: boolean) {
    copy(f.p, this.crew.p);
    f.go("safe");
    if (caught) {
      this.catches++;
      this.crew.squash = 1;
      this.emit({ do: "caught", folk: f });
    } else this.emit({ do: "safe", folk: f });
    this.say("saved", this.folk.filter((q) => q.out && !q.def.secret).length);
  }

  private lands2(f: Folk): Vec {
    const g = 15;
    const h = f.p.y - this.crew.p.y - 0.9;
    const t = (f.v.y + Math.sqrt(Math.max(0, f.v.y * f.v.y + 2 * g * Math.max(0, h)))) / g;
    return vec(f.p.x + f.v.x * t, 0, f.p.z + f.v.z * t);
  }

  private fling(f: Folk) {
    f.v.y -= 15 * DT;
    f.p.x += f.v.x * DT;
    f.p.y += f.v.y * DT;
    f.p.z += f.v.z * DT;
    const c = this.crew.p;
    if (f.v.y < 0 && flat(f.p, c) < TUNING.blanket && f.p.y < c.y + 1.3 && f.p.y > c.y - 0.4) {
      this.deliver(f, true);
      return;
    }
    let floor = false;
    const ball = vec(f.p.x, f.p.y + 0.4, f.p.z);
    this.solids.push(ball, 0.36, (n) => {
      const w = f.v.x * n.x + f.v.y * n.y + f.v.z * n.z;
      if (w < 0) {
        f.v.x -= n.x * w * 1.3;
        f.v.y -= n.y * w * 1.3;
        f.v.z -= n.z * w * 1.3;
      }
      if (n.y > 0.55) floor = true;
    });
    f.p.x = ball.x;
    f.p.y = ball.y - 0.4;
    f.p.z = ball.z;
    if (floor && len(f.v) < 5) {
      f.bumps++;
      f.v = vec();
      f.home = { ...f.p };
      f.go("sit");
      this.emit({ do: "tumble", folk: f });
    } else if (floor) {
      f.v.x *= 0.7;
      f.v.z *= 0.7;
    }
    if (f.p.y < (this.place.sea ?? this.place.lo.y - 4) || f.t > 9) this.leaves(f);
  }

  /** Heat and smoke wear them down. Nobody gets hurt: they get cross. */
  private bother(f: Folk) {
    if (f.def.secret || f.def.kind === "spark") return;
    if (this.tick % 6 !== f.id % 6) return;
    const dt = DT * 6;
    const p = vec(f.p.x, f.p.y + 0.6, f.p.z);
    const h = Math.min(1.6, this.fire.warmth(p, 2.6));
    const i = this.fire.roomAt(p);
    const s = i >= 0 ? this.fire.rooms[i].smoke : 0;
    const worse = h * (1 - f.wet * 0.7) + Math.max(0, s - 0.35) * 0.55;
    if (worse > 0.02) {
      f.nerve -= (worse * dt) / f.stats.nerve;
      f.soot = Math.min(1, f.soot + worse * dt * 0.05);
    } else f.nerve = Math.min(1, f.nerve + dt * 0.01);
    if (f.nerve <= 0) this.leaves(f);
  }

  private leaves(f: Folk) {
    if (f.def.kind === "spark") {
      this.homeAgain(f);
      return;
    }
    f.nerve = 0;
    f.soot = 1;
    f.go("cross");
    copy(f.p, this.crew.p);
    this.held = this.held.filter((h) => h !== f);
    this.emit({ do: "cross", folk: f });
    this.say("saved", this.folk.filter((q) => q.out && !q.def.secret).length);
  }

  // --- Fire and ending -----------------------------------------------------

  private burn() {
    const dt = DT * 6;
    this.fire.step(dt);
    for (const e of this.fire.events) this.emit({ do: e.do, p: { ...e.spot.p } });
    this.fire.events.length = 0;
    for (const s of this.shells) {
      if (s.gone) continue;
      if (s.spot.flame > 0) {
        s.fuse -= dt;
        if (s.fuse <= 0) this.bang(s);
      }
    }
    for (const [k, w] of this.puddles) {
      if (w < 0.02) this.puddles.delete(k);
      else this.puddles.set(k, w - dt * 0.035);
    }
    for (const w of this.weak) if (!w.fell) w.load = Math.max(0, w.load - dt * w.holds * 0.012);
    // A fire behind a window takes it out in the end.
    if (this.tick % 60 === 0)
      for (const [id] of this.glass) {
        const s = this.solids.list[id];
        if (!s.off && this.fire.warmth(s.c, 1.9) > 1.3 && this.rng.next() < 0.12) this.smash(s, 2);
      }
  }

  private bang(s: Shell) {
    s.gone = true;
    s.spot.left = 0;
    s.spot.flame = 0;
    s.spot.heat = 0;
    this.emit({ do: "bang", p: { ...s.at }, power: s.power, colour: s.colour });
    this.fire.around(s.at, 1.2 + s.power, (o) => {
      if (o.wet < 0.4 && o.left > 0 && this.rng.next() < 0.45) {
        if (o.shell >= 0) o.heat = Math.max(o.heat, FUELS.powder.holds);
        this.fire.light(o, 0.25);
      }
    });
    const d = dist(s.at, this.p);
    const r = 3 + s.power * 1.6;
    if (d < r) {
      const k = ((1 - d / r) * 13 * s.power) / 2 / Math.max(0.5, d);
      this.v.x += (this.p.x - s.at.x) * k;
      this.v.z += (this.p.z - s.at.z) * k;
      this.v.y = Math.max(this.v.y, 4 + 5 * (1 - d / r));
      this.soot = Math.min(1, this.soot + 0.2);
    }
    for (const o of this.loose) {
      const q = dist(o.p, s.at);
      if (q > r) continue;
      const k = (1 - q / r) * 9;
      o.awake = true;
      o.v.x += ((o.p.x - s.at.x) / (q + 0.3)) * k;
      o.v.y += k * 0.8;
      o.v.z += ((o.p.z - s.at.z) / (q + 0.3)) * k;
    }
  }

  result(): Result {
    const kept = this.fire.standing();
    const cross = this.folk.filter((f) => f.state === "cross" && !f.def.secret).length;
    const tortoise = this.folk.some((f) => f.def.secret && f.state === "safe");
    const calm = cross === 0 && kept >= this.place.keep;
    const brass =
      this.phase === "won" ? 1 + (calm ? 1 : 0) + (calm && this.time <= this.place.par ? 1 : 0) : 0;
    return { time: this.time, kept, cross, catches: this.catches, tortoise, brass };
  }

  private ending() {
    for (const g of this.glimpses) {
      const d = this.place.glimpses[g.n];
      if (g.seen) {
        g.t += DT;
        continue;
      }
      const out = this.folk.filter((f) => f.out && !f.def.secret).length;
      if (
        (d.near && dist(this.p, d.path[0]) < d.near) ||
        (d.after !== undefined && out >= d.after)
      ) {
        g.seen = true;
        g.t = 0;
        this.emit({ do: "glimpse", n: g.n });
        this.emit({ do: "say", who: "Station", text: d.line });
      }
    }
    if (this.tick % 6 !== 0) return;
    if (this.place.finale || this.place.scene) {
      // The keeper's braziers never run out.
      for (const s of this.fire.spots) if (s.left > 0) s.left = FUELS[s.fuel].lasts;
      return;
    }
    if (this.fire.burning === 0) this.say("fires");
    if (this.fire.standing() < LOST_AT) {
      this.phase = "lost";
      this.emit({ do: "lost" });
      return;
    }
    const wave = this.place.waves[this.waves];
    if (wave) {
      const out = this.folk.filter((f) => f.out && !f.def.secret).length;
      const quiet = this.fire.burning === 0 && this.time > 20;
      if (out >= wave.saved || this.time > wave.time || quiet) {
        this.waves++;
        if (wave.bang)
          this.emit({ do: "bang", p: { ...wave.bang }, power: 1.4, colour: "#ff9a3c" });
        for (const f of wave.fires)
          this.fire.around(f.at, f.r, (s) => {
            if (s.shell >= 0 || s.left <= 0) return;
            s.wet = Math.min(s.wet, 0.2);
            this.fire.light(s, 0.5);
          });
        this.emit({ do: "wave", p: { ...wave.fires[0].at } });
        this.emit({ do: "say", who: wave.who ?? "Station", text: wave.line });
      }
      return;
    }
    if (this.waiting().length === 0 && this.fire.burning === 0 && this.fire.embers === 0) {
      this.endWait += DT * 6;
      if (this.endWait > 0.8) {
        this.phase = "won";
        this.say("end");
        this.emit({ do: "won" });
      }
    } else this.endWait = 0;
  }
}

/** Where the camera wants to be: behind you and a little up. */
export function eyeOf(p: Vec, yaw: number, pitch: number, side = 0.35, back = 4.6): Vec {
  const d = aimOf(yaw, pitch);
  return vec(
    p.x - d.x * back + Math.cos(yaw) * side,
    p.y + 1.55 - d.y * back,
    p.z - d.z * back - Math.sin(yaw) * side,
  );
}
