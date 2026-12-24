/**
 * Eight arms that look after themselves. Each finds its own grip, steps when
 * the body moves on, trails in the air and in water, and can be given a job:
 * hold this, turn that, carry the other.
 */
import type { Octo } from "./octo";
import { touch, type World } from "./solids";
import {
  add,
  clamp,
  copy,
  cross,
  dist,
  dot,
  ease,
  flatten,
  len,
  mix,
  norm,
  scale,
  set,
  smooth,
  type V3,
  v3,
} from "./vec";

export const ARMS = 8;
/** Joints along one arm, the first inside the body. */
export const JOINTS = 14;
/** The joint that grips; past it the tip curls freely. */
const GRIP = 10;
const LENGTH = 1.02;
const SEG = LENGTH / (JOINTS - 1);
/** Thickness of the arm at each joint. */
export const THICK = Float32Array.from(
  { length: JOINTS },
  (_, j) => 0.05 * (1 - j / (JOINTS - 1)) ** 0.85 + 0.007,
);

export interface Arm {
  /** Where on the ring of arms it grows. */
  angle: number;
  joints: V3[];
  /** Which way is the back of the arm, at each joint; suckers face the other way. */
  ups: V3[];
  grip: V3;
  gripN: V3;
  planted: boolean;
  /** Progress of a step, 0 to 1. */
  step: number;
  from: V3;
  to: V3;
  toN: V3;
  /** Told to reach for this. */
  job: V3 | null;
  /** 0 not reaching, 1 there. */
  reach: number;
  curl: number;
  phase: number;
}

export class Arms {
  readonly list: Arm[];
  time = 0;
  /** Sucker pops this step: where, for the sound and the little marks. */
  pops: V3[] = [];
  private t = touch();
  private right = v3();
  private a = v3();
  private b = v3();
  private c = v3();
  private d = v3();
  private root = v3();
  private out = v3();

  /** Only what the rules need: whose turn it is to reach. For fast, unseen play. */
  plain = false;

  constructor(
    readonly world: World,
    readonly body: Octo,
  ) {
    this.list = Array.from({ length: ARMS }, (_, i) => ({
      angle: ((i + 0.5) / ARMS) * Math.PI * 2,
      joints: Array.from({ length: JOINTS }, () => v3()),
      ups: Array.from({ length: JOINTS }, () => v3(0, 1, 0)),
      grip: v3(),
      gripN: v3(0, 1, 0),
      planted: false,
      step: 1,
      from: v3(),
      to: v3(),
      toN: v3(0, 1, 0),
      job: null,
      reach: 0,
      curl: 0,
      phase: i * 2.399,
    }));
    this.reset();
  }

  reset() {
    for (const m of this.list) {
      m.planted = false;
      m.step = 1;
      m.reach = 0;
      this.outward(m);
      for (let j = 0; j < JOINTS; j++) {
        copy(m.joints[j], this.body.pos);
        add(m.joints[j], this.out, j * SEG * 0.6);
        copy(m.ups[j], this.body.n);
      }
    }
  }

  /** The free arm best placed for a job at p. */
  pick(p: V3, busy: (i: number) => boolean): number {
    let best = -1;
    let score = -9;
    for (let i = 0; i < ARMS; i++) {
      if (busy(i) || this.list[i].job) continue;
      this.outward(this.list[i]);
      const d = norm(
        set(this.a, p.x - this.body.pos.x, p.y - this.body.pos.y, p.z - this.body.pos.z),
      );
      const s = dot(d, this.out);
      if (s > score) {
        score = s;
        best = i;
      }
    }
    return best;
  }

  private outward(m: Arm) {
    const { face, n } = this.body;
    norm(cross(this.right, face, n));
    set(this.out, 0, 0, 0);
    add(this.out, face, Math.cos(m.angle));
    add(this.out, this.right, Math.sin(m.angle));
    return this.out;
  }

  /** Slide a point onto the nearest surface. Leaves the way out in t.n. */
  private settle(p: V3, off: number): boolean {
    for (let i = 0; i < 4; i++) {
      const w = this.world.probe(p, this.t);
      if (!w.solid || w.d > 1.2) return false;
      add(p, w.n, off - w.d);
      if (Math.abs(off - w.d) < 0.004) break;
    }
    return true;
  }

  update(dt: number) {
    const { body } = this;
    this.time += dt;
    this.pops.length = 0;
    if (this.plain) {
      for (const m of this.list) m.reach = clamp(m.reach + (m.job ? dt / 0.16 : -dt / 0.22), 0, 1);
      return;
    }
    const gripping = body.mode === "grip";
    let hanger = -1;
    if (body.mode === "swing") {
      let best = -9;
      for (let i = 0; i < ARMS; i++) {
        this.outward(this.list[i]);
        const s =
          dot(
            this.out,
            set(
              this.a,
              body.anchor.x - body.pos.x,
              body.anchor.y - body.pos.y,
              body.anchor.z - body.pos.z,
            ),
          ) +
          (this.list[i].reach > 0.5 ? 9 : 0) -
          (this.list[i].job ? 99 : 0);
        if (s > best) {
          best = s;
          hanger = i;
        }
      }
    }
    for (let i = 0; i < ARMS; i++) {
      const m = this.list[i];
      this.outward(m);
      copy(this.root, body.pos);
      const thin = 1 - 0.45 * body.squeeze;
      add(this.root, this.out, 0.085);
      add(this.root, body.n, -0.05 * thin);
      const goal = i === hanger ? body.anchor : m.job;
      m.reach = clamp(m.reach + (goal ? dt / 0.16 : -dt / 0.22), 0, 1);
      if (goal && m.reach > 0) this.reaching(m, goal, dt);
      else if (gripping) this.walking(m, i, dt);
      else this.trailing(m, i, dt);
      this.tidy(m, dt, !!goal);
    }
  }

  private walking(m: Arm, i: number, dt: number) {
    const { body } = this;
    // Where this foot would like to be.
    const tuck = body.match > 0.4 && body.pace < 0.3 ? smooth(0.4, 1, body.match) : 0;
    const spread =
      mix(
        0.56 + 0.07 * Math.sin(m.phase * 3),
        body.shape ? (body.shape === "snow" ? 0.3 : 0.2) : 0.32,
        tuck,
      ) *
      (1 + 0.45 * body.squeeze);
    copy(this.a, body.pos);
    add(this.a, this.out, spread);
    add(this.a, body.vel, Math.min(0.17, 0.4 / Math.max(1, body.pace)));
    add(this.a, body.n, -0.04);
    const found = this.settle(this.a, 0.012);
    const away = dist(m.grip, this.a);
    const left = this.list[(i + 7) % 8].step < 0.6;
    const right = this.list[(i + 1) % 8].step < 0.6;
    if (
      found &&
      m.step >= 1 &&
      (!m.planted || away > 0.62 || (away > 0.3 && !left && !right) || (tuck > 0.5 && away > 0.12))
    ) {
      copy(m.from, m.planted ? m.grip : m.joints[GRIP]);
      copy(m.to, this.a);
      copy(m.toN, this.t.n);
      m.step = 0;
      m.planted = true;
    }
    if (m.step < 1) {
      // Keep the landing spot fresh while the arm is on its way.
      if (found) {
        ease(m.to, this.a, Math.min(1, dt * 12));
        copy(m.toN, this.t.n);
      }
      const was = m.step;
      m.step = Math.min(1, m.step + dt / clamp(0.24 - body.pace * 0.045, 0.1, 0.24));
      const s = m.step * m.step * (3 - 2 * m.step);
      set(m.grip, mix(m.from.x, m.to.x, s), mix(m.from.y, m.to.y, s), mix(m.from.z, m.to.z, s));
      add(m.grip, m.toN, Math.sin(Math.PI * s) * 0.09);
      copy(m.gripN, m.toN);
      if (was < 1 && m.step >= 1) this.pops.push(m.grip);
    }
    this.bow(m, m.grip, m.gripN, dt, 26);
  }

  private reaching(m: Arm, goal: V3, dt: number) {
    m.planted = false;
    m.step = 1;
    const s = m.reach * m.reach * (3 - 2 * m.reach);
    ease(m.grip, goal, Math.min(s, 1));
    copy(m.gripN, this.body.n);
    this.bow(m, m.grip, m.gripN, dt, 40);
  }

  /** A soft curve from the shoulder to the grip, then a curling tip. */
  private bow(m: Arm, grip: V3, n: V3, dt: number, rate: number) {
    const far = dist(this.root, grip);
    const lift = 0.05 + 0.1 * smooth(0.5, 0.2, far);
    copy(this.b, this.root);
    add(this.b, this.out, far * 0.38);
    add(this.b, this.body.n, lift * 0.4);
    copy(this.c, grip);
    ease(this.c, this.root, 0.36);
    add(this.c, n, lift);
    // A lazy sideways bend, so no two arms lie the same.
    cross(this.d, this.out, this.body.n);
    const wave = Math.sin(this.time * 0.9 + m.phase) * 0.35 + Math.sin(m.phase * 5) * 0.65;
    add(this.b, this.d, wave * 0.1 * clamp(1.3 - far, 0.1, 1));
    add(this.c, this.d, -wave * 0.12 * clamp(1.3 - far, 0.1, 1));
    const k = 1 - Math.exp(-rate * dt);
    for (let j = 0; j <= GRIP; j++) {
      const u = j / GRIP;
      const v = 1 - u;
      const [w0, w1, w2, w3] = [v * v * v, 3 * v * v * u, 3 * v * u * u, u * u * u];
      set(
        this.a,
        this.root.x * w0 + this.b.x * w1 + this.c.x * w2 + grip.x * w3,
        this.root.y * w0 + this.b.y * w1 + this.c.y * w2 + grip.y * w3,
        this.root.z * w0 + this.b.z * w1 + this.c.z * w2 + grip.z * w3,
      );
      ease(m.joints[j], this.a, j < 2 ? 1 : k);
    }
    this.tail(m, GRIP, dt, 14, Math.sin(m.phase * 7) > 0 ? 1 : -1, 0.42);
  }

  /** Joints past `from` follow the one before, bending a little each time. */
  private tail(m: Arm, from: number, dt: number, rate: number, side: number, curl: number) {
    const swell = curl * side * (1 + 0.45 * Math.sin(this.time * 1.7 + m.phase * 3));
    for (let j = from + 1; j < JOINTS; j++) {
      const p = m.joints[j - 1];
      const q = m.joints[j - 2];
      set(this.a, p.x - q.x, p.y - q.y, p.z - q.z);
      norm(this.a);
      cross(this.b, m.ups[j - 1], this.a);
      add(this.a, this.b, swell);
      norm(this.a);
      copy(this.c, p);
      add(this.c, this.a, SEG);
      ease(m.joints[j], this.c, 1 - Math.exp(-rate * dt));
    }
  }

  private trailing(m: Arm, i: number, dt: number) {
    const { body } = this;
    m.planted = false;
    m.step = 1;
    const wet = body.mode === "swim";
    const v = body.pace;
    // Fast: a streamlined bundle behind. Slow: open like a hand, or dangling.
    const go = wet ? smooth(1.2, 4.6, v) : 0;
    const open = wet
      ? mix(1.25 + 0.3 * Math.sin(this.time * 2.1 + m.phase), 0.16, go)
      : body.mode === "swing"
        ? 0.35
        : mix(1.15, 0.55, smooth(1, 5, Math.abs(body.vel.y)));
    if (wet) {
      // Jetting they stream behind; hovering they hang, and hold the water.
      scale(copy(this.d, body.heading), -0.12 - go);
      add(this.d, body.n, -0.85 * (1 - go));
    } else scale(copy(this.d, body.n), -1);
    if (!wet && body.mode === "air" && body.vel.y > 0.4) add(this.d, body.vel, -0.18);
    norm(this.d);
    copy(this.a, this.out);
    flatten(this.a, this.d);
    if (len(this.a) < 0.2) copy(this.a, body.n);
    norm(this.a);
    copy(m.joints[0], this.root);
    copy(this.b, this.d);
    add(this.b, this.a, open * 1.3);
    norm(this.b);
    const beat = wet ? mix(2.2, 9, go) : 3;
    for (let j = 1; j < JOINTS; j++) {
      const u = j / (JOINTS - 1);
      // Bend from outward at the root to along the flow at the tip, with a wave running down.
      copy(this.c, this.b);
      add(this.c, this.d, u * (0.9 + go));
      const w = Math.sin(this.time * beat - j * 0.75 + m.phase) * (0.12 + 0.3 * u) * (1 - 0.5 * go);
      add(this.c, this.a, w + (wet ? 0 : -0.25 * u));
      cross(this.out, this.d, this.a);
      add(this.c, this.out, Math.sin(this.time * beat * 0.6 - j * 0.6 + i) * 0.28 * u);
      if (!wet) this.c.y -= 0.5 * u;
      norm(this.c);
      copy(this.root, m.joints[j - 1]);
      add(this.root, this.c, SEG * (1 + 0.12 * go));
      ease(m.joints[j], this.root, 1 - Math.exp(-(wet ? 15 - 8 * u : 22 - 13 * u) * dt));
    }
  }

  /** No overlong joints, nothing inside a wall, and backs facing out. */
  private tidy(m: Arm, dt: number, free: boolean) {
    const { body } = this;
    const stretch = free ? 3.4 / LENGTH : 1.55;
    const max = SEG * stretch;
    for (let j = 1; j < JOINTS; j++) {
      const p = m.joints[j];
      const q = m.joints[j - 1];
      const l = dist(p, q);
      const top = j > GRIP ? SEG * 1.1 : max;
      if (l > top) ease(p, q, 1 - top / l);
      if (!Number.isFinite(p.x)) copy(p, q);
      const w = this.world.probe(p, this.t);
      const r = THICK[j] * (1 - 0.4 * body.squeeze);
      if (w.d < r) add(p, w.n, r - w.d);
      copy(this.a, w.d < 0.22 ? w.n : body.n);
      set(this.b, p.x - q.x, p.y - q.y, p.z - q.z);
      norm(this.b);
      flatten(this.a, this.b);
      if (len(this.a) < 0.15) continue;
      norm(this.a);
      norm(flatten(ease(m.ups[j], this.a, Math.min(1, dt * 14)), this.b));
    }
    copy(m.ups[0], m.ups[1]);
    if (!m.planted) copy(m.grip, m.joints[GRIP]);
  }
}
