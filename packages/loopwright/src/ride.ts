import { type Course, DOCK, GATE_R } from "./course";
import { type Head, lay, newHead, speedAt, startTwist, towards } from "./head";
import { applause, PEOPLE, type Rider, type Want } from "./people";
import { FLAG, Track } from "./track";
import { DS, DT, G, TUNING as T } from "./tuning";

export interface Input {
  /** The thumb: right and up, -1..1. */
  x: number;
  y: number;
  /** Corkscrew: pressed since the last step. */
  twist: boolean;
}

export type Thrill =
  "loop" | "twist" | "air" | "drop" | "near" | "hoop" | "low" | "fast" | "jump" | "through";
export type Failure = "end" | "rollback" | "missed";

export type RideEvent =
  | { k: "thrill"; what: Thrill; size: number; points: number; chain: number }
  | { k: "snag"; x: number; y: number; z: number }
  | { k: "gate"; i: number }
  | { k: "board"; who: number }
  | { k: "leap" }
  | { k: "land"; hard: number }
  | { k: "drive" }
  | { k: "black" }
  | { k: "docked" }
  | { k: "fail"; why: Failure }
  | { k: "restart" }
  | { k: "done"; speed: number };

const WANTS: Record<Thrill, Want | null> = {
  loop: "over",
  twist: "over",
  air: "air",
  jump: "air",
  near: "close",
  through: "close",
  hoop: null,
  low: "low",
  fast: "fast",
  drop: "drop",
};

export const BASE: Record<Thrill, number> = {
  loop: 500,
  twist: 400,
  air: 220,
  drop: 220,
  near: 160,
  through: 260,
  hoop: 200,
  low: 160,
  fast: 240,
  jump: 700,
};

/** Everything about the ride that a restart has to put back. */
interface Memory {
  n: number;
  d: number;
  v: number;
  gate: number;
  score: number;
  riders: Rider[];
  drive: number;
  counts: Partial<Record<Thrill, number>>;
}

/** Room round the middle of a car standing at the railhead. */
export const room = (course: Course, h: Head) =>
  course.clear(h.x + h.ux * 0.9, h.y + h.uy * 0.9, h.z + h.uz * 0.9, h.s);

export type Phase = "ride" | "failing" | "done";

export class Ride {
  readonly course: Course;
  readonly track = new Track();
  readonly head: Head;
  /** Front of the train along the rails, and its speed. */
  d: number;
  v: number;
  time = 0;
  phase: Phase = "ride";
  why: Failure = "end";
  /** Seconds since it went wrong. */
  since = 0;
  /** Metres of tyre drive left before the next gate fills it. */
  drive: number = T.driveMetres;
  driving = false;
  /** Rails are joined to the station: nothing left to lay. */
  docked = false;
  /** The last stretch is laying itself. */
  homing = false;
  events: RideEvent[] = [];
  score = 0;
  chain = 0;
  bestChain = 0;
  riders: Rider[];
  counts: Partial<Record<Thrill, number>> = {};
  fails = 0;
  snags = 0;
  private stuck = 0;
  /** Shortest lead seen, a measure of close calls. */
  tight = 99;
  /** What the seats feel, in g. */
  g = 1;
  strain = 0;
  cars: number;
  private toGo = 0;
  private pause = 0;
  private boost = 0;
  private memory: Memory;
  private lastThrill = -9;
  private last2: Thrill[] = [];
  private gateNext = 0;
  private hoopNext = 0;
  private stopNext = 0;
  private gapNext = 0;
  private at = 0;
  // Things being measured as the train goes along.
  private airFor = 0;
  private top = 0;
  private bottomed = true;
  private spun = 0;
  private lowFor = 0;
  private fastDone = false;
  private nearD = 99;
  private nearId = -1;
  private nearWait = 0;
  private wasAir = false;

  constructor(course: Course) {
    this.course = course;
    const { place } = course;
    const w = course.world(0, place.start.l);
    this.head = newHead(w.x, place.start.y, w.z, w.h, 0, place.start.l);
    this.riders = place.aboard.map((who) => ({ who, joy: 30, wait: 0 }));
    this.cars = 1 + Math.ceil(Math.max(1, place.aboard.length + place.stops.length) / 2);
    const room = (this.cars + 1) * T.carLength;
    // Standing rails under the train and a little ahead.
    const back = Math.ceil(room / DS);
    this.head.x -= this.head.fx * back * DS;
    this.head.z -= this.head.fz * back * DS;
    this.head.s = -back * DS;
    this.put(FLAG.OLD, 0);
    for (let i = 0; i < back + T.leadMin / DS; i++) {
      this.head.x += this.head.fx * DS;
      this.head.z += this.head.fz * DS;
      this.head.s += DS;
      this.put(FLAG.OLD, 0);
    }
    this.d = back * DS;
    this.v = place.start.speed;
    this.at = back;
    this.top = place.start.y;
    this.memory = this.remember(-1);
  }

  private remember(gate: number): Memory {
    return {
      n: this.track.n,
      d: this.d,
      v: this.v,
      gate,
      score: this.score,
      riders: this.riders.map((r) => ({ ...r })),
      drive: this.drive,
      counts: { ...this.counts },
    };
  }

  private put(flag: number, mark: number): number {
    const h = this.head;
    const { course } = this;
    const c = room(course, h);
    this.track.push(
      h,
      course.base(h.s, h.l),
      c,
      course.nearest,
      flag,
      mark,
      course.place.start.speed,
    );
    return c;
  }

  get lead(): number {
    return this.track.end - this.d;
  }

  /** The gate last passed, or -1. */
  get gate(): number {
    return this.memory.gate;
  }

  step(input: Input) {
    this.time += DT;
    if (this.phase === "done") {
      this.v = Math.max(0, this.v - 9 * DT);
      return;
    }
    if (this.phase === "failing") {
      this.since += DT;
      if (this.why === "rollback") {
        this.v += -G * this.track.slope(this.d) * DT;
        this.v = Math.max(-14, Math.min(this.v, -0.5));
        this.d = Math.max(this.cars * T.carLength + 1, this.d + this.v * DT);
      }
      if (this.since > 1.45) this.restart();
      return;
    }
    this.lay(input);
    this.roll();
  }

  // --- Laying -------------------------------------------------------------------

  private lay(input: Input) {
    if (this.docked) return;
    if (input.twist && !this.homing) {
      const side = input.x < -0.15 ? -1 : input.x > 0.15 ? 1 : this.head.l > 0 ? -1 : 1;
      startTwist(this.head, this.headSpeed(), side);
    }
    if (this.pause > 0) {
      this.pause -= DT;
      return;
    }
    const want = Math.min(
      T.leadMax,
      Math.max(T.leadMin, this.v * T.leadTime * (1 + this.help * 0.25)),
    );
    const pace =
      this.v + Math.max(-this.v * 0.6, Math.min((want - this.lead) * 1.8, this.v * 0.7 + 9));
    this.toGo += pace * DT;
    while (this.toGo >= DS) {
      this.toGo -= DS;
      if (!this.layOne(input)) break;
    }
  }

  /** Speed the train will have at the railhead, counting any gate on the way. */
  headSpeed(): number {
    const { track } = this;
    const here = track.v[Math.min(track.n - 1, Math.floor(this.d / DS))];
    const e = track.v[track.n - 1] ** 2 + this.v * this.v - here * here;
    return Math.min(T.topSpeed, Math.sqrt(Math.max(e, 30)));
  }

  /** Quiet help after failing at the same spot, 0 to 1. */
  get help(): number {
    return Math.min(1, Math.max(0, this.stuck - 1) / 4);
  }

  private layOne(input: Input): boolean {
    const { head: h, course, track } = this;
    const { place } = course;
    const s0 = h.s;
    const gap = place.gaps[this.gapNext];
    let flag = 0;
    let mark = 0;
    if (gap && !h.air && h.s >= gap.s0 && h.s < gap.s1) h.air = true;
    const twisting = h.twistLen > 0;
    const y0 = h.y;
    let { x, y } = input;
    const st = place.station;
    if (h.s > st.s - DOCK && !h.air) {
      // The last stretch lays itself, along the line of the platform.
      if (!this.homing) this.events.push({ k: "docked" });
      this.homing = true;
      const w = course.world(Math.max(st.s - 30, h.s + 22), st.l);
      [x, y] = towards(h, w.x, st.y, w.z, this.headSpeed(), 20);
    }
    lay(h, x, y, this.headSpeed(), course, DS, this.help);
    let v = track.v[track.n - 1];
    v = speedAt(v, y0, h.y, DS);
    if (twisting && !h.twistLen) flag |= FLAG.TWIST_END;
    if (h.air) {
      flag |= FLAG.AIR;
      if (gap && h.s >= gap.s1) {
        const ok =
          Math.abs(h.l - gap.l) < gap.half &&
          h.y > gap.lo - this.help * 5 &&
          h.y < gap.hi + this.help * 8;
        if (ok) {
          h.air = false;
          this.gapNext++;
        } else flag |= FLAG.LOST;
      }
      if (h.y < course.base(h.s, h.l) - 1) flag |= FLAG.LOST;
    }
    const gate = place.gates[this.gateNext];
    if (gate && s0 < gate.s && h.s >= gate.s) {
      this.gateNext++;
      const w = course.world(gate.s, gate.l);
      const off = Math.hypot(h.x - w.x, h.y - gate.y, h.z - w.z);
      flag |= FLAG.GATE;
      mark = this.gateNext * 2 + (off < GATE_R ? 1 : 0);
      v = Math.max(v, off < GATE_R ? gate.speed : gate.speed * 0.85);
    }
    const hoop = place.hoops[this.hoopNext];
    if (hoop && !(flag & FLAG.GATE) && s0 < hoop.s && h.s >= hoop.s) {
      this.hoopNext++;
      const w = course.world(hoop.s, hoop.l);
      if (Math.hypot(h.x - w.x, h.y - hoop.y, h.z - w.z) < hoop.r) {
        flag |= FLAG.HOOP;
        mark = this.hoopNext;
      }
    }
    const clear = room(course, h);
    if (clear < T.clearance - this.help * 0.7 && !h.air && !(flag & FLAG.LOST)) {
      this.snag();
      return false;
    }
    if (clear < 0.6 && h.air) flag |= FLAG.LOST;
    track.push(h, course.base(h.s, h.l), clear, course.nearest, flag, mark, v);
    if (flag & FLAG.LOST) {
      // Keep falling a little way, so the train has somewhere to go.
      this.docked = true;
      return false;
    }
    if (h.s >= st.s - 26) {
      this.dock();
      return false;
    }
    return true;
  }

  /** Run the last rails into the platform. */
  private dock() {
    const { head: h, course, track } = this;
    const st = course.place.station;
    const from = { x: h.x, y: h.y, z: h.z, fx: h.fx, fy: h.fy, fz: h.fz };
    const w = course.world(st.s, st.l);
    const tx = Math.sin(w.h);
    const tz = -Math.cos(w.h);
    const span = Math.max(8, Math.hypot(w.x - h.x, st.y - h.y, w.z - h.z));
    const n = Math.ceil((span * 1.04) / DS);
    const bank0 = h.bank;
    const roll0 = Math.atan2(Math.sin(h.roll), Math.cos(h.roll));
    let last = { x: h.x, y: h.y, z: h.z };
    let v = track.v[track.n - 1];
    for (let i = 1; i <= n + 70 / DS; i++) {
      const { y } = h;
      const p = Math.min(1, i / n);
      if (i <= n) {
        const a = 2 * p ** 3 - 3 * p ** 2 + 1;
        const b = p ** 3 - 2 * p ** 2 + p;
        const c = -2 * p ** 3 + 3 * p ** 2;
        const e = p ** 3 - p ** 2;
        h.x = a * from.x + b * from.fx * span + c * w.x + e * tx * span;
        h.y = a * from.y + b * from.fy * span + c * st.y;
        h.z = a * from.z + b * from.fz * span + c * w.z + e * tz * span;
      } else {
        h.x += tx * DS;
        h.z += tz * DS;
      }
      const L = Math.hypot(h.x - last.x, h.y - last.y, h.z - last.z);
      const f = [(h.x - last.x) / L, (h.y - last.y) / L, (h.z - last.z) / L];
      h.kx = (f[0] - h.fx) / DS;
      h.ky = (f[1] - h.fy) / DS;
      h.kz = (f[2] - h.fz) / DS;
      [h.fx, h.fy, h.fz] = f;
      last = { x: h.x, y: h.y, z: h.z };
      // Upright, easing out of any bank.
      h.bank = bank0 * (1 - p);
      h.roll = roll0 * (1 - p);
      const rx = -h.fz;
      const rz = h.fx;
      const m = Math.hypot(rx, rz) || 1;
      const R = [rx / m, 0, rz / m];
      h.wx = R[1] * h.fz - R[2] * h.fy;
      h.wy = R[2] * h.fx - R[0] * h.fz;
      h.wz = R[0] * h.fy - R[1] * h.fx;
      const co = Math.cos(h.bank + h.roll);
      const si = Math.sin(h.bank + h.roll);
      h.ux = h.wx * co + R[0] * si;
      h.uy = h.wy * co;
      h.uz = h.wz * co + R[2] * si;
      h.s += DS;
      v = speedAt(v, y, h.y, DS);
      track.push(h, course.base(h.s, h.l), 12, -1, FLAG.STATION, 0, v);
    }
    this.docked = true;
  }

  private snag() {
    const { head: h, track } = this;
    this.events.push({ k: "snag", x: h.x, y: h.y, z: h.z });
    this.snags++;
    const keep = Math.max(this.d + 5, track.end - T.tearBack);
    this.tear(Math.ceil(keep / DS) + 1);
    this.pause = 0.18;
    this.toGo = 0;
  }

  /** Pull up rails until n samples are left. */
  private tear(n: number) {
    const { track, course } = this;
    this.homing = false;
    if (n >= track.n) return;
    track.n = Math.max(2, n);
    track.headAt(track.n - 1, this.head);
    const { gates, hoops, gaps } = course.place;
    const s = this.head.s;
    while (this.gateNext > 0 && gates[this.gateNext - 1].s > s) this.gateNext--;
    while (this.hoopNext > 0 && hoops[this.hoopNext - 1].s > s) this.hoopNext--;
    while (this.gapNext > 0 && gaps[this.gapNext - 1].s1 > s) this.gapNext--;
  }

  // --- Riding -------------------------------------------------------------------

  /** Pull of the hills on the whole train. */
  private pull(): number {
    let sum = 0;
    for (let i = 0; i < this.cars; i++) sum += this.track.slope(this.d - i * T.carLength);
    return (-G * sum) / this.cars;
  }

  private roll() {
    const { track } = this;
    let a = this.pull() - (T.roll + T.drag * this.v * this.v);
    if (this.boost > 0) {
      if (this.v < this.boost) a = Math.max(a, 0) + 17;
      else this.boost = 0;
    }
    const inStation = track.flag[Math.min(track.n - 1, Math.floor(this.d / DS))] & FLAG.STATION;
    if (inStation && this.docked) {
      const left = track.end - 34 - this.d;
      const need = (this.v * this.v) / (2 * Math.max(left, 0.5));
      if (left < 34 && this.v > 5) a = -Math.min(need * 1.15, 30);
      if (this.v < 5) a = left > 1 ? (5 - this.v) * 2 : -8;
    }
    this.v = Math.min(T.topSpeed, this.v + a * DT);
    this.driving = false;
    if (this.v < T.driveSpeed && !inStation) {
      if (this.drive > 0) {
        if (this.v < T.driveSpeed - 0.2 || a < 0) this.driving = true;
        this.v = Math.min(T.driveSpeed, this.v + 14 * DT);
        this.drive -= this.v * DT;
        if (this.driving) this.events.push({ k: "drive" });
      } else if (this.v <= 0.2) {
        this.fail("rollback");
        return;
      }
    }
    const from = this.at;
    this.d += this.v * DT;
    const to = Math.min(track.n - 1, Math.floor(this.d / DS));
    for (let i = from + 1; i <= to; i++) this.pass(i);
    this.at = to;
    if (this.phase !== "ride") return;
    this.feel(to);
    if (inStation && (this.v < 0.4 || this.d > track.end - 34.5)) {
      this.finish();
      return;
    }
    if (!this.docked) this.tight = Math.min(this.tight, this.lead);
    if (this.d >= track.end - 1.2)
      this.fail(track.flag[track.n - 1] & FLAG.LOST ? "missed" : "end");
  }

  /** The front wheels go over sample i. */
  private pass(i: number) {
    const { track, course } = this;
    const { place } = course;
    const f = track.flag[i];
    const y = track.y[i];
    if (f & FLAG.GATE) {
      const mark = track.mark[i];
      const g = (mark >> 1) - 1;
      this.drive = T.driveMetres;
      if (g !== this.memory.gate) this.stuck = 0;
      if (mark & 1) this.boost = Math.max(this.v, place.gates[g].speed);
      else this.boost = Math.max(this.v, place.gates[g].speed * 0.85);
      this.d = Math.max(this.d, i * DS);
      this.fastDone = false;
      this.memory = this.remember(g);
      this.events.push({ k: "gate", i: g });
    }
    if (f & FLAG.HOOP) this.thrill("hoop", 1);
    if (f & FLAG.TWIST_END) this.thrill("twist", 1);
    const air = (f & FLAG.AIR) !== 0;
    if (air && !this.wasAir) this.events.push({ k: "leap" });
    if (!air && this.wasAir) {
      this.events.push({ k: "land", hard: Math.abs(track.fy[i]) });
      this.thrill("jump", 1);
      this.airFor = 0;
    }
    this.wasAir = air;
    // Loops: how far the nose has come up without going back down.
    const up =
      (track.kx[i] * track.wx[i] + track.ky[i] * track.wy[i] + track.kz[i] * track.wz[i]) * DS;
    if (up > 0.004) this.spun += up;
    else if (up < -0.004 || track.wy[i] > 0.97) {
      if (this.spun < 4.6) this.spun = 0;
    }
    if (this.spun > 5.3 && track.wy[i] > 0.5) {
      this.spun = 0;
      this.thrill("loop", 1);
    }
    if (track.wy[i] > 0.9 && up <= 0.004 && this.spun >= 4.6) this.spun = 0;
    // Drops: from the last crest to where it bottoms out.
    if (y > this.top || (this.bottomed && track.fy[i] > 0)) {
      this.top = y;
      this.bottomed = false;
    }
    if (!this.bottomed && track.fy[i] > -0.12) {
      const fell = this.top - y;
      if (fell > 13) this.thrill("drop", Math.min(2, fell / 24));
      if (fell > 4) {
        this.bottomed = true;
        this.top = y;
      }
    }
    // Skimming the ground or the water.
    if (y - track.base[i] < 2.6 && this.v > 13 && !(f & (FLAG.STATION | FLAG.OLD))) {
      this.lowFor += DS;
      if (this.lowFor >= 16 && this.lowFor < 16 + DS) this.thrill("low", 1);
      if (this.lowFor > 60) this.lowFor = 0;
    } else if (y - track.base[i] > 4) this.lowFor = 0;
    // Near misses: the closest point of each pass.
    this.nearWait -= DS;
    const c = track.clear[i];
    const id = track.near[i];
    if (c < 4.2 && this.v > 11 && !(f & (FLAG.STATION | FLAG.OLD))) {
      if (c < this.nearD) {
        this.nearD = c;
        this.nearId = id;
      }
    } else if (this.nearD < 99) {
      const solid = course.solids[this.nearId];
      if (this.nearWait <= 0 && solid) {
        // Something on both sides, or overhead: that was a gap, not a wall.
        const inside = this.nearD < 3.2 && solid.shape.t !== "ball" && this.boxed(i);
        this.thrill(inside ? "through" : "near", Math.min(1.4, 4.4 / (this.nearD + 1.4)));
        this.nearWait = 14;
      }
      this.nearD = 99;
    }
    if (this.v > 29 && !this.fastDone) {
      this.fastDone = true;
      this.thrill("fast", this.v / 30);
    }
    const stop = place.stops[this.stopNext];
    if (stop && track.s[i] >= stop.s) {
      this.stopNext++;
      const w = course.world(stop.s, stop.l);
      if (Math.hypot(track.x[i] - w.x, y - stop.y, track.z[i] - w.z) < 7) {
        this.riders.push({ who: stop.who, joy: 45, wait: 0 });
        this.events.push({ k: "board", who: stop.who });
      }
    }
  }

  /** Was there something solid on opposite sides a moment ago? */
  private boxed(i: number): boolean {
    const { track, course } = this;
    const j = Math.max(0, i - 6);
    const rx = track.fy[j] * track.wz[j] - track.fz[j] * track.wy[j];
    const rz = track.fx[j] * track.wy[j] - track.fy[j] * track.wx[j];
    const at = (k: number, up: number) =>
      course.clear(track.x[j] + rx * k, track.y[j] + up, track.z[j] + rz * k, track.s[j]);
    return (at(4, 0) < 1.6 && at(-4, 0) < 1.6) || at(0, 5) < 1.5;
  }

  private feel(i: number) {
    const { track } = this;
    this.g = track.feel(i, this.v);
    const loose = this.g < 0.3 && this.v > 8 && !(track.flag[i] & FLAG.STATION);
    if (loose) this.airFor += DT;
    else {
      if (this.airFor > 0.5 && !this.wasAir) this.thrill("air", Math.min(2, this.airFor / 0.9));
      this.airFor = 0;
    }
    this.strain = Math.max(0, this.strain + (this.g > 4.6 ? (this.g - 4) * DT : -1.2 * DT));
    if (this.strain > 1.6) {
      this.strain = 0;
      for (const r of this.riders) r.joy = Math.max(0, r.joy - 8);
      this.events.push({ k: "black" });
    }
    const dull = this.time - this.lastThrill > 6;
    for (const r of this.riders) {
      r.wait += DT;
      if (dull) r.joy = Math.max(5, r.joy - 1.6 * DT);
    }
    if (this.time - this.lastThrill > 5) this.chain = 0;
  }

  private thrill(what: Thrill, size: number) {
    this.chain = this.time - this.lastThrill < 5 ? this.chain + 1 : 1;
    this.bestChain = Math.max(this.bestChain, this.chain);
    this.lastThrill = this.time;
    const again = this.last2.filter((x) => x === what).length;
    const fresh = [1, 0.7, 0.45][again];
    this.last2 = [what, ...this.last2].slice(0, 2);
    const points =
      Math.round((BASE[what] * size * fresh * (1 + 0.25 * Math.min(8, this.chain - 1))) / 10) * 10;
    this.score += points;
    this.counts[what] = (this.counts[what] ?? 0) + 1;
    for (const r of this.riders) {
      if (PEOPLE[r.who].want === WANTS[what]) {
        r.joy = Math.min(100, r.joy + 15 * size * (0.6 + 0.4 * fresh));
        r.wait = 0;
      } else r.joy = Math.min(100, r.joy + 1.6 * fresh);
    }
    this.events.push({ k: "thrill", what, size, points, chain: this.chain });
  }

  private fail(why: Failure) {
    this.phase = "failing";
    this.why = why;
    this.since = 0;
    this.fails++;
    this.stuck++;
    this.events.push({ k: "fail", why });
  }

  /** Skip the wait after a failure. */
  again() {
    if (this.phase === "failing" && this.since > 0.35) this.restart();
  }

  private restart() {
    const m = this.memory;
    this.phase = "ride";
    this.docked = false;
    this.d = m.d;
    this.v = m.v;
    this.score = m.score;
    this.riders = m.riders.map((r) => ({ ...r, joy: Math.max(20, r.joy - 3) }));
    m.riders = this.riders.map((r) => ({ ...r }));
    this.drive = m.drive;
    this.counts = { ...m.counts };
    this.at = Math.floor(this.d / DS);
    // The rails ahead go too, so it can be drawn another way.
    if (m.gate < 0 || this.stuck < 2)
      this.tear(Math.min(m.n, Math.ceil((this.d + T.leadMin) / DS)));
    else {
      // Twice wrong from here: the first rails out of the gate lay themselves, straight and true.
      const g = this.course.place.gates[m.gate];
      if (this.stuck >= 4) this.straighten(m);
      this.tear(this.at + 2);
      const h = this.head;
      while (this.lead < T.leadMin) {
        const to = this.course.world(h.s + 26, g.l * 0.6);
        const [x, y] = towards(h, to.x, g.y + 1, to.z, g.speed, 16);
        const y0 = h.y;
        lay(h, x, y, g.speed, this.course, DS, 0);
        const v = speedAt(this.track.v[this.track.n - 1], y0, h.y, DS);
        const c = room(this.course, h);
        this.track.push(h, this.course.base(h.s, h.l), c, this.course.nearest, 0, 0, v);
      }
    }
    const { stops } = this.course.place;
    while (this.stopNext > 0 && stops[this.stopNext - 1].s > this.head.s - T.leadMin)
      this.stopNext--;
    if (m.gate >= 0) {
      const mark = this.track.mark[this.at] || this.track.mark[Math.max(0, this.at - 1)];
      this.boost = Math.max(
        this.v,
        this.course.place.gates[m.gate].speed * (mark & 1 ? 1 : 0.85) + this.help * 4,
      );
    }
    this.chain = 0;
    this.last2 = [];
    this.lastThrill = this.time;
    this.spun = this.airFor = this.lowFor = this.strain = 0;
    this.nearD = 99;
    this.wasAir = false;
    this.fastDone = false;
    this.top = this.track.y[this.at];
    this.bottomed = true;
    this.pause = 0;
    this.toGo = 0;
    this.events.push({ k: "restart" });
  }

  /** Four times wrong: the way into the gate may be the trouble, so lay that again through its middle. */
  private straighten(m: Memory) {
    const { track, course, head: h } = this;
    let from = Math.max(60, this.at - 110);
    // Not from the middle of a jump.
    for (let i = this.at; i > from; i--) if (track.flag[i] & FLAG.AIR) from = i + 2;
    const g = course.place.gates[m.gate];
    if (from > this.at - 40) return;
    this.tear(from);
    const push = (flag: number, mark: number, v: number) => {
      const c = room(course, h);
      track.push(h, course.base(h.s, h.l), c, course.nearest, flag, mark, v);
    };
    for (let k = 0; k < 400; k++) {
      const togo = g.s - h.s;
      // Aim for the middle, along the way the corridor runs.
      const to = course.world(togo > 24 ? g.s - 8 : h.s + 18, g.l);
      const [x, y] = towards(h, to.x, g.y, to.z, 14, 10);
      const y0 = h.y;
      lay(h, x, y, 14, course, DS, 1);
      const v = speedAt(track.v[track.n - 1], y0, h.y, DS);
      if (h.s < g.s) {
        push(0, 0, v);
        continue;
      }
      push(FLAG.GATE, (m.gate + 1) * 2 + 1, Math.max(v, g.speed));
      break;
    }
    this.gateNext = m.gate + 1;
    this.at = track.n - 1;
    this.d = this.at * DS;
    this.v = Math.max(this.v, 16);
    push(0, 0, g.speed);
    push(0, 0, g.speed);
    m.d = this.d;
    m.v = this.v;
    m.n = track.n;
  }

  private finish() {
    this.phase = "done";
    this.events.push({ k: "done", speed: this.v });
  }

  /** Stars: one for getting home, and one for each half of the train on its feet. */
  get stars(): number {
    const up = this.riders.filter((r) => applause(r.joy) === 3).length;
    return (
      1 + (up > 0 && up * 2 >= this.riders.length ? 1 : 0) + (up === this.riders.length ? 1 : 0)
    );
  }
}
