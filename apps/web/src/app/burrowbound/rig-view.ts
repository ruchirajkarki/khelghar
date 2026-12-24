/** The machine on screen: tracks that run, a drill that turns, tools that appear, legs that find footing. */
import { ahead, clamp, type Game, type V3 } from "@khelghar/burrowbound";
import * as THREE from "three";
import { type Assets, dress, glow } from "./assets";

/** Where the track frames sit: middle, lean, size. The same numbers as in machine.py, in the game's axes. */
const FRAMES: { at: [number, number, number]; tilt: number }[] = [
  { at: [0.93, -0.72, 0.35], tilt: 0.72 },
  { at: [-0.93, -0.72, 0.35], tilt: -0.72 },
];
const LINKS = 34;
const LONG = 1.28;
const ROUND = 0.34;
const LAP = 4 * LONG + Math.PI * 2 * ROUND;
const HIPS: [number, number, number][] = [
  [1.02, 0.12, -0.75],
  [-1.02, 0.12, -0.75],
  [1.02, 0.12, 1.45],
  [-1.02, 0.12, 1.45],
];
const THIGH = 0.84;
const SHIN = 1.2;

export class RigView {
  readonly group = new THREE.Group();
  /** Leans and shudders on top of where the machine really is. */
  private readonly hull = new THREE.Group();
  private drill: THREE.Object3D | null = null;
  private links: THREE.InstancedMesh | null = null;
  private thighs: THREE.InstancedMesh[] = [];
  private shins: THREE.InstancedMesh[] = [];
  private readonly tools = new Map<string, THREE.Object3D>();
  readonly hook = new THREE.Group();
  private readonly line: THREE.Mesh;
  private roll = 0;
  private spin = 0;
  private shudder = 0;
  private feet: { from: THREE.Vector3; at: THREE.Vector3; to: THREE.Vector3; t: number }[] = [];
  private legsOut = 0;
  /** Set by the stage: seats for the crew. */
  readonly seats = new THREE.Group();

  constructor() {
    this.group.add(this.hull);
    this.hull.add(this.seats);
    this.line = new THREE.Mesh(
      new THREE.CylinderGeometry(0.035, 0.035, 1, 6, 1, true).translate(0, 0.5, 0),
      new THREE.MeshStandardMaterial({ color: 0x8a7350, roughness: 0.9 }),
    );
    this.line.visible = false;
    for (let i = 0; i < 4; i++)
      this.feet.push({
        from: new THREE.Vector3(),
        at: new THREE.Vector3(),
        to: new THREE.Vector3(),
        t: 1,
      });
  }

  async load(assets: Assets, fine: boolean) {
    const [file, sheet] = await Promise.all([
      assets.model("machine"),
      assets.sheet("machine", fine),
    ]);
    const root = dress(file.scene, sheet);
    const get = (n: string) => {
      const o = root.getObjectByName(n);
      if (!o) throw new Error(`The machine has no ${n}`);
      return o;
    };
    for (const n of ["body", "glass"]) this.hull.add(get(n));
    this.drill = new THREE.Group();
    this.drill.add(get("drill"));
    this.hull.add(this.drill);
    for (const n of ["winch", "pump", "sonar", "ice"]) {
      const o = get(n);
      o.visible = false;
      this.tools.set(n, o);
      this.hull.add(o);
    }
    this.hook.add(get("hook"));
    this.hook.visible = false;
    const link = bakedParts(get("link"))[0];
    this.links = new THREE.InstancedMesh(link.geometry, link.material, LINKS * FRAMES.length);
    this.links.frustumCulled = false;
    this.links.castShadow = true;
    this.hull.add(this.links);
    const leg = (n: string) =>
      bakedParts(get(n)).map((p) => {
        const m = new THREE.InstancedMesh(p.geometry, p.material, 4);
        m.frustumCulled = false;
        m.visible = false;
        this.hull.add(m);
        return m;
      });
    this.thighs = leg("thigh");
    this.shins = leg("shin");
  }

  addTo(scene: THREE.Scene) {
    scene.add(this.group, this.line, this.hook);
  }

  private track(dt: number) {
    const l = this.links;
    if (!l) return;
    let k = 0;
    for (const f of FRAMES) {
      tilt.makeRotationZ(f.tilt);
      base.makeTranslation(...f.at).multiply(tilt);
      for (let i = 0; i < LINKS; i++) {
        let s = ((i / LINKS) * LAP + this.roll) % LAP;
        if (s < 0) s += LAP;
        // Along the bottom towards the nose, round it, back along the top.
        let y: number;
        let z: number;
        let a: number;
        if (s < 2 * LONG) {
          y = -ROUND;
          z = LONG - s;
          a = Math.PI;
        } else if (s < 2 * LONG + Math.PI * ROUND) {
          const b = (s - 2 * LONG) / ROUND;
          y = -Math.cos(b) * ROUND;
          z = -LONG - Math.sin(b) * ROUND;
          a = Math.PI + b;
        } else if (s < 4 * LONG + Math.PI * ROUND) {
          y = ROUND;
          z = -LONG + (s - 2 * LONG - Math.PI * ROUND);
          a = 0;
        } else {
          const b = (s - 4 * LONG - Math.PI * ROUND) / ROUND;
          y = Math.cos(b) * ROUND;
          z = LONG + Math.sin(b) * ROUND;
          a = b;
        }
        m4.makeRotationX(a);
        m4.setPosition(0, y, z);
        m4.premultiply(base);
        l.setMatrixAt(k++, m4);
      }
    }
    l.instanceMatrix.needsUpdate = true;
    void dt;
  }

  /** Legs reach for whatever is under and beside, one pair at a time. */
  private walk(g: Game, dt: number, calm: boolean) {
    const has = g.rig.tools.includes("legs");
    const out = has && g.rig.held < 0.45 && g.rig.under < 0.6;
    this.legsOut += ((out ? 1 : 0) - this.legsOut) * Math.min(1, dt * 5);
    for (const m of [...this.thighs, ...this.shins]) m.visible = has;
    if (!has) return;
    const inv = q0.copy(this.group.quaternion).invert();
    for (let i = 0; i < 4; i++) {
      const [hx, hy, hz] = HIPS[i];
      const side = Math.sign(hx);
      const foot = this.feet[i];
      // Where this foot would like to be, in the world.
      v0.set(side * 2.25, -1.3, hz * 1.25 - 0.3)
        .applyQuaternion(this.group.quaternion)
        .add(this.group.position);
      v1.set(g.rig.v[0], g.rig.v[1], g.rig.v[2]).multiplyScalar(0.12);
      v0.add(v1);
      const dir: V3 = [v0.x - g.rig.p[0], v0.y - g.rig.p[1], v0.z - g.rig.p[2]];
      const dl = Math.hypot(...dir) || 1;
      const t = g.ground.ray(g.rig.p, [dir[0] / dl, dir[1] / dl, dir[2] / dl], 3.6);
      const far = t > 0 ? t : 2.5;
      v0.set(
        g.rig.p[0] + (dir[0] / dl) * far,
        g.rig.p[1] + (dir[1] / dl) * far,
        g.rig.p[2] + (dir[2] / dl) * far,
      );
      const mate = this.feet[i ^ 1];
      if (foot.at.distanceTo(this.group.position) > 6) {
        foot.at.copy(v0);
        foot.t = 1;
      }
      if (foot.t >= 1 && foot.at.distanceTo(v0) > 0.95 && mate.t > 0.6) {
        foot.from.copy(foot.at);
        foot.to.copy(v0);
        foot.t = 0;
      }
      if (foot.t < 1) {
        foot.t = Math.min(1, foot.t + dt * (calm ? 5 : 7));
        foot.at.lerpVectors(foot.from, foot.to, foot.t);
        v1.set(0, 1, 0).applyQuaternion(this.group.quaternion);
        foot.at.addScaledVector(v1, Math.sin(foot.t * Math.PI) * 0.55);
      }
      // Two bones to the foot; folded up against the hull when not in use.
      v1.copy(foot.at).sub(this.group.position).applyQuaternion(inv);
      v2.set(side * 1.35, 0.35, hz + 0.9);
      v1.lerpVectors(v2, v1, this.legsOut);
      const h = v2.set(hx, hy, hz);
      const d = v3.subVectors(v1, h);
      const L = clamp(d.length(), 0.35, THIGH + SHIN - 0.02);
      d.normalize();
      const a = Math.acos(clamp((THIGH * THIGH + L * L - SHIN * SHIN) / (2 * THIGH * L), -1, 1));
      // The knee bends up and out.
      v4.set(side * 0.7, 1, 0)
        .addScaledVector(d, -v4.dot(d))
        .normalize();
      v5.copy(d)
        .multiplyScalar(Math.cos(a))
        .addScaledVector(v4, Math.sin(a))
        .multiplyScalar(THIGH)
        .add(h);
      bone(m4, h, v5, side);
      for (const m of this.thighs) m.setMatrixAt(i, m4);
      v3.copy(h).addScaledVector(d, L);
      bone(m4, v5, v3, side);
      for (const m of this.shins) m.setMatrixAt(i, m4);
    }
    for (const m of [...this.thighs, ...this.shins]) m.instanceMatrix.needsUpdate = true;
  }

  update(g: Game, p: THREE.Vector3, q: THREE.Quaternion, dt: number, calm: boolean) {
    this.group.position.copy(p);
    this.group.quaternion.copy(q);
    const { rig } = g;
    const f = ahead(rig);
    const pace = rig.v[0] * f[0] + rig.v[1] * f[1] + rig.v[2] * f[2];
    this.roll += pace * dt;
    this.spin += rig.drill * dt * Math.PI * 2;
    if (this.drill) this.drill.rotation.z = -this.spin;
    this.track(dt);
    for (const [n, o] of this.tools) o.visible = rig.tools.includes(n as never);
    this.walk(g, dt, calm);

    // Shudder with what the drill is in; heave when it bites.
    const want =
      rig.cutting !== null
        ? SHAKE[rig.cutting] * (g.input.hard ? 1.5 : 1)
        : rig.drill > 1
          ? 0.05
          : 0.015;
    this.shudder += (want - this.shudder) * Math.min(1, dt * 9);
    const s = this.shudder * (calm ? 0.35 : 1);
    const t = g.time;
    this.hull.position.set(
      Math.sin(t * 71) * 0.02 * s + Math.sin(t * 43) * 0.018 * s,
      Math.sin(t * 83 + 1) * 0.026 * s,
      Math.sin(t * 57) * 0.02 * s + (rig.cutting !== null ? 0.05 : 0),
    );
    this.hull.rotation.set(
      Math.sin(t * 61) * 0.008 * s,
      0,
      Math.sin(t * 49 + 2) * 0.012 * s - rig.turn[0] * 0.05,
    );
    glow("tail").emissiveIntensity = g.input.back || rig.vent > 0 ? 7 : 2.2;

    // The winch line.
    const h = g.hook;
    this.line.visible = !!h;
    this.hook.visible = !!h;
    if (h) {
      v0.set(0, 1.86, -0.3).applyQuaternion(q).add(p);
      v1.set(...h.at).sub(v0);
      const full = v1.length();
      const len = h.state === "holding" ? full : Math.min(full, Math.max(0.1, h.out));
      v1.normalize();
      this.line.position.copy(v0);
      this.line.quaternion.setFromUnitVectors(UP, v1);
      this.line.scale.set(1, len, 1);
      this.hook.position.copy(v0).addScaledVector(v1, len);
      this.hook.quaternion.setFromUnitVectors(AHEAD, v1);
    }
  }

  dispose() {
    this.links?.dispose();
    this.line.geometry.dispose();
    (this.line.material as THREE.Material).dispose();
    for (const m of [...this.thighs, ...this.shins]) m.dispose();
  }
}

/** A leg bone hangs along -y from its joint. */
function bone(out: THREE.Matrix4, from: THREE.Vector3, to: THREE.Vector3, side: number) {
  b1.subVectors(from, to).normalize();
  b2.set(side, 0, 0.001).cross(b1).normalize();
  b3.crossVectors(b1, b2);
  out.makeBasis(b2.crossVectors(b1, b3).negate(), b1, b3);
  out.setPosition(from);
}

const SHAKE = [0.22, 0.45, 0.12, 0.32, 0.55, 0.65, 1.1, 0.65, 0.75, 0.12, 0.6, 0.6, 0.2, 0.12, 1.2];

/** Pieces of a model as plain geometry in its own space, so copies of it can be placed freely. */
export function bakedParts(
  node: THREE.Object3D,
): { geometry: THREE.BufferGeometry; material: THREE.Material }[] {
  node.updateWorldMatrix(true, true);
  const home = new THREE.Matrix4();
  // The named node may itself carry the squeeze the packer put on it.
  if (node.parent) home.copy(node.parent.matrixWorld).invert();
  const out: { geometry: THREE.BufferGeometry; material: THREE.Material }[] = [];
  node.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const g = new THREE.BufferGeometry();
    for (const [name, a] of Object.entries(m.geometry.attributes)) {
      const n = a.count;
      const k = a.itemSize;
      const f = new Float32Array(n * k);
      for (let i = 0; i < n; i++) for (let c = 0; c < k; c++) f[i * k + c] = a.getComponent(i, c);
      g.setAttribute(name, new THREE.BufferAttribute(f, k));
    }
    if (m.geometry.index) g.setIndex(m.geometry.index.clone());
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(home, m.matrixWorld));
    g.computeBoundingSphere();
    out.push({ geometry: g, material: m.material as THREE.Material });
  });
  return out;
}

const UP = new THREE.Vector3(0, 1, 0);
const AHEAD = new THREE.Vector3(0, 0, -1);
const v0 = new THREE.Vector3();
const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const v3 = new THREE.Vector3();
const v4 = new THREE.Vector3();
const v5 = new THREE.Vector3();
const b1 = new THREE.Vector3();
const b2 = new THREE.Vector3();
const b3 = new THREE.Vector3();
const q0 = new THREE.Quaternion();
const m4 = new THREE.Matrix4();
const base = new THREE.Matrix4();
const tilt = new THREE.Matrix4();
