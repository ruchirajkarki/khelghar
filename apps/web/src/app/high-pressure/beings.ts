/** Everyone with a skeleton: loads a body, and moves it from what the rules say. */
import * as THREE from "three";
import type { Assets } from "./assets";
import { pack } from "./bag";
import { type Fineness, type Shared, surfaceMaterial } from "./shader";

const E = new THREE.Euler();
const Q = new THREE.Quaternion();

export class Being {
  readonly root = new THREE.Group();
  readonly mesh: THREE.SkinnedMesh;
  readonly material: THREE.ShaderMaterial;
  private bones = new Map<string, THREE.Bone>();
  private rest = new Map<string, THREE.Vector3>();
  /** Turns asked for this frame, blended into last frame's. */
  private want = new Map<string, THREE.Quaternion>();
  own: THREE.Vector4;
  tint: THREE.Vector3;

  constructor(
    assets: Assets,
    readonly name: string,
    shared: Shared,
    q: Fineness,
  ) {
    const b = assets.being(name);
    // People never melt away for the camera.
    this.material = surfaceMaterial(shared, q, { uCut: { value: 0 } });
    this.own = this.material.uniforms.uOwn.value as THREE.Vector4;
    this.tint = this.material.uniforms.uTint.value as THREE.Vector3;
    this.own.w = 0.5;
    const g = geometryOf(assets, name);
    this.mesh = new THREE.SkinnedMesh(g, this.material);
    const list = b.bones.map((d) => {
      const o = new THREE.Bone();
      // The loader numbers repeated names.
      o.name = d.name
        .replace(/_\d+$/, "")
        .replace(/(arm|fore|hand|leg|shin|foot|hind|paw)([rl])$/, "$1.$2");
      return o;
    });
    const inverses = b.bones.map((d) =>
      new THREE.Matrix4().makeTranslation(-d.at.x, -d.at.y, -d.at.z),
    );
    b.bones.forEach((d, i) => {
      const o = list[i];
      const p = d.parent >= 0 ? b.bones[d.parent].at : new THREE.Vector3();
      o.position.copy(d.at).sub(p);
      if (d.parent >= 0) list[d.parent].add(o);
      else this.mesh.add(o);
      this.bones.set(o.name, o);
      this.rest.set(o.name, o.position.clone());
    });
    this.mesh.bind(new THREE.Skeleton(list, inverses), new THREE.Matrix4());
    this.mesh.frustumCulled = false;
    this.mesh.layers.enable(2);
    this.root.add(this.mesh);
  }

  bone(name: string): THREE.Bone {
    const b = this.bones.get(name);
    if (!b) throw new Error(`${this.name} has no ${name}`);
    return b;
  }

  has(name: string) {
    return this.bones.has(name);
  }

  /** Ask for a turn of a bone, in radians about x, y and z. */
  turn(name: string, x: number, y = 0, z = 0) {
    let q = this.want.get(name);
    if (!q) {
      q = new THREE.Quaternion();
      this.want.set(name, q);
    }
    q.setFromEuler(E.set(x, y, z, "YXZ"));
  }

  lift(name: string, x: number, y: number, z: number) {
    const r = this.rest.get(name)!;
    this.bone(name).position.set(r.x + x, r.y + y, r.z + z);
  }

  /** Move towards what was asked for. `rate` is how snappy. */
  settle(rate: number, dt: number) {
    const k = 1 - Math.exp(-rate * dt);
    for (const [n, q] of this.want) this.bones.get(n)?.quaternion.slerp(q, k);
  }

  /** Point an arm along a direction given in the body's own space. */
  reach(side: "r" | "l", d: THREE.Vector3, bend = 0.5) {
    const s = side === "r" ? -1 : 1;
    // Resting arms hang out and down; find the turn from there to d.
    const from = new THREE.Vector3().copy(this.rest.get(`fore.${side}`)!).normalize();
    Q.setFromUnitVectors(from, d);
    let q = this.want.get(`arm.${side}`);
    if (!q) {
      q = new THREE.Quaternion();
      this.want.set(`arm.${side}`, q);
    }
    q.copy(Q);
    this.turn(`fore.${side}`, -bend, 0, s * 0.1);
  }

  dispose() {
    this.material.dispose();
    this.mesh.skeleton.dispose();
  }
}

const geometries = new WeakMap<Assets, Map<string, THREE.BufferGeometry>>();
function geometryOf(assets: Assets, name: string): THREE.BufferGeometry {
  let m = geometries.get(assets);
  if (!m) {
    m = new Map();
    geometries.set(assets, m);
  }
  let g = m.get(name);
  if (!g) {
    g = pack(assets.being(name).part);
    m.set(name, g);
  }
  return g;
}

export function freeBodies(assets: Assets) {
  for (const g of geometries.get(assets)?.values() ?? []) g.dispose();
  geometries.delete(assets);
}

const D = new THREE.Vector3();

/** Someone waiting to be fetched: worried, waving, coughing, or perfectly at ease. */
export function poseFolk(
  b: Being,
  o: {
    kind: string;
    state: string;
    t: number;
    nerve: number;
    id: number;
    piano: boolean;
    fast: number;
  },
  dt: number,
) {
  const t = o.t + o.id * 1.7;
  if (b.has("tail1")) {
    beast(b, o, t, dt);
    return;
  }
  const s = Math.sin;
  const fear = 1 - o.nerve;
  b.lift("hips", 0, 0, 0);
  for (const n of ["leg.r", "leg.l", "shin.r", "shin.l", "foot.r", "foot.l", "spine", "chest"])
    b.turn(n, 0);
  if (o.piano) {
    // Playing, whatever the piano is doing.
    b.lift("hips", 0, -0.3, 0);
    for (const q of ["r", "l"]) {
      b.turn(`leg.${q}`, -1.35, 0, 0);
      b.turn(`shin.${q}`, 1.35);
      const h = s(t * 7 + (q === "r" ? 0 : 1.6)) * 0.12;
      b.reach(
        q as "r",
        D.set(
          (q === "r" ? -0.16 : 0.16) + s(t * 1.9 + (q === "r" ? 0 : 2)) * 0.14,
          -0.55 + h,
          0.8,
        ).normalize(),
        0.55,
      );
      b.turn(`hand.${q}`, 0.3 + s(t * 14 + (q === "r" ? 0 : 1)) * 0.3);
    }
    b.turn("spine", 0.12 + s(t * 1.7) * 0.08, 0, s(t * 0.9) * 0.08);
    b.turn("head", 0.1 + s(t * 1.7 + 0.5) * 0.18, s(t * 0.9) * 0.25, 0);
    b.settle(14, dt);
    return;
  }
  if (o.state === "held") {
    // Slung overhead, holding their hat on.
    b.turn("spine", -0.25, 0, s(t * 5) * 0.06);
    b.turn("chest", -0.2);
    b.turn("head", -0.3 + s(t * 4) * 0.1, s(t * 2.3) * 0.3);
    b.reach("r", D.set(-0.5, 0.75 + s(t * 9) * 0.1, 0.3).normalize(), 0.9);
    b.reach("l", D.set(0.8, 0.35 + s(t * 11) * 0.25, 0.2).normalize(), 0.3);
    for (const q of ["r", "l"]) {
      const k = q === "r" ? 0 : Math.PI;
      b.turn(`leg.${q}`, -0.2 + s(t * 10 + k) * 0.35, 0, 0);
      b.turn(`shin.${q}`, 0.6 + s(t * 10 + k + 1) * 0.4);
    }
    b.settle(12, dt);
    return;
  }
  if (o.state === "thrown") {
    for (const q of ["r", "l"]) {
      const k = q === "r" ? 0 : 2.2;
      b.reach(
        q as "r",
        D.set(
          (q === "r" ? -1 : 1) * 0.8,
          0.5 + s(t * 17 + k) * 0.5,
          s(t * 13 + k) * 0.5,
        ).normalize(),
        0.3,
      );
      b.turn(`leg.${q}`, s(t * 15 + k) * 0.8, 0, (q === "r" ? -1 : 1) * 0.3);
      b.turn(`shin.${q}`, 0.6 + s(t * 12 + k) * 0.5);
    }
    b.turn("head", -0.4);
    b.settle(22, dt);
    return;
  }
  if (o.state === "sit") {
    b.lift("hips", 0, -b.bone("leg.r").position.y - 0.0, 0);
    for (const q of ["r", "l"]) {
      b.turn(`leg.${q}`, -1.45, 0, (q === "r" ? -1 : 1) * 0.22);
      b.turn(`shin.${q}`, 0.15);
      b.reach(q as "r", D.set((q === "r" ? -1 : 1) * 0.5, -0.8, 0.35).normalize(), 0.4);
    }
    b.turn("spine", 0.15);
    b.turn("head", 0.1, s(t * 6) * 0.35, 0);
    b.settle(10, dt);
    return;
  }
  // Waiting.
  const breathe = s(t * 2.1) * 0.02;
  const shift = s(t * 0.8) * 0.05;
  b.turn("hips", 0, shift, shift * 0.6);
  b.turn("spine", 0.05 + breathe + fear * 0.12, 0, -shift);
  b.turn("chest", breathe, -shift);
  const look = s(t * 0.63) * 0.5 + s(t * 1.7) * 0.15 * (1 + fear * 2);
  b.turn("head", -0.05 + fear * 0.1 + s(t * 1.1) * 0.05, look, s(t * 0.9) * 0.06);
  for (const q of ["r", "l"]) {
    b.turn(`leg.${q}`, 0, 0, (q === "r" ? 1 : -1) * 0.02 - shift);
    b.turn(`foot.${q}`, 0);
  }
  const wave = o.state === "wait" && (t % 6 < 2.6 || fear > 0.4);
  if (wave) {
    b.reach("r", D.set(-0.45, 0.85, 0.15).normalize(), 0.25);
    b.turn("hand.r", 0, 0, s(t * 11) * 0.5);
    b.reach("l", D.set(0.42, fear > 0.5 ? 0.8 : -0.8, 0.3).normalize(), fear > 0.5 ? 0.35 : 0.7);
  } else {
    b.reach("r", D.set(-0.42, -0.85, 0.12).normalize(), 0.45 + breathe * 4);
    b.reach("l", D.set(0.42, -0.85, 0.12).normalize(), 0.45 + breathe * 4);
  }
  b.settle(9, dt);
}

function beast(
  b: Being,
  o: { kind: string; state: string; fast: number; nerve: number },
  t: number,
  dt: number,
) {
  const s = Math.sin;
  const go = Math.min(1, o.fast / 3);
  const slow = o.kind === "tortoise";
  const step = slow ? 2.2 : 15;
  const wide = o.kind === "spark" ? 0.5 : slow ? 0.25 : 0.7;
  const legs: [string, number][] = [
    ["fore.r", 0],
    ["fore.l", Math.PI],
    ["hind.r", Math.PI * 0.9],
    ["hind.l", -Math.PI * 0.1],
  ];
  const held = o.state === "held" || o.state === "thrown";
  for (const [n, k] of legs) {
    const w = held ? s(t * (slow ? 1.5 : 6) + k) * 0.25 : s(t * step + k) * wide * go;
    b.turn(n, held && !slow ? 0.5 * (n.startsWith("fore") ? -1 : 1) + w : w);
    b.turn(n.replace(".", "paw."), held ? 0.3 : Math.max(0, s(t * step + k + 1.2)) * 0.7 * go);
  }
  const lazy = o.kind === "cat" ? 1 : 0.6;
  for (let i = 1; i <= 4; i++)
    b.turn(
      `tail${i}`,
      o.kind === "cat" ? s(t * 0.9 + i * 0.5) * 0.12 : 0,
      s(t * (held ? 5 : 1.6) - i * 0.7) * 0.3 * lazy,
      0,
    );
  b.turn("neck", s(t * 0.7) * 0.08, s(t * 0.5) * 0.25 * (1 - go));
  b.turn("head", s(t * 0.9) * 0.08, s(t * 0.63 + 1) * 0.35 * (1 - go), s(t * 0.41) * 0.12);
  b.turn("body", held ? -0.1 : s(t * step * 2) * 0.05 * go, 0, 0);
  b.turn("rump", 0, s(t * step) * 0.12 * go);
  b.settle(16, dt);
}
