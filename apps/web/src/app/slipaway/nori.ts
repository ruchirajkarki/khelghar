/**
 * Nori herself. The rules say where every joint of every arm is; this bends
 * one continuous skin round them, breathes, blinks, looks at what matters and
 * turns into what she's sitting on.
 */
import { ARMS, type Arms, JOINTS, MAT, type Octo, type V3 } from "@khelghar/slipaway";
import * as THREE from "three";
import type { SkinUniforms } from "./surface";

const SEG = 1.02 / (JOINTS - 1);
const EYE = new THREE.Vector3(0.055, 0.128, 0.081);

/** What each disguise is made of. */
const SHAPES: Record<string, { layer: number; tint: number; bump: number; up: number }> = {
  coral: { layer: MAT.coral, tint: 0xf2906a, bump: 1.5, up: 0.9 },
  pot: { layer: MAT.steel, tint: 0xd8d0c8, bump: 0, up: 1 },
  sign: { layer: MAT.plastic, tint: 0xf2c21c, bump: 0, up: 1.45 },
  plush: { layer: MAT.fabric, tint: 0xe0705a, bump: 0.15, up: 1 },
  snow: { layer: MAT.ice, tint: 0xf4faff, bump: 0.3, up: 0.4 },
  valve: { layer: MAT.paint, tint: 0xb04030, bump: 0.1, up: 1.1 },
  cap: { layer: MAT.fabric, tint: 0x1b2733, bump: 0, up: 0.4 },
};
/** How bumpy each surface asks the skin to be. */
const BUMPS = [0.1, 0.05, 0, 0, 0.05, 0.2, 0.3, 1, 0.55, 0.35, 0, 0, 0.35, 0.6, 0.15, 1.1];

export class Nori {
  readonly group = new THREE.Group();
  private bones = new Map<string, THREE.Bone>();
  private arm: THREE.Bone[][] = [];
  private restInv: THREE.Matrix4[] = [];
  private skeleton: THREE.Skeleton;
  private back = new THREE.Vector3(1, 0.3, 0);
  private puff = 0;
  private breath = 0;
  private blink = 0;
  private nextBlink = 2;
  private pale = 0;
  private wide = 0.3;
  private gazeAt = new THREE.Vector3();
  private rise = 0;
  private bump = 0;
  private tint = new THREE.Color(1, 1, 1);
  private f = new THREE.Vector3();
  private n = new THREE.Vector3();
  private r = new THREE.Vector3();
  private p = new THREE.Vector3();
  private q = new THREE.Vector3();
  private a = new THREE.Vector3();
  private b = new THREE.Vector3();
  private m = new THREE.Matrix4();
  private m2 = new THREE.Matrix4();
  private base = new THREE.Matrix4();
  readonly u: SkinUniforms;
  private eyeU: Record<string, { value: unknown }>;

  constructor(
    skin: THREE.SkinnedMesh,
    eyes: THREE.SkinnedMesh,
    skinMat: THREE.Material,
    eyeMat: THREE.Material,
  ) {
    skin.material = skinMat;
    eyes.material = eyeMat;
    this.u = skinMat.userData.own as SkinUniforms;
    this.eyeU = eyeMat.userData.own as Record<string, { value: unknown }>;
    this.skeleton = skin.skeleton;
    for (const m of [skin, eyes]) {
      m.removeFromParent();
      m.position.set(0, 0, 0);
      m.quaternion.identity();
      m.scale.set(1, 1, 1);
      m.updateMatrixWorld(true);
      m.bind(this.skeleton, new THREE.Matrix4());
      m.frustumCulled = false;
      m.castShadow = true;
      m.receiveShadow = true;
      this.group.add(m);
    }
    eyes.castShadow = false;
    for (const b of this.skeleton.bones) {
      b.removeFromParent();
      this.bones.set(b.name.replace(/[^a-z0-9]/gi, ""), b);
    }
    for (let i = 0; i < ARMS; i++) {
      const a = ((i + 0.5) / ARMS) * Math.PI * 2;
      this.restInv.push(
        new THREE.Matrix4()
          .makeBasis(
            new THREE.Vector3(Math.cos(a), 0, Math.sin(a)),
            new THREE.Vector3(0, 1, 0),
            new THREE.Vector3(-Math.sin(a), 0, Math.cos(a)),
          )
          .invert(),
      );
      this.arm.push(Array.from({ length: JOINTS }, (_, j) => this.bone(`arm${i}${j}`)));
    }
  }

  private bone(name: string): THREE.Bone {
    const b = this.bones.get(name);
    if (!b) throw new Error(`No bone called ${name}`);
    return b;
  }

  /** A scare: the skin goes white from the arms up. */
  startle(k = 1) {
    this.pale = Math.max(this.pale, k);
    this.wide = 1;
  }

  /** The rules moved her a long way at once. */
  jump() {
    this.gazeAt.set(0, 0, 0);
  }

  update(o: Octo, arms: Arms, look: V3 | null, light: number, dt: number) {
    const { f, n, r, base } = this;
    f.set(o.face.x, o.face.y, o.face.z);
    n.set(o.n.x, o.n.y, o.n.z);
    f.addScaledVector(n, -f.dot(n));
    if (f.lengthSq() < 0.01) f.set(n.y, -n.x, 0.3).addScaledVector(n, -0.3 * n.z);
    f.normalize();
    r.crossVectors(f, n).normalize();

    // Breathing: the mantle fills, then empties through the siphon.
    const fast = o.mode === "swim" ? Math.min(1, o.pace / 5) : Math.min(1, o.pace / 3);
    this.breath += dt * (1.5 + 2.4 * fast) * (o.match > 0.9 ? 0.45 : 1);
    this.puff += (0 - this.puff) * Math.min(1, dt * 3.2);
    const b = Math.sin(this.breath) * 0.5 + 0.5;
    const swell = (1 + 0.075 * b * b + this.puff * 0.0) * (1 - 0.24 * this.puff);

    const shape = o.shape && o.match > 0.5 ? SHAPES[o.shape] : null;
    const wantUp = shape ? shape.up * o.match : 0;
    this.rise += (wantUp - this.rise) * Math.min(1, dt * 7);
    const flat = 1 - 0.6 * o.squeeze;
    const low =
      o.match > 0.4 && !shape && o.pace < 0.3 && o.mode === "grip" ? (o.match - 0.4) * 0.05 : 0;
    const wide = 1 / Math.sqrt(flat);
    base.makeBasis(
      this.a.copy(f).multiplyScalar(wide),
      this.b.copy(n).multiplyScalar(flat),
      this.q.copy(r).multiplyScalar(wide),
    );
    this.p.set(o.pos.x, o.pos.y, o.pos.z).addScaledVector(n, -low - 0.03 * o.squeeze);
    base.setPosition(this.p);
    this.bone("root").matrixWorld.copy(base);
    this.siphon(o, dt);

    // The mantle hangs off the head and is always a little late.
    const want = this.a
      .copy(f)
      .multiplyScalar(-1)
      .addScaledVector(n, o.mode === "swim" ? 0.05 : 0.28)
      .addScaledVector(this.q.set(o.vel.x, o.vel.y, o.vel.z), o.mode === "swim" ? 0.03 : -0.07);
    if (o.mode === "air" || o.mode === "swing") want.y -= 0.35;
    want.lerp(n, Math.min(1, this.rise));
    want.normalize();
    this.back.lerp(want, Math.min(1, dt * 8)).normalize();
    const names = ["mantle1", "mantle2", "mantle3"];
    const rest = [0.1, 0.12, 0.13];
    const at = this.p.set(-0.1, 0.09, 0).applyMatrix4(base);
    // Bend a third of the way at each joint, from the head's own backwards.
    for (let i = 0; i < 3; i++) {
      const dir = this.b
        .copy(f)
        .multiplyScalar(-1)
        .addScaledVector(n, 0.08)
        .lerp(this.back, (i + 1) / 3)
        .normalize();
      const tall = i === 0 ? 1 : 1 + 0.22 * this.rise;
      const fat = swell * (i === 2 ? 1 - 0.1 * this.puff : 1) * (0.55 + 0.45 * flat);
      // Its x runs against `dir`, like the body's own.
      const x = this.a.copy(dir).multiplyScalar(-1);
      const y = this.q.copy(n).addScaledVector(x, -n.dot(x));
      if (y.lengthSq() < 0.02) y.copy(f).addScaledVector(x, -f.dot(x));
      y.normalize();
      const z = r.clone().crossVectors(x, y);
      this.m.makeBasis(
        x.multiplyScalar(tall),
        y.multiplyScalar(fat),
        z.multiplyScalar(fat * (o.squeeze > 0.1 ? 1 + 0.4 * o.squeeze : 1)),
      );
      this.m.setPosition(at);
      this.bone(names[i]).matrixWorld.copy(this.m);
      at.addScaledVector(dir, rest[i] * tall);
    }
    this.eyes(o, look, light, dt);

    for (let i = 0; i < ARMS; i++) {
      const { joints, ups } = arms.list[i];
      for (let j = 0; j < JOINTS; j++) {
        const p = joints[j];
        const s = joints[Math.min(JOINTS - 1, j + 1)];
        const t = joints[j + 1 < JOINTS ? j : j - 1];
        const x = this.a.set(s.x - t.x, s.y - t.y, s.z - t.z);
        const l = x.length();
        if (l < 1e-5) x.copy(f);
        else x.multiplyScalar(1 / l);
        const long = Math.min(3.6, Math.max(0.35, l / SEG));
        const y = this.b
          .set(ups[j].x, ups[j].y, ups[j].z)
          .addScaledVector(x, -(ups[j].x * x.x + ups[j].y * x.y + ups[j].z * x.z));
        if (y.lengthSq() < 1e-4) y.copy(n).addScaledVector(x, -n.dot(x));
        y.normalize();
        const z = this.q.crossVectors(x, y);
        const thin =
          Math.min(1.25, 1 / Math.sqrt(long)) * (1 - 0.32 * o.squeeze * Math.max(0, 1 - j / 7));
        this.m.makeBasis(x.multiplyScalar(long), y.multiplyScalar(thin), z.multiplyScalar(thin));
        this.m.setPosition(p.x, p.y, p.z);
        this.arm[i][j].matrixWorld.multiplyMatrices(this.m, this.restInv[i]);
      }
    }

    // Skin.
    const { u } = this;
    this.pale = Math.max(0, this.pale - dt * 0.7);
    u.uMatch.value = o.match;
    u.uLayer.value = shape ? shape.layer : o.mat;
    // Kept as plain numbers, the way the rooms' own tints are.
    this.tint.setHex(shape ? shape.tint : o.tint, THREE.LinearSRGBColorSpace);
    u.uTintTo.value.lerp(this.tint, Math.min(1, dt * 12));
    const wet = Math.min(1, o.wet * 1.25);
    u.uWet.value += (wet - u.uWet.value) * Math.min(1, dt * 5);
    u.uPale.value += (this.pale * 0.85 - u.uPale.value) * Math.min(1, dt * 14);
    const bump = (shape ? shape.bump : BUMPS[o.mat]) * o.match + 0.06 + 0.4 * this.pale;
    this.bump += (bump - this.bump) * Math.min(1, dt * 6);
    u.uBump.value = this.bump;
    u.uLit.value += (light - u.uLit.value) * Math.min(1, dt * 5);
    (this.eyeU.uLit as { value: number }).value = u.uLit.value;
  }

  /** A jet: the whole mantle squeezes. */
  squirt() {
    this.puff = 1;
  }

  private siphon(o: Octo, _dt: number) {
    const s =
      1 +
      0.35 * Math.max(0, Math.sin(this.breath + 2.2)) * (o.mode === "swim" ? 1.3 : 0.7) +
      this.puff * 0.5;
    this.m.makeScale(1, s, s);
    this.m.setPosition(-0.05, 0, 0.1);
    this.bone("siphon").matrixWorld.multiplyMatrices(this.base, this.m);
  }

  private eyes(o: Octo, look: V3 | null, light: number, dt: number) {
    this.nextBlink -= dt;
    if (this.nextBlink < 0) {
      this.nextBlink = 1.6 + Math.random() * 4.5;
      this.blink = 1;
    }
    this.blink = Math.max(0, this.blink - dt * 5.5);
    const hidden = o.match > 0.9;
    this.wide += ((hidden ? 0.05 : 0.65 - light * 0.45) - this.wide) * Math.min(1, dt * 3);
    (this.eyeU.uWide as { value: number }).value = this.wide;
    // Look where it's going unless something matters more.
    if (look) this.a.set(look.x, look.y, look.z);
    else
      this.a.set(
        o.pos.x + o.heading.x * 2,
        o.pos.y + o.heading.y * 2 + 0.2,
        o.pos.z + o.heading.z * 2,
      );
    if (this.gazeAt.lengthSq() === 0) this.gazeAt.copy(this.a);
    this.gazeAt.lerp(this.a, Math.min(1, dt * 9));
    this.m2.copy(this.base).invert();
    const g = this.p.copy(this.gazeAt).applyMatrix4(this.m2);
    const up = this.a.set(0, 1, 0).transformDirection(this.m2);
    for (const s of [1, -1]) {
      const tag = s > 0 ? "r" : "l";
      const c = this.b.set(EYE.x, EYE.y, EYE.z * s);
      // Straight out to the side at rest; a good way toward what it's looking at.
      const d = this.q.copy(g).sub(c).normalize();
      d.z = Math.abs(d.z) * s;
      d.lerp(this.f.set(0.35, 0.25, s), 0.55).normalize();
      const z = d.clone().multiplyScalar(s);
      const x = new THREE.Vector3().crossVectors(up, z);
      if (x.lengthSq() < 0.05) x.set(1, 0, 0).addScaledVector(z, -z.x);
      x.normalize();
      if (x.x < 0) x.negate();
      const y = new THREE.Vector3().crossVectors(z, x);
      this.m.makeBasis(x, y, z);
      this.m.setPosition(c);
      this.bone(`eye${tag}`).matrixWorld.multiplyMatrices(this.base, this.m);
      const shut = Math.max(
        Math.sin(this.blink * Math.PI),
        hidden ? 0.72 : 0,
        o.wet < 0.15 ? 0.45 : 0,
      );
      this.m.makeRotationX(s * (-0.75 + 1.75 * shut));
      this.m.setPosition(c);
      this.bone(`lid${tag}`).matrixWorld.multiplyMatrices(this.base, this.m);
    }
    this.f.set(o.face.x, o.face.y, o.face.z);
  }
}
