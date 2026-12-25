/** The dog at the pool: one skeleton, moved by what the rules say he's doing. */
import type { Battle } from "@khelghar/tub-war";
import * as THREE from "three";
import type { Assets } from "./assets";
import { skin } from "./fleet";
import type { Sea } from "./sea";
import type { Spray } from "./spray";

export interface DogParts {
  model: THREE.Group;
  mat: THREE.MeshStandardMaterial;
}

export class Dog {
  readonly root = new THREE.Group();
  private readonly bones: Record<string, THREE.Object3D | undefined> = {};
  private readonly now = {
    neck: 0,
    head: 0,
    turn: 0,
    jaw: 0,
    tongue: 0,
    paw: 0,
    ears: 0,
    down: 0,
    wag: 0,
  };

  static async fetch(assets: Assets): Promise<DogParts> {
    const [model, mat] = await Promise.all([assets.model("dog"), skin(assets, "dog")]);
    return { model, mat };
  }

  constructor(
    private readonly parts: DogParts,
    sea: Sea,
    sun: THREE.Vector3,
  ) {
    sea.soak(parts.mat, sun);
    this.root.add(parts.model);
    parts.model.traverse((o) => {
      const m = o as THREE.SkinnedMesh;
      if (m.isMesh) {
        m.material = parts.mat;
        m.castShadow = true;
        m.receiveShadow = true;
        m.frustumCulled = false;
      }
      if ((o as THREE.Bone).isBone) this.bones[o.name.replace("dog_", "")] = o;
    });
  }

  update(battle: Battle, dt: number, time: number, spray: Spray) {
    const { dogDo: d, def } = battle;
    const at = def.forces?.dog;
    if (!at) return;
    const { now, bones, root } = this;
    // He leans over the rim and faces the middle of the pool.
    const l = Math.hypot(at.x, at.z) || 1;
    const fx = -at.x / l;
    const fz = -at.z / l;
    /** How far to his left a spot is. */
    const left = (x: number, z: number) => (x - at.x) * fz - (z - at.z) * fx;
    root.rotation.y = Math.atan2(fx, fz);
    const go = (k: keyof typeof now, to: number, fast: number) => {
      now[k] += (to - now[k]) * (1 - Math.exp(-dt * fast));
    };
    const lap = d.what === "lap" && d.t > 0.3 && d.t < 3.9;
    const pat = d.what === "pat";
    const shake = d.what === "shake" && d.t < 2.8;
    go("down", lap ? 1 : pat ? 0.35 : 0, 3.2);
    go("neck", lap ? 0.95 : pat ? 0.3 : 0.05 + 0.05 * Math.sin(time * 0.9), 3.4);
    go("head", lap ? 0.25 : pat ? 0.3 : -0.1 + 0.08 * Math.sin(time * 0.7), 4);
    // Watches the nearest ship when he has nothing better to do.
    let look = 0;
    if (d.what === "rest" || pat) {
      let to: { x: number; z: number } | null = pat ? d : null;
      let near = 1e9;
      if (!to)
        for (const s of battle.ships) {
          const far = Math.hypot(s.body.x - at.x, s.body.z - at.z);
          if (s.gone || s.body.sunk || far > near) continue;
          near = far;
          to = s.body;
        }
      if (to) look = Math.max(-0.6, Math.min(0.6, left(to.x, to.z) * 0.1));
    } else if (lap) look = left(d.x, d.z) * 0.08;
    go("turn", look, 2.4);
    const pant = 0.16 + 0.07 * Math.sin(time * 13);
    go("jaw", lap ? 0.32 + 0.16 * Math.sin(d.t * 14) : shake ? 0.1 : pant, 16);
    go("tongue", lap ? 0.9 + 0.7 * Math.sin(d.t * 14 + 1) : 0.25, 18);
    const lift = pat ? (d.t < 1.1 ? Math.min(1, d.t * 1.5) : d.t < 1.4 ? -0.55 : 0) : 0;
    go("paw", lift, d.t > 1.1 && d.t < 1.4 ? 26 : 7);
    const whirl = shake
      ? Math.sin(d.t * 34) * Math.min(1, d.t * 2) * Math.min(1, (2.8 - d.t) * 2)
      : 0;
    if (bones.neck) bones.neck.rotation.set(now.neck, now.turn * 0.4, whirl * 0.5);
    if (bones.head)
      bones.head.rotation.set(now.head, now.turn * 0.7, whirl * 0.75 + 0.07 * Math.sin(time * 0.6));
    if (bones.jaw) bones.jaw.rotation.x = now.jaw;
    if (bones.tongue) bones.tongue.rotation.x = now.tongue;
    const flop = whirl * 1.5 + 0.06 * Math.sin(time * 1.9);
    if (bones.earL) bones.earL.rotation.z = Math.max(-0.2, flop + Math.abs(whirl) * 0.8);
    if (bones.earR) bones.earR.rotation.z = Math.min(0.2, flop - Math.abs(whirl) * 0.8);
    // The paw nearer the target does the patting.
    const near = left(d.x, d.z) > 0 ? bones.pawL : bones.pawR;
    for (const p of [bones.pawL, bones.pawR])
      if (p) p.rotation.x = p === near ? -now.paw * 1.15 : 0;
    const out = 2.9 - now.down * 1.3;
    root.position.set(at.x - fx * out, 1.25 - now.down * 0.75, at.z - fz * out);
    if (pat && d.t > 0.2 && d.t < 1.25) {
      // Its shadow, so you know where the paw will land.
      if (Math.random() < dt * 30)
        spray.add(
          "mist",
          d.x + (Math.random() - 0.5) * 2,
          0.2,
          d.z + (Math.random() - 0.5) * 2,
          0,
          0.1,
          0,
          0.35,
          0.4,
          0.2,
        );
    }
    if (lap && Math.random() < dt * 14) spray.splash(d.x, 0.1, d.z, 0.16);
    if (shake && Math.random() < dt * 40) {
      const a = Math.random() * 6.28;
      const v = 2 + Math.random() * 7;
      const w = (Math.random() - 0.5) * 9;
      const c = Math.cos(a) * 1.4;
      spray.add(
        "drop",
        root.position.x + fx * 2 + fz * c,
        4.4 + Math.sin(a),
        root.position.z + fz * 2 - fx * c,
        fx * v + fz * w,
        2 + Math.random() * 4,
        fz * v - fx * w,
        0.07,
        1.4,
      );
    }
  }

  dispose() {
    this.parts.mat.dispose();
    this.root.removeFromParent();
  }
}
