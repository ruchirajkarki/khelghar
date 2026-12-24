/**
 * A gibbon's body. Nothing here is a recorded clip: the hand that holds is put
 * exactly where the hold is, and every other limb is thrown about by springs
 * from what the body is doing.
 */
import { type Game, slideAlong, vec } from "@khelghar/swingback";
import * as THREE from "three";
import { clone as cloneRig } from "three/addons/utils/SkeletonUtils.js";
import type { Skin } from "./assets";
import { type Air, skinned } from "./surfaces";

const UPPER = 0.93;
const FORE = 1.04;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const BELLY = 0.55;

/** A direction with a spring in it. */
class Limp {
  readonly at: THREE.Vector3;
  private v = V();
  constructor(x: number, y: number, z: number) {
    this.at = V(x, y, z).normalize();
  }
  to(want: THREE.Vector3, stiff: number, damp: number, dt: number) {
    this.v.addScaledVector(want, stiff * dt).addScaledVector(this.at, -stiff * dt);
    this.v.multiplyScalar(Math.max(0, 1 - damp * dt));
    this.at.addScaledVector(this.v, dt);
    const l = this.at.length();
    if (l > 1e-3) this.at.multiplyScalar(1 / l);
  }
}

interface Side {
  arm: THREE.Bone;
  fore: THREE.Bone;
  hand: THREE.Bone;
  grip: THREE.Bone;
  tips: THREE.Bone;
  thigh: THREE.Bone;
  shin: THREE.Bone;
  foot: THREE.Bone;
  toes: THREE.Bone;
  z: 1 | -1;
  up: Limp;
  low: Limp;
  leg: Limp;
  calf: Limp;
}

export type Rest = "sit" | "hang" | "cheer";

export class Ape {
  readonly group = new THREE.Group();
  private sides: Side[] = [];
  private spine: THREE.Bone;
  private chest: THREE.Bone;
  private head: THREE.Bone;
  private jaw: THREE.Bone;
  private hips: THREE.Bone;
  /** Which hand holds: they take turns. */
  hand = 0;
  private facing = V(0, 0, -1);
  private up = V(0, 1, 0);
  private roll = 0;
  private wasHold: unknown = null;
  private look = new Limp(1, 0, 0);
  private stride = 0;
  private near: THREE.Object3D;
  private calling = 0;
  private blink = 2;
  private materials: THREE.Material[] = [];
  private tumble = 0;

  constructor(
    scene: THREE.Object3D,
    skin: Skin,
    air: Air,
    tint: THREE.ColorRepresentation,
    relief: boolean,
  ) {
    this.near = cloneRig(scene);
    const bones = new Map<string, THREE.Bone>();
    const body = skinned(skin, air, { tint, relief });
    const fur = skinned(skin, air, { tint, fur: true });
    this.materials.push(body, fur);
    this.near.traverse((o) => {
      if ((o as THREE.Bone).isBone)
        bones.set(o.name.replace(/^gibbon(-far)?:?/, ""), o as THREE.Bone);
      const m = o as THREE.SkinnedMesh;
      if (m.isSkinnedMesh) {
        m.material = (m.material as THREE.Material).name.endsWith("fur") ? fur : body;
        m.frustumCulled = false;
        m.castShadow = true;
        m.receiveShadow = true;
      }
    });
    const b = (n: string) => {
      const x = bones.get(n) ?? bones.get(n.replace(".", ""));
      if (!x) throw new Error(`The gibbon has no ${n}`);
      return x;
    };
    this.hips = b("hips");
    this.spine = b("spine");
    this.chest = b("chest");
    this.head = b("head");
    this.jaw = b("jaw");
    for (const [t, z] of [
      ["r", 1],
      ["l", -1],
    ] as const)
      this.sides.push({
        arm: b(`arm.${t}`),
        fore: b(`fore.${t}`),
        hand: b(`hand.${t}`),
        grip: b(`grip.${t}`),
        tips: b(`tips.${t}`),
        thigh: b(`thigh.${t}`),
        shin: b(`shin.${t}`),
        foot: b(`foot.${t}`),
        toes: b(`toes.${t}`),
        z,
        up: new Limp(0.2, -1, z * 0.6),
        low: new Limp(0.6, -0.5, z * 0.3),
        leg: new Limp(0.3, -1, 0),
        calf: new Limp(-0.5, -1, 0),
      });
    this.group.add(this.near);
  }

  /** Point a bone (that rests along `rest`) at a direction in the body's own space. */
  private aim(
    bone: THREE.Bone,
    rest: THREE.Vector3,
    to: THREE.Vector3,
    parent: THREE.Quaternion,
    out: THREE.Quaternion,
  ) {
    q0.setFromUnitVectors(rest, t0.copy(to).applyQuaternion(q1.copy(parent).invert()));
    bone.quaternion.copy(q0);
    out.copy(parent).multiply(q0);
  }

  /** Reach the wrist to a point (body space), elbow out and back. */
  private reach(s: Side, target: THREE.Vector3, chest: THREE.Quaternion, bendTo: THREE.Vector3) {
    const root = t1.copy(this.shoulder(s, chest));
    const d = t2.copy(target).sub(root);
    const l = Math.min(d.length(), UPPER + FORE - 0.02);
    d.normalize();
    const a = Math.acos(
      THREE.MathUtils.clamp((UPPER * UPPER + l * l - FORE * FORE) / (2 * UPPER * l), -1, 1),
    );
    const side = t3.copy(bendTo).addScaledVector(d, -bendTo.dot(d)).normalize();
    const upper = t4.copy(d).multiplyScalar(Math.cos(a)).addScaledVector(side, Math.sin(a));
    const elbow = t5.copy(root).addScaledVector(upper, UPPER);
    const fore = t6.copy(root).addScaledVector(d, l).sub(elbow).normalize();
    s.up.at.copy(upper);
    s.low.at.copy(fore);
  }

  private shoulder(s: Side, chest: THREE.Quaternion) {
    return t7
      .set(0, 0.28, 0.27 * s.z)
      .applyQuaternion(chest)
      .add(t8.set(0.02, 0.74, 0));
  }

  private curl(s: Side, closed: number) {
    // Fingers fold toward the palm (down, in the model's rest).
    s.grip.rotation.set(s.z * closed * 1.15, 0, 0);
    s.tips.rotation.set(s.z * closed * 1.5, 0, 0);
    s.toes.rotation.set(0, 0, -closed * 0.5);
  }

  call(seconds: number) {
    this.calling = seconds;
  }

  update(game: Game, dt: number, holding: boolean) {
    if (dt <= 0) return;
    const { mode } = game;
    vel.set(game.v.x, game.v.y, game.v.z);
    fwd.set(game.fwd.x, 0, game.fwd.z);
    const flat = Math.hypot(vel.x, vel.z);
    // Face where it's going, but never spin round on a backswing.
    want.copy(fwd);
    if (flat > 3 && vel.dot(fwd) > 0)
      want.addScaledVector(t0.set(vel.x / flat, 0, vel.z / flat), 1.4);
    want.normalize();
    this.facing.lerp(want, 1 - Math.exp(-dt * 7)).normalize();

    const hanging = mode === "hang";
    if (hanging && game.hold !== this.wasHold) {
      this.wasHold = game.hold;
      this.hand = 1 - this.hand;
    }
    if (!hanging) this.wasHold = null;

    // Which way is up for the body.
    grip.set(game.grip.x, game.grip.y, game.grip.z);
    if (hanging && game.hold?.kind === "liana") {
      game.handOnVine(v0);
      grip.set(v0.x, v0.y, v0.z);
    }
    com.set(game.p.x, game.p.y, game.p.z);
    want.set(0, 1, 0);
    let quick = 9;
    if (hanging) {
      want.copy(grip).sub(com).normalize().multiplyScalar(1.5).add(UPV);
      quick = 14;
    } else if (mode === "air") {
      // Lie into the flight.
      want.addScaledVector(vel, game.leaf ? 0.02 : 0.045);
    } else if (mode === "wall" && game.wall)
      want.addScaledVector(t0.set(game.right.x, 0, game.right.z), -game.wall.side * 0.75);
    else if (mode === "slide" && game.slide) {
      slideAlong(v0, v1, game.slide, game.slideAt);
      want.set(0, 1, 0).addScaledVector(t0.set(v1.x, v1.y, v1.z), -0.55);
    }
    this.up.lerp(want.normalize(), 1 - Math.exp(-dt * quick)).normalize();
    if (mode === "toss" || mode === "down") this.tumble += dt * (mode === "toss" ? 9 : 0);
    else this.tumble *= Math.exp(-dt * 12);

    right.crossVectors(this.facing, this.up).normalize();
    ahead.crossVectors(this.up, right).normalize();
    m0.makeBasis(ahead, this.up, right);
    bodyQ.setFromRotationMatrix(m0);
    // The chest turns to the hand that holds.
    const s0 = this.sides[this.hand];
    const turn = hanging ? -s0.z * 0.55 : mode === "wall" ? 0 : Math.sin(game.time * 3) * 0.06;
    this.roll += (turn - this.roll) * (1 - Math.exp(-dt * 9));
    bodyQ.multiply(q0.setFromAxisAngle(UPV, this.roll));
    if (this.tumble > 0.01) bodyQ.multiply(q0.setFromAxisAngle(ZV, -this.tumble % (Math.PI * 2)));
    this.group.quaternion.copy(bodyQ);
    this.group.position.copy(com).sub(t0.set(0, BELLY, 0).applyQuaternion(bodyQ));
    inv.copy(bodyQ).invert();
    local.copy(vel).applyQuaternion(inv);
    const speed = Math.min(1, vel.length() / 14);
    const push = THREE.MathUtils.clamp(local.x / 10, -1, 1);
    const risen = THREE.MathUtils.clamp(local.y / 9, -1, 1);

    // Breathing, and a lag in the back.
    const breath = Math.sin(game.time * 5) * 0.015;
    this.hips.rotation.set(0, 0, hanging ? push * 0.32 : 0.12 + risen * 0.1);
    this.spine.rotation.set(0, 0, hanging ? push * 0.12 : -0.08);
    this.chest.rotation.set(0, 0, breath - (mode === "slide" ? 0.2 : 0.05));
    hipQ.setFromEuler(this.hips.rotation);
    spineQ.copy(hipQ).multiply(q0.setFromEuler(this.spine.rotation));
    chestQ.copy(spineQ).multiply(q0.setFromEuler(this.chest.rotation));

    this.stride += dt * (mode === "wall" ? 17 : 0);
    const reaching = mode === "air" && holding && !game.leaf;
    this.sides.forEach((s, i) => {
      const mine = i === this.hand;
      let closed = 0.35;
      if (hanging && mine) {
        // The wrist sits just under the hold, whatever the body does.
        t9.copy(grip).sub(this.group.position).applyQuaternion(inv);
        const sh = this.shoulder(s, chestQ);
        const d = t0.copy(t9).sub(sh).normalize();
        t9.addScaledVector(d, -0.3);
        this.reach(s, t9, chestQ, bend.set(-0.7, -0.2, s.z * 0.8));
        closed = 1;
      } else {
        const a = arms;
        const b = fores;
        if (hanging) {
          // The free arm reaches on as the swing comes up, and trails behind it going back.
          const k = push * 0.9 + risen * 0.3;
          a.set(0.55 * k + 0.1, 0.15 + 0.75 * Math.max(0, k), s.z * 0.8);
          b.set(0.75 * k + 0.25, 0.35 + 0.6 * k, s.z * 0.15);
        } else if (game.leaf) {
          a.set(0.12, 1, s.z * 0.35);
          b.set(0.12, 1, -s.z * 0.22);
          closed = 1;
        } else if (reaching) {
          const next = i !== this.hand;
          if (next && game.target) {
            game.handhold(v0, game.target, game.p);
            t9.set(v0.x, v0.y, v0.z).sub(this.group.position).applyQuaternion(inv);
            const d = t9.sub(this.shoulder(s, chestQ)).normalize();
            a.copy(d).add(t0.set(0, 0.15, s.z * 0.18));
            b.copy(d);
            closed = 0;
          } else {
            a.set(-0.7, -0.15, s.z * 0.75);
            b.set(-0.65, 0.1, s.z * 0.35);
          }
        } else if (mode === "air") {
          // Thrown open as it leaves, then gathering: the next hand forward, the last one trailing.
          const t = Math.min(1, game.air * 1.6);
          if (i !== this.hand) {
            a.set(0.55 + 0.3 * t, 0.75 - 0.2 * t, s.z * (0.75 - 0.3 * t));
            b.set(0.85, 0.55 + 0.2 * risen, s.z * 0.12);
          } else {
            a.set(-0.5 - 0.3 * t, 0.5 - 0.9 * t, s.z * 0.7);
            b.set(-0.75 + 0.3 * t, 0.35 - 0.7 * t, s.z * 0.45);
          }
          closed = 0.15;
        } else if (mode === "slide") {
          const w = Math.sin(game.time * 9 + i * 2) * 0.18;
          a.set(-0.1, 0.75 + w, s.z);
          b.set(0.1, 1, s.z * 0.55 - w);
          closed = 0;
        } else if (mode === "wall") {
          const w = Math.sin(this.stride + i * Math.PI);
          a.set(w * 0.8, -0.35, s.z * 0.55);
          b.set(0.7 + w * 0.3, 0.1, 0);
        } else if (mode === "down") {
          a.set(-0.1, 0.2, s.z);
          b.set(0.1, 0.4, s.z);
        } else {
          a.set(0.7, -0.4, s.z * 0.4);
          b.set(0.3, -0.9, -s.z * 0.3);
        }
        const quickly = reaching ? 260 : 120;
        s.up.to(a.normalize(), quickly, reaching ? 22 : 13, dt);
        s.low.to(b.normalize(), quickly * 0.85, reaching ? 20 : 11, dt);
      }
      this.aim(s.arm, s.z > 0 ? ZV : ZN, s.up.at, chestQ, armQ);
      this.aim(s.fore, s.z > 0 ? ZV : ZN, s.low.at, armQ, foreQ);
      if (hanging && mine) {
        // Hooked over the hold: palm ahead, fingers across the top.
        t0.copy(grip).sub(this.group.position).applyQuaternion(inv).sub(t9).normalize();
        this.aim(s.hand, s.z > 0 ? ZV : ZN, t0, foreQ, handQ);
      } else s.hand.quaternion.slerp(q0.identity(), 1 - Math.exp(-dt * 8));
      this.curl(s, closed);

      // Legs: heavy, late, tucked to swing faster and thrown out to fly.
      const l = legs;
      const c = calves;
      if (hanging) {
        const tuck = THREE.MathUtils.clamp(0.55 + push * 0.55 + (mine ? 0.12 : -0.12), 0, 1.2);
        l.set(tuck, -1 + tuck * 0.35, s.z * 0.12);
        c.set(-0.55 + push * 0.55, -0.9, s.z * 0.05);
      } else if (mode === "air") {
        const k = game.leaf ? 0.25 : 0.65 * Math.max(0, -risen) + 0.2;
        l.set(k - 0.35 * speed + (i ? 0.75 : -0.15), -1 + (i ? 0.25 : 0), s.z * 0.2);
        c.set(i ? -0.7 : -0.55, i ? -0.6 : -0.9, s.z * 0.05);
      } else if (mode === "slide") {
        l.set(1, 0.05, s.z * 0.35);
        c.set(0.85, -0.35, s.z * 0.1);
      } else if (mode === "wall") {
        const w = Math.sin(this.stride + i * Math.PI);
        l.set(w * 0.95, -0.7, s.z * 0.1);
        c.set(-0.55 + 0.45 * Math.cos(this.stride + i * Math.PI), -0.8, 0);
      } else if (mode === "toss") {
        l.set(1, 0.25, s.z * 0.2);
        c.set(-0.7, -0.6, 0);
      } else {
        l.set(0.6, -0.45, s.z * 0.5);
        c.set(0.5, -0.7, s.z * 0.2);
      }
      s.leg.to(l.normalize(), mode === "wall" ? 700 : 95, mode === "wall" ? 40 : 10, dt);
      s.calf.to(c.normalize(), mode === "wall" ? 700 : 80, mode === "wall" ? 40 : 9, dt);
      this.aim(s.thigh, DOWN, s.leg.at, hipQ, armQ);
      this.aim(s.shin, DOWN, s.calf.at, armQ, foreQ);
      s.foot.rotation.set(0, 0, mode === "slide" ? 0.5 : -0.55);
    });

    // Eyes on the next hold.
    const t = game.target ?? this.nextHold(game);
    if (t) {
      game.handhold(v0, t, game.p);
      t0.set(v0.x, v0.y, v0.z).sub(com).normalize().applyQuaternion(inv);
    } else t0.set(1, 0.1, 0);
    t0.x = Math.max(t0.x, 0.45);
    this.headTo(t0, dt, 60);
  }

  private headTo(d: THREE.Vector3, dt: number, stiff: number) {
    this.look.to(d.normalize(), stiff, 12, dt);
    const l = t1.copy(this.look.at).applyQuaternion(q1.copy(chestQ).invert());
    const yaw = THREE.MathUtils.clamp(Math.atan2(-l.z, l.x), -1.1, 1.1);
    const pitch = THREE.MathUtils.clamp(Math.asin(THREE.MathUtils.clamp(l.y, -1, 1)), -0.7, 0.8);
    this.calling = Math.max(0, this.calling - dt);
    const open = Math.min(1, this.calling * 4);
    this.head.rotation.set(0, yaw * 0.85, pitch * 0.8 + open * 0.35, "YZX");
    this.jaw.rotation.z = -open * 0.42;
    void this.blink;
  }

  private nextHold(game: Game) {
    const { holds } = game.course;
    for (let i = game.near(game.s + 3); i < holds.length && holds[i].s < game.s + 26; i++)
      if (holds[i].way === "main") return holds[i];
    return null;
  }

  /** The family, waiting: sitting on a bough or dancing about on it. */
  rest(
    at: THREE.Vector3,
    face: THREE.Vector3,
    kind: Rest,
    time: number,
    dt: number,
    seed: number,
    lookAt?: THREE.Vector3,
  ) {
    const beat = Math.sin(time * (kind === "cheer" ? 7 : 1.3) + seed);
    this.facing.copy(face).setY(0).normalize();
    this.up.set(0, 1, 0).addScaledVector(this.facing, kind === "sit" ? 0.12 : 0.04);
    right.crossVectors(this.facing, this.up).normalize();
    ahead.crossVectors(this.up, right).normalize();
    m0.makeBasis(ahead, this.up.normalize(), right);
    bodyQ.setFromRotationMatrix(m0);
    this.group.quaternion.copy(bodyQ);
    this.group.position.copy(at);
    this.group.position.y += kind === "cheer" ? Math.max(0, beat) * 0.35 + 0.55 : 0.12;
    inv.copy(bodyQ).invert();
    this.hips.rotation.set(0, 0, 0.05);
    this.spine.rotation.set(0, 0, -0.15 + beat * 0.015);
    this.chest.rotation.set(beat * (kind === "cheer" ? 0.12 : 0.02), 0, -0.05);
    hipQ.setFromEuler(this.hips.rotation);
    chestQ
      .copy(hipQ)
      .multiply(q0.setFromEuler(this.spine.rotation))
      .multiply(q1.setFromEuler(this.chest.rotation));
    this.sides.forEach((s, i) => {
      if (kind === "cheer") {
        const w = Math.sin(time * 7 + seed + i);
        arms.set(0.1, 0.9 + w * 0.2, s.z * 0.8);
        fores.set(0.1 - w * 0.3, 1, -s.z * 0.1 + w * 0.4);
      } else {
        arms.set(0.55, -0.7, s.z * 0.45);
        fores.set(0.85, -0.25 + 0.05 * beat, -s.z * (0.2 + 0.2 * ((seed + i) % 2)));
      }
      s.up.to(arms.normalize(), 90, 12, dt);
      s.low.to(fores.normalize(), 80, 11, dt);
      this.aim(s.arm, s.z > 0 ? ZV : ZN, s.up.at, chestQ, armQ);
      this.aim(s.fore, s.z > 0 ? ZV : ZN, s.low.at, armQ, foreQ);
      this.curl(s, 0.4);
      legs.set(0.95, kind === "cheer" ? -0.6 : 0.42, s.z * 0.35);
      calves.set(-0.25, -1, s.z * 0.05);
      s.leg.to(legs.normalize(), 90, 12, dt);
      s.calf.to(calves.normalize(), 90, 12, dt);
      this.aim(s.thigh, DOWN, s.leg.at, hipQ, armQ);
      this.aim(s.shin, DOWN, s.calf.at, armQ, foreQ);
      s.foot.rotation.set(0, 0, 0);
    });
    if (lookAt) t0.copy(lookAt).sub(at).normalize().applyQuaternion(inv);
    else t0.set(1, 0.1 + beat * 0.05, Math.sin(time * 0.5 + seed) * 0.5);
    this.headTo(t0, dt, 30);
  }

  set visible(on: boolean) {
    this.group.visible = on;
  }

  dispose() {
    for (const m of this.materials) m.dispose();
    this.group.traverse((o) => {
      const m = o as THREE.SkinnedMesh;
      if (m.isSkinnedMesh) m.skeleton.dispose();
    });
    this.group.removeFromParent();
  }
}

const UPV = V(0, 1, 0);
const ZV = V(0, 0, 1);
const ZN = V(0, 0, -1);
const DOWN = V(0, -1, 0);
const [t0, t1, t2, t3, t4, t5, t6, t7, t8, t9] = Array.from({ length: 10 }, () => V());
const [vel, fwd, want, grip, com, right, ahead, local, arms, fores, legs, calves, bend] =
  Array.from({ length: 13 }, () => V());
const [q0, q1, bodyQ, inv, hipQ, spineQ, chestQ, armQ, foreQ, handQ] = Array.from(
  { length: 10 },
  () => new THREE.Quaternion(),
);
const m0 = new THREE.Matrix4();
const v0 = vec();
const v1 = vec();
