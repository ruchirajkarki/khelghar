/** The big birds, the giant's claw, and the giant itself as you see it ahead and on the map. */
import type { Course, Game, Hold } from "@khelghar/swingback";
import { vec } from "@khelghar/swingback";
import * as THREE from "three";
import { clone as cloneRig } from "three/addons/utils/SkeletonUtils.js";
import type { Skin } from "./assets";
import { type Air, skinned } from "./surfaces";

const p = vec();
const p2 = vec();
const X = new THREE.Vector3(1, 0, 0);
const UP = new THREE.Vector3(0, 1, 0);
const dir = new THREE.Vector3();
const m4 = new THREE.Matrix4();
const right = new THREE.Vector3();
const up = new THREE.Vector3();

function rig(scene: THREE.Object3D, name: string, material: (n: string) => THREE.Material) {
  const o = cloneRig(scene);
  const bones = new Map<string, THREE.Bone>();
  const rest = new Map<THREE.Bone, THREE.Quaternion>();
  o.traverse((x) => {
    if ((x as THREE.Bone).isBone) {
      bones.set(x.name.replace(new RegExp(`^${name}:?`), "").replace(".", ""), x as THREE.Bone);
      rest.set(x as THREE.Bone, x.quaternion.clone());
    }
    const m = x as THREE.SkinnedMesh;
    if (m.isSkinnedMesh) {
      m.material = material((m.material as THREE.Material).name);
      m.frustumCulled = false;
      m.castShadow = name !== "giant";
    }
  });
  return { o, bones };
}

class Bird {
  readonly group = new THREE.Group();
  private bones: Map<string, THREE.Bone>;
  private beat = Math.random() * 6;
  private at = new THREE.Vector3();
  private heading = new THREE.Vector3(0, 0, -1);

  constructor(
    readonly hold: Hold,
    scene: THREE.Object3D,
    material: THREE.Material,
  ) {
    const r = rig(scene, "bird", () => material);
    this.bones = r.bones;
    this.group.add(r.o);
    // Its feet, not its belly, are where the hold is.
    r.o.position.set(0.5, 3.3, 0);
  }

  update(game: Game, dt: number, course: Course) {
    const near = Math.abs(this.hold.s - game.s) < 110;
    const gone = game.birds.get(this.hold.id) === -99;
    this.group.visible = near && !gone;
    if (!this.group.visible) return;
    game.moving(p, this.hold);
    game.moving(p2, this.hold, 0.12);
    const carrying = game.birds.has(this.hold.id);
    this.at.set(p.x, p.y, p.z);
    this.group.position.copy(this.at);
    dir.set(p2.x - p.x, 0, p2.z - p.z);
    if (dir.length() < 0.2) {
      course.path.ahead(p, this.hold.s);
      dir.set(p.x, 0, p.z);
    }
    this.heading.lerp(dir.normalize(), 1 - Math.exp(-dt * 4)).normalize();
    right.crossVectors(this.heading, UP);
    m4.makeBasis(this.heading, UP, right);
    this.group.quaternion.setFromRotationMatrix(m4);
    this.beat += dt * (carrying ? 9.5 : 6.2);
    const b = Math.sin(this.beat);
    const late = Math.sin(this.beat - 0.9);
    const later = Math.sin(this.beat - 1.6);
    for (const [t, s] of [
      ["r", 1],
      ["l", -1],
    ] as const) {
      this.bones.get(`wing${t}`)!.rotation.set(-s * (b * 0.62 + 0.12), 0, 0.1 - late * 0.12);
      this.bones.get(`fore${t}`)!.rotation.set(-s * (late * 0.45 - 0.1), 0, 0);
      this.bones.get(`tip${t}`)!.rotation.set(-s * later * 0.4, 0, 0);
    }
    this.bones.get("body")!.position.y = -b * 0.18;
    this.bones.get("neck")!.rotation.z = -0.1 + late * 0.05;
    this.bones.get("neck2")!.rotation.z = 0.12;
    this.bones.get("head")!.rotation.z = -0.1 - late * 0.05;
    this.bones.get("tail")!.rotation.z = late * 0.16;
    // Legs stay with whoever hangs from them.
    this.bones.get("legs")!.rotation.z = carrying ? 0 : -0.25 + late * 0.05;
  }
}

/** Every bird on a course. */
export class Birds {
  readonly list: Bird[] = [];
  private material: THREE.Material | null = null;
  constructor(course: Course, scene: THREE.Object3D, skin: Skin, air: Air, parent: THREE.Object3D) {
    const holds = course.holds.filter((h) => h.kind === "bird");
    if (!holds.length) return;
    this.material = skinned(skin, air);
    this.material.side = THREE.DoubleSide;
    for (const h of holds) {
      const b = new Bird(h, scene, this.material);
      this.list.push(b);
      parent.add(b.group);
    }
  }
  update(game: Game, dt: number) {
    for (const b of this.list) b.update(game, dt, game.course);
  }
  dispose() {
    this.material?.dispose();
    for (const b of this.list) b.group.removeFromParent();
  }
}

/** The claw that scratches: placed where the game says the hold is. */
export class Claws {
  private list: { hold: Hold; group: THREE.Group }[] = [];
  constructor(
    course: Course,
    parts: { geometry: THREE.BufferGeometry; material: THREE.Material }[],
    parent: THREE.Object3D,
  ) {
    for (const hold of course.holds.filter((h) => h.kind === "claw")) {
      const group = new THREE.Group();
      for (const q of parts) {
        const m = new THREE.Mesh(q.geometry, q.material);
        m.castShadow = m.receiveShadow = true;
        group.add(m);
      }
      group.scale.setScalar(1.25);
      parent.add(group);
      this.list.push({ hold, group });
    }
  }
  update(game: Game) {
    for (const c of this.list) {
      c.group.visible = Math.abs(c.hold.s - game.s) < 130;
      if (!c.group.visible) continue;
      game.moving(p, c.hold);
      c.group.position.set(p.x, p.y, p.z);
      game.course.path.ahead(p, c.hold.s + 10);
      dir.set(p.x, 0, p.z);
      right.crossVectors(dir, UP);
      m4.makeBasis(dir, UP, right).scale(up.setScalar(1.25));
      c.group.quaternion.setFromRotationMatrix(m4.makeBasis(dir, UP, right));
      const every = c.hold.every!;
      const t = (game.time % every) / every;
      c.group.rotateZ(
        -0.25 + Math.sin(Math.min(1, Math.max(0, (t - 0.18) / 0.44)) * Math.PI) * 0.35,
      );
    }
  }
}

export class Giant {
  readonly group = new THREE.Group();
  private bones: Map<string, THREE.Bone>;
  private body: THREE.Material;
  private woods: THREE.Material;
  asleep = 0;

  constructor(scene: THREE.Object3D, skin: Skin, leaves: THREE.Material, air: Air, far?: number) {
    this.body = skinned(skin, air, { far });
    this.woods = leaves;
    const r = rig(scene, "giant", (n) => (n.startsWith("giant") ? this.body : this.woods));
    this.bones = r.bones;
    this.group.add(r.o);
  }

  private set(name: string, x: number, y: number, z: number) {
    this.bones.get(name)?.rotation.set(x, y, z);
  }

  /** A slow four-beat walk. phase: 0 to 1, a full stride. */
  walk(phase: number, amount: number, time: number) {
    const w = phase * Math.PI * 2;
    const step = (o: number) => {
      const a = w + o;
      return { swing: Math.sin(a), lift: Math.max(0, Math.cos(a)) };
    };
    const legs = { armr: 0, thighl: Math.PI * 0.5, arml: Math.PI, thighr: Math.PI * 1.5 };
    for (const [n, o] of Object.entries(legs)) {
      const { swing, lift } = step(o);
      const front = n.startsWith("arm");
      const t = n.at(-1);
      this.set(n, 0, 0, swing * 0.26 * amount);
      this.set(
        front ? `fore${t}` : `shin${t}`,
        0,
        0,
        (front ? -lift * 0.5 : lift * 0.32 - 0.04) * amount,
      );
      this.set(
        front ? `hand${t}` : `foot${t}`,
        0,
        0,
        (front ? lift * 0.4 : -lift * 0.3) * amount - swing * 0.12 * amount,
      );
    }
    const sway = Math.sin(w) * amount;
    const bob = Math.sin(w * 2) * amount;
    const breath = Math.sin(time * 0.8) * 0.012;
    this.set("body", sway * 0.045, 0, bob * 0.012);
    const b = this.bones.get("body");
    if (b) b.position.y = 0.6 + bob * 0.09;
    this.set("chest", -sway * 0.05, sway * 0.03, breath);
    this.set("rump", sway * 0.05, -sway * 0.05, -bob * 0.01);
    const drop = this.asleep;
    this.set("neck", 0, sway * 0.05, bob * 0.03 - drop * 0.35);
    this.set("neck2", 0, sway * 0.06 + Math.sin(time * 0.23) * 0.08, -bob * 0.03 - drop * 0.2);
    this.set("head", sway * 0.03, Math.sin(time * 0.23 - 0.6) * 0.12, -bob * 0.05 + drop * 0.35);
    for (const [n, k] of [
      ["tail1", 1],
      ["tail2", 1.3],
      ["tail3", 1.6],
      ["tail4", 2],
    ] as const)
      this.set(n, 0, Math.sin(w - k * 0.8) * 0.1 * k * (0.4 + amount * 0.6), bob * 0.02 * k);
    const flap = Math.sin(time * 0.9) ** 3 * 0.3;
    this.set("earr", 0, flap + 0.1, 0);
    this.set("earl", 0, -flap - 0.1, 0);
  }

  dispose() {
    this.body.dispose();
    this.group.removeFromParent();
  }
}
export { X as FORWARD };
