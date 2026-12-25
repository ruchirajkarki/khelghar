/**
 * How a body stands, walks, leans, swings and gets knocked about. Works out
 * where every part is in the world, so the rules hit exactly what is drawn.
 * Nothing here is a recorded animation: feet plant and step, the trunk leans
 * on springs, and the arms chase targets.
 */

import type { Dims, Part, Plan, SlotId } from "./body";
import {
  basis,
  clamp,
  copy,
  copyQ,
  dot,
  ease,
  euler,
  lerp,
  mixV,
  mulQ,
  norm,
  type Quat,
  quat,
  rotate,
  set,
  slerp,
  smooth,
  turnTo,
  type V3,
  v3,
  wrap,
} from "./math";
import { PIECES } from "./pieces";

export type PoseId =
  | "idle"
  | "hook"
  | "slam"
  | "poke"
  | "sweep"
  | "raise"
  | "throw"
  | "charge"
  | "stomp"
  | "steal"
  | "pull"
  | "pulse"
  | "guard";

/** Hand target: out to its own side, up, forward, as shares of the arm's reach. */
type Hand = readonly [number, number, number];
interface Pose {
  wind: Hand;
  hit: Hand;
  /** The arm that isn't swinging. */
  offWind?: Hand;
  offHit?: Hand;
  /** Trunk twist towards the swinging arm's side, pitch (forward is +) and crouch, before and after. */
  twist: [number, number];
  pitch: [number, number];
  crouch: [number, number];
}

const GUARD: Hand = [0.3, -0.42, 0.55];
const POSES: Record<Exclude<PoseId, "idle">, Pose> = {
  hook: {
    wind: [0.92, 0.2, -0.3],
    hit: [-0.45, -0.12, 0.9],
    offHit: [0.7, -0.35, -0.2],
    twist: [0.75, -0.7],
    pitch: [0.02, 0.24],
    crouch: [0.08, 0.05],
  },
  slam: {
    wind: [0.12, 0.98, -0.2],
    hit: [0.08, -0.72, 0.72],
    offWind: [0.12, 0.98, -0.2],
    offHit: [0.08, -0.72, 0.72],
    twist: [0, 0],
    pitch: [-0.34, 0.6],
    crouch: [-0.04, 0.24],
  },
  poke: {
    wind: [0.55, -0.1, -0.5],
    hit: [-0.1, 0.02, 1],
    offHit: [0.6, -0.45, -0.3],
    twist: [0.6, -0.55],
    pitch: [-0.04, 0.2],
    crouch: [0.06, 0.03],
  },
  sweep: {
    wind: [1, -0.42, -0.25],
    hit: [-0.72, -0.46, 0.66],
    offWind: [0.5, 0.1, 0.4],
    offHit: [0.9, 0.05, -0.3],
    twist: [1, -1],
    pitch: [0.2, 0.36],
    crouch: [0.22, 0.24],
  },
  raise: {
    wind: [0.6, 0.6, 0.1],
    hit: [0.75, 0.75, 0.05],
    offWind: [0.6, 0.6, 0.1],
    offHit: [0.75, 0.75, 0.05],
    twist: [0, 0],
    pitch: [-0.1, -0.32],
    crouch: [0.1, -0.05],
  },
  throw: {
    wind: [0.5, 0.75, -0.55],
    hit: [-0.1, 0.1, 1],
    offWind: [0.2, 0.1, 0.8],
    offHit: [0.7, -0.4, -0.3],
    twist: [0.85, -0.6],
    pitch: [-0.26, 0.4],
    crouch: [0.1, 0.06],
  },
  charge: {
    wind: [0.6, -0.4, -0.3],
    hit: [0.35, -0.1, 0.8],
    offWind: [0.6, -0.4, -0.3],
    offHit: [0.35, -0.1, 0.8],
    twist: [0, 0],
    pitch: [0.2, 0.62],
    crouch: [0.22, 0.16],
  },
  stomp: {
    wind: [0.9, 0.35, 0],
    hit: [0.7, -0.5, 0.2],
    offWind: [0.9, 0.35, 0],
    offHit: [0.7, -0.5, 0.2],
    twist: [0.2, 0],
    pitch: [-0.24, 0.26],
    crouch: [-0.02, 0.22],
  },
  steal: {
    wind: [0.2, 0.5, 0.5],
    hit: [0, 0.02, 1],
    offHit: [0.7, -0.2, 0],
    twist: [0.2, -0.2],
    pitch: [-0.12, 0.18],
    crouch: [0, 0.04],
  },
  pull: {
    wind: [0.8, -0.22, 0.3],
    hit: [0.8, -0.22, 0.3],
    offWind: [0.8, -0.22, 0.3],
    offHit: [0.8, -0.22, 0.3],
    twist: [0, 0],
    pitch: [-0.24, -0.24],
    crouch: [0.12, 0.12],
  },
  pulse: {
    wind: [0.2, -0.2, 0.4],
    hit: [1, 0.2, 0.1],
    offWind: [0.2, -0.2, 0.4],
    offHit: [1, 0.2, 0.1],
    twist: [0, 0],
    pitch: [0.3, -0.24],
    crouch: [0.2, 0],
  },
  guard: {
    wind: GUARD,
    hit: GUARD,
    twist: [0, 0],
    pitch: [0.1, 0.1],
    crouch: [0.06, 0.06],
  },
};

export type Phase = "wind" | "hit" | "rest";

export interface PoseInput {
  plan: Plan;
  parts: readonly Part[];
  d: Dims;
  p: V3;
  v: V3;
  yaw: number;
  /** Where it's looking. */
  look: V3 | null;
  act: { pose: PoseId; arm: 0 | 1 | 2; phase: Phase; k: number } | null;
  /** 0 standing, 1 flat on its back. */
  down: number;
  stunned: boolean;
  grounded: boolean;
}

/** A stretch of magnetised sinew between two joints. */
export interface Bone {
  a: V3;
  b: V3;
  r: number;
}

export interface Step {
  p: V3;
  weight: number;
}

const BONES = 24;

export class Posture {
  bones: Bone[] = Array.from({ length: BONES }, () => ({ a: v3(), b: v3(), r: 0 }));
  boneCount = 0;
  /** The heart, and which way it shines. */
  heart = v3();
  heartQ = quat();
  /** Tips of the right and left arm. */
  tips: [V3, V3] = [v3(), v3()];
  feet = Array.from({ length: 4 }, () => ({ p: v3(), from: v3(), to: v3(), t: 1, d: 0.3 }));
  steps: Step[] = [];
  /** The trunk's lean: pitch, roll and their speeds, on springs. */
  lean = [0, 0, 0, 0];
  hip = 0;
  private hipV = 0;
  private hands: [V3, V3] = [v3(0.3, -0.5, 0.5), v3(0.3, -0.5, 0.5)];
  private twist = 0;
  private pitch = 0;
  private crouch = 0;
  private headQ = quat();
  private wasV = v3();
  private fresh = true;
  private time = 0;
  private trunk = quat();
  private chestC = v3();
  private chestQ = quat();
  private shoulders = [v3(), v3()];
  aim = 0;
  /** Where a chain's links are. */
  trail: V3[] = [];
  /** How far a chain has reared up, 0 to 1. */
  rear = 0;

  private bone(a: V3, b: V3, r: number) {
    if (this.boneCount >= BONES) return;
    const s = this.bones[this.boneCount++];
    copy(s.a, a);
    copy(s.b, b);
    s.r = r;
  }

  /** A blow: pushes the trunk over and shakes every part in its fixing. */
  shove(f: PoseInput, x: number, z: number, power: number) {
    const s = Math.sin(f.yaw);
    const c = Math.cos(f.yaw);
    const k = power / Math.sqrt(f.d.mass + 12);
    this.lean[2] += (x * s + z * c) * k * 3.2;
    this.lean[3] += -(x * c - z * s) * k * 3.2;
    for (const p of f.parts) this.rattle(p, k * 9);
  }

  rattle(p: Part, k: number) {
    p.wob[2] += (((p.uid * 7919) % 13) / 6.5 - 1) * k;
    p.wob[3] += (((p.uid * 104729) % 17) / 8.5 - 1) * k;
  }

  reset(f: PoseInput) {
    this.fresh = true;
    this.trail = [];
    this.lean.fill(0);
    this.update(f, 1 / 60);
  }

  private act: PoseInput["act"] = null;

  /** `act` is what to show, if it isn't what the fighter is doing. */
  update(f: PoseInput, dt: number, act = f.act) {
    this.act = act;
    this.boneCount = 0;
    this.steps.length = 0;
    this.time += dt;
    if (f.plan === "chain") this.chain(f, dt);
    else if (f.plan === "swarm") copy(this.heart, f.p);
    else if (f.parts.length === 0) this.ball(f);
    else this.walker(f, dt);
    this.fresh = false;
    copy(this.wasV, f.v);
  }

  private ball(f: PoseInput) {
    set(this.heart, f.p.x, f.p.y + 0.3, f.p.z);
    euler(this.heartQ, f.yaw, 0, 0);
    this.hip = 0.3;
    for (let i = 0; i < 4; i++) {
      copy(this.feet[i].p, f.p);
      this.feet[i].t = 1;
    }
    copy(this.tips[0], this.heart);
    copy(this.tips[1], this.heart);
  }

  private walker(f: PoseInput, dt: number) {
    const { d, plan } = f;
    const quad = plan === "quad";
    const crane = plan === "crane";
    const sy = Math.sin(f.yaw);
    const cy = Math.cos(f.yaw);
    const vf = f.v.x * sy + f.v.z * cy;
    const vs = f.v.x * cy - f.v.z * sy;

    // Trunk springs: lean into the run, thrown by changes of speed and by blows.
    const af = (vf - (this.wasV.x * sy + this.wasV.z * cy)) / dt;
    const as = (vs - (this.wasV.x * cy - this.wasV.z * sy)) / dt;
    const L = this.lean;
    const stiff = 150 / (1 + d.mass / 70);
    const damp = 1.15 * Math.sqrt(stiff);
    const k = quad || crane ? 0.35 : 1;
    const wantP = clamp(vf * 0.045 + clamp(af, -40, 40) * 0.004, -0.4, 0.4) * k;
    const wantR = clamp(-vs * 0.04 - clamp(as, -40, 40) * 0.003, -0.35, 0.35) * k;
    L[2] += ((wantP - L[0]) * stiff - L[2] * damp) * dt;
    L[3] += ((wantR - L[1]) * stiff - L[3] * damp) * dt;
    L[0] = clamp(L[0] + L[2] * dt, -1, 1);
    L[1] = clamp(L[1] + L[3] * dt, -1, 1);

    // The pose being struck.
    const act = this.act;
    const pose = act && act.pose !== "idle" ? POSES[act.pose] : null;
    const t = act?.k ?? 0;
    const blend = (pair: readonly [number, number], rest: number) =>
      !act
        ? rest
        : act.phase === "wind"
          ? lerp(rest, pair[0], smooth(Math.min(1, t * 1.25)))
          : act.phase === "hit"
            ? lerp(pair[0], pair[1], 1 - (1 - t) ** 2)
            : lerp(pair[1], rest, smooth(t));
    const side = act && act.arm === 1 ? 1 : -1;
    const heavy = clamp(d.mass / 60, 0, 1);
    const hunch = quad ? 0 : 0.1 + 0.08 * Math.min(1, d.s - 0.6) * (crane ? 0 : 1);
    const pitchTo = pose ? blend(pose.pitch, hunch) : hunch;
    const twistTo = pose ? blend(pose.twist, 0) * side : 0;
    const crouchTo = pose ? blend(pose.crouch, 0.02) : f.stunned ? 0.12 : 0.02;
    const quick = ease(act?.phase === "hit" ? 45 : 18, dt);
    this.pitch = lerp(this.pitch, pitchTo, quick);
    this.twist = lerp(this.twist, twistTo, quick);
    this.crouch = lerp(this.crouch, crouchTo, quick);

    // Feet.
    const n = quad ? 4 : 2;
    const legLen = (i: number) => d.shin[i] + d.thigh[i];
    const speed = Math.hypot(f.v.x, f.v.z);
    const rolling = crane || (!quad && d.traits.wheel > 0 && legWheels(f.parts) === 2);
    for (let i = 0; i < n; i++) {
      const foot = this.feet[i];
      const s = i % 2 === 0 ? -1 : 1;
      const w = quad ? d.cw * 0.52 + 0.1 : crane ? d.cw * 0.5 + 0.1 : d.hipW + 0.04 * d.s;
      const l = quad ? (i < 2 ? 1 : -1) * d.ch * 0.36 : 0;
      const hx = f.p.x + cy * w * s + sy * l;
      const hz = f.p.z - sy * w * s + cy * l;
      if (this.fresh || rolling || !f.grounded || f.down > 0.4) {
        const lag = !f.grounded || f.down > 0.4 ? ease(9, dt) : 1;
        const hang = f.grounded ? 0 : f.p.y;
        const kick = f.down > 0.4 ? legLen(i) * 0.75 * f.down : 0;
        const tx = hx + sy * kick;
        const tz = hz + cy * kick;
        if (this.fresh || rolling) set(foot.p, hx, f.p.y, hz);
        else {
          foot.p.x += (tx - foot.p.x) * lag;
          foot.p.z += (tz - foot.p.z) * lag;
          foot.p.y += (hang + (kick ? 0.12 * d.s : 0) - foot.p.y) * lag;
        }
        copy(foot.to, foot.p);
        foot.t = 1;
        continue;
      }
      const leg = legLen(i);
      if (foot.t < 1) {
        foot.t = Math.min(1, foot.t + dt / foot.d);
        // Aim where the hip will be when it lands, and half a stride on.
        const lead = foot.d * (1 - foot.t + 0.55);
        const reach = leg * 0.62;
        const ox = clamp(f.v.x * lead, -reach, reach);
        const oz = clamp(f.v.z * lead, -reach, reach);
        set(foot.to, hx + ox, 0, hz + oz);
        const e = smooth(foot.t);
        foot.p.x = lerp(foot.from.x, foot.to.x, e);
        foot.p.z = lerp(foot.from.z, foot.to.z, e);
        foot.p.y =
          lerp(foot.from.y, 0, e) + Math.sin(foot.t * Math.PI) * leg * (0.13 + 0.03 * speed);
        if (foot.t === 1) {
          foot.p.y = 0;
          this.steps.push({ p: { ...foot.p }, weight: d.mass });
          for (const p of f.parts) this.rattle(p, 0.25 + heavy * 0.6 + speed * 0.05);
          this.hipV -= 0.25 + heavy * 0.5;
        }
      } else {
        foot.p.y = Math.max(0, foot.p.y - 6 * dt);
        const off = Math.hypot(hx - foot.p.x, hz - foot.p.z);
        const pair = this.feet[quad ? ((i + 2) % 4 === i ? i : [1, 0, 3, 2][i]) : 1 - i];
        const free = pair.t >= 1 || pair.t > 0.82;
        const slack = speed > 0.6 ? leg * 0.3 : leg * 0.16;
        if (off > slack && free) {
          copy(foot.from, foot.p);
          foot.t = 0;
          foot.d = clamp((0.3 * Math.sqrt(leg)) / (0.75 + speed * 0.13), 0.13, 0.7);
        }
      }
    }

    // Hips ride as high as the feet allow, on a soft spring.
    let top = d.hipH;
    for (let i = 0; i < n; i++) {
      const foot = this.feet[i];
      if (foot.t < 1) continue;
      const s = i % 2 === 0 ? -1 : 1;
      const dx = foot.p.x - (f.p.x + cy * d.hipW * s);
      const dz = foot.p.z - (f.p.z - sy * d.hipW * s);
      const L2 = (legLen(i) * 0.985) ** 2 - Math.min(dx * dx + dz * dz, (legLen(i) * 0.8) ** 2);
      if (!quad) top = Math.min(top, Math.sqrt(L2));
    }
    const breathe = Math.sin(this.time * 2.1) * 0.012 * d.s;
    const want = top * (1 - this.crouch) + breathe;
    this.hipV += ((want - this.hip) * 260 - this.hipV * 26) * dt;
    this.hip = this.fresh ? want : clamp(this.hip + this.hipV * dt, want * 0.7, d.hipH * 1.05);
    const lying = smooth(clamp(f.down, 0, 1));
    const hipY = lerp(this.hip, d.cd * 0.5 + 0.1, lying);

    // The trunk.
    this.aim = this.fresh || !crane ? f.yaw : this.aim;
    if (crane) {
      const to = f.look ? Math.atan2(f.look.x - f.p.x, f.look.z - f.p.z) : f.yaw;
      this.aim = turnTo(this.aim, to, 2.2 * dt);
    }
    const sway =
      Math.sin(this.time * 1.3) * 0.02 + (f.stunned ? Math.sin(this.time * 9) * 0.09 : 0);
    const pitch = this.pitch + L[0] - lying * 1.35;
    euler(this.trunk, this.aim + this.twist, pitch, L[1] + sway);
    const T = this.trunk;
    const pelvis = set(A, f.p.x, f.p.y + hipY, f.p.z);
    const chestC = this.chestC;
    const chestQ = this.chestQ;
    if (quad) {
      // On all fours the chest lies along the back, belly down.
      mulQ(chestQ, T, LYING);
      set(chestC, pelvis.x, pelvis.y + d.cd * 0.38, pelvis.z);
    } else {
      rotate(chestC, T, 0, 0.09 * d.s + d.ch / 2, 0);
      chestC.x += pelvis.x;
      chestC.y += pelvis.y;
      chestC.z += pelvis.z;
      copyQ(chestQ, T);
    }
    const inChest = (o: V3, x: number, y: number, z: number) => {
      rotate(o, chestQ, x, y, z);
      return set(o, o.x + chestC.x, o.y + chestC.y, o.z + chestC.z);
    };
    const chest = at(f.parts, "chest");
    if (chest) place(chest, chestC, chestQ, dt);
    const spot = chest ? (PIECES[chest.id].heart ?? [0, 0.05, 0.92]) : [0, 0, 0];
    inChest(this.heart, (spot[0] * d.cw) / 2, (spot[1] * d.ch) / 2, (spot[2] * d.cd) / 2);
    copyQ(this.heartQ, chestQ);

    // Legs.
    for (let i = 0; i < n; i++) {
      const s = i % 2 === 0 ? -1 : 1;
      const slot = (quad ? ["legR", "legL", "hindR", "hindL"] : ["legR", "legL"])[i] as SlotId;
      const part = at(f.parts, slot);
      const foot = this.feet[i].p;
      if (crane) {
        if (part) {
          set(C, foot.x, foot.y + PIECES[part.id].size[1] / 2, foot.z);
          euler(Q1, f.yaw, 0, 0);
          place(part, C, Q1, dt);
          inChest(B, s * d.cw * 0.3, -d.ch / 2, 0);
          this.bone(B, C, 0.16);
        }
        continue;
      }
      const hip = B;
      if (quad) inChest(hip, s * d.cw * 0.4, (i < 2 ? 1 : -1) * d.ch * 0.34, -d.cd * 0.2);
      else set(hip, pelvis.x + cy * d.hipW * s, pelvis.y, pelvis.z - sy * d.hipW * s);
      // Knees bend forwards; hind knees back.
      const bend = quad && i >= 2 ? -1 : 1;
      set(HINT, sy * bend + cy * s * 0.35, 0.25, cy * bend - sy * s * 0.35);
      knee(KNEE, hip, foot, d.thigh[i], d.shin[i], HINT);
      this.bone(hip, KNEE, 0.07 + 0.045 * d.s);
      if (part) {
        // The piece runs from the knee to the ground, foot end down.
        set(UP, foot.x - KNEE.x, foot.y - KNEE.y, foot.z - KNEE.z);
        set(FACE, sy, 0.3, cy);
        const wheel = part.id === "tyre";
        if (wheel) {
          set(FACE, cy * s, 0, -sy * s);
          this.spin += (vf / (PIECES.tyre.size[1] / 2)) * dt * 0.5;
          set(UP, sy * Math.sin(this.spin), Math.cos(this.spin), cy * Math.sin(this.spin));
        }
        basis(Q1, UP, FACE);
        const half = PIECES[part.id].size[1] / 2;
        norm(set(D, foot.x - KNEE.x, foot.y - KNEE.y, foot.z - KNEE.z));
        if (wheel) set(C, foot.x, foot.y + half, foot.z);
        else set(C, foot.x - D.x * half, foot.y - D.y * half, foot.z - D.z * half);
        place(part, C, Q1, dt);
        set(E, C.x - D.x * half * 0.8, C.y - D.y * half * 0.8, C.z - D.z * half * 0.8);
        this.bone(KNEE, E, 0.055 + 0.035 * d.s);
      } else this.bone(KNEE, foot, 0.05 + 0.03 * d.s);
      const plate = quad ? undefined : at(f.parts, i === 0 ? "thR" : "thL");
      if (plate) {
        const size = PIECES[plate.id].size;
        mixV(C, hip, KNEE, 0.5);
        set(FACE, cy * s + sy * 0.35, 0.1, -sy * s + cy * 0.35);
        norm(FACE);
        const o = size[2] / 2 + 0.05 * d.s;
        set(C, C.x + FACE.x * o, C.y + FACE.y * o, C.z + FACE.z * o);
        set(UP, hip.x - KNEE.x, hip.y - KNEE.y + 0.1, hip.z - KNEE.z);
        basis(Q1, UP, FACE);
        place(plate, C, Q1, dt);
      }
    }
    // Spine.
    if (!quad) {
      inChest(B, 0, -d.ch * 0.42, 0);
      this.bone(pelvis, B, 0.1 + 0.07 * d.s);
      if (!crane) {
        set(B, pelvis.x + cy * d.hipW, pelvis.y, pelvis.z - sy * d.hipW);
        set(C, pelvis.x - cy * d.hipW, pelvis.y, pelvis.z + sy * d.hipW);
        this.bone(B, C, 0.07 + 0.05 * d.s);
      }
      if (!chest) {
        // No chest piece yet: ribs of sinew round the heart.
        inChest(B, -d.cw * 0.42, d.ch * 0.36, 0);
        inChest(C, d.cw * 0.42, d.ch * 0.36, 0);
        this.bone(B, C, 0.09);
        inChest(E, 0, -d.ch * 0.42, -0.08);
        this.bone(B, E, 0.06);
        this.bone(C, E, 0.06);
      }
    }

    // Arms.
    if (quad) this.horns(f, inChest, chestQ, dt);
    else {
      for (let i = 0; i < 2; i++) {
        const s = i === 0 ? -1 : 1;
        const part = at(f.parts, i === 0 ? "armR" : "armL");
        const shoulder = inChest(this.shoulders[i], s * (d.cw / 2 + 0.05 * d.s), d.ch * 0.32, 0);
        const target = this.reachFor(f, i, part, vf);
        const h = this.hands[i];
        const rate = act?.phase === "hit" ? 42 : act?.phase === "wind" ? 20 : 11;
        const e = this.fresh ? 1 : ease(rate / (1 + (part ? PIECES[part.id].mass : 0) / 45), dt);
        set(h, lerp(h.x, target[0], e), lerp(h.y, target[1], e), lerp(h.z, target[2], e));
        const reach = d.upper[i] + d.fore[i];
        const share = clamp(Math.hypot(h.x, h.y, h.z), 0.3, 1);
        // Hands work in the frame the trunk faces, half carried by its twist.
        euler(Q1, this.aim + this.twist * 0.65, pitch * 0.55 - lying * 0.5, L[1]);
        rotate(D, Q1, h.x * s, h.y, h.z);
        norm(D);
        const tip = this.tips[i];
        set(
          tip,
          shoulder.x + D.x * reach * share,
          shoulder.y + D.y * reach * share,
          shoulder.z + D.z * reach * share,
        );
        const floor = f.p.y + 0.06 + (part ? Math.min(0.2, PIECES[part.id].size[2] * 0.3) : 0);
        if (tip.y < floor) tip.y = floor;
        rotate(HINT, Q1, s * 0.75, -0.5, -0.65);
        knee(KNEE, shoulder, tip, d.upper[i], d.fore[i], HINT);
        this.bone(shoulder, KNEE, 0.06 + 0.04 * d.s);
        inChest(E, s * d.cw * 0.2, d.ch * 0.3, 0);
        this.bone(E, shoulder, 0.07 + 0.045 * d.s);
        if (!part) {
          this.bone(KNEE, tip, 0.05 + 0.03 * d.s);
          continue;
        }
        const piece = PIECES[part.id];
        set(UP, tip.x - KNEE.x, tip.y - KNEE.y, tip.z - KNEE.z);
        norm(copy(D, UP));
        const swinging = act && act.phase !== "rest" && (act.arm === 2 || act.arm === i);
        if (piece.traits.includes("shield") && !swinging) {
          // Shields are carried upright, face to the front.
          rotate(FACE, Q1, s * 0.35, 0.05, 1);
          set(UP, D.x * 0.25, 1, D.z * 0.25);
          basis(Q1, UP, FACE);
          mixV(C, KNEE, tip, 0.72);
          norm(FACE);
          const o = piece.size[2] / 2 + 0.08;
          set(
            C,
            C.x + FACE.x * o,
            Math.max(C.y, f.p.y + piece.size[1] / 2 + 0.03),
            C.z + FACE.z * o,
          );
          place(part, C, Q1, dt);
          this.bone(KNEE, C, 0.05 + 0.03 * d.s);
        } else {
          rotate(FACE, Q1, s, 0.35, 0.2);
          basis(Q1, UP, FACE);
          const half = piece.size[1] / 2;
          set(C, tip.x - D.x * half, tip.y - D.y * half, tip.z - D.z * half);
          place(part, C, Q1, dt);
          set(E, C.x - D.x * half * 0.75, C.y - D.y * half * 0.75, C.z - D.z * half * 0.75);
          this.bone(KNEE, E, 0.055 + 0.035 * d.s);
        }
      }
    }

    // Head: finds what it's looking at, a beat behind the body.
    const head = at(f.parts, "head");
    if (head) {
      const size = PIECES[head.id].size;
      if (quad) inChest(B, 0, d.ch * 0.5 + 0.02, d.cd * 0.2);
      else inChest(B, 0, d.ch / 2 + 0.05 * d.s, d.cd * 0.08);
      let yaw = 0;
      let nod = 0;
      if (f.look && !f.stunned) {
        yaw = clamp(wrap(Math.atan2(f.look.x - B.x, f.look.z - B.z) - this.aim), -0.9, 0.9);
        const flatD = Math.hypot(f.look.x - B.x, f.look.z - B.z);
        nod = clamp(-Math.atan2(f.look.y - B.y, flatD), -0.5, 0.6);
      }
      euler(
        Q1,
        this.aim + yaw,
        nod + pitch * 0.3 - lying * 0.6 + (f.stunned ? 0.35 : 0),
        L[1] * 0.5 + sway * 2,
      );
      if (this.fresh) copyQ(this.headQ, Q1);
      else slerp(this.headQ, this.headQ, Q1, ease(9 / Math.sqrt(d.s), dt));
      rotate(C, this.headQ, 0, 0.07 * d.s + size[1] / 2, quad ? size[2] * 0.4 : 0.03);
      set(E, B.x + C.x, B.y + C.y, B.z + C.z);
      place(head, E, this.headQ, dt);
      this.bone(B, E, 0.07 + 0.04 * d.s);
    }

    // Back and plates.
    const back = at(f.parts, "back");
    if (back) {
      const size = PIECES[back.id].size;
      if (quad) {
        inChest(C, 0, -d.ch * 0.1, d.cd / 2 + size[2] / 2);
        mulQ(Q1, chestQ, ZERO);
      } else {
        inChest(C, 0, d.ch * 0.08, -(d.cd / 2 + size[2] / 2 + 0.02));
        mulQ(Q1, chestQ, BACK);
      }
      place(back, C, Q1, dt);
      inChest(B, 0, 0, -d.cd * 0.3);
      this.bone(B, C, 0.09 * d.s);
    }
    if (!quad) {
      for (let i = 0; i < 2; i++) {
        const s = i === 0 ? -1 : 1;
        const pad = at(f.parts, i === 0 ? "shR" : "shL");
        if (!pad) continue;
        const size = PIECES[pad.id].size;
        if (size[1] > 1.5) {
          // Towers ride upright on the shoulders.
          inChest(C, s * (d.cw / 2 - size[0] * 0.2), d.ch / 2 + size[1] * 0.42, 0);
          mulQ(Q1, chestQ, ZERO);
        } else {
          // Pads slope off the shoulder like a roof.
          inChest(C, s * (d.cw / 2 + 0.1 * d.s + size[2] * 0.4), d.ch * 0.4 + size[1] * 0.12, 0.02);
          rotate(FACE, chestQ, s, 0.75, 0.15);
          rotate(UP, chestQ, -s * 0.75, 1, 0);
          basis(Q1, UP, FACE);
        }
        place(pad, C, Q1, dt);
      }
      const hip = at(f.parts, "hip");
      if (hip) {
        const size = PIECES[hip.id].size;
        rotate(C, T, 0, -size[1] * 0.18, d.cd * 0.42 + size[2] / 2 + 0.02);
        set(C, C.x + pelvis.x, C.y + pelvis.y, C.z + pelvis.z);
        euler(Q2, 0, -0.14, 0);
        mulQ(Q1, T, Q2);
        place(hip, C, Q1, dt);
      }
    }
  }

  private spin = 0;

  /** Where a hand wants to be, as shares of its reach. */
  private reachFor(f: PoseInput, i: number, part: Part | undefined, vf: number): Hand {
    const act = this.act;
    if (f.down > 0.3) return [0.8, 0.35, 0.1];
    if (f.stunned) return [0.45, -0.75, 0.15 + Math.sin(this.time * 8 + i) * 0.1];
    const shield = part && PIECES[part.id].traits.includes("shield");
    const reach = f.d.upper[i] + f.d.fore[i];
    // Long arms hang to the ground like an ape's; short ones box.
    const long = clamp((reach / (f.d.hipH + f.d.ch * 0.8) - 0.75) * 2, 0, 1);
    const swing = clamp(vf / 5, -1, 1) * 0.28 * Math.sin(this.gait(i));
    const rest: Hand = shield
      ? [0.12, -0.34 + 0.02 * Math.sin(this.time * 2), 0.62]
      : [
          lerp(0.3, 0.42, long),
          lerp(-0.42, -0.72, long) + 0.03 * Math.sin(this.time * 2.1 + i * 2),
          lerp(0.5, 0.3, long) + swing,
        ];
    if (!act || act.pose === "idle") return rest;
    const pose = POSES[act.pose];
    const mine = act.arm === 2 || act.arm === i;
    const wind = mine ? pose.wind : (pose.offWind ?? rest);
    const hit = mine ? pose.hit : (pose.offHit ?? rest);
    if (act.phase === "wind") return arc(rest, wind, smooth(Math.min(1, act.k * 1.3)));
    if (act.phase === "hit") return arc(wind, hit, 1 - (1 - act.k) ** 2);
    return arc(hit, rest, smooth(act.k));
  }

  /** Arms swing against the leg on the same side. */
  private gait(i: number) {
    const foot = this.feet[i];
    return foot.t < 1
      ? (0.5 - foot.t) * Math.PI
      : -Math.PI / 2 + Math.min(1, this.feet[1 - i].t) * Math.PI;
  }

  /** On all fours, plates on the front corners stick out as horns. */
  private horns(
    f: PoseInput,
    inChest: (o: V3, x: number, y: number, z: number) => V3,
    chestQ: Quat,
    dt: number,
  ) {
    const d = f.d;
    for (let i = 0; i < 2; i++) {
      const s = i === 0 ? -1 : 1;
      const part = at(f.parts, i === 0 ? "shR" : "shL");
      if (!part) continue;
      const size = PIECES[part.id].size;
      inChest(C, s * d.cw * 0.33, d.ch * 0.5 + size[1] * 0.36, -d.cd * 0.12);
      euler(Q2, 0, 0.35, s * 0.12);
      mulQ(Q1, chestQ, Q2);
      place(part, C, Q1, dt);
      inChest(B, s * d.cw * 0.33, d.ch * 0.4, -d.cd * 0.1);
      this.bone(B, C, 0.1);
      copy(this.tips[i], C);
    }
  }

  /** A train of links that follows the first one, and rears like a snake. */
  private chain(f: PoseInput, dt: number) {
    const links = f.parts.filter((p) => p.slot === "chest" || p.slot.startsWith("seg"));
    const gap = 0.92;
    if (this.fresh || this.trail.length === 0) {
      this.trail = Array.from({ length: 10 }, (_, i) =>
        v3(f.p.x - Math.sin(f.yaw) * gap * i, 0, f.p.z - Math.cos(f.yaw) * gap * i),
      );
    }
    copy(this.trail[0], f.p);
    for (let i = 1; i < this.trail.length; i++) {
      const a = this.trail[i - 1];
      const b = this.trail[i];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const l = Math.hypot(dx, dz) || 1;
      b.x = a.x + (dx / l) * gap;
      b.z = a.z + (dz / l) * gap;
    }
    const act = this.act;
    const up =
      act?.pose === "raise" || act?.pose === "slam"
        ? act.phase === "wind"
          ? act.k
          : act.phase === "hit"
            ? 1 - act.k * 1.1
            : 0
        : 0.42;
    this.rear = lerp(
      this.rear,
      f.stunned || f.down > 0 ? 0 : up,
      ease(act?.phase === "hit" ? 30 : 9, dt),
    );
    if (links.length === 0) return this.ball(f);
    for (let i = 0; i < links.length; i++) {
      const a = this.trail[i];
      const b = this.trail[i + 1];
      const part = links[i];
      // The first three lift: head highest, looking down at you.
      const lift = this.rear * [2.1, 1.35, 0.5][i] || 0;
      const back = this.rear * [1.35, 0.85, 0.25][i] || 0;
      const wave = Math.sin(this.time * 3 - i * 0.9) * 0.05 * (1 + this.rear);
      const yaw = Math.atan2(a.x - b.x, a.z - b.z);
      const sway = Math.sin(this.time * 1.7 - i * 0.7) * 0.16 * this.rear;
      const px = a.x - Math.sin(yaw) * back + Math.cos(yaw) * sway;
      const pz = a.z - Math.cos(yaw) * back - Math.sin(yaw) * sway;
      set(C, px, f.p.y + 0.5 + lift + Math.max(0, wave), pz);
      const pitch = i === 0 ? this.rear * 0.3 : i < 3 ? -this.rear * 0.9 : 0;
      const face = i === 0 && f.look ? Math.atan2(f.look.x - px, f.look.z - pz) : yaw;
      euler(
        Q1,
        i === 0 ? yaw + clamp(wrap(face - yaw), -0.8, 0.8) : yaw,
        pitch + (f.down > 0.3 ? 0.4 : 0),
        wave * 1.5,
      );
      place(part, C, Q1, dt);
      if (i > 0) this.bone(links[i - 1].p, part.p, 0.09);
      if (i === 0) {
        const spot = PIECES[part.id].heart ?? [0, 0, 0.9];
        const size = PIECES[part.id].size;
        rotate(B, Q1, (spot[0] * size[0]) / 2, (spot[1] * size[1]) / 2, (spot[2] * size[2]) / 2);
        set(this.heart, C.x + B.x, C.y + B.y, C.z + B.z);
        copyQ(this.heartQ, Q1);
        const head = at(f.parts, "head");
        if (head) {
          const hs = PIECES[head.id].size;
          rotate(B, Q1, 0, size[1] / 2 + hs[1] / 2, size[2] * 0.28);
          set(D, C.x + B.x, C.y + B.y, C.z + B.z);
          place(head, D, Q1, dt);
          this.bone(part.p, head.p, 0.07);
        }
        copy(this.tips[0], C);
        copy(this.tips[1], C);
      }
    }
    if (f.v.x ** 2 + f.v.z ** 2 > 1) for (const p of links) this.rattle(p, 0.06);
  }
}

function at(parts: readonly Part[], slot: SlotId): Part | undefined {
  for (let i = 0; i < parts.length; i++) if (parts[i].slot === slot) return parts[i];
  return undefined;
}

const legWheels = (parts: readonly Part[]) =>
  parts.filter((p) => (p.slot === "legR" || p.slot === "legL") && p.id === "tyre").length;

const A = v3();
const B = v3();
const C = v3();
const D = v3();
const E = v3();
const UP = v3();
const FACE = v3();
const HINT = v3();
const KNEE = v3();
const Q1 = quat();
const Q2 = quat();
const Q3 = quat();
const ZERO = quat();
const BACK = euler(quat(), Math.PI, 0, 0);
/** Turns a standing chest onto all fours: its top to the front, its face to the sky. */
const LYING = basis(quat(), { x: 0, y: 0, z: 1 }, { x: 0, y: 1, z: 0 });

function arc(a: Hand, b: Hand, t: number): Hand {
  // Sweep round the shoulder rather than cutting through the body.
  const la = Math.hypot(...a);
  const lb = Math.hypot(...b);
  const x = lerp(a[0] / la, b[0] / lb, t);
  const y = lerp(a[1] / la, b[1] / lb, t);
  const z = lerp(a[2] / la, b[2] / lb, t) + Math.sin(t * Math.PI) * 0.35;
  const l = Math.hypot(x, y, z) || 1;
  const r = lerp(la, lb, t) + Math.sin(t * Math.PI) * 0.15;
  return [(x / l) * r, (y / l) * r, (z / l) * r];
}

/** The middle joint of a two-bone limb, bending towards `hint`. */
function knee(o: V3, a: V3, b: V3, l1: number, l2: number, hint: V3) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dz = b.z - a.z;
  const dist = Math.max(0.001, Math.hypot(dx, dy, dz));
  const c = clamp(dist, Math.abs(l1 - l2) + 0.001, l1 + l2 - 0.001);
  const along = (l1 * l1 - l2 * l2 + c * c) / (2 * c);
  const out = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  const ux = dx / dist;
  const uy = dy / dist;
  const uz = dz / dist;
  const h = dot(hint, { x: ux, y: uy, z: uz });
  let hx = hint.x - ux * h;
  let hy = hint.y - uy * h;
  let hz = hint.z - uz * h;
  const hl = Math.hypot(hx, hy, hz) || 1;
  hx /= hl;
  hy /= hl;
  hz /= hl;
  // If the limb can't stretch that far, the joint shares the gap.
  const k = dist / c;
  set(
    o,
    a.x + ux * along * k + hx * out,
    a.y + uy * along * k + hy * out,
    a.z + uz * along * k + hz * out,
  );
}

/** Put a part where the body wants it, with its wobble, or on its way in. */
function place(part: Part, p: V3, q: Quat, dt: number) {
  const w = part.wob;
  const tight = 0.3 + 0.7 * Math.min(1, part.hp / part.max);
  const k = 520 * tight;
  const c = 16 * tight + 5;
  w[2] += (-w[0] * k - w[2] * c) * dt;
  w[3] += (-w[1] * k - w[3] * c) * dt;
  w[0] = clamp(w[0] + w[2] * dt, -0.35, 0.35);
  w[1] = clamp(w[1] + w[3] * dt, -0.35, 0.35);
  euler(Q3, 0, w[0], w[1]);
  if (part.in >= 1) {
    copy(part.p, p);
    mulQ(part.q, q, Q3);
    return;
  }
  part.in = Math.min(1, part.in + dt / 0.17);
  const e = 1 - (1 - part.in) ** 2;
  mixV(part.p, part.from, p, e);
  slerp(part.q, part.fromQ, q, e);
  mulQ(part.q, part.q, Q3);
  if (part.in === 1) {
    w[2] += 7;
    w[3] -= 5;
  }
}
