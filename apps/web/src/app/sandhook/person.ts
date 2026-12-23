/**
 * The rider (and the raiders): a skeleton posed by where hands and feet need to
 * be. Limbs are worked out backwards from there, so a hand on the rope is on
 * the rope and a foot on the board stays put while the knees give.
 */
import {
  Bone,
  Matrix4,
  type MeshStandardMaterial,
  Quaternion,
  type Skeleton,
  SkinnedMesh,
  Vector3,
} from "three";

type Name = string;

export interface Pose {
  /** Middle of the hips, in the person's own space: x ahead, y up, z right. */
  hips: Vector3;
  /** Turns of the hips, chest and head: about up, sideways lean, and bow forward. */
  turn: Vector3;
  chest: Vector3;
  head: Vector3;
  handR: Vector3;
  handL: Vector3;
  footR: Vector3;
  footL: Vector3;
  /** Which way feet point, radians from ahead. */
  toe: number;
}

export const pose = (): Pose => ({
  hips: new Vector3(0, 0.95, 0),
  turn: new Vector3(),
  chest: new Vector3(),
  head: new Vector3(),
  handR: new Vector3(0.1, 1, 0.5),
  handL: new Vector3(0.1, 1, -0.5),
  footR: new Vector3(0, 0, 0.13),
  footL: new Vector3(0, 0, -0.13),
  toe: 0,
});

const KEYS = ["hips", "turn", "chest", "head", "handR", "handL", "footR", "footL"] as const;

export function blend(o: Pose, to: Pose, t: number) {
  for (const k of KEYS) o[k].lerp(to[k], t);
  o.toe += (to.toe - o.toe) * t;
}

const a = new Vector3();
const b = new Vector3();
const c = new Vector3();
const d = new Vector3();
const e = new Vector3();
const pole = new Vector3();
const q = new Quaternion();
const q2 = new Quaternion();
const m = new Matrix4();
const one = new Vector3(1, 1, 1);
const X = new Vector3(1, 0, 0);
const Y = new Vector3(0, 1, 0);
const Z = new Vector3(0, 0, 1);

/** A rotation that takes one direction and its pole to another. */
function aim(o: Quaternion, from: Vector3, fromPole: Vector3, to: Vector3, toPole: Vector3) {
  basis(m, from, fromPole);
  q2.setFromRotationMatrix(m).invert();
  basis(m, to, toPole);
  o.setFromRotationMatrix(m).multiply(q2);
}

const bx = new Vector3();
const by = new Vector3();
const bz = new Vector3();
function basis(o: Matrix4, dir: Vector3, up: Vector3) {
  bx.copy(dir).normalize();
  bz.crossVectors(bx, up).normalize();
  by.crossVectors(bz, bx);
  o.makeBasis(bx, by, bz);
}

export class Person {
  readonly mesh: SkinnedMesh;
  /** The person's own space: feet at the origin, x ahead. */
  readonly root = new Matrix4();
  readonly now = pose();
  private bones = new Map<Name, Bone>();
  private at = new Map<Name, Vector3>();

  constructor(source: SkinnedMesh, material: MeshStandardMaterial) {
    const from = source.skeleton;
    const made = from.bones.map((x) => {
      const n = new Bone();
      n.name = x.name.replace(".", "");
      n.matrixAutoUpdate = false;
      n.matrixWorldAutoUpdate = false;
      return n;
    });
    this.mesh = new SkinnedMesh(source.geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.matrixWorldAutoUpdate = false;
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.bindMode = "detached";
    this.mesh.bind(
      new (from.constructor as new (b: Bone[], i: Matrix4[]) => Skeleton)(made, from.boneInverses),
      new Matrix4(),
    );
    source.updateWorldMatrix(true, true);
    from.bones.forEach((x, i) => {
      this.bones.set(made[i].name, made[i]);
      this.at.set(made[i].name, new Vector3().setFromMatrixPosition(x.matrixWorld));
    });
  }

  private set(name: Name, at: Vector3, turn: Quaternion) {
    const bone = this.bones.get(name);
    if (!bone) return;
    m.compose(at, turn, one);
    bone.matrixWorld.multiplyMatrices(this.root, m);
  }

  private bind(name: Name) {
    return this.at.get(name) as Vector3;
  }

  /** Put the skeleton where `now` says, in `root`. */
  apply() {
    const p = this.now;
    // Trunk.
    const hipsQ = turnOf(new Quaternion(), p.turn);
    this.set("hips", p.hips, hipsQ);
    const chestQ = turnOf(new Quaternion(), p.chest).premultiply(hipsQ);
    const midQ = hipsQ.clone().slerp(chestQ, 0.5);
    const spineAt = b
      .copy(this.bind("spine"))
      .sub(this.bind("hips"))
      .applyQuaternion(hipsQ)
      .add(p.hips)
      .clone();
    this.set("spine", spineAt, midQ);
    const chestAt = b
      .copy(this.bind("chest"))
      .sub(this.bind("spine"))
      .applyQuaternion(midQ)
      .add(spineAt)
      .clone();
    this.set("chest", chestAt, chestQ);
    const headAt = b
      .copy(this.bind("head"))
      .sub(this.bind("chest"))
      .applyQuaternion(chestQ)
      .add(chestAt)
      .clone();
    const headQ = turnOf(new Quaternion(), p.head).premultiply(chestQ);
    this.set("head", headAt, headQ);
    for (const [t, s, hand, foot] of [
      ["r", 1, p.handR, p.footR],
      ["l", -1, p.handL, p.footL],
    ] as const) {
      // Elbows go down, back and out; knees go forward and out.
      const shoulder = c
        .copy(this.bind(`arm1${t}`))
        .sub(this.bind("chest"))
        .applyQuaternion(chestQ)
        .add(chestAt)
        .clone();
      pole.set(-0.45, -0.8, 0.45 * s).applyQuaternion(chestQ);
      const handQ = this.limb(`arm1${t}`, `arm2${t}`, `hand${t}`, shoulder, hand, pole);
      this.set(`hand${t}`, this.end, handQ);
      const hip = c
        .copy(this.bind(`leg1${t}`))
        .sub(this.bind("hips"))
        .applyQuaternion(hipsQ)
        .add(p.hips)
        .clone();
      d.copy(foot);
      d.y += this.bind(`foot${t}`).y;
      pole.set(1, 0.12, 0.32 * s).applyQuaternion(hipsQ);
      this.limb(`leg1${t}`, `leg2${t}`, `foot${t}`, hip, d.clone(), pole);
      q.setFromAxisAngle(Y, -p.toe);
      this.set(`foot${t}`, this.end, q);
    }
    this.mesh.skeleton.update();
  }

  private end = new Vector3();

  /** Two bones from `from` towards `to`, bending towards `way`. Returns the lower one's turn. */
  private limb(
    one_: Name,
    two: Name,
    three: Name,
    from: Vector3,
    to: Vector3,
    way: Vector3,
  ): Quaternion {
    const A = this.bind(one_);
    const B = this.bind(two);
    const C = this.bind(three);
    const l1 = A.distanceTo(B);
    const l2 = B.distanceTo(C);
    a.subVectors(to, from);
    const far = Math.min(a.length(), (l1 + l2) * 0.995);
    a.normalize();
    const cos = Math.max(
      -1,
      Math.min(1, (l1 * l1 + far * far - l2 * l2) / (2 * l1 * Math.max(far, 1e-3))),
    );
    // The way it bends, square to the line.
    e.copy(way).addScaledVector(a, -way.dot(a)).normalize();
    const mid = b
      .copy(from)
      .addScaledVector(a, l1 * cos)
      .addScaledVector(e, l1 * Math.sqrt(1 - cos * cos))
      .clone();
    this.end.copy(from).addScaledVector(a, far);
    const bindPole =
      way === pole && one_.startsWith("leg") ? X : new Vector3(-0.45, -0.8, 0.45 * Math.sign(C.z));
    const up = new Quaternion();
    aim(up, d.subVectors(B, A), bindPole, e.clone().subVectors(mid, from), way);
    this.set(one_, from, up);
    const low = new Quaternion();
    aim(low, d.subVectors(C, B), bindPole, e.clone().subVectors(this.end, mid), way);
    this.set(two, mid, low);
    return low;
  }

  /** A spot on a bone, in the world. */
  spot(o: Vector3, bone: Name, x = 0, y = 0, z = 0) {
    const n = this.bones.get(bone);
    return n ? o.set(x, y, z).applyMatrix4(n.matrixWorld) : o;
  }

  dispose() {
    this.mesh.skeleton.dispose();
  }
}

/** x: turn about up (right is positive), y: lean to the right, z: bow forward. */
function turnOf(o: Quaternion, v: Vector3) {
  o.setFromAxisAngle(Y, -v.x);
  q.setFromAxisAngle(Z, -v.z);
  o.multiply(q);
  q.setFromAxisAngle(X, v.y);
  return o.multiply(q);
}
