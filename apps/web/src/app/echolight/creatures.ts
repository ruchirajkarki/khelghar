/**
 * Everything alive in the cave. Each is one skinned mesh; this file moves its
 * bones from what the rules say is happening: wings that beat, brake and fold,
 * legs that find their footing, bodies that follow where the head went.
 */
import { type Cave, clearance, type Game, type Hunter, normalAt } from "@khelghar/echolight";
import * as THREE from "three";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";
import type { Assets, Creature } from "./assets";
import { type Echoes, type SkinLook, skinMaterial } from "./echo-shader";
import { depthAt, type Rock } from "./rock";

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const damp = (from: number, to: number, rate: number, dt: number) =>
  from + (to - from) * (1 - Math.exp(-rate * dt));
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ease = (t: number) => {
  const k = clamp(t);
  return k * k * (3 - 2 * k);
};

// Working room, so that nothing is made anew every frame.
const E1 = new THREE.Euler();
const Q1 = new THREE.Quaternion();
const Q2 = new THREE.Quaternion();
const M1 = new THREE.Matrix4();
const A1 = V();
const A2 = V();
const A3 = V();
const A4 = V();
const A5 = V();
const A6 = V();
const A7 = V();
const Z = V(0, 0, 1);

/** A creature's skeleton, by bone name. */
class Rig {
  readonly root: THREE.Object3D;
  readonly mesh: THREE.SkinnedMesh;
  private bones = new Map<string, THREE.Bone>();

  constructor(source: THREE.SkinnedMesh, material: THREE.Material, owner: string) {
    // Clone the mesh with its own bones.
    let top: THREE.Object3D = source;
    while (top.parent) top = top.parent;
    const copy = cloneSkinned(top);
    let mesh: THREE.SkinnedMesh | undefined;
    copy.traverse((o) => {
      const m = o as THREE.SkinnedMesh;
      if (m.isSkinnedMesh && m.skeleton.bones[0].name.startsWith(owner)) mesh = m;
    });
    if (!mesh) throw new Error(`${owner} lost its mesh`);
    this.mesh = mesh;
    mesh.material = material;
    mesh.frustumCulled = false;
    this.root = new THREE.Group();
    const { bones } = mesh.skeleton;
    const tops = bones.filter((b) => !bones.includes(b.parent as THREE.Bone));
    // "bat:arm.r" arrives as "batarmr".
    for (const b of bones) this.bones.set(b.name.slice(owner.length), b);
    for (const b of tops) this.root.add(b);
    this.root.add(mesh);
    this.root.visible = false;
  }

  bone(name: string): THREE.Bone {
    const b = this.bones.get(name.replace(".", ""));
    if (!b) throw new Error(`No bone called ${name}`);
    return b;
  }

  turn(name: string, x: number, y = 0, z = 0) {
    this.bone(name).quaternion.setFromEuler(E1.set(x, y, z));
  }
}

/** Point a rig along `dir`, with its back towards `up`. */
function face(
  o: THREE.Object3D,
  at: THREE.Vector3,
  dir: THREE.Vector3,
  up: THREE.Vector3,
  size: number,
) {
  A1.copy(dir).normalize();
  A2.crossVectors(A1, up);
  if (A2.lengthSq() < 1e-6) A2.copy(Z);
  A2.normalize();
  A3.crossVectors(A2, A1);
  M1.makeBasis(A1, A3, A2);
  o.quaternion.setFromRotationMatrix(M1);
  o.position.copy(at);
  o.scale.setScalar(size);
}

// --- Bats ----------------------------------------------------------------------

/** How a bat is holding itself. Everything eases from one to the next. */
interface Flier {
  yaw: number;
  pitch: number;
  roll: number;
  beat: number;
  /** 0 gliding, 1 beating hard. */
  effort: number;
  /** Wings cupped and tail down, to stop. */
  brake: number;
  /** Mouth open, ears forward. */
  call: number;
  fright: number;
  vx: number;
  vy: number;
}
const newFlier = (): Flier => ({
  yaw: 0,
  pitch: 0,
  roll: 0,
  beat: Math.random() * 6,
  effort: 1,
  brake: 0,
  call: 0,
  fright: 0,
  vx: 0,
  vy: 0,
});

/** `fold`: 0 wings spread, 1 shut. */
function poseBat(r: Rig, f: Flier, fold: number, time: number) {
  const e = f.effort;
  // Down is quick and wide; on the way up the wrists fold to spill the air.
  const c = Math.sin(f.beat);
  const rise = Math.max(0, Math.cos(f.beat));
  const swing = (0.18 + 0.62 * e) * c + 0.1 + (1 - e) * 0.1;
  const late = Math.sin(f.beat - 0.75) * (0.12 + 0.36 * e);
  const later = Math.sin(f.beat - 1.35) * (0.1 + 0.34 * e);
  const tuck = rise * e * 0.55 + f.brake * 0.12;
  for (const [tag, s] of [
    ["r", 1],
    ["l", -1],
  ] as const) {
    const w = 1 - fold;
    r.turn(
      `arm.${tag}`,
      -s * (swing * w - fold * 0.5),
      s * (-tuck * 0.35 - fold * 1.0 + f.brake * 0.25 * w),
      s * fold * 0.2,
    );
    r.turn(`fore.${tag}`, -s * (late * w + fold * 0.25), s * (tuck * 0.6 + fold * 2.35), 0);
    const spread = tuck * 0.75 + fold * 2.75;
    r.turn(`d3a.${tag}`, -s * later * 0.8 * w, -s * spread, -s * f.brake * 0.3 * w);
    r.turn(`d4a.${tag}`, -s * later * 0.9 * w, -s * (tuck * 0.5 + fold * 2.2), 0);
    r.turn(
      `d5a.${tag}`,
      -s * (later * 0.7 + f.brake * 0.35) * w,
      -s * (tuck * 0.25 + fold * 1.6),
      0,
    );
    const curl = (-0.16 - later * 0.7 - f.brake * 0.3) * w + fold * 0.25;
    r.turn(`d3b.${tag}`, -s * curl, 0, 0);
    r.turn(`d3c.${tag}`, -s * curl * 1.2, 0, 0);
    r.turn(`d4b.${tag}`, -s * curl * 1.3, 0, 0);
    r.turn(`d5b.${tag}`, -s * curl * 1.4, 0, 0);
    // Ears swing to what they hear.
    const flick = Math.sin(time * 1.9 + s) * 0.07 + Math.sin(time * 7.3 + s * 2) * 0.02;
    r.turn(
      `ear1.${tag}`,
      s * (0.1 + f.fright * 0.35),
      0,
      -0.28 * f.call + 0.55 * f.fright + flick + 0.12 * e,
    );
    r.turn(
      `ear2.${tag}`,
      s * f.fright * 0.3,
      0,
      -0.35 * f.call + 0.5 * f.fright + flick * 1.5 + 0.1 * e,
    );
    r.turn(`thigh.${tag}`, -s * (0.1 * c * e), 0, -0.35 * f.brake + fold * 0.3);
    r.turn(`shin.${tag}`, 0, s * fold * 0.2, -0.3 * f.brake);
  }
  r.turn("pelvis", 0, 0, -0.06 * c * e - 0.3 * f.brake);
  r.turn("tail1", 0, 0, -0.12 * c * e - 0.55 * f.brake - fold * 0.5);
  r.turn("tail2", 0, 0, -0.1 * c * e - 0.4 * f.brake - fold * 0.5);
  r.turn("neck", 0, 0, 0.04 * c * e + 0.22 * f.brake - f.pitch * 0.18);
  r.turn("head", 0, Math.sin(time * 0.9) * 0.08, 0.03 * c * e + 0.18 * f.call - f.pitch * 0.25);
  r.turn("jaw", 0, 0, -0.62 * f.call);
}

function steer(f: Flier, vx: number, vy: number, facing: number, dt: number, calm: boolean) {
  const speed = Math.hypot(vx, vy);
  const slowing = clamp((Math.hypot(f.vx, f.vy) - speed) * 1.4);
  f.vx = damp(f.vx, vx, 6, dt);
  f.vy = damp(f.vy, vy, 6, dt);
  const want = facing > 0 ? 0 : Math.PI;
  const before = f.yaw;
  f.yaw = damp(f.yaw, want, 8, dt);
  // It leans into its turns.
  f.roll = damp(f.roll, clamp((f.yaw - before) / Math.max(dt, 0.004) / 9, -0.8, 0.8), 7, dt);
  f.pitch = damp(f.pitch, clamp(vy * 0.14 + (speed < 1 ? 0.35 : 0), -0.85, 0.9), 7, dt);
  // Hovering and climbing are hard work; falling is free.
  const work = clamp((speed < 1.4 ? 0.95 : 0.55) + vy * 0.11, 0.06, 1);
  f.effort = damp(f.effort, work, 5, dt);
  f.brake = damp(f.brake, slowing, 7, dt);
  f.call = Math.max(0, f.call - dt * 2.6);
  f.beat += dt * (calm ? 7 : 8.5 + f.effort * 9);
}

function placeBat(r: Rig, x: number, y: number, z: number, size: number, f: Flier) {
  r.root.visible = true;
  r.root.position.set(x, y, z);
  r.root.scale.setScalar(size);
  // Tip its back towards us, so the wings show.
  Q1.setFromEuler(E1.set(0.8, 0, 0));
  Q2.setFromEuler(E1.set(f.roll, f.yaw, 0, "YXZ"));
  Q1.multiply(Q2);
  Q2.setFromEuler(E1.set(0, 0, f.pitch, "XYZ"));
  r.root.quaternion.copy(Q1.multiply(Q2));
}

// --- Hunters ---------------------------------------------------------------------

interface Leg {
  foot: THREE.Vector3;
  from: THREE.Vector3;
  to: THREE.Vector3;
  t: number;
}

interface Motion {
  rig: Rig;
  at: THREE.Vector3;
  dir: THREE.Vector3;
  up: THREE.Vector3;
  gape: number;
  legs: Leg[];
  /** Where the head has been, newest first, evenly spaced. */
  trail: THREE.Vector3[];
}

const FEMUR = 1.62;
const TIBIA = 1.72;
const TARSUS = 0.52;
const HIPS: [number, number][] = [
  [0.14, 0.4],
  [-0.05, 0.44],
  [-0.23, 0.38],
];
const TRAIL = 0.09;

/** Turn `bone` so that what lay along `rest` points along `to`, in the world. */
function aim(bone: THREE.Bone, rest: THREE.Vector3, to: THREE.Vector3, up: THREE.Vector3) {
  // Two axes fix it: along the limb, and which way its back faces.
  A5.copy(to).normalize();
  A6.crossVectors(up, A5);
  if (A6.lengthSq() < 1e-6) A6.set(1, 0, 0);
  A6.normalize();
  A7.crossVectors(A5, A6);
  // At rest the limb runs along +z or -z with its back up.
  if (rest.z > 0) M1.makeBasis(A6, A7, A5);
  else M1.makeBasis(A6.negate(), A7, A5.negate());
  Q1.setFromRotationMatrix(M1);
  if (bone.parent) {
    bone.parent.updateWorldMatrix(true, false);
    bone.parent.matrixWorld.decompose(A4, Q2, A3);
    Q1.premultiply(Q2.invert());
  }
  bone.quaternion.copy(Q1);
  bone.updateMatrixWorld();
}

/** Lay a chain of bones through points on the trail, from the head back. */
function lay(
  rig: Rig,
  points: (i: number, out: THREE.Vector3) => THREE.Vector3,
  count: number,
  up: THREE.Vector3,
  twist = 0,
) {
  const at = V();
  const next = V();
  const parent = new THREE.Quaternion().copy(rig.root.quaternion);
  for (let i = 0; i < count; i++) {
    points(i, at);
    points(i + 1, next);
    A1.subVectors(at, next);
    if (A1.lengthSq() < 1e-7) A1.set(1, 0, 0);
    A1.normalize();
    A2.crossVectors(A1, up);
    if (A2.lengthSq() < 1e-6) A2.copy(Z);
    A2.normalize();
    A3.crossVectors(A2, A1);
    M1.makeBasis(A1, A3, A2);
    Q1.setFromRotationMatrix(M1);
    if (twist) Q1.multiply(Q2.setFromAxisAngle(A4.set(1, 0, 0), twist * i));
    const bone = rig.bone(`s${i}`);
    bone.quaternion.copy(parent).invert().multiply(Q1);
    parent.copy(Q1);
  }
}

const FROM = V(0, 0, 1);
const BACK = V(0, 0, -1);

export class Creatures {
  readonly group = new THREE.Group();
  private materials = new Map<string, THREE.ShaderMaterial>();
  private sources = new Map<Creature, THREE.SkinnedMesh>();
  private you: Rig | null = null;
  private pups: Rig[] = [];
  private moths: Rig[] = [];
  private motions: Motion[] = [];
  private stones: THREE.Mesh[] = [];
  private drops: THREE.Mesh[] = [];
  private me = newFlier();
  private fliers: Flier[] = [];
  /** `far` runs from 0 in the cave to 1, lost against the sky. */
  private flock: { flier: Flier; rig: Rig; at: THREE.Vector3; seed: number; far: number }[] = [];
  private rock: Rock | null = null;

  /** Each time the bat's wings come down. */
  onBeat: (effort: number) => void = () => {};

  constructor(
    private assets: Assets,
    private echoes: Echoes,
    private calm: boolean,
  ) {}

  /** Fetch creatures by name. Asking twice costs nothing. */
  async load(names: Creature[]) {
    const LOOK: Record<Creature, SkinLook> = {
      bat: { tint: "#ffffff", rim: "#fff1e2", self: 1.5, keep: 0.45, blood: "#d9a68e" },
      "bat-far": { rim: "#ffdcc4", self: 0.3, keep: 0.8 },
      pup: { rim: "#ffdcc4", self: 0.34, keep: 0.85, blood: "#d9a68e" },
      moth: { keep: 2, blood: "#ffd08a" },
      snag: { keep: 0.42, felt: 1.5, blood: "#ff6a4a" },
      eel: { keep: 0.42, felt: 1.5, blood: "#ff8a6a" },
      stalker: { tint: "#fff2e4", keep: 0.42, felt: 1.5 },
    };
    await Promise.all(
      names.map(async (n) => {
        if (this.sources.has(n)) return;
        const [mesh, maps] = await Promise.all([this.assets.creature(n), this.assets.skin(n)]);
        if (this.sources.has(n)) return;
        this.sources.set(n, mesh);
        this.materials.set(n, skinMaterial(this.echoes, maps, LOOK[n]));
        if (n === "pup") {
          // Lost pups give off no light of their own: only an echo finds them.
          this.materials.set(
            "lost",
            skinMaterial(this.echoes, maps, { keep: 1.8, blood: "#d9a68e" }),
          );
        }
      }),
    );
  }

  private rig(name: Creature): Rig {
    const mesh = this.sources.get(name);
    const material = this.materials.get(name);
    if (!mesh || !material) throw new Error(`${name} isn't loaded`);
    const r = new Rig(mesh, material, name === "bat-far" ? "bat" : name);
    this.group.add(r.root);
    return r;
  }

  /** Set the scene for a new flight. `stone` and `drop` are what falls. */
  reset(game: Game, rock: Rock, stone: THREE.Material, drop: THREE.Material) {
    this.rock = rock;
    this.group.clear();
    for (const r of [
      this.you,
      ...this.pups,
      ...this.moths,
      ...this.motions.map((m) => m.rig),
      ...this.flock.map((f) => f.rig),
    ]) {
      r?.mesh.skeleton.dispose();
    }
    this.you = this.rig("bat");
    this.me = newFlier();
    this.pups = game.pups.map(() => this.rig("pup"));
    this.fliers = game.pups.map(newFlier);
    this.moths = game.moths.map(() => this.rig("moth"));
    this.flock = [];
    this.motions = game.hunters.map((h) => this.begin(game.cave, h));
    const piece = (name: string, material: THREE.Material) => {
      const m = new THREE.Mesh(this.dressed(name), material);
      this.group.add(m);
      return m;
    };
    this.stones = game.stones.map(() => piece("stone", stone));
    this.drops = game.cave.drips.map(() => {
      const m = new THREE.Mesh(BEAD, drop);
      this.group.add(m);
      return m;
    });
  }

  /** A loose piece, with the corner data the rock's shader expects. */
  private dressed(name: string) {
    const g = this.assets.part(name);
    if (!g.attributes.aMix) {
      const s = g.attributes.aShade;
      const mix = new Uint8Array(s.count * 4);
      for (let i = 0; i < s.count; i++) mix[i * 4 + 3] = s.getX(i) * 255;
      g.setAttribute("aMix", new THREE.BufferAttribute(mix, 4, true));
    }
    return g;
  }

  private begin(cave: Cave, h: Hunter): Motion {
    const rig = this.rig(h.kind);
    rig.root.visible = true;
    const at = V(h.x, h.y, h.kind === "eel" ? 0 : -0.5);
    const m: Motion = {
      rig,
      at,
      dir: V(h.dir.x, h.dir.y, 0),
      up: V(0, 1, 0.4),
      gape: 0,
      legs: [],
      trail: Array.from({ length: 74 }, (_, i) => V(at.x - i * TRAIL, at.y, 0)),
    };
    if (h.kind === "stalker") {
      for (let i = 0; i < 6; i++) {
        const foot = this.foothold(cave, m, i, V());
        m.legs.push({ foot, from: foot.clone(), to: foot.clone(), t: 1 });
      }
    }
    return m;
  }

  /** Where a leg would like to stand: on whatever rock is around it. */
  private foothold(cave: Cave, m: Motion, i: number, out: THREE.Vector3): THREE.Vector3 {
    const side = i % 2 ? 1 : -1;
    const row = (i >> 1) - 1;
    A1.crossVectors(m.dir, m.up).normalize();
    out.copy(m.dir).multiplyScalar(-row * 1.35 + 0.25 * Math.sin(i * 2.9));
    out.addScaledVector(A1, side * (2.05 - Math.abs(row) * 0.3 + 0.25 * Math.sin(i * 4.7)));
    let x = m.at.x + out.x;
    let y = m.at.y + out.y;
    for (let k = 0; k < 4; k++) {
      const s = clearance(cave, x, y);
      if (s > -0.05) break;
      const n = normalAt(cave, x, y);
      x -= n.x * (s + 0.02);
      y -= n.y * (s + 0.02);
    }
    // Some feet reach the walls, the rest the rock behind.
    const deep = this.rock ? depthAt(this.rock, x, y, m.at.z + 0.7) : -2;
    return out.set(x, y, Math.max(m.at.z - 2.3, deep));
  }

  /** The player has called: it shows. */
  called(loud: boolean) {
    this.me.call = loud ? 1.5 : 0.9;
  }
  peeped(i: number) {
    if (this.fliers[i]) this.fliers[i].call = 1;
  }

  update(game: Game, dt: number) {
    const { cave, bat, time } = game;
    const you = this.you;
    if (!you) return;
    you.root.visible = game.status !== "caught";
    const nearby = game.hunters.some(
      (h) => h.mood !== "asleep" && Math.hypot(h.x - bat.x, h.y - bat.y) < 6,
    );
    if (you.root.visible) {
      const f = this.me;
      const before = Math.floor((f.beat - 1.2) / (Math.PI * 2));
      steer(f, bat.vx, bat.vy, bat.facing, dt, this.calm);
      if (Math.floor((f.beat - 1.2) / (Math.PI * 2)) > before) this.onBeat(f.effort);
      f.fright = damp(f.fright, nearby ? 0.7 : 0, 4, dt);
      const bob = this.calm ? 0 : Math.sin(f.beat) * -0.05 * f.effort;
      placeBat(you, bat.x, bat.y + bob, 0, 1.12, f);
      poseBat(you, f, 0, time);
    }
    game.pups.forEach((p, i) => {
      const f = this.fliers[i];
      const r = this.pups[i];
      if (p.state === "lost") {
        // Asleep under the roof, wrapped in its wings; it stirs when it answers.
        r.mesh.material = this.materials.get("lost") as THREE.Material;
        r.root.visible = true;
        f.call = Math.max(0, f.call - dt * 1.2);
        f.effort = 0;
        const sway = Math.sin(time * 1.3 + i * 2) * 0.07 + Math.sin(time * 9) * 0.05 * f.call;
        r.root.position.set(p.x, p.y + 0.52, -0.22);
        r.root.scale.setScalar(0.66);
        // Head down, its front towards us and a little aside.
        A1.set(0.12 + sway, -1, 0.1).normalize();
        A2.set(Math.sin(i * 1.7) * 0.5 + sway * 2, 0, -1).normalize();
        face(r.root, A4.set(p.x, p.y + 0.12, -0.25), A5.copy(A1), A6.copy(A2), 0.66);
        f.pitch = 0;
        poseBat(r, f, 1 - f.call * 0.16, time);
        f.yaw = 0;
        return;
      }
      r.mesh.material = this.materials.get("pup") as THREE.Material;
      if (game.status === "caught") {
        r.root.visible = false;
        return;
      }
      const vx = (p.x - r.root.position.x) / Math.max(dt, 0.008);
      const vy = (p.y - r.root.position.y) / Math.max(dt, 0.008);
      const far = Math.hypot(vx, vy) > 40;
      steer(f, far ? 0 : vx, far ? 0 : vy, bat.x - p.x > -0.05 ? 1 : -1, dt, this.calm);
      f.fright = damp(f.fright, clamp(1 - game.calm / 3) * 0.8 + (nearby ? 0.5 : 0), 3, dt);
      placeBat(r, p.x, p.y, -0.25 - i * 0.05, 0.58, f);
      poseBat(r, f, 0, time + i);
    });
    for (const f of this.flock) {
      f.rig.root.visible = f.at.y > -50 && f.far < 1;
      if (!f.rig.root.visible) continue;
      placeBat(f.rig, f.at.x, f.at.y, f.at.z, 0.72 * (1 - 0.85 * f.far), f.flier);
      poseBat(f.rig, f.flier, 0, time + f.seed);
    }

    game.moths.forEach((m, i) => {
      const r = this.moths[i];
      r.root.visible = !m.eaten;
      if (m.eaten) return;
      const a = time * 1.3 + i;
      face(
        r.root,
        A4.set(m.x, m.y, -0.2),
        A5.set(Math.cos(a), 0.45 + 0.2 * Math.sin(time * 3 + i), Math.sin(a) * 0.7),
        A6.set(0, 1, 0.8),
        1.15,
      );
      const w = time * (this.calm ? 10 : 34) + i * 2;
      const beat = Math.sin(w);
      const lag = Math.sin(w - 0.6);
      for (const [tag, s] of [
        ["r", 1],
        ["l", -1],
      ] as const) {
        r.turn(`fore.${tag}`, -s * (0.35 + beat * 0.95), -s * 0.25 * Math.cos(w), 0);
        r.turn(`hind.${tag}`, -s * (0.25 + lag * 0.8), 0, 0);
        r.turn(`horn.${tag}`, 0, s * 0.1 * Math.sin(time * 5 + i), 0.1 * Math.sin(time * 4.1 + i));
      }
      r.turn("belly", 0, 0, -0.18 - beat * 0.08);
    });

    game.stones.forEach((s, i) => {
      const m = this.stones[i];
      m.visible = s.y > cave.stones[i].floor - 1;
      m.position.set(s.x, s.y + 0.2, 0);
      m.scale.setScalar(1.12);
      const shake = s.state === "falling" ? Math.sin(time * 9) * 0.4 : 0;
      m.rotation.set(0, i * 1.9, shake + (s.state === "down" ? 1.3 : 0));
    });
    cave.drips.forEach((d, i) => {
      // The drop you see lands when the rules say it does.
      const phase = (time - 1 - d.offset) % d.every;
      const left = phase < 0 ? -phase : d.every - phase;
      const fall = Math.sqrt((2 * Math.max(0, d.y - d.floor)) / 16);
      const falling = left < fall;
      const m = this.drops[i];
      const size = falling ? 0.085 : 0.085 * clamp(1 - left / d.every);
      m.position.set(d.x, falling ? d.floor + 8 * (fall ** 2 - (fall - left) ** 2) : d.y - size, 0);
      m.scale.set(size, size * (falling ? 1.5 : 1.25), size);
    });

    game.hunters.forEach((h, i) => {
      const m = this.motions[i];
      if (h.kind === "snag") this.snag(h, m, time, dt);
      else if (h.kind === "stalker") this.stalk(cave, h, m, time, dt);
      else this.swim(h, m, time, dt, cave.pools[h.pool].y - 1.1);
    });
  }

  private snag(h: Hunter, m: Motion, time: number, dt: number) {
    const age = time - h.since;
    const open =
      h.mood === "windUp"
        ? 1
        : h.mood === "strike"
          ? age < 0.13
            ? 1.2
            : 0.02
          : h.mood === "stirred"
            ? 0.42
            : 0.1;
    m.gape = damp(m.gape, open + Math.sin(time * 1.7) * 0.03, h.mood === "strike" ? 40 : 7, dt);
    A1.set(h.dir.x, h.dir.y, 0.3).normalize();
    const out = A5.copy(A1).clone();
    const lunge = Math.hypot(h.x - h.home.x, h.y - h.home.y);
    // Asleep, only its snout shows. Woken, it noses about; winding up, it draws back.
    const show =
      h.mood === "windUp" ? 0.15 - 0.3 * ease(age / 0.4) : h.mood === "asleep" ? -0.35 : 0.12;
    const root = V(h.home.x - h.dir.x * 0.6, h.home.y - h.dir.y * 0.6, -0.75);
    const head = root.clone().addScaledVector(out, 0.35 + show);
    if (h.mood === "stirred") {
      head.x += Math.sin(time * 2.3) * 0.12 * h.dir.y;
      head.y += Math.sin(time * 2.3) * 0.12 * h.dir.x;
    }
    // The rules place the bite; the head's middle goes there.
    if (lunge > 0.05) head.lerp(A4.set(h.x, h.y, 0), Math.min(1, lunge / 1.2));
    if (h.mood === "asleep") A6.copy(out);
    else A6.set(h.target.x - root.x, h.target.y - root.y, 0.3).normalize();
    m.dir.lerp(A6, 1 - Math.exp(-9 * dt)).normalize();
    const { rig } = m;
    rig.root.scale.setScalar(0.92);
    rig.root.quaternion.identity();
    m.up.set(0, 1, 0.5).normalize();
    // Its neck runs back down the hole it lives in.
    const start = head.clone().addScaledVector(m.dir, -0.25);
    const gap = 0.622 * 0.92;
    const hole = root.clone().addScaledVector(out, -0.2);
    const reach = start.distanceTo(hole);
    const path = (i: number, to: THREE.Vector3) => {
      const d = i * gap;
      if (d < reach) {
        const k = d / Math.max(0.001, reach);
        to.lerpVectors(start, hole, k);
        const bow = Math.sin(k * Math.PI) * 0.16 * Math.min(1.5, reach);
        return to.add(A4.set(-m.dir.y * bow, m.dir.x * bow, 0.1 * bow));
      }
      // Past the hole it turns away from us, into the rock.
      const deep = d - reach;
      to.copy(hole).addScaledVector(out, -Math.min(deep, 0.7));
      to.z -= Math.max(0, deep - 0.4) * 0.95;
      return to;
    };
    path(0, rig.root.position);
    const s0 = rig.bone("s0");
    s0.position.set(0, 0, 0);
    lay(rig, path, 9, m.up);
    const h0 = rig.bone("head");
    A1.copy(m.dir);
    A2.crossVectors(A1, m.up).normalize();
    A3.crossVectors(A2, A1);
    Q1.setFromRotationMatrix(M1.makeBasis(A1, A3, A2));
    h0.quaternion.copy(s0.quaternion).invert().multiply(Q1);
    // Both jaws give: the skull tips back as the mouth drops.
    h0.quaternion.multiply(Q2.setFromEuler(E1.set(0, 0, m.gape * 0.36)));
    rig.turn("jaw", 0, 0, 0.13 - m.gape * 0.98);
  }

  private stalk(cave: Cave, h: Hunter, m: Motion, time: number, dt: number) {
    const moving = h.mood === "hunt" || h.mood === "return";
    const n = normalAt(cave, h.x, h.y);
    A6.set(n.x * 0.5, n.y * 0.5 + 0.25, 1).normalize();
    m.up.lerp(A6, 1 - Math.exp(-5 * dt)).normalize();
    if (moving) m.dir.lerp(A6.set(h.dir.x, h.dir.y, 0), 1 - Math.exp(-10 * dt)).normalize();
    const rest = Math.max(-1.7, (this.rock ? depthAt(this.rock, h.x, h.y) : -2) + 0.75);
    m.at.set(h.x, h.y, damp(m.at.z, moving ? -0.5 : Math.min(-0.5, rest), 5, dt));
    const { rig } = m;
    const awake = h.mood !== "asleep";
    const breath = Math.sin(time * (awake ? 5 : 1.2)) * 0.02;
    // The body sways a little against its own steps.
    A5.copy(m.dir).addScaledVector(
      A6.set(-m.dir.y, m.dir.x, 0),
      Math.sin(time * 9) * (moving ? 0.07 : 0),
    );
    face(rig.root, m.at, A4.copy(A5), m.up, 1);
    rig.turn(
      "belly",
      0,
      Math.sin(time * 4.5) * (moving ? 0.1 : 0.02),
      breath * 2 + (moving ? 0.1 : 0),
    );
    // Arms: folded at rest, spread and reaching when it hunts.
    const reach =
      h.mood === "hunt"
        ? 1
        : h.mood === "search"
          ? 0.6 + 0.3 * Math.sin(time * 3)
          : awake
            ? 0.4
            : 0;
    m.gape = damp(m.gape, reach, 6, dt);
    for (const [tag, s] of [
      ["r", 1],
      ["l", -1],
    ] as const) {
      rig.turn(`arm1.${tag}`, 0, s * (0.35 * m.gape - 0.1), 0.12 * m.gape);
      rig.turn(`arm2.${tag}`, 0, s * (0.15 - 0.55 * m.gape), 0);
      rig.turn(`arm3.${tag}`, 0, s * (0.35 - 1.1 * m.gape + 0.1 * Math.sin(time * 6 + s)), 0);
    }
    rig.root.updateMatrixWorld(true);
    m.legs.forEach((leg, i) => {
      const want = this.foothold(cave, m, i, WANT);
      if (
        leg.t >= 1 &&
        leg.to.distanceTo(want) > (moving ? 1.05 : 0.7) &&
        m.legs[(i + 1) % 6].t > 0.55 &&
        m.legs[(i + 5) % 6].t > 0.55
      ) {
        leg.from.copy(leg.foot);
        leg.to.copy(want).addScaledVector(m.dir, moving ? 0.55 : 0);
        leg.t = 0;
      }
      if (leg.t < 1) {
        leg.t = Math.min(1, leg.t + dt / 0.13);
        leg.foot
          .lerpVectors(leg.from, leg.to, ease(leg.t))
          .addScaledVector(m.up, Math.sin(leg.t * Math.PI) * 0.4);
      }
      this.reach(rig, i, leg.foot, m);
    });
    // The two whips never stop feeling: ahead when it hunts, all about when it searches.
    for (const [tag, s] of [
      ["r", 1],
      ["l", -1],
    ] as const) {
      const pace = h.mood === "search" ? 3.4 : moving ? 4.5 : awake ? 2 : 0.5;
      const sweep = (moving ? 1.0 : 0.65) + Math.sin(time * pace + s) * (awake ? 0.42 : 0.12);
      rig.turn(
        `whip0.${tag}`,
        -s * (0.55 + 0.25 * Math.sin(time * pace * 0.8 + s * 2)),
        s * sweep,
        0,
      );
      rig.turn(`whip1.${tag}`, s * (0.75 + 0.2 * Math.sin(time * pace * 1.1 + 1)), s * 0.35, 0);
      for (let j = 2; j < 7; j++) {
        rig.turn(
          `whip${j}.${tag}`,
          s * (0.12 + 0.13 * Math.sin(time * pace * 1.3 - j * 0.8 + s)),
          s * 0.16 * Math.sin(time * pace - j * 0.7),
          0,
        );
      }
    }
  }

  /** Two long bones and a foot, bent to stand on a spot. */
  private reach(rig: Rig, i: number, foot: THREE.Vector3, m: Motion) {
    const tag = i % 2 ? "r" : "l";
    const s = i % 2 ? 1 : -1;
    const row = i >> 1;
    const rest = s > 0 ? FROM : BACK;
    const femur = rig.bone(`femur${row}.${tag}`);
    const hip = LEG[0].set(HIPS[row][0], 0, HIPS[row][1] * s).applyMatrix4(rig.root.matrixWorld);
    const side = LEG[1].crossVectors(m.dir, m.up).normalize().multiplyScalar(s);
    // The ankle stands off the rock, so the foot comes down onto it.
    const ankle = LEG[2]
      .copy(foot)
      .addScaledVector(m.up, TARSUS * 0.75)
      .addScaledVector(side, -TARSUS * 0.4);
    const span = LEG[3].subVectors(ankle, hip);
    const len = clamp(span.length(), 0.5, FEMUR + TIBIA - 0.05);
    const line = LEG[4].copy(span).normalize();
    const along = clamp((FEMUR * FEMUR - TIBIA * TIBIA + len * len) / (2 * len), -FEMUR, FEMUR);
    const lift = Math.sqrt(Math.max(0.01, FEMUR * FEMUR - along * along));
    const bend = LEG[5].copy(m.up).addScaledVector(side, 0.45);
    bend.addScaledVector(line, -bend.dot(line)).normalize();
    const knee = LEG[6].copy(hip).addScaledVector(line, along).addScaledVector(bend, lift);
    aim(femur, rest, LEG[7].subVectors(knee, hip), m.up);
    aim(
      rig.bone(`tibia${row}.${tag}`),
      rest,
      LEG[7].copy(hip).addScaledVector(line, len).sub(knee),
      m.up,
    );
    LEG[8].copy(hip).addScaledVector(line, len);
    aim(rig.bone(`tarsus${row}.${tag}`), rest, LEG[7].subVectors(foot, LEG[8]), m.up);
  }

  private swim(h: Hunter, m: Motion, time: number, dt: number, deep: number) {
    const age = time - h.since;
    const lazy = h.mood === "asleep" || h.mood === "search";
    const wave = Math.sin(time * (h.mood === "hunt" ? 9 : 2.2)) * 0.1;
    const at = A4.set(h.x, h.y + (h.mood === "strike" ? 0 : wave), 0).clone();
    const last = m.trail[0];
    const gone = at.clone().sub(last);
    const d = gone.length();
    if (d > TRAIL) {
      const steps = Math.min(60, Math.floor(d / TRAIL));
      for (let k = 1; k <= steps; k++) {
        const old = m.trail.pop() as THREE.Vector3;
        m.trail.unshift(old.copy(last).addScaledVector(gone, k / steps));
      }
      m.dir.lerp(gone.normalize(), 1 - Math.exp(-14 * dt)).normalize();
    }
    // Whatever is still out of the water falls back in.
    if (h.mood !== "strike") {
      for (const p of m.trail) if (p.y > deep + 0.2) p.y = Math.max(deep + 0.2, p.y - dt * 9);
    }
    if (h.mood === "windUp")
      m.dir.lerp(A6.set(m.dir.x * 0.2, 1, 0), 1 - Math.exp(-6 * dt)).normalize();
    const open = h.mood === "strike" ? (age < 0.45 ? 1.1 : 0.1) : h.mood === "windUp" ? 0.5 : 0.08;
    m.gape = damp(m.gape, open, 12, dt);
    const { rig } = m;
    rig.root.scale.setScalar(1);
    rig.root.quaternion.identity();
    const gap = 5.4 / 14 / TRAIL;
    const beat = lazy ? 2.6 : 9;
    const path = (i: number, to: THREE.Vector3) => {
      const k = Math.min(m.trail.length - 1, Math.round(1 + i * gap));
      to.copy(m.trail[k]);
      // Swimming is a wave that grows towards the tail.
      const amp = (0.03 + i * 0.022) * (h.mood === "strike" ? 0.5 : 1);
      to.z += Math.sin(time * beat - i * 0.62) * amp;
      to.y += Math.cos(time * beat * 0.7 - i * 0.5) * amp * 0.35;
      return to;
    };
    path(0, rig.root.position);
    const s0 = rig.bone("s0");
    s0.position.set(0, 0, 0);
    m.up.set(0, 1, 0.35).normalize();
    // Belly to the rock when it leaps: up is away from where it's going.
    if (Math.abs(m.dir.y) > 0.8) m.up.set(-Math.sign(m.dir.x || 1), 0.1, 0.5).normalize();
    lay(rig, path, 14, m.up);
    const h0 = rig.bone("head");
    A1.copy(m.dir);
    A2.crossVectors(A1, m.up).normalize();
    A3.crossVectors(A2, A1);
    Q1.setFromRotationMatrix(M1.makeBasis(A1, A3, A2));
    h0.quaternion.copy(s0.quaternion).invert().multiply(Q1);
    h0.quaternion.multiply(Q2.setFromEuler(E1.set(0, 0, m.gape * 0.3)));
    rig.turn("jaw", 0, 0, 0.05 - m.gape * 0.9);
  }

  /** Leave out whoever is off the screen, or in the dark with no light of their own. */
  cull(x: number, y: number, wide: number, tall: number) {
    const near = (px: number, py: number, r: number) =>
      Math.abs(px - x) < wide + r && Math.abs(py - y) < tall + r;
    const seen = (r: Rig, size: number, lit: boolean) => {
      const { position: p } = r.root;
      r.mesh.visible = near(p.x, p.y, size) && (lit || this.echoes.lights(p.x, p.y, size));
    };
    for (const r of this.pups) seen(r, 1.6, r.mesh.material !== this.materials.get("lost"));
    for (const r of this.moths) seen(r, 1, false);
    for (const f of this.flock) seen(f.rig, 1.6, true);
    for (const m of this.motions) seen(m.rig, 4.5, false);
  }

  /** The whole colony, streaming up and out. `t` counts from 0. */
  colony(from: THREE.Vector3, to: THREE.Vector3, t: number, dt: number, many: number) {
    if (!this.flock.length) {
      if (!this.sources.has("bat-far")) return;
      this.flock = Array.from({ length: many }, (_, i) => ({
        flier: newFlier(),
        rig: this.rig("bat-far"),
        at: V(),
        seed: i,
        far: 0,
      }));
    }
    for (const f of this.flock) {
      const go = (t - f.seed * (5.8 / many)) / 3.4;
      const k = ease(go);
      const turn = f.seed * 2.4 + t * 1.6;
      const wide = 2.4 * Math.sin(clamp(go) * Math.PI) + 0.4;
      const before = f.at.x;
      f.at.lerpVectors(from, to, k);
      f.at.x += Math.cos(turn) * wide;
      f.far = clamp((go - 0.85) / 1.1);
      f.at.y += Math.sin(turn * 0.7) * wide * 0.5;
      f.at.x += f.far * Math.cos(f.seed * 2.4) * 2.2;
      f.at.z += Math.sin(turn) * 1.1;
      if (go < 0) f.at.y = -99;
      steer(
        f.flier,
        (f.at.x - before) / Math.max(dt, 0.01),
        3,
        f.at.x >= before ? 1 : -1,
        dt,
        this.calm,
      );
    }
  }

  dispose() {
    for (const m of this.materials.values()) m.dispose();
    this.group.traverse((o) => {
      const m = o as THREE.SkinnedMesh;
      if (m.isSkinnedMesh) m.skeleton.dispose();
    });
    this.group.clear();
  }
}

const WANT = V();
const LEG = Array.from({ length: 9 }, () => V());
const BEAD = new THREE.SphereGeometry(1, 12, 9);
{
  const mix = new Uint8Array(BEAD.attributes.position.count * 4).fill(0);
  for (let i = 0; i < mix.length; i += 4) mix[i + 3] = 255;
  BEAD.setAttribute("aMix", new THREE.BufferAttribute(mix, 4, true));
}
