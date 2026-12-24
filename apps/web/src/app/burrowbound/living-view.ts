/** Crew, the digger and the worms: skinned models moved by code. */
import {
  type Crew,
  type CrewId,
  type Digger,
  type Game,
  type V3,
  WORM,
} from "@khelghar/burrowbound";
import * as THREE from "three";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";
import { type Assets, dress, glow } from "./assets";
import { bakedParts } from "./rig-view";

// --- Crew ---------------------------------------------------------------------

export type Pose = "idle" | "knock" | "wave" | "run" | "sit" | "cheer" | "cling";
type Turn = [number, number, number];
type Limbs = Record<string, Turn>;

/** Each pose is a sum of slow waves, so any two can be mixed. t in seconds, k the person's own beat. */
function poseAt(pose: Pose, t: number, k: number): { limbs: Limbs; lift: number; lean: number } {
  const s = Math.sin;
  const b = t * 1.6 + k * 9;
  const breath = s(b) * 0.03;
  const l: Limbs = {
    spine: [breath, 0, 0],
    chest: [breath, 0, 0],
    head: [s(b * 0.37) * 0.08, s(b * 0.23 + k) * 0.35, 0],
    arm_l: [s(b) * 0.04, 0, -0.12],
    arm_r: [s(b + 1) * 0.04, 0, 0.12],
    fore_l: [0.25, 0, 0],
    fore_r: [0.25, 0, 0],
    thigh_l: [0, 0, 0],
    thigh_r: [0, 0, 0],
    shin_l: [0, 0, 0],
    shin_r: [0, 0, 0],
  };
  let lift = 0;
  let lean = 0;
  if (pose === "knock") {
    // Five knocks and a listen.
    const c = (t * 0.25 + k * 0.2) % 1;
    const on = c < 0.5 ? 1 : 0;
    const hit = on * Math.max(0, s((c / 0.5) * Math.PI * 10));
    l.arm_r = [1.5 + hit * 0.35, 0, 0.1];
    l.fore_r = [1.3 - hit * 0.9, 0, 0];
    l.spine = [0.1 + hit * 0.06, 0, 0];
    l.head = [0.05, on ? 0 : 0.55, on ? 0 : 0.18];
    lean = 0.04;
  } else if (pose === "wave") {
    l.arm_r = [0.2, 0, 2.55];
    l.fore_r = [0, 0, 0.35 + s(t * 9) * 0.45];
    l.arm_l = [0.2, 0, -0.4 - s(t * 4.5) * 0.1];
    l.spine = [0, s(t * 4.5) * 0.08, 0];
    lift = Math.abs(s(t * 4.5)) * 0.05;
  } else if (pose === "run") {
    const r = t * 11;
    l.thigh_l = [s(r) * 0.95 + 0.2, 0, 0];
    l.thigh_r = [-s(r) * 0.95 + 0.2, 0, 0];
    l.shin_l = [-Math.max(0, -s(r + 0.9)) * 1.4 - 0.1, 0, 0];
    l.shin_r = [-Math.max(0, s(r + 0.9)) * 1.4 - 0.1, 0, 0];
    l.arm_l = [-s(r) * 0.8, 0, -0.15];
    l.arm_r = [s(r) * 0.8, 0, 0.15];
    l.fore_l = [1.2, 0, 0];
    l.fore_r = [1.2, 0, 0];
    lift = Math.abs(s(r)) * 0.07;
    lean = 0.22;
  } else if (pose === "sit" || pose === "cling") {
    l.thigh_l = [1.45, 0, -0.18];
    l.thigh_r = [1.45, 0, 0.18];
    l.shin_l = [-1.35, 0, 0];
    l.shin_r = [-1.35, 0, 0];
    const hold = pose === "cling" ? 1 : 0;
    l.arm_l = [0.55 + hold * 0.5, 0, -0.25];
    l.arm_r = [0.55 + hold * 0.5, 0, 0.25];
    l.fore_l = [0.75, 0, 0.3 * hold];
    l.fore_r = [0.75, 0, -0.3 * hold];
    l.spine = [hold * 0.25 + s(t * 3 + k * 5) * 0.03, s(t * 1.1 + k * 7) * 0.05, 0];
    lift = -0.5;
  } else if (pose === "cheer") {
    const j = Math.abs(s(t * 5 + k * 3));
    l.arm_l = [0.1, 0, -2.5 - j * 0.25];
    l.arm_r = [0.1, 0, 2.5 + j * 0.25];
    l.fore_l = [0.2, 0, -0.3];
    l.fore_r = [0.2, 0, 0.3];
    l.thigh_l = [0.35 * (1 - j), 0, 0];
    l.thigh_r = [0.35 * (1 - j), 0, 0];
    l.shin_l = [-0.6 * (1 - j), 0, 0];
    l.shin_r = [-0.6 * (1 - j), 0, 0];
    lift = j * 0.32 - 0.05;
    l.head = [-0.2, s(t * 2) * 0.3, 0];
  }
  return { limbs: l, lift, lean };
}

export class Person {
  readonly group = new THREE.Group();
  private readonly bones = new Map<
    string,
    { bone: THREE.Bone; rest: THREE.Quaternion; frame: THREE.Quaternion }
  >();
  private readonly hips: THREE.Bone | null = null;
  private readonly hipsAt = new THREE.Vector3();
  private from: Pose = "idle";
  private to: Pose = "idle";
  private mix = 1;
  private t = 0;
  constructor(
    readonly id: CrewId,
    root: THREE.Object3D,
    private readonly beat: number,
  ) {
    this.group.add(root);
    root.updateWorldMatrix(true, true);
    root.traverse((o) => {
      const b = o as THREE.Bone;
      if (!b.isBone) return;
      // Turns are given about the body's own axes: work out how each bone sits in it.
      const world = b.getWorldQuaternion(new THREE.Quaternion());
      this.bones.set(b.name, { bone: b, rest: b.quaternion.clone(), frame: world });
      if (b.name === "hips") {
        this.hips = b;
        this.hipsAt.copy(b.position);
      }
    });
  }
  pose(p: Pose) {
    if (p === this.to) return;
    this.from = this.to;
    this.to = p;
    this.mix = 0;
  }
  update(dt: number) {
    this.t += dt;
    this.mix = Math.min(1, this.mix + dt * 4.5);
    const k = this.mix * this.mix * (3 - 2 * this.mix);
    const a = poseAt(this.from, this.t, this.beat);
    const b = poseAt(this.to, this.t, this.beat);
    for (const [name, { bone, rest, frame }] of this.bones) {
      const u = a.limbs[name];
      const v = b.limbs[name];
      if (!u || !v) continue;
      // Forward is -z here, so a swing forward is a positive turn about x.
      e.set(u[0] + (v[0] - u[0]) * k, u[1] + (v[1] - u[1]) * k, u[2] + (v[2] - u[2]) * k);
      q.setFromEuler(e);
      // world' = turn * frame  =>  local' = rest * frame^-1 * turn * frame
      q2.copy(frame).invert().multiply(q).multiply(frame);
      bone.quaternion.copy(rest).multiply(q2);
    }
    const lift = a.lift + (b.lift - a.lift) * k;
    if (this.hips) {
      q2.copy(this.hips.parent?.getWorldQuaternion(q) ?? q.identity());
      this.hips.position.copy(this.hipsAt);
    }
    this.group.children[0].position.y = lift;
    this.group.children[0].rotation.x = -(a.lean + (b.lean - a.lean) * k);
  }
}
const e = new THREE.Euler();
const q = new THREE.Quaternion();
const q2 = new THREE.Quaternion();

/** Where people ride on the machine: place and facing (turn about up). */
const SEATS: [number, number, number, number][] = [
  [-0.42, 1.42, 1.0, 0.5],
  [0.42, 1.42, 1.05, -0.5],
  [-0.05, 1.42, 1.5, 3.1],
  [0.78, 1.02, 0.42, -1.4],
  [-0.78, 1.02, 0.42, 1.4],
  [0, 0.62, 0.06, 0],
];

export class CrewView {
  readonly people = new Map<CrewId, Person>();
  private readonly leaping = new Map<CrewId, number>();
  private maker: ((id: CrewId) => Person) | null = null;
  constructor(
    private readonly scene: THREE.Scene,
    private readonly seats: THREE.Group,
  ) {}
  async load(assets: Assets) {
    const [file, sheet] = await Promise.all([assets.model("crew"), assets.sheet("crew")]);
    dress(file.scene, sheet);
    this.maker = (id) => {
      const root = cloneSkinned(file.scene);
      const drop: THREE.Object3D[] = [];
      root.traverse((o) => {
        const m = o as THREE.SkinnedMesh;
        if (!m.isSkinnedMesh) return;
        // One model holds everybody: keep this one.
        let n: THREE.Object3D | null = m;
        let mine = false;
        while (n) {
          if (n.name === id || n.name.startsWith(`${id}_`)) mine = true;
          n = n.parent;
        }
        m.frustumCulled = false;
        if (!mine) drop.push(m);
      });
      for (const d of drop) d.removeFromParent();
      return new Person(id, root, id.charCodeAt(0) / 26 - 3.7);
    };
  }
  make(id: CrewId): Person | null {
    return this.maker?.(id) ?? null;
  }
  clear() {
    for (const p of this.people.values()) p.group.removeFromParent();
    this.people.clear();
    this.leaping.clear();
  }

  update(g: Game, dt: number, rough: boolean) {
    if (!this.maker) return;
    for (const c of g.crew) {
      const near =
        c.aboard ||
        Math.hypot(c.at[0] - g.rig.p[0], c.at[1] - g.rig.p[1], c.at[2] - g.rig.p[2]) < 60;
      let p = this.people.get(c.id);
      if (!near) {
        p?.group.removeFromParent();
        this.people.delete(c.id);
        continue;
      }
      if (!p) {
        p = this.maker(c.id);
        this.people.set(c.id, p);
        this.scene.add(p.group);
        this.stand(p, c, g.rig.p);
      }
      const i = g.crew.indexOf(c);
      if (c.aboard) {
        const t = this.leaping.get(c.id);
        if (t !== undefined && t < 1) {
          // Up and over onto the deck.
          const n = Math.min(1, t + dt * 1.25);
          this.leaping.set(c.id, n);
          seat
            .set(SEATS[i][0], SEATS[i][1], SEATS[i][2])
            .applyQuaternion(this.seats.getWorldQuaternion(q))
            .add(this.seats.getWorldPosition(here));
          from.set(...c.at);
          p.group.position.lerpVectors(from, seat, n * n * (3 - 2 * n));
          up.set(...c.up);
          p.group.position.addScaledVector(up, Math.sin(n * Math.PI) * 2.1);
          p.pose("run");
          if (n >= 1) this.settle(p, i);
        } else {
          if (p.group.parent !== this.seats) {
            if (t === undefined && g.time > 0.5 && g.stepClock < 0.3) {
              this.leaping.set(c.id, 0);
            } else this.settle(p, i);
          }
          p.pose(rough || i === 4 ? "cling" : "sit");
        }
      } else {
        const d = Math.hypot(c.at[0] - g.rig.p[0], c.at[1] - g.rig.p[1], c.at[2] - g.rig.p[2]);
        if (p.group.parent !== this.scene) this.scene.add(p.group);
        this.stand(p, c, g.rig.p);
        p.pose(
          d < 17
            ? "wave"
            : g.mark &&
                Math.hypot(c.at[0] - g.mark[0], c.at[1] - g.mark[1], c.at[2] - g.mark[2]) < 2
              ? "knock"
              : "idle",
        );
      }
      p.update(dt);
    }
  }
  private settle(p: Person, i: number) {
    this.leaping.set(p.id, 1);
    this.seats.add(p.group);
    const [x, y, z, a] = SEATS[i];
    p.group.position.set(x, y - 0.38, z);
    p.group.rotation.set(0, a, 0);
    p.group.scale.setScalar(0.82);
  }
  private stand(p: Person, c: Crew, look: V3) {
    up.set(...c.up);
    here.set(look[0] - c.at[0], look[1] - c.at[1], look[2] - c.at[2]);
    here.addScaledVector(up, -here.dot(up)).normalize();
    if (here.lengthSq() < 0.5) here.set(1, 0, 0);
    side.crossVectors(here, up).normalize();
    basis.makeBasis(side, up, here.clone().negate());
    p.group.quaternion.setFromRotationMatrix(basis);
    p.group.position.set(...c.at);
    p.group.scale.setScalar(1.12);
  }
}
const seat = new THREE.Vector3();
const from = new THREE.Vector3();
const here = new THREE.Vector3();
const up = new THREE.Vector3();
const side = new THREE.Vector3();
const basis = new THREE.Matrix4();

// --- The digger -----------------------------------------------------------------

export class DiggerView {
  readonly group = new THREE.Group();
  private readonly bones = new Map<
    string,
    { bone: THREE.Bone; rest: THREE.Quaternion; frame: THREE.Quaternion }
  >();
  private gait = 0;
  private lift = 0;
  private gape = 0;
  private slump = 0;
  constructor(root: THREE.Object3D) {
    this.group.add(root);
    this.group.updateWorldMatrix(true, true);
    root.traverse((o) => {
      const b = o as THREE.Bone;
      if ((o as THREE.SkinnedMesh).isSkinnedMesh) o.frustumCulled = false;
      if (b.isBone)
        this.bones.set(b.name, {
          bone: b,
          rest: b.quaternion.clone(),
          frame: b.getWorldQuaternion(new THREE.Quaternion()),
        });
    });
  }
  private set(name: string, x: number, y: number, z: number) {
    const b = this.bones.get(name);
    if (!b) return;
    e.set(x, y, z);
    q.setFromEuler(e);
    q2.copy(b.frame).invert().multiply(q).multiply(b.frame);
    b.bone.quaternion.copy(b.rest).multiply(q2);
  }
  update(d: Digger, t: number, dt: number) {
    this.group.position.set(...d.p);
    this.group.quaternion.set(...d.q);
    const speed = Math.hypot(...d.v);
    this.gait = d.step * 1.15;
    const ease = (a: number, b: number, k: number) => a + (b - a) * Math.min(1, dt * k);
    this.lift = ease(this.lift, d.mood === "winding" ? 1 : d.mood === "lunging" ? -0.6 : 0, 6);
    this.gape = ease(
      this.gape,
      d.mood === "winding" || d.mood === "lunging"
        ? 1
        : d.mood === "chewing"
          ? 0.5 + 0.5 * Math.sin(t * 13)
          : 0.08,
      9,
    );
    this.slump = ease(
      this.slump,
      d.mood === "stunned" || d.mood === "buried" || d.mood === "asleep" ? 1 : 0,
      3,
    );
    const s = Math.sin(this.gait);
    const w = Math.min(1, speed / 4);
    const breath = Math.sin(t * (this.slump > 0.5 ? 1.1 : 2.4)) * 0.03;
    const sniff = d.mood === "listening" ? 1 : 0;
    this.set("body", breath + this.lift * 0.26, s * 0.05 * w, s * 0.07 * w);
    this.set("rump", -this.lift * 0.3 - breath, -s * 0.12 * w, 0);
    this.set(
      "neck",
      -this.lift * 0.1 - this.slump * 0.2 + sniff * Math.sin(t * 2.1) * 0.14,
      s * 0.1 * w + sniff * Math.sin(t * 1.3) * 0.4,
      0,
    );
    this.set(
      "head",
      -this.slump * 0.25 + sniff * Math.sin(t * 7) * 0.05,
      sniff * Math.sin(t * 1.3 + 0.6) * 0.35,
      sniff * Math.sin(t * 2.6) * 0.12,
    );
    this.set("jaw", -this.gape * 0.75, 0, 0);
    for (const [k, sd] of [
      ["l", -1],
      ["r", 1],
    ] as const) {
      const a = this.gait + (k === "l" ? 0 : Math.PI);
      // A breast stroke: reach, spread, haul.
      const reach = Math.sin(a) * w;
      const out = Math.cos(a) * w;
      this.set(
        `arm_${k}`,
        reach * 0.35 + this.lift * 0.9,
        -sd * (reach * 0.55 + this.lift * 0.3),
        sd * (0.12 - out * 0.35 - this.lift * 0.35 + this.slump * 0.1),
      );
      this.set(`spade_${k}`, reach * 0.25 - this.lift * 0.5, -sd * reach * 0.35, sd * out * 0.25);
      this.set(`leg_${k}`, -reach * 0.6, 0, sd * -out * 0.15);
    }
  }
}

// --- Worms ------------------------------------------------------------------------

/** One straight worm, bent along its body in the shader. */
export class WormView {
  private readonly meshes: { mesh: THREE.Mesh; spine: { value: THREE.Vector3[] } }[] = [];
  readonly group = new THREE.Group();
  private readonly shiver = { value: 0 };
  constructor(node: THREE.Object3D) {
    for (const p of bakedParts(node)) {
      const spine = { value: Array.from({ length: WORM.links }, () => new THREE.Vector3()) };
      const m = (p.material as THREE.MeshStandardMaterial).clone();
      const old = (p.material as THREE.MeshStandardMaterial).onBeforeCompile;
      const isGlow = m.emissiveIntensity > 0 && !m.map;
      m.customProgramCacheKey = () => `burrow-worm-${isGlow}`;
      m.onBeforeCompile = (s, r) => {
        old?.call(m, s, r);
        s.uniforms.uSpine = spine;
        s.uniforms.uShiver = this.shiver;
        s.vertexShader = s.vertexShader
          .replace(
            "#include <common>",
            `#include <common>
uniform vec3 uSpine[${WORM.links}];
uniform float uShiver;
vec3 wormAt; vec3 wormX; vec3 wormY; vec3 wormZ;
void bendWorm(float back) {
  float k = clamp(back / ${WORM.gap.toFixed(3)}, 0.0, ${(WORM.links - 1.001).toFixed(3)});
  int i = int(k); float f = k - float(i);
  vec3 a = uSpine[max(i - 1, 0)]; vec3 b = uSpine[i]; vec3 c = uSpine[i + 1]; vec3 d = uSpine[min(i + 2, ${WORM.links - 1})];
  wormAt = 0.5 * ((2.0 * b) + (c - a) * f + (2.0 * a - 5.0 * b + 4.0 * c - d) * f * f + (3.0 * b - a - 3.0 * c + d) * f * f * f);
  wormZ = normalize(mix(c - a, d - b, f) + (c - b) * 0.6);
  vec3 u = normalize(b);
  wormX = normalize(cross(u, wormZ));
  wormY = cross(wormZ, wormX);
}`,
          )
          .replace(
            "#include <beginnormal_vertex>",
            `#include <beginnormal_vertex>
bendWorm(position.z);
objectNormal = normalize(wormX * normal.x + wormY * normal.y + wormZ * normal.z);`,
          )
          .replace(
            "#include <begin_vertex>",
            `float ripple = 1.0 + 0.055 * sin(position.z * 1.5 + uShiver * 7.0);
vec3 transformed = wormAt + (wormX * position.x + wormY * position.y) * ripple - wormZ * max(0.0, -position.z);`,
          );
      };
      const mesh = new THREE.Mesh(p.geometry, m);
      mesh.frustumCulled = false;
      this.meshes.push({ mesh, spine });
      this.group.add(mesh);
    }
  }
  update(body: V3[], t: number, cold: boolean) {
    if (!cold) this.shiver.value = t;
    for (const { spine, mesh } of this.meshes) {
      for (let i = 0; i < WORM.links; i++) spine.value[i].set(...body[i]);
      const m = mesh.material as THREE.MeshStandardMaterial;
      if (!m.map && m.emissiveIntensity > 0)
        m.emissiveIntensity = cold ? 0.25 : 2 + Math.sin(t * 2.2) * 0.7;
    }
  }
  dispose() {
    for (const { mesh } of this.meshes) {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    }
  }
}
export async function loadBeasts(assets: Assets) {
  const [digger, worm, sheet] = await Promise.all([
    assets.model("digger"),
    assets.model("worm"),
    assets.sheet("beasts"),
  ]);
  dress(digger.scene, sheet);
  dress(worm.scene, sheet);
  void glow;
  return {
    digger: () => new DiggerView(cloneSkinned(digger.scene)),
    worm: () => new WormView(worm.scene),
  };
}
