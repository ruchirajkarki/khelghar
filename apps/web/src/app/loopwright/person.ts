/**
 * One rider: a skinned body with moods. Poses are blended, then springs add the
 * lag of heads, arms and bodies being thrown about by the ride.
 */
import type { Want } from "@khelghar/loopwright";
import * as THREE from "three";
import type { ModelSet, Rider3D } from "./assets";
import { LAYER_TRAIN } from "./train";

export interface Feelings {
  /** Push along the seat's up and to its right, and along the way, in g. 1, 0, 0 is standing still. */
  up: number;
  side: number;
  ahead: number;
  speed: number;
  /** 0..1 */
  drop: number;
  over: boolean;
  calm: boolean;
}

type Pose = Partial<Record<Joint, [number, number, number]>>;
const JOINTS = [
  "hips",
  "chest",
  "neck",
  "head",
  "jaw",
  "brow",
  "mouth",
  "eyeR",
  "eyeL",
  "lidR",
  "lidL",
  "armR",
  "foreR",
  "handR",
  "armL",
  "foreL",
  "handL",
  "hat",
] as const;
type Joint = (typeof JOINTS)[number];

/** Both arms from one: the left mirrors the right. */
const arms = (
  a: [number, number, number],
  f: [number, number, number],
  h: [number, number, number] = [0, 0, 0],
): Pose => ({
  armR: a,
  foreR: f,
  handR: h,
  armL: [a[0], -a[1], -a[2]],
  foreL: [f[0], -f[1], -f[2]],
  handL: [h[0], -h[1], -h[2]],
});

const REST: Pose = {};
const HOLD: Pose = {
  ...arms([0.1, 0, -0.1], [0.12, 0.1, 0]),
  chest: [-0.03, 0, 0],
  head: [0.1, 0, 0],
};
const UP: Pose = {
  ...arms([2.5, 0, 0.35], [-0.5, 0, 0], [0.2, 0, 0]),
  chest: [0.08, 0, 0],
  head: [0.12, 0, 0],
};
const GRIP: Pose = {
  ...arms([-0.25, 0.25, -0.2], [0.7, 0.5, 0]),
  chest: [-0.14, 0, 0],
  neck: [-0.04, 0, 0],
  head: [0.16, 0, 0],
};
const BORED: Pose = {
  ...HOLD,
  armR: [0.75, 0.55, 0.1],
  foreR: [1.35, 0.7, 0],
  handR: [0.5, 0, 0],
  chest: [-0.2, 0.05, 0.1],
  head: [-0.05, 0.1, 0.22],
};
const LIMP: Pose = {
  ...arms([-0.35, 0, -0.35], [-0.5, 0, 0], [-0.7, 0, 0]),
  chest: [-0.35, 0, 0],
  neck: [-0.4, 0, 0],
  head: [-0.35, 0.1, 0.2],
};

const HATS: Record<string, string[]> = {
  nan: ["hat-nan", "face-nan"],
  kid: ["hat-kid"],
  teen: ["hat-teen"],
  clerk: ["hat-clerk"],
  singer: ["hat-singer", "face-singer"],
  sailor: ["hat-sailor"],
};
/** Headphones and tiaras stay put. */
const LOOSE = new Set(["nan", "clerk", "sailor"]);

const damp = (a: number, b: number, k: number, dt: number) => b + (a - b) * Math.exp(-k * dt);

export class Person {
  readonly root: THREE.Object3D;
  readonly bones = new Map<Joint, THREE.Bone>();
  readonly hat: THREE.Object3D;
  private material: THREE.MeshStandardMaterial;
  private rest = new Map<Joint, THREE.Vector3>();
  private weights = { up: 0, grip: 0, bored: 0, limp: 0, crave: 0 };
  private go = { up: 0, grip: 0, bored: 0, limp: 0, crave: 0 };
  private spring = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 };
  private t = Math.random() * 60;
  private blink = 2;
  private jaw = 0;
  private smile = 0;
  private brow = 0;
  private wide = 0;
  private look = { x: 0, y: 0, tx: 0, ty: 0, next: 0 };
  private propeller: THREE.Mesh | null = null;
  private mirrorMesh: THREE.SkinnedMesh;
  /** 0 miserable, 0.5 fine, 1 delighted. */
  joy = 0.4;
  /** What it is asking for, or nothing. */
  craving: Want | null = null;
  bored = 0;
  /** Seconds left of arms up and shouting. */
  cheer = 0;
  shock = 0;
  out = 0;
  hatOn = true;

  readonly pictures: THREE.Texture[];

  constructor(
    readonly id: string,
    r: Rider3D,
    common: ModelSet,
    skin: THREE.Material,
    shadow: boolean,
  ) {
    this.root = r.root;
    this.pictures = [r.colour, r.relief];
    const { mesh } = r;
    this.mirrorMesh = mesh;
    this.material = new THREE.MeshStandardMaterial({ map: r.colour, roughness: 1, metalness: 0 });
    const relief = { value: r.relief };
    this.material.onBeforeCompile = (s) => {
      s.uniforms.uRelief1 = relief;
      s.fragmentShader = s.fragmentShader
        .replace("#include <common>", "#include <common>\nuniform sampler2D uRelief1;")
        // The fourth channel of the picture is how rough it is.
        .replace(
          "#include <map_fragment>",
          "vec4 skin = texture2D(map, vMapUv); diffuseColor.rgb *= skin.rgb;",
        )
        .replace(
          "#include <roughnessmap_fragment>",
          "float roughnessFactor = clamp(skin.a, 0.06, 1.0);",
        )
        .replace(
          "#include <normal_fragment_maps>",
          `vec4 rel = texture2D(uRelief1, vMapUv);
           vec2 bump = vec2(rel.g, rel.a) * 2.0 - 1.0;
           vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition);
           vec2 s0 = dFdx(vMapUv), s1 = dFdy(vMapUv);
           vec3 c1 = cross(q1, normal), c0 = cross(normal, q0);
           vec3 tg = c1 * s0.x + c0 * s1.x, bt = c1 * s0.y + c0 * s1.y;
           float dt = max(dot(tg, tg), dot(bt, bt));
           float sc = dt == 0.0 ? 0.0 : inversesqrt(dt);
           normal = normalize(tg * (bump.x * sc) + bt * (bump.y * sc) + normal);`,
        );
    };
    mesh.material = this.material;
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.5, -0.1), 1.3);
    mesh.castShadow = shadow;
    mesh.receiveShadow = false;
    mesh.layers.enable(LAYER_TRAIN);
    this.root.traverse((o) => {
      if ((o as THREE.Bone).isBone) {
        this.bones.set(o.name as Joint, o as THREE.Bone);
        this.rest.set(o.name as Joint, o.position.clone());
      }
    });
    this.hat = new THREE.Group();
    for (const n of HATS[id] ?? []) {
      const g = common.get(n);
      if (!g) continue;
      const o = new THREE.Mesh(g, skin);
      o.layers.enable(LAYER_TRAIN);
      o.castShadow = shadow;
      (n.startsWith("face") ? this.bones.get("hat") : this.hat)?.add(o);
    }
    if (id === "kid") {
      this.propeller = new THREE.Mesh(common.get("propeller"), skin);
      this.propeller.position.y = 0.148;
      this.propeller.layers.enable(LAYER_TRAIN);
      this.hat.add(this.propeller);
    }
    this.bones.get("hat")?.add(this.hat);
    // Children are a size smaller.
    const k = id === "kid" ? 0.8 : id === "teen" ? 0.96 : 1;
    this.root.scale.setScalar(k);
    this.root.position.y = id === "kid" ? 0.04 : 0;
  }

  reset() {
    this.cheer = this.shock = this.out = this.bored = 0;
    this.craving = null;
    this.putHatOn();
  }

  putHatOn() {
    this.hatOn = true;
    this.hat.visible = true;
  }

  /** The wind takes the hat, if it can. */
  loseHat(): boolean {
    if (!this.hatOn || !LOOSE.has(this.id)) return false;
    this.hatOn = false;
    this.hat.visible = false;
    return true;
  }

  update(f: Feelings, dt: number) {
    this.t += dt;
    const { t, go, weights: w } = this;
    this.cheer = Math.max(0, this.cheer - dt);
    this.shock = Math.max(0, this.shock - dt);
    this.out = Math.max(0, this.out - dt);
    const happy = this.joy;
    const brave = 0.35 + happy * 0.75;
    const thrill = Math.min(
      1,
      f.drop * 1.2 + (f.up < 0.35 ? 0.7 : 0) + (f.over ? 0.8 : 0) + this.cheer * 0.8,
    );
    go.limp = this.out > 0 ? 1 : 0;
    go.up = go.limp ? 0 : Math.min(1, Math.max(this.cheer > 0 ? 1 : 0, thrill * brave - 0.15));
    go.grip = go.limp
      ? 0
      : Math.min(
          1,
          Math.max(
            0,
            Math.abs(f.side) * 0.35 +
              Math.max(0, f.up - 2.6) * 0.3 +
              this.shock +
              thrill * (1 - brave),
          ) *
            (1 - go.up),
        );
    go.bored = this.bored * (1 - go.up) * (1 - go.grip) * (1 - go.limp);
    go.crave = this.craving && !go.limp ? (1 - go.up) * (1 - go.grip * 0.7) : 0;
    for (const k of Object.keys(w) as (keyof typeof w)[])
      w[k] = damp(w[k], go[k], k === "up" ? 7 : 5, dt);

    // Bodies lag behind the seat they are strapped to.
    const s = this.spring;
    const soft = f.calm ? 0.5 : 1;
    const push = (x: "x" | "y" | "z", v: "vx" | "vy" | "vz", want: number) => {
      s[v] += ((want - s[x]) * 90 - s[v] * 9) * dt;
      s[x] += s[v] * dt;
    };
    push("x", "vx", Math.max(-0.35, Math.min(0.35, -f.side * 0.13)) * soft);
    push("y", "vy", Math.max(-0.4, Math.min(0.25, (1 - f.up) * 0.1)) * soft);
    push("z", "vz", Math.max(-0.3, Math.min(0.3, f.ahead * 0.16)) * soft);

    const sway = Math.sin(t * 1.3) * 0.02;
    const shake = f.speed * 0.0006;
    const set = (j: Joint, x: number, y: number, z: number) => {
      this.bones.get(j)?.rotation.set(x, y, z);
    };
    const mix = (j: Joint, i: number) => {
      const g = (p: Pose) => p[j]?.[i] ?? 0;
      const base = 1 - Math.min(1, w.up + w.grip + w.bored + w.limp);
      return (
        g(HOLD) * base +
        g(UP) * w.up +
        g(GRIP) * w.grip +
        g(BORED) * w.bored +
        g(LIMP) * w.limp +
        g(REST)
      );
    };
    const beat = Math.sin(t * 9) * w.up * (this.cheer > 0 ? 1 : 0.35);
    set("hips", s.z * 0.3, 0, s.x * 0.35);
    set(
      "chest",
      mix("chest", 0) + s.z + s.y * 0.2 + Math.sin(t * 1.7) * 0.015,
      mix("chest", 1),
      mix("chest", 2) + s.x,
    );
    set("neck", mix("neck", 0) + s.z * 0.6 + s.y * 0.25, 0, s.x * 0.8);
    // Heads stay level a little and look about.
    const L = this.look;
    L.next -= dt;
    if (L.next < 0) {
      L.next = 0.8 + Math.random() * 2.6;
      L.tx = (Math.random() - 0.5) * 0.7;
      L.ty = (Math.random() - 0.5) * 0.25;
    }
    L.x = damp(L.x, w.up + w.grip > 0.5 ? 0 : L.tx, 5, dt);
    L.y = damp(L.y, w.up + w.grip > 0.5 ? 0 : L.ty, 5, dt);
    set(
      "head",
      mix("head", 0) + s.y * 0.35 + s.z * 0.5 + L.y * 0.4 + Math.sin(t * 31) * shake,
      mix("head", 1) + L.x * 0.6,
      mix("head", 2) + s.x * 0.9 + sway,
    );
    for (const [side, k] of [
      ["R", 1],
      ["L", -1],
    ] as const) {
      const q = side === "R" ? 0 : 1.7;
      const flail = w.up * 0.16;
      set(
        `arm${side}`,
        mix(`arm${side}`, 0) + beat * 0.2 + Math.sin(t * 7 + q) * flail - s.y * 0.8 * w.up,
        mix(`arm${side}`, 1),
        mix(`arm${side}`, 2) + Math.cos(t * 6 + q) * flail * k + s.x * w.up,
      );
      set(
        `fore${side}`,
        mix(`fore${side}`, 0) + Math.sin(t * 8.3 + q) * flail * 1.4 - s.y * w.up,
        mix(`fore${side}`, 1),
        mix(`fore${side}`, 2),
      );
      set(`hand${side}`, mix(`hand${side}`, 0) + Math.sin(t * 11 + q) * flail * 1.6, 0, 0);
    }
    if (w.crave > 0.02 && this.craving) this.ask(this.craving, w.crave, t);

    // Faces.
    const shout = go.limp
      ? 0.1
      : Math.max(
          this.cheer > 0 ? 0.75 + 0.25 * Math.sin(t * 13) : 0,
          go.up * 0.8,
          this.shock * 0.7,
        );
    const yawn = w.bored > 0.5 && t % 7 < 1.6 ? Math.sin(((t % 7) / 1.6) * Math.PI) : 0;
    this.jaw = damp(this.jaw, Math.max(shout, yawn * 0.95), 14, dt);
    this.smile = damp(
      this.smile,
      go.limp ? 0 : go.grip > 0.5 ? -0.5 : (happy - 0.38) * 2 - w.bored,
      5,
      dt,
    );
    this.brow = damp(
      this.brow,
      Math.max(shout, yawn) * 0.8 +
        this.shock -
        w.bored * 0.5 +
        (happy - 0.5) * 0.4 -
        go.grip * 0.3,
      9,
      dt,
    );
    this.wide = damp(
      this.wide,
      go.limp ? -1 : go.grip > 0.6 && this.shock <= 0 ? -0.7 : shout * 0.8 - w.bored * 0.45 - yawn,
      10,
      dt,
    );
    set("jaw", -this.jaw * 0.5, 0, 0);
    this.shift("mouth", 0, this.smile * 0.0065, Math.abs(this.smile) * 0.002);
    this.shift("brow", 0, this.brow * 0.0062, 0);
    this.blink -= dt;
    if (this.blink < -0.13) this.blink = 1.5 + Math.random() * 4;
    const shut = this.blink < 0 ? 1 : 0;
    // A lid at rest covers the top of the eye; closed it comes right down.
    const lid = shut
      ? -1.05
      : Math.max(-1.15, Math.min(0.32, this.wide > 0 ? this.wide * 0.32 : this.wide * 1.05));
    for (const j of ["lidR", "lidL"] as const) set(j, lid, 0, 0);
    for (const j of ["eyeR", "eyeL"] as const) set(j, L.y * 0.8 + 0.08, L.x * 0.7, 0);
    if (this.propeller) this.propeller.rotation.y -= dt * (1 + f.speed * 1.4);
    this.bones
      .get("hat")
      ?.rotation.set(
        s.z * 0.5 - Math.max(0, f.speed - 14) * 0.004 * (1 + Math.sin(t * 23) * 0.4),
        0,
        s.x * 0.4,
      );
  }

  /** Asking with the hands: each want has its own gesture. */
  private ask(want: Want, k: number, t: number) {
    const arm = this.bones.get("armR");
    const fore = this.bones.get("foreR");
    const hand = this.bones.get("handR");
    const head = this.bones.get("head");
    if (!arm || !fore || !hand || !head) return;
    const a = t * 5;
    const to = (x: number, y: number, z: number, fx: number, fy: number, fz: number, hx = 0) => {
      arm.rotation.x += (x - arm.rotation.x) * k;
      arm.rotation.y += (y - arm.rotation.y) * k;
      arm.rotation.z += (z - arm.rotation.z) * k;
      fore.rotation.x += (fx - fore.rotation.x) * k;
      fore.rotation.y += (fy - fore.rotation.y) * k;
      fore.rotation.z += (fz - fore.rotation.z) * k;
      hand.rotation.x += (hx - hand.rotation.x) * k;
    };
    switch (want) {
      case "over": // a big circle in the air
        to(
          1.7 + Math.sin(a) * 0.35,
          Math.cos(a) * 0.4,
          0.15,
          0.4 + Math.sin(a) * 0.4,
          0,
          Math.cos(a) * 0.4,
        );
        break;
      case "air": // a hand hopping over hills
        to(
          1.35 + Math.abs(Math.sin(a * 0.8)) * 0.55,
          0,
          0.1,
          0.1,
          0,
          0,
          -0.6 + Math.cos(a * 0.8) * 0.5,
        );
        break;
      case "close": // a flat hand skimming past an ear
        to(1.9, 0.5 + Math.sin(a * 1.4) * 0.35, 0.2, 1.1 + Math.sin(a * 1.4) * 0.5, 0, 0);
        break;
      case "fast": // a fist driven forward
        to(
          1.3 + Math.max(0, Math.sin(a * 1.7)) * 0.35,
          0,
          0.05,
          0.9 - Math.max(0, Math.sin(a * 1.7)) * 0.9,
          0,
          0,
          -0.8,
        );
        break;
      case "drop": // from high up, straight down
        to(2.3 - ((t * 1.1) % 1) * 1.9, 0, 0.1, 0.05, 0, 0, -0.5);
        break;
      case "low": // a palm patting just above the floor
        to(0.35 + Math.sin(a * 0.9) * 0.1, 0, 0.65, -0.55, 0, 0, 0.35 + Math.sin(a * 1.8) * 0.25);
        break;
    }
    head.rotation.y += Math.sin(t * 2.2) * 0.12 * k;
  }

  private shift(j: Joint, x: number, y: number, z: number) {
    const r = this.rest.get(j);
    if (r) this.bones.get(j)?.position.set(r.x + x, r.y + y, r.z + z);
  }

  setShadow(on: boolean) {
    this.mirrorMesh.castShadow = on;
  }

  dispose() {
    this.material.dispose();
    this.root.removeFromParent();
  }
}
