/** How everyone moves: poses worked out from what the body is doing, never a fixed clip. */
import * as THREE from "three";
import type { Puppet } from "./pieces";

const ease = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const { sin, cos, PI, abs, max, min } = Math;

/** Turns for each bone, in radians about x, y and z. */
type Pose = Record<string, [number, number, number]>;

export type Doing =
  | "stand"
  | "run"
  | "rise"
  | "fall"
  | "glide"
  | "climb"
  | "mantle"
  | "swim"
  | "tumble"
  | "ride"
  | "land"
  | "blow"
  | "cheer"
  | "carried"
  | "sit"
  | "pedal"
  | "shoo"
  | "wave"
  | "gasp"
  | "duck"
  | "write"
  | "swing"
  | "dizzy";

/** Where the limbs go when nothing else is asked of them. */
function person(d: Doing, phase: number, speed: number, t: number, big: number): Pose {
  const p: Pose = {};
  const both = (name: string, f: (s: 1 | -1) => [number, number, number]) => {
    p[`${name}L`] = f(1);
    p[`${name}R`] = f(-1);
  };
  const breath = sin(t * 1.9) * 0.02;
  // Arms hang from their A pose down to her sides.
  const hang = (s: number, out = 0): [number, number, number] => [0, 0, s * (-0.36 + out)];
  switch (d) {
    case "run": {
      const k = min(1.25, speed);
      const a = phase * PI * 2;
      both("thigh", (s) => {
        const w = sin(a + (s > 0 ? 0 : PI));
        return [-(0.12 + 0.78 * w) * k - 0.05, 0, s * 0.02];
      });
      both("shin", (s) => {
        const w = a + (s > 0 ? 0 : PI);
        return [(0.32 + 1.05 * max(0, -cos(w - 0.35))) * k, 0, 0];
      });
      both("foot", (s) => [0.28 * sin(a + (s > 0 ? 0 : PI) - 0.6) * k, 0, 0]);
      both("arm", (s) => [0.85 * sin(a + (s > 0 ? 0 : PI)) * k, 0, s * (-0.3 + 0.1 * k)]);
      both("fore", (s) => [-1.25 * k - 0.15 - 0.2 * sin(a + (s > 0 ? 0 : PI)), 0, 0]);
      p.hips = [0.1 * k, 0.16 * sin(a) * k, 0.045 * sin(a) * k];
      p.chest = [0.13 * k + breath, -0.3 * sin(a) * k, 0];
      p.head = [-0.14 * k + 0.03 * sin(a * 2), 0.12 * sin(a) * k, 0];
      p._hips = [0, abs(cos(a)) * 0.035 * k - 0.03 * k, 0];
      break;
    }
    case "rise":
      both("thigh", (s) => [s > 0 ? -1.15 : 0.15, 0, s * 0.05]);
      both("shin", (s) => [s > 0 ? 1.35 : 0.5, 0, 0]);
      both("foot", () => [0.5, 0, 0]);
      both("arm", (s) => [s > 0 ? 0.7 : -2.2, 0, s * (s > 0 ? 0.15 : -0.05)]);
      both("fore", (s) => [s > 0 ? -0.6 : -0.45, 0, 0]);
      p.chest = [-0.06, -0.15, 0];
      p.head = [-0.18, 0, 0];
      break;
    case "fall":
      both("thigh", (s) => [-0.5 + 0.12 * sin(t * 9 + s), 0, s * 0.14]);
      both("shin", (s) => [0.75 + 0.15 * sin(t * 9 + s * 2), 0, 0]);
      both("foot", () => [0.35, 0, 0]);
      both("arm", (s) => [-0.5 + 0.2 * sin(t * 13 + s), 0, s * (1.25 + 0.16 * sin(t * 13))]);
      both("fore", () => [-0.35, 0, 0]);
      p.chest = [0.12, 0, 0];
      p.head = [0.18, 0, 0];
      break;
    case "glide":
      // Her coat held out wide by its hem.
      both("thigh", (s) => [0.35 + 0.1 * sin(t * 5 + s), 0, s * 0.07]);
      both("shin", (s) => [0.45 + 0.12 * sin(t * 5 + s * 2), 0, 0]);
      both("foot", () => [0.5, 0, 0]);
      both("arm", (s) => [-0.25, 0, s * (1.35 + 0.05 * sin(t * 7))]);
      both("fore", (s) => [-0.2, 0, s * 0.25]);
      p.hips = [0.35, 0, 0.05 * sin(t * 2.4)];
      p.chest = [0.05, 0, 0];
      p.head = [-0.4, 0, 0];
      break;
    case "climb": {
      const a = phase * PI * 2;
      both("arm", (s) => [-2.6 - 0.42 * sin(a + (s > 0 ? 0 : PI)), 0, s * 0.12]);
      both("fore", (s) => [-0.55 + 0.4 * sin(a + (s > 0 ? 0 : PI)), 0, 0]);
      both("thigh", (s) => [-1.0 - 0.5 * sin(a + (s > 0 ? PI : 0)), 0, s * 0.42]);
      both("shin", (s) => [1.5 + 0.5 * sin(a + (s > 0 ? PI : 0)), 0, 0]);
      both("foot", () => [-0.2, 0, 0]);
      p.hips = [0.12, 0.1 * sin(a), 0.1 * sin(a)];
      p.head = [-0.42, 0, 0];
      break;
    }
    case "mantle": {
      const k = phase;
      both("arm", (s) => [-2.7 + 2.9 * k, 0, s * (0.05 + 0.2 * k)]);
      both("fore", () => [-0.3 - 0.4 * (1 - k), 0, 0]);
      both("thigh", (s) => [s > 0 ? -1.6 * sin(k * PI) - 0.2 : 0.15, 0, s * 0.12]);
      both("shin", (s) => [s > 0 ? 1.7 * sin(k * PI) + 0.2 : 0.35, 0, 0]);
      p.hips = [0.55 * sin(k * PI), 0, 0];
      p.head = [-0.35, 0, 0];
      break;
    }
    case "swim": {
      const a = t * 5.2;
      both("arm", (s) => [-2.0 + 0.55 * sin(a + s * 0.4), 0, s * (0.75 + 0.55 * cos(a))]);
      both("fore", () => [-0.4 - 0.3 * sin(a), 0, 0]);
      both("thigh", (s) => [0.15 + 0.4 * sin(a * 1.7 + (s > 0 ? 0 : PI)), 0, s * 0.1]);
      both("shin", (s) => [0.4 + 0.35 * sin(a * 1.7 + (s > 0 ? 0 : PI) - 1), 0, 0]);
      p.hips = [0.7 * min(1, 0.3 + speed), 0, 0];
      p.head = [-0.7 * min(1, 0.3 + speed), 0, 0];
      break;
    }
    case "tumble": {
      both("arm", (s) => [-1.2 * sin(t * 12 + s), 0, s * 1.2]);
      both("fore", () => [-0.9, 0, 0]);
      both("thigh", (s) => [-1.3 + 0.3 * sin(t * 11 + s), 0, s * 0.3]);
      both("shin", () => [1.3, 0, 0]);
      p.chest = [0.5, 0, 0];
      p.head = [0.35, 0, 0];
      break;
    }
    case "ride":
    case "pedal": {
      const a = phase * PI * 2;
      const pedal = d === "pedal" ? 1 : 0;
      both("thigh", (s) => [
        -1.25 + 0.32 * pedal * sin(a + (s > 0 ? 0 : PI)),
        0,
        s * (0.16 + 0.32 * (1 - pedal)),
      ]);
      both("shin", (s) => [1.25 - 0.3 * pedal * sin(a + (s > 0 ? 0 : PI) + 0.7), 0, 0]);
      both("foot", () => [0.1, 0, 0]);
      both("arm", (s) => [-0.95, 0, s * -0.12]);
      both("fore", (s) => [-0.55, s * -0.2, 0]);
      p.chest = [0.12 + breath, 0, 0];
      p.head = [-0.06, 0, 0];
      break;
    }
    case "sit":
      both("thigh", (s) => [-1.5, 0, s * 0.1]);
      both("shin", () => [1.45, 0, 0]);
      both("arm", (s) => [-0.55, 0, s * -0.22]);
      both("fore", (s) => [-1.0, s * -0.5, 0]);
      p.chest = [0.16 + breath, 0, 0];
      p.head = [0.28 + 0.04 * sin(t * 0.7), 0.1 * sin(t * 0.5), 0];
      break;
    case "land":
      both("thigh", (s) => [-0.95, 0, s * 0.2]);
      both("shin", () => [1.5, 0, 0]);
      both("foot", () => [-0.5, 0, 0]);
      both("arm", (s) => [0.25, 0, s * 0.55]);
      both("fore", () => [-0.7, 0, 0]);
      p.chest = [0.5, 0, 0];
      p.head = [-0.3, 0, 0];
      p._hips = [0, -0.17, 0];
      break;
    case "blow":
      // Whistle to her lips.
      p.armR = [-1.5, 0, 0.42];
      p.foreR = [-1.95, 0.35, 0];
      p.handR = [-0.3, 0, 0];
      p.armL = hang(1, 0.25);
      p.foreL = [-0.4, 0, 0];
      both("thigh", (s) => [0, 0, s * 0.07]);
      p.chest = [-0.14, 0, 0];
      p.head = [-0.06, 0, 0];
      break;
    case "cheer":
      both("arm", (s) => [-0.15, 0, s * (2.35 + 0.2 * sin(t * 11))]);
      both("fore", (s) => [-0.25, 0, s * 0.3]);
      both("thigh", (s) => [-0.12 - 0.1 * sin(t * 11), 0, s * 0.07]);
      both("shin", () => [0.25 + 0.2 * sin(t * 11), 0, 0]);
      p.head = [-0.22, 0.1 * sin(t * 3), 0];
      p._hips = [0, abs(sin(t * 5.5)) * 0.06, 0];
      break;
    case "carried":
      both("arm", (s) => [-0.3 + 0.1 * sin(t * 3 + s), 0, s * 0.1]);
      both("fore", () => [-0.5, 0, 0]);
      both("thigh", (s) => [-0.8 + 0.12 * sin(t * 3 + s), 0, s * 0.05]);
      both("shin", () => [1.0, 0, 0]);
      p.chest = [0.35, 0, 0];
      p.head = [0.4, 0, 0];
      break;
    case "shoo":
      both("arm", (s) => [-1.5 + 0.4 * sin(t * 12 + s * 1.5), 0, s * 0.1]);
      both("fore", () => [-0.3 - 0.4 * abs(sin(t * 12)), 0, 0]);
      p.chest = [0.16, 0.1 * sin(t * 6), 0];
      break;
    case "wave":
      p.armR = [-0.2, 0, -2.4 + 0.18 * sin(t * 9)];
      p.foreR = [-0.2, 0, -0.45 * sin(t * 9)];
      p.armL = hang(1);
      p.head = [-0.08, 0, 0.08 * sin(t * 2)];
      break;
    case "gasp":
      both("arm", (s) => [-1.6, 0, s * 0.02]);
      both("fore", (s) => [-1.9, s * -0.25, 0]);
      both("thigh", (s) => [0.05, 0, s * 0.05]);
      p.chest = [-0.2, 0, 0];
      p.head = [-0.35 - 0.05 * big, 0, 0.03 * sin(t * 22)];
      break;
    case "duck":
      both("thigh", (s) => [-1.6, 0, s * 0.18]);
      both("shin", () => [2.2, 0, 0]);
      both("arm", (s) => [-2.5, 0, s * 0.35]);
      both("fore", (s) => [-1.7, s * -0.6, 0]);
      p.chest = [0.6, 0, 0];
      p.head = [0.5, 0, 0];
      p._hips = [0, -0.36, 0];
      break;
    case "write":
      // Notebook out, eyes on nothing in particular.
      p.armL = [-0.75, 0, -0.42];
      p.foreL = [-1.15, -0.5, 0];
      p.armR = [-0.6, 0, 0.32];
      p.foreR = [-1.35, 0.45 + 0.1 * sin(t * 14), 0];
      p.head = [0.32, 0.05 * sin(t), 0];
      p.chest = [0.05 + breath, 0, 0];
      break;
    case "swing": {
      // A great overhead swipe, wound up by phase 0 and landed by 1.
      const k = phase;
      p.armR = [-2.9 + 3.3 * ease(0.55, 1, k), 0, -0.2];
      p.foreR = [-0.9 + 0.7 * ease(0.55, 0.9, k), 0, 0];
      p.armL = [0.5 - 0.9 * k, 0, 0.35];
      p.foreL = [-0.7, 0, 0];
      p.chest = [-0.35 + 0.95 * ease(0.55, 1, k), 0.35 - 0.7 * k, 0];
      p.hips = [0, 0.15 - 0.3 * k, 0];
      both("thigh", (s) => [s > 0 ? -0.5 * k : 0.3 * k, 0, s * 0.1]);
      both("shin", (s) => [s > 0 ? 0.4 : 0.3, 0, 0]);
      break;
    }
    case "dizzy":
      both("arm", (s) => [0.15 * sin(t * 4 + s), 0, s * (0.2 + 0.2 * sin(t * 3))]);
      both("fore", () => [-0.3, 0, 0]);
      both("thigh", (s) => [-0.2, 0, s * 0.14]);
      both("shin", () => [0.45, 0, 0]);
      p.hips = [0.12 * sin(t * 3.2), 0, 0.16 * cos(t * 3.2)];
      p.head = [0.25 * cos(t * 3.2), 0, 0.3 * sin(t * 3.2)];
      p._hips = [0, -0.05, 0];
      break;
    default:
      both("arm", (s) => [0.02 * sin(t * 1.9), 0, s * -0.36]);
      both("fore", () => [-0.16, 0, 0]);
      both("thigh", (s) => [0, 0, s * 0.03]);
      p.chest = [breath, 0, 0];
      p.head = [0.03 * sin(t * 0.8), 0.22 * sin(t * 0.43) * ease(0.3, 0.9, abs(sin(t * 0.21))), 0];
  }
  return p;
}

const q0 = new THREE.Quaternion();
const e0 = new THREE.Euler();

/** Someone on two legs: keeps its own time and slides from pose to pose. */
export class Walker {
  phase = 0;
  was: Doing = "stand";
  private blink = 2;
  look = 0;
  lift = 0;
  constructor(readonly puppet: Puppet) {}

  update(d: Doing, dt: number, t: number, speed = 0, phase?: number, big = 0) {
    const { bones, rest, tall } = this.puppet;
    if (phase !== undefined) this.phase = phase;
    const pose = person(d, this.phase, speed, t, big);
    // Quick into a jump or a landing, softer back out.
    const rate =
      d === "land" || d === "tumble" || d === "blow"
        ? 26
        : d === "run" && this.was === "run"
          ? 30
          : 15;
    const k = 1 - Math.exp(-dt * rate);
    this.was = d;
    for (const name in bones) {
      if (name === "eyes" || name === "lids" || name === "tail") continue;
      const r =
        pose[name] ??
        (name.startsWith("arm") ? [0, 0, name.endsWith("L") ? -0.36 : 0.36] : [0, 0, 0]);
      const y = name === "head" ? r[1] + this.look : r[1];
      bones[name].quaternion.slerp(q0.setFromEuler(e0.set(r[0], y, r[2], "YXZ")), k);
    }
    const drop = (pose._hips?.[1] ?? 0) * tall;
    this.lift += (drop - this.lift) * k;
    bones.hips.position.y = rest.hips.y + this.lift;
    this.blink -= dt;
    if (this.blink < -0.13) this.blink = 1.4 + ((t * 7919) % 3.2);
    const shut = d === "tumble" || d === "dizzy" ? 0.8 : this.blink < 0 ? 1 : 0;
    if (bones.lids)
      bones.lids.rotation.x += (shut * 1.05 - bones.lids.rotation.x) * min(1, dt * 34);
    if (bones.eyes) {
      const dart = sin(Math.floor(t * 0.9) * 12.9898) * 0.14;
      bones.eyes.rotation.y += (dart + this.look * 0.5 - bones.eyes.rotation.y) * min(1, dt * 18);
    }
  }
}

/** Set one bone's turn, gliding there. */
export function bend(p: Puppet, name: string, x: number, y = 0, z = 0, k = 1) {
  p.bones[name]?.quaternion.slerp(q0.setFromEuler(e0.set(x, y, z, "YXZ")), k);
}

export type CatDoing = "sit" | "walk" | "crouch" | "leap" | "sleep";
export function poseCat(p: Puppet, d: CatDoing, phase: number, t: number, dt: number) {
  const k = 1 - Math.exp(-dt * 10);
  const a = phase * PI * 2;
  const sw = sin(t * 1.7);
  if (d === "walk" || d === "leap") {
    const g = d === "leap" ? 1.5 : 1;
    for (const [n, o] of [
      ["L", 0],
      ["R", PI],
    ] as const) {
      bend(p, `fore${n}`, -0.5 * g * sin(a + o), 0, 0, k * 2);
      bend(p, `wrist${n}`, 0.5 * g * max(0, cos(a + o)), 0, 0, k * 2);
      bend(p, `thigh${n}`, -0.5 * g * sin(a + o + (d === "leap" ? 0.4 : PI)), 0, 0, k * 2);
      bend(p, `shin${n}`, 0.4 * g * cos(a + o), 0, 0, k * 2);
      bend(p, `paw${n}`, -0.3 * g * cos(a + o), 0, 0, k * 2);
    }
    bend(p, "hips", d === "leap" ? 0.22 * sin(a) : 0, 0.05 * sin(a), 0, k);
    bend(p, "chest", d === "leap" ? -0.3 * sin(a) : 0, -0.08 * sin(a), 0, k);
    bend(p, "head", 0.05, 0.1 * sin(t * 0.8), 0, k);
    bend(p, "tail1", d === "leap" ? 0.5 : 0.2, 0.2 * sw, 0, k);
    p.bones.hips.position.y +=
      (p.rest.hips.y +
        (d === "leap" ? 0.05 * abs(sin(a)) : 0.006 * sin(a * 2)) -
        p.bones.hips.position.y) *
      k;
  } else if (d === "crouch") {
    for (const n of ["L", "R"]) {
      bend(p, `fore${n}`, -0.75, 0, 0, k);
      bend(p, `wrist${n}`, 1.2, 0, 0, k);
      bend(p, `thigh${n}`, -0.7, 0, 0, k);
      bend(p, `shin${n}`, 0.8, 0, 0, k);
    }
    // The wiggle before the pounce.
    bend(p, "hips", -0.12, 0.13 * sin(t * 21), 0, k * 2);
    bend(p, "chest", 0.16, 0, 0, k);
    bend(p, "head", -0.12, 0, 0, k);
    bend(p, "tail1", -0.5, 0.35 * sin(t * 9), 0, k);
    p.bones.hips.position.y += (p.rest.hips.y - 0.085 - p.bones.hips.position.y) * k;
  } else {
    // Sitting, paws together, wrapped in its tail.
    for (const n of ["L", "R"]) {
      bend(p, `fore${n}`, 0.62, 0, 0, k);
      bend(p, `wrist${n}`, 0, 0, 0, k);
      bend(p, `thigh${n}`, -0.95, 0, 0, k);
      bend(p, `shin${n}`, 1.15, 0, 0, k);
      bend(p, `paw${n}`, 0.45, 0, 0, k);
    }
    bend(p, "hips", -0.68, 0, 0, k);
    bend(p, "chest", 0.08 + 0.015 * sin(t * 2.2), 0, 0, k);
    bend(p, "neck", 0.3, 0, 0, k);
    bend(p, "head", 0.32, 0.25 * sin(t * 0.6), 0.1 * sw, k);
    bend(p, "tail1", -0.35, 0.8, 0, k);
    bend(p, "tail2", 0.2, 0.9 + 0.2 * sw, 0, k);
    bend(p, "tail3", 0, 0.8 + 0.3 * sw, 0, k);
    p.bones.hips.position.y += (p.rest.hips.y - 0.1 - p.bones.hips.position.y) * k;
  }
  if (d === "walk" || d === "leap" || d === "crouch") {
    bend(p, "neck", 0, 0, 0, k);
    bend(p, "tail2", 0.15, 0.25 * sin(t * 1.7 - 0.8), 0, k);
    bend(p, "tail3", 0.2, 0.3 * sin(t * 1.7 - 1.6), 0, k);
  }
  const alert = d === "crouch" || d === "leap" ? 1 : 0;
  bend(p, "earL", -0.12 * alert, 0.3 * alert, 0.05 * sin(t * 3.1) * (1 - alert), k);
  bend(p, "earR", -0.12 * alert, -0.3 * alert, 0.05 * sin(t * 2.3) * (1 - alert), k);
  const shut = d === "sit" ? 0.35 + 0.5 * max(0, sin(t * 0.7)) : alert ? -0.3 : 0;
  p.bones.lids.rotation.x += (shut - p.bones.lids.rotation.x) * k;
}

export function poseGull(p: Puppet, flap: number, spread: number, t: number, bank = 0) {
  const w = sin(flap * PI * 2);
  for (const [n, s] of [
    ["L", 1],
    ["R", -1],
  ] as const) {
    if (spread > 0.5) {
      bend(p, `wing${n}`, 0.1 * cos(flap * PI * 2), 0, s * (0.12 + 0.55 * w));
      bend(p, `tip${n}`, 0, 0, s * (-0.05 + 0.5 * sin(flap * PI * 2 - 1.1)));
      bend(p, `leg${n}`, 1.4);
    } else {
      // Folded away along its back.
      bend(p, `wing${n}`, 0.1, s * 1.25, s * -0.5);
      bend(p, `tip${n}`, 0, s * -2.55, s * 0.1);
      bend(p, `leg${n}`, 0);
    }
  }
  bend(
    p,
    "head",
    spread > 0.5 ? 0.12 : 0.08 * sin(t * 1.1),
    spread > 0.5 ? 0 : 0.5 * sin(t * 0.7),
    -bank * 0.4,
  );
  bend(p, "tail", 0.1 * w, 0, bank * 0.3);
}

export function poseHorse(p: Puppet, phase: number, amount: number, t: number) {
  const a = phase * PI * 2;
  const g = amount;
  for (const [n, o] of [
    ["L", 0],
    ["R", 0.55],
  ] as const) {
    bend(p, `fore${n}`, -0.35 * g - 0.75 * g * sin(a + o));
    bend(p, `shin${n}`, 0.25 * g + 0.95 * g * max(0, cos(a + o)));
    bend(p, `thigh${n}`, 0.1 * g - 0.7 * g * sin(a + o + 2.5));
    bend(p, `hock${n}`, 0.35 * g * max(0, cos(a + o + 2.5)) + 0.1 * g);
  }
  bend(p, "body", 0.13 * g * sin(a + 0.6));
  bend(p, "neck", 0.12 * g * sin(a + 2.2) + 0.03 * sin(t));
  bend(p, "head", -0.12 * g * sin(a + 2.4));
  bend(p, "tail", -0.5 * g + 0.2 * sin(a), 0.2 * sin(t * 2));
  p.bones.body.position.y = p.rest.body.y + 0.045 * g * sin(a);
}
