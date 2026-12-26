/**
 * Moves a beast's skeleton from what the rules say. The spine is laid along the
 * very path its head took; the head, jaw, eyelids and limbs are acted on top.
 */
import { BEASTS, type Beast, type BeastId, frame, type V3 } from "@khelghar/sandhook";
import {
  type Bone,
  type BufferGeometry,
  Matrix4,
  type MeshStandardMaterial,
  Object3D,
  Quaternion,
  type Skeleton,
  SkinnedMesh,
  Vector3,
} from "three";
import type { Assets } from "./assets";

interface Joint {
  bone: Bone;
  /** Bind position in the model. */
  at: Vector3;
  parent: Joint | null;
  world: Matrix4;
  side: number;
}

const m = new Matrix4();
const n = new Matrix4();
const q = new Quaternion();
const v = new Vector3();
const X = new Vector3(1, 0, 0);
const Y = new Vector3(0, 1, 0);
const Z = new Vector3(0, 0, 1);

/** How each kind moves its limbs: reach of the stroke, its height, and strokes a second at full speed. */
const GAIT: Record<
  BeastId,
  { reach: number; lift: number; rate: number; trot: boolean; curl: number }
> = {
  moller: { reach: 0.62, lift: 0.34, rate: 0.62, trot: false, curl: 0.25 },
  kesh: { reach: 0.4, lift: 0.18, rate: 0.9, trot: false, curl: 0.5 },
  tarrow: { reach: 0.75, lift: 0.42, rate: 1.15, trot: true, curl: 0.7 },
  grindle: { reach: 0.5, lift: 0.3, rate: 0.95, trot: true, curl: 0.35 },
  wen: { reach: 0.5, lift: 0.26, rate: 0.6, trot: false, curl: 0.4 },
};

export class Creature {
  readonly mesh: SkinnedMesh;
  readonly id: BeastId;
  private joints = new Map<string, Joint>();
  private spine: { j: Joint; s: number }[] = [];
  private head: Joint;
  private headS: number;
  private f = frame();
  private stroke = Math.random() * 10;
  private blink = 2;
  private look = 0;
  private nod = 0;
  private gape = 0;
  private lids = 0.1;
  private scale: number;

  constructor(
    source: SkinnedMesh,
    material: MeshStandardMaterial,
    id: BeastId,
    geometry?: BufferGeometry,
    scale = 1,
  ) {
    this.id = id;
    this.scale = scale;
    // Our own bones for every animal, sharing the one shape.
    const from = source.skeleton;
    const made = new Map<Object3D, Bone>();
    for (const b of from.bones) {
      const c = b.clone(false) as Bone;
      c.matrixAutoUpdate = false;
      c.matrixWorldAutoUpdate = false;
      made.set(b, c);
    }
    this.mesh = new SkinnedMesh(geometry ?? source.geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.matrixWorldAutoUpdate = false;
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.bindMode = "detached";
    const bones = from.bones.map((b) => made.get(b) as Bone);
    this.mesh.bind(
      new (from.constructor as new (b: Bone[], i: Matrix4[]) => Skeleton)(bones, from.boneInverses),
      new Matrix4(),
    );
    source.updateWorldMatrix(true, true);
    for (let i = 0; i < from.bones.length; i++) {
      // Where it was bound, whatever the compressor did to the numbers.
      const b = from.bones[i];
      const at = new Vector3().setFromMatrixPosition(b.matrixWorld);
      const name = b.name;
      const j: Joint = {
        bone: bones[i],
        at,
        parent: null,
        world: bones[i].matrixWorld,
        side: name.endsWith("l") && /\.?l$/.test(name) && !/^(head|s\d+)$/.test(name) ? -1 : 1,
      };
      this.joints.set(name.replace(".", ""), j);
    }
    for (const b of from.bones) {
      const j = this.joints.get(b.name.replace(".", ""));
      const p = b.parent && this.joints.get(b.parent.name.replace(".", ""));
      if (j && p && from.bones.includes(b.parent as Bone)) j.parent = p;
    }
    this.head = this.joints.get("head") as Joint;
    this.headS = -this.head.at.x;
    for (const [name, j] of this.joints)
      if (/^s\d+$/.test(name)) this.spine.push({ j, s: -j.at.x });
  }

  static async load(assets: Assets, id: BeastId, far = false) {
    const [file, material] = await Promise.all([
      assets.file(far ? `${id}-far` : id),
      assets.skin(
        id,
        id === "moller" || id === "tarrow" ? { fur: 0.55 } : { tiles: 26, fine: 0.5 },
      ),
    ]);
    let source: SkinnedMesh | undefined;
    file.scene.traverse((o) => {
      if ((o as SkinnedMesh).isSkinnedMesh) source = o as SkinnedMesh;
    });
    if (!source) throw new Error(`No beast called ${id}`);
    source.geometry.computeBoundingBox();
    const box = source.geometry.boundingBox;
    if (box) material.userData.own.uUnit.value = BEASTS[id].length / (box.max.x - box.min.x);
    return { source, material };
  }

  private base(j: Joint, s: number, beast: Beast) {
    const k = this.scale;
    const f = beast.frame(this.f, s * k);
    m.set(
      f.fwd.x * k,
      f.up.x * k,
      f.right.x * k,
      f.at.x,
      f.fwd.y * k,
      f.up.y * k,
      f.right.y * k,
      f.at.y,
      f.fwd.z * k,
      f.up.z * k,
      f.right.z * k,
      f.at.z,
      0,
      0,
      0,
      1,
    );
    // The bone sits off the spine line by its own height and side.
    n.makeTranslation(0, j.at.y, j.at.z);
    j.world.multiplyMatrices(m, n);
  }

  /** Pose for this moment. `eyeOn` is what it is watching; `hurt` 0..1 how sore it is. */
  pose(beast: Beast, dt: number, eyeOn: V3 | null, calm: number, time: number) {
    const g = GAIT[this.id];
    const speed = Math.max(4, beast.speed);
    const breath = Math.sin(beast.breath * 1.9);
    this.stroke +=
      dt *
      g.rate *
      Math.PI *
      2 *
      (0.35 + (speed / beast.shape.cruise) * 0.65) *
      (beast.flying ? 0.35 : 1);
    const L = beast.shape.length;

    for (const { j, s } of this.spine) {
      this.base(j, s, beast);
      const u = (s * this.scale) / L;
      // Muscles roll back along the body, more towards the tail, and wildly when it bucks.
      const swim =
        Math.sin(this.stroke - u * 5.2) * (0.03 + u * u * 0.16) * (beast.flying ? 0.5 : 1);
      const buck = Math.sin(time * 13 - u * 7) * beast.thrash * 0.055 * (0.3 + u);
      q.setFromAxisAngle(Y, swim);
      n.makeRotationFromQuaternion(q);
      j.world.multiply(n);
      q.setFromAxisAngle(Z, buck);
      n.makeRotationFromQuaternion(q);
      j.world.multiply(n);
      const swell = 1 + breath * 0.022 * Math.sin(Math.min(1, u * 1.6) * Math.PI);
      n.makeScale(1, swell, swell);
      j.world.multiply(n);
    }
    // The head: watches you, and swings a little against the stroke.
    this.base(this.head, this.headS, beast);
    let to = 0;
    let up = 0;
    if (eyeOn && !beast.flying) {
      const f = beast.frame(this.f, this.headS * this.scale);
      const dx = eyeOn.x - f.at.x;
      const dy = eyeOn.y - f.at.y;
      const dz = eyeOn.z - f.at.z;
      const front = dx * f.fwd.x + dy * f.fwd.y + dz * f.fwd.z;
      const side = dx * f.right.x + dz * f.right.z;
      to = Math.max(-0.42, Math.min(0.42, Math.atan2(side, Math.max(6, front + 12)) * 0.6));
      up = Math.max(-0.12, Math.min(0.2, dy * 0.012));
    }
    const k = 1 - Math.exp(-dt * 2.4);
    this.look += (to - this.look) * k;
    this.nod += (up + (beast.mood === "tell" ? -0.16 : 0) - this.nod) * k;
    q.setFromAxisAngle(Y, -this.look - Math.sin(this.stroke + 0.8) * 0.035);
    n.makeRotationFromQuaternion(q);
    this.head.world.multiply(n);
    q.setFromAxisAngle(Z, this.nod + breath * 0.012 + Math.sin(time * 15) * beast.thrash * 0.05);
    n.makeRotationFromQuaternion(q);
    this.head.world.multiply(n);

    // Mouth and eyelids.
    const cry =
      beast.hurt > 0 ? 1 : beast.mood === "winded" ? 0.35 + breath * 0.2 : beast.thrash * 0.35;
    this.gape += (cry - this.gape) * (1 - Math.exp(-dt * 7));
    this.turn("jaw", Z, -this.gape * 0.42);
    this.blink -= dt;
    if (this.blink < -0.22) this.blink = 1.8 + Math.random() * 4;
    const shut = this.blink < 0 ? Math.sin((-this.blink / 0.22) * Math.PI) : 0;
    const heavy = beast.mood === "winded" ? 0.42 : beast.thrash > 0.7 ? -0.12 : 0.1 + calm * 0.12;
    this.lids += (heavy - this.lids) * (1 - Math.exp(-dt * 5));
    const lid = Math.max(shut, this.lids);
    this.turn("lidr", X, lid * 0.95);
    this.turn("lidl", X, -lid * 0.95);

    // Limbs stroke the sand, folded back when it leaps.
    const tuck = beast.flying ? 1 : 0;
    for (const [side, sign, late] of [
      ["r", 1, 0],
      ["l", -1, g.trot ? Math.PI : 0.5],
    ] as const) {
      const a = this.stroke + late;
      const b = a + (g.trot ? Math.PI : 1.9);
      this.limb(`arm1${side}`, `arm2${side}`, a, sign, g, tuck);
      this.limb(`leg1${side}`, `leg2${side}`, b, sign, g, tuck);
    }
    for (const [name, j] of this.joints)
      if (/^(ear|tail|fin)/.test(name)) this.flap(name, j, time, beast);
    this.mesh.skeleton.update();
  }

  private limb(
    one: string,
    two: string,
    a: number,
    sign: number,
    g: (typeof GAIT)[BeastId],
    tuck: number,
  ) {
    const swing = Math.sin(a) * g.reach * (1 - tuck) - tuck * 0.7;
    const lift = Math.max(0, Math.cos(a)) * g.lift * (1 - tuck);
    this.turn2(one, -swing * sign, lift * sign);
    this.turn2(
      two,
      -Math.sin(a - 0.9) * g.curl * sign * (1 - tuck),
      Math.max(0, Math.cos(a - 0.5)) * g.curl * 0.5 * sign,
    );
  }

  private flap(name: string, j: Joint, time: number, beast: Beast) {
    if (!j.parent) return;
    const sign = name.endsWith("l") ? -1 : 1;
    const back = beast.thrash * 0.5 + beast.speed * 0.012;
    this.turn2(
      name,
      (back + Math.sin(time * 5.3 + sign) * 0.07) * sign,
      Math.sin(time * 3.1 + sign * 2) * 0.08,
    );
  }

  /** Hang a joint from its parent and turn it. */
  private turn(name: string, axis: Vector3, angle: number) {
    const j = this.joints.get(name);
    if (!j?.parent) return;
    v.copy(j.at).sub(j.parent.at);
    n.makeTranslation(v.x, v.y, v.z);
    j.world.multiplyMatrices(j.parent.world, n);
    q.setFromAxisAngle(axis, angle);
    n.makeRotationFromQuaternion(q);
    j.world.multiply(n);
  }

  private turn2(name: string, yaw: number, roll: number) {
    this.turn(name, Y, yaw);
    const j = this.joints.get(name);
    if (!j?.parent) return;
    q.setFromAxisAngle(X, -roll);
    n.makeRotationFromQuaternion(q);
    j.world.multiply(n);
  }

  /** Where a spot on the head is now, for the camera and for breath. */
  spot(o: Vector3, x: number, y: number, z: number) {
    return o.set(x, y, z).sub(this.head.at).applyMatrix4(this.head.world);
  }

  dispose() {
    this.mesh.skeleton.dispose();
  }
}

void Object3D;
