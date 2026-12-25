/** You: how the small firefighter runs, leans, flies, sprays and is thrown about. */
import type { Game } from "@khelghar/high-pressure";
import * as THREE from "three";
import type { Assets } from "./assets";
import { pack } from "./bag";
import { Being } from "./beings";
import { type Fineness, type Shared, surfaceMaterial } from "./shader";

const V = new THREE.Vector3();
const W = new THREE.Vector3();
const Q = new THREE.Quaternion();
const FWD = new THREE.Vector3(0, 0, 1);

export class Hero {
  readonly body: Being;
  readonly nozzle: THREE.Mesh;
  /** Where the water leaves, in the world. */
  readonly tip = new THREE.Vector3();
  readonly at = new THREE.Vector3();
  private stride = 0;
  private lean = new THREE.Vector2();
  private yaw = 0;
  private squash = 0;
  private aim = new THREE.Vector3(0, -1, 0);
  private wild = 0;
  private nozzleMaterial: THREE.ShaderMaterial;

  constructor(assets: Assets, shared: Shared, q: Fineness) {
    this.body = new Being(assets, "hero", shared, q);
    this.body.own.w = 0.9;
    this.nozzleMaterial = surfaceMaterial(shared, q, { uCut: { value: 0 } });
    this.nozzle = new THREE.Mesh(pack(assets.part("nozzle")), this.nozzleMaterial);
    this.nozzle.scale.setScalar(1.05);
    this.nozzle.layers.enable(2);
    this.nozzle.frustumCulled = false;
  }

  land(hard: number) {
    this.squash = Math.min(1, hard / 12);
  }

  update(g: Game, p: THREE.Vector3, dt: number, calm: boolean) {
    const b = this.body;
    const { v, mode } = g;
    this.at.copy(p);
    const speed = Math.hypot(v.x, v.z);
    // Bodies face +z in their own space; yaw 0 looks along -z in the world.
    let d = (g.yaw - this.yaw) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    this.yaw += d * (1 - Math.exp(-18 * dt));
    if (mode === "thrash" || mode === "whirl") this.wild += dt * (mode === "whirl" ? 15 : 13);
    else this.wild *= Math.exp(-10 * dt);
    const face = this.yaw + Math.PI + (mode === "whirl" ? this.wild : 0);
    // Lean into the way you go.
    const c = Math.cos(this.yaw);
    const s = Math.sin(this.yaw);
    const along = -(v.x * s + v.z * c);
    const side = v.x * c - v.z * s;
    const air = !g.grounded;
    const tx = air ? THREE.MathUtils.clamp(along * 0.075, -0.75, 0.85) : along * 0.03;
    const tz = air ? THREE.MathUtils.clamp(-side * 0.07, -0.6, 0.6) : -side * 0.02;
    const k = 1 - Math.exp(-8 * dt);
    this.lean.x += (tx - this.lean.x) * k;
    this.lean.y += (tz - this.lean.y) * k;
    const root = b.root;
    root.position.copy(p);
    root.rotation.set(0, face, 0);
    if (mode === "thrash") {
      root.rotation.x = Math.sin(this.wild * 0.9) * 1.1;
      root.rotation.z = Math.cos(this.wild * 1.17) * 1.0;
      root.position.y += 0.25;
    } else {
      root.rotateX(this.lean.x);
      root.rotateZ(this.lean.y);
    }
    this.squash = Math.max(0, this.squash - dt * 5);
    const q = Math.sin(this.squash * Math.PI) * 0.22 * (calm ? 0.5 : 1);
    root.scale.set(1 + q * 0.5, 1 - q, 1 + q * 0.5);

    const sin = Math.sin;
    this.stride += dt * (g.grounded ? 4.5 + speed * 1.75 : 3);
    const t = this.stride;
    if (g.grounded) {
      const go = Math.min(1, speed / 4.5);
      const back = mode === "spray" && along < 0.3 ? -0.5 : 1;
      for (const [n, ph] of [
        ["r", 0],
        ["l", Math.PI],
      ] as const) {
        const w = sin(t + ph) * back;
        b.turn(`leg.${n}`, -w * 0.85 * go - 0.12 * go, 0, (n === "r" ? -1 : 1) * 0.05);
        b.turn(`shin.${n}`, Math.max(0, sin(t + ph - 1.9 * back)) * 1.35 * go + 0.06);
        b.turn(`foot.${n}`, sin(t + ph + 0.6) * 0.3 * go);
      }
      b.lift("hips", 0, (Math.abs(sin(t)) * 0.035 - 0.012) * go - q * 0.12, 0);
      b.turn("hips", 0.02 + go * 0.08, sin(t) * 0.12 * go, sin(t) * 0.05 * go);
      b.turn("spine", go * 0.08 + sin(g.time * 2.2) * 0.02, -sin(t) * 0.08 * go, 0);
    } else {
      // Legs trail, and pedal a little when there is nothing under them.
      const fall = THREE.MathUtils.clamp(-v.y / 9, 0, 1);
      const fly = mode === "fly" ? 1 : 0;
      for (const [n, ph] of [
        ["r", 0],
        ["l", 2.2],
      ] as const) {
        const w = sin(g.time * (fall > 0.4 ? 13 : 5) + ph);
        b.turn(
          `leg.${n}`,
          -0.25 * (1 - fly) + 0.3 * fly + w * (0.12 + fall * 0.5),
          0,
          (n === "r" ? -1 : 1) * (0.1 + fall * 0.15),
        );
        b.turn(`shin.${n}`, 0.5 + w * 0.2 + fly * 0.15);
        b.turn(`foot.${n}`, 0.45);
      }
      b.lift("hips", 0, sin(g.time * 26) * 0.006 * g.jet, 0);
      b.turn("hips", 0);
      b.turn("spine", -0.12 * fly, 0, 0);
    }
    b.turn("chest", 0);
    // Look where the camera looks.
    let look = (g.look.yaw - this.yaw) % (Math.PI * 2);
    if (look > Math.PI) look -= Math.PI * 2;
    if (look < -Math.PI) look += Math.PI * 2;
    const calmHead = mode === "thrash" ? 0 : 1;
    b.turn("neck", 0);
    b.turn(
      "head",
      THREE.MathUtils.clamp(-g.look.pitch * 0.6 - this.lean.x * 0.7, -0.6, 0.6) * calmHead,
      THREE.MathUtils.clamp(look, -1.1, 1.1) * calmHead,
      0,
    );

    // Arms: both hands on the nozzle, or one up holding somebody.
    this.aim.set(g.nozzle.x, g.nozzle.y, g.nozzle.z);
    root.updateMatrixWorld(true);
    Q.copy(root.quaternion).invert();
    V.copy(this.aim).applyQuaternion(Q);
    const resting = mode === "off";
    const holding = g.held.length > 0;
    // Hands out in front at the belly, pushed towards where the water goes.
    const hands = W.set(V.x * 0.13, 0.5 + V.y * 0.1, 0.2 + Math.max(-0.2, V.z * 0.1));
    if (resting) hands.set(-0.1, 0.4, 0.14);
    for (const n of ["r", "l"] as const) {
      const sh = n === "r" ? -0.135 : 0.135;
      if (holding && n === "l") {
        b.reach("l", V.set(0.22, 1, 0.05).normalize(), 0.1);
        V.copy(this.aim).applyQuaternion(Q);
        continue;
      }
      if (resting && n === "l") {
        b.reach(
          "l",
          new THREE.Vector3(
            0.45,
            -0.85,
            0.15 + (g.grounded ? sin(t) * 0.5 * Math.min(1, speed / 4) : 0),
          ).normalize(),
          0.6,
        );
        continue;
      }
      const to = new THREE.Vector3(hands.x - sh, hands.y - 0.615, hands.z).normalize();
      to.x += (n === "r" ? -1 : 1) * 0.35;
      b.reach(n, to.normalize(), 0.75);
    }
    b.settle(mode === "thrash" ? 24 : 17, dt);

    // The nozzle sits in the right hand and points where the rules say.
    root.updateMatrixWorld(true);
    const hand = b.bone("hand.r").getWorldPosition(new THREE.Vector3());
    if (!holding && !resting)
      hand.lerp(b.bone("hand.l").getWorldPosition(new THREE.Vector3()), 0.45);
    this.nozzle.position.copy(hand).addScaledVector(this.aim, 0.05);
    if (resting)
      this.aim.set(-Math.sin(this.yaw) * 0.5, -0.85, -Math.cos(this.yaw) * 0.5).normalize();
    this.nozzle.quaternion.setFromUnitVectors(FWD, this.aim);
    const shake = g.jet * (calm ? 0.004 : 0.012);
    this.nozzle.position.x += (Math.random() - 0.5) * shake;
    this.nozzle.position.y += (Math.random() - 0.5) * shake;
    this.tip.copy(this.nozzle.position).addScaledVector(this.aim, 0.33);

    b.own.x += (g.soot * 0.75 - b.own.x) * (1 - Math.exp(-3 * dt));
    b.own.y = Math.min(0.85, g.wet + (mode === "fly" ? 0.2 : 0));
  }

  /** Where the hose joins your back. */
  coupling(o: THREE.Vector3) {
    return o.set(0, 0.5, -0.18).applyMatrix4(this.body.root.matrixWorld);
  }

  dispose() {
    this.body.dispose();
    this.nozzle.geometry.dispose();
    this.nozzleMaterial.dispose();
  }
}

/** The hose: a real tube through the bends the rules keep, sagging where it is slack. */
export class HoseView {
  readonly mesh: THREE.Mesh;
  private pos: Float32Array;
  private nor: Float32Array;
  private geo = new THREE.BufferGeometry();
  private readonly rings = 84;
  private readonly sides = 6;
  private pts: THREE.Vector3[] = Array.from({ length: 84 }, () => new THREE.Vector3());
  private old: THREE.Vector3[] = Array.from({ length: 84 }, () => new THREE.Vector3());
  private fresh = true;
  readonly material: THREE.ShaderMaterial;

  constructor(shared: Shared, q: Fineness) {
    const n = this.rings * (this.sides + 1);
    this.pos = new Float32Array(n * 3);
    this.nor = new Float32Array(n * 3);
    const uv = new Float32Array(n * 2);
    const col = new Uint8Array(n * 4);
    const surf = new Uint8Array(n * 4);
    for (let i = 0; i < this.rings; i++)
      for (let j = 0; j <= this.sides; j++) {
        const k = i * (this.sides + 1) + j;
        uv[k * 2] = j / this.sides / 2;
        uv[k * 2 + 1] = i * 0.9;
        // Canvas red.
        col[k * 4] = 66;
        col[k * 4 + 1] = 13;
        col[k * 4 + 2] = 10;
        col[k * 4 + 3] = 235;
        surf[k * 4] = 17;
      }
    const idx: number[] = [];
    for (let i = 0; i < this.rings - 1; i++)
      for (let j = 0; j < this.sides; j++) {
        const a = i * (this.sides + 1) + j;
        const b = a + this.sides + 1;
        idx.push(a, a + 1, b + 1, a, b + 1, b);
      }
    this.geo.setAttribute(
      "position",
      new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage),
    );
    this.geo.setAttribute(
      "normal",
      new THREE.BufferAttribute(this.nor, 3).setUsage(THREE.DynamicDrawUsage),
    );
    this.geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    this.geo.setAttribute("aCol", new THREE.BufferAttribute(col, 4, true));
    this.geo.setAttribute("aSurf", new THREE.BufferAttribute(surf, 4, false));
    this.geo.setIndex(idx);
    this.material = surfaceMaterial(shared, q, { uCut: { value: 0 } });
    this.mesh = new THREE.Mesh(this.geo, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.layers.enable(2);
  }

  reset() {
    this.fresh = true;
  }

  update(g: Game, end: THREE.Vector3, dt: number) {
    const { bends } = g.hose;
    const n = this.rings;
    // Points evenly along the pulls, then let them hang.
    const chain = [...bends.map((b) => new THREE.Vector3(b.x, b.y, b.z)), end.clone()];
    const run = [0];
    for (let i = 1; i < chain.length; i++) run.push(run[i - 1] + chain[i].distanceTo(chain[i - 1]));
    const total = run[run.length - 1] || 1;
    const slack = Math.max(0, Math.min(1, 1 - total / g.hose.long));
    let k = 0;
    for (let i = 0; i < n; i++) {
      const s = (i / (n - 1)) * total;
      while (k < chain.length - 2 && run[k + 1] < s) k++;
      const l = run[k + 1] - run[k] || 1;
      const u = (s - run[k]) / l;
      const p = V.copy(chain[k]).lerp(chain[k + 1], Math.min(1, Math.max(0, u)));
      // Sag, down to whatever is underneath.
      const hang = 4 * u * (1 - u) * Math.min(2.6, l * 0.24) * (0.25 + slack);
      if (hang > 0.03) {
        const f = g.solids.floor({ x: p.x, y: p.y + 0.05, z: p.z }, 6);
        const down = Math.max(p.y - hang, f > -1e8 ? f + 0.06 : -1e9);
        if (down < p.y) p.y = down;
        p.x += Math.sin(s * 1.3) * 0.22 * u * (1 - u) * 4 * slack;
        p.z += Math.cos(s * 1.1) * 0.22 * u * (1 - u) * 4 * slack;
      }
      const o = this.old[i];
      if (this.fresh) o.copy(p);
      else o.lerp(p, i > n - 4 ? 1 : 1 - Math.exp(-13 * dt));
      this.pts[i].copy(o);
      // Pressure runs through it.
      if (g.jet > 0.1 && i > 1 && i < n - 2)
        this.pts[i].y += Math.sin(s * 5 - g.time * 40) * 0.008 * g.jet;
    }
    this.fresh = false;
    const T = new THREE.Vector3();
    const S = new THREE.Vector3(1, 0, 0);
    const U = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      T.copy(this.pts[Math.min(n - 1, i + 1)]).sub(this.pts[Math.max(0, i - 1)]);
      if (T.lengthSq() < 1e-9) T.set(0, 1, 0);
      T.normalize();
      S.addScaledVector(T, -S.dot(T));
      if (S.lengthSq() < 1e-6) S.set(T.z, 0, -T.x);
      if (S.lengthSq() < 1e-6) S.set(1, 0, 0);
      S.normalize();
      U.crossVectors(S, T);
      for (let j = 0; j <= this.sides; j++) {
        const a = (j / this.sides) * Math.PI * 2;
        const q = (i * (this.sides + 1) + j) * 3;
        const nx = S.x * Math.cos(a) + U.x * Math.sin(a);
        const ny = S.y * Math.cos(a) + U.y * Math.sin(a);
        const nz = S.z * Math.cos(a) + U.z * Math.sin(a);
        this.nor[q] = nx;
        this.nor[q + 1] = ny;
        this.nor[q + 2] = nz;
        this.pos[q] = this.pts[i].x + nx * 0.042;
        this.pos[q + 1] = this.pts[i].y + ny * 0.042;
        this.pos[q + 2] = this.pts[i].z + nz * 0.042;
      }
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.normal.needsUpdate = true;
  }

  dispose() {
    this.geo.dispose();
    this.material.dispose();
  }
}
