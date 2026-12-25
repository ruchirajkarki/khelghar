/** Everyone else, brought to life: people walk, nod and point torches; penguins waddle. */
import type { Crab, Gull, Penguin, Person, SeaLion, WhaleShark } from "@khelghar/slipaway";
import * as THREE from "three";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";

/** A skinned model with its bones by name. */
export class Puppet {
  readonly group = new THREE.Group();
  private bones = new Map<string, THREE.Bone>();
  private meshes: THREE.Mesh[] = [];
  readonly own: { uLit: { value: number } };

  constructor(scene: THREE.Object3D, material: THREE.Material) {
    const body = cloneSkinned(scene);
    body.traverse((o) => {
      const b = o as THREE.Bone;
      if (b.isBone) {
        b.rotation.order = "ZYX";
        b.userData.rest = b.position.clone();
        this.bones.set(b.name.replace(/[^a-z0-9]/gi, ""), b);
      }
      const m = o as THREE.SkinnedMesh;
      if (m.isMesh) {
        m.material = material;
        m.castShadow = true;
        m.receiveShadow = true;
        m.frustumCulled = false;
        this.meshes.push(m);
      }
    });
    this.group.add(body);
    this.own = material.userData.own as { uLit: { value: number } };
  }

  /** Only those near her throw a shadow. */
  shadow(on: boolean) {
    for (const m of this.meshes) m.castShadow = on;
  }

  bone(name: string): THREE.Bone {
    const b = this.bones.get(name);
    if (!b) throw new Error(`No bone called ${name}`);
    return b;
  }

  turn(name: string, x: number, y: number, z: number) {
    this.bone(name).rotation.set(x, y, z);
  }

  /** Move a bone from where it rests. */
  shift(name: string, x: number, y: number, z: number) {
    const b = this.bone(name);
    b.position.copy(b.userData.rest as THREE.Vector3);
    b.position.x += x;
    b.position.y += y;
    b.position.z += z;
  }
}

/** The models look along +x; the rules' yaw 0 looks along -z. */
const heading = (yaw: number) => yaw + Math.PI / 2;
const ease = (a: number, b: number, k: number) => a + (b - a) * Math.min(1, k);

export class Folk {
  readonly puppet: Puppet;
  private stride = 0;
  private go = 0;
  private lean = 0;
  private sit = 0;
  private t = Math.random() * 9;
  readonly hand = new THREE.Vector3();
  private look = 0;
  private nod = 0;
  private catch = 0;

  constructor(
    scene: THREE.Object3D,
    material: THREE.Material,
    readonly kind: "guard" | "cleaner",
  ) {
    this.puppet = new Puppet(scene, material);
  }

  update(p: Person, dt: number, carrying: boolean) {
    const q = this.puppet;
    this.t += dt;
    this.go = ease(this.go, Math.min(1, p.speed / 1.1), dt * 6);
    this.stride += dt * p.speed * (p.mood === "chase" ? 3.5 : 4.4);
    const asleep = p.mood === "asleep";
    this.sit = ease(this.sit, asleep ? 1 : 0, dt * 2.5);
    this.lean = ease(
      this.lean,
      p.mood === "chase" ? 0.24 : p.mood === "search" ? 0.12 : 0.02,
      dt * 4,
    );
    this.look = ease(this.look, p.sway, dt * 8);
    this.nod = ease(this.nod, p.dip, dt * 8);
    this.catch = ease(this.catch, carrying ? 1 : 0, dt * 7);
    const s = Math.sin(this.stride);
    const c = Math.cos(this.stride);
    const g = this.go;
    const breath = Math.sin(this.t * 1.5);
    q.group.position.set(p.pos.x, p.pos.y - 0.46 * this.sit + Math.abs(c) * 0.025 * g, p.pos.z);
    q.group.rotation.y = heading(p.yaw);
    const sit = this.sit;
    q.turn("hips", 0.03 * s * g, 0.08 * s * g, 0);
    q.turn("spine", 0, -0.06 * s * g, -this.lean * 0.6 + sit * 0.14);
    q.turn(
      "chest",
      0,
      -0.08 * s * g + this.look * 0.25 * (1 - sit),
      -this.lean * 0.4 + 0.012 * breath - sit * 0.1,
    );
    q.turn("neck", 0, this.look * 0.3 * (1 - sit), -0.05 + sit * -0.35);
    q.turn(
      "head",
      sit * 0.22 + sit * 0.04 * breath,
      this.look * 0.4 * (1 - sit),
      -0.1 + this.lean * 0.7 - this.nod * 0.35 * (1 - sit) - sit * (0.42 + 0.06 * breath),
    );
    q.turn(
      "jaw",
      0,
      0,
      asleep ? -0.16 - 0.1 * Math.max(0, breath) : p.mood === "chase" ? -0.14 : 0,
    );
    for (const [tag, m] of [
      ["r", 1],
      ["l", -1],
    ] as const) {
      const w = m * s;
      const bend = Math.max(0, -Math.cos(this.stride + (m > 0 ? 0 : Math.PI)));
      q.turn(`thigh${tag}`, sit * m * 0.12, 0, 0.5 * w * g * (1 - sit) + sit * 1.5);
      q.turn(`shin${tag}`, 0, 0, -(0.1 + 0.85 * bend) * g * (1 - sit) - sit * 1.45);
      q.turn(`foot${tag}`, 0, 0, (0.2 * w + 0.15 * bend) * g * (1 - sit));
      // Arms hang by the sides, then do their own jobs.
      const torch = this.kind === "guard" && m > 0;
      const mop = this.kind === "cleaner";
      let swing = -0.42 * w * g;
      let fore = 0.22 + 0.2 * g;
      let out = 0.46;
      if (torch) {
        swing = ease(swing, 0.35 - this.nod * 0.25, 1);
        fore = 1.15 - this.nod * 0.3;
        out = 0.42;
      }
      if (mop) {
        const push = Math.sin(this.t * 2.1) * (1 - g) * (p.mood === "walk" ? 1 : 0.1);
        swing = 0.75 + 0.18 * push + (m > 0 ? 0.12 : -0.12);
        fore = 0.95 - 0.2 * push + (m > 0 ? 0.25 : -0.1);
        out = 0.66;
      }
      swing = ease(swing, 1.15, this.catch);
      fore = ease(fore, 0.75, this.catch);
      swing = ease(swing, 0.5, sit);
      fore = ease(fore, 1.45, sit);
      q.turn(`arm${tag}`, m * out, 0, swing);
      q.turn(`fore${tag}`, m * (0.25 + 0.6 * sit), m * (mop ? 0.35 : 0.1 + 0.7 * sit), fore);
      q.turn(`hand${tag}`, 0, 0, 0.15);
      q.turn(`fingers${tag}`, 0, 0, torch || mop ? 0.9 : 0.35);
      q.turn(`toe${tag}`, 0, 0, 0);
    }
    q.group.updateMatrixWorld(true);
    this.hand.setFromMatrixPosition(q.bone("handr").matrixWorld);
  }
}

export class PenguinBody {
  readonly puppet: Puppet;
  private step = Math.random() * 6;
  private flap = 0;
  private t = Math.random() * 9;
  constructor(scene: THREE.Object3D, material: THREE.Material, scale: number) {
    this.puppet = new Puppet(scene, material);
    this.puppet.group.scale.setScalar(scale);
  }

  update(p: Penguin, dt: number, watching: number) {
    const q = this.puppet;
    this.t += dt;
    this.step += dt * p.speed * 15;
    const g = Math.min(1, p.speed / 0.6);
    const s = Math.sin(this.step);
    this.flap = ease(this.flap, p.honk > 0 ? 1 : p.speed > 1 ? 0.7 : 0.06, dt * 7);
    const eat = p.eating > 3.8 ? 1 : 0;
    q.group.position.set(p.pos.x, p.pos.y + Math.abs(s) * 0.012 * g, p.pos.z);
    q.group.rotation.set(s * 0.17 * g, heading(p.yaw), 0, "YXZ");
    q.turn("body", 0, 0, 0);
    q.turn("chest", 0, s * 0.1 * g, eat * -0.5);
    q.turn("neck", 0, 0, 0.05 * Math.sin(this.t * 1.1) + p.honk * 0.35 - eat * 0.5);
    q.turn(
      "head",
      Math.sin(this.t * 0.7 + p.phase) * 0.12 + watching * 0.32 * Math.sin(this.t * 0.4),
      0.35 * Math.sin(this.t * 0.55 + p.phase) * (1 - watching),
      p.honk * 0.6 - eat * 0.3 - p.huff * 0.15,
    );
    q.turn(
      "jaw",
      0,
      0,
      p.honk > 0
        ? -0.5 - 0.2 * Math.sin(this.t * 40)
        : -0.02 - eat * 0.3 * Math.abs(Math.sin(this.t * 9)),
    );
    const f = this.flap * (0.7 + 0.5 * Math.sin(this.t * (p.honk > 0 ? 26 : 9)));
    q.turn("wingr", -0.1 - f, 0, 0);
    q.turn("wingl", 0.1 + f, 0, 0);
    q.turn("footr", 0, 0, Math.max(0, s) * 0.5 * g);
    q.turn("footl", 0, 0, Math.max(0, -s) * 0.5 * g);
    q.turn("tail", 0, Math.sin(this.t * 5) * 0.2 * g, 0);
  }
}

export class CrabBody {
  readonly puppet: Puppet;
  private step = 0;
  private t = 0;
  private open = 0;
  constructor(scene: THREE.Object3D, material: THREE.Material) {
    this.puppet = new Puppet(scene, material);
    this.puppet.group.scale.setScalar(1.15);
  }
  update(c: Crab, dt: number, near: number) {
    const q = this.puppet;
    this.t += dt;
    this.step += dt * c.speed * 13;
    q.group.position.set(c.pos.x, c.pos.y + 0.015 * Math.sin(this.step * 2) + 0.01, c.pos.z);
    q.group.rotation.y = heading(c.yaw);
    const g = Math.min(1, c.speed / 0.6);
    this.open = ease(
      this.open,
      c.snap > 0.3 ? 0 : near * (c.friend ? 0.2 : 1),
      dt * (c.snap > 0 ? 30 : 6),
    );
    for (const [tag, m] of [
      ["r", 1],
      ["l", -1],
    ] as const) {
      for (let i = 0; i < 4; i++) {
        const w = this.step + i * 1.57 + (m > 0 ? 0 : Math.PI);
        q.turn(
          `leg${i}a${tag}`,
          m * Math.max(0, Math.sin(w)) * -0.28 * g,
          Math.cos(w) * 0.22 * g,
          0,
        );
        q.turn(`leg${i}b${tag}`, m * Math.max(0, Math.sin(w)) * 0.3 * g, 0, 0);
      }
      const up =
        near *
        (c.friend ? 0.25 + 0.25 * Math.sin(this.t * 6) : 0.55 + 0.1 * Math.sin(this.t * 5 + m));
      q.turn(`claw1${tag}`, m * up * -0.6, m * -0.25 * near, up * 0.5);
      q.turn(`claw2${tag}`, 0, m * (0.3 - (c.snap > 0 ? 0.7 : 0)) * near, 0);
      q.turn(`claw3${tag}`, 0, m * 0.1 * this.open, -0.45 * this.open);
      q.turn(`eye${tag}`, m * 0.1 * Math.sin(this.t * 1.7), 0, 0.12 * Math.sin(this.t * 2.3 + m));
    }
  }
}

export class SeaLionBody {
  readonly puppet: Puppet;
  private t = 0;
  private wet = 0;
  private clap = 0;
  constructor(scene: THREE.Object3D, material: THREE.Material) {
    this.puppet = new Puppet(scene, material);
  }
  update(s: SeaLion, dt: number) {
    const q = this.puppet;
    this.t += dt;
    const swim = s.mood === "dive" || s.mood === "climb" || s.mood === "heave";
    this.wet = ease(this.wet, swim ? 1 : 0, dt * 5);
    this.clap = ease(this.clap, s.mood === "beg" ? 1 : 0, dt * 5);
    const { t, wet, clap } = this;
    const doze = s.mood === "doze" ? 1 : 0;
    const eat = s.mood === "eat" ? 1 : 0;
    const g = q.group;
    g.position.set(s.pos.x, s.pos.y - 0.25 * wet, s.pos.z);
    g.rotation.set(0, heading(s.yaw), s.pitch, "YXZ");
    const beat = Math.sin(t * 4.5);
    const heave = s.mood === "heave" ? Math.sin(t * 7) : 0;
    q.turn("hips", 0, 0, -0.1 * wet + 0.05 * beat * wet);
    q.turn("belly", 0, 0.08 * beat * wet, 0.1 * wet - 0.12 * doze);
    q.turn("chest", 0, 0, -0.35 * wet - 0.45 * doze + 0.12 * clap + heave * 0.12);
    q.turn("neck", 0, 0.15 * Math.sin(t * 0.8) * (1 - wet), -0.5 * wet - 0.5 * doze + 0.1 * clap);
    q.turn("neck2", 0, 0, -0.25 * wet - 0.3 * doze + 0.12 * Math.sin(t * 2.2) * clap);
    q.turn("head", 0.2 * Math.sin(t * 1.4) * clap, 0, 0.85 * wet + 0.5 * doze + 0.35 * eat);
    q.turn(
      "jaw",
      0,
      0,
      -0.35 * clap * Math.max(0, Math.sin(t * 3.1)) -
        0.4 * eat * Math.abs(Math.sin(t * 8)) -
        0.1 * wet,
    );
    for (const [tag, m] of [
      ["r", 1],
      ["l", -1],
    ] as const) {
      const c = Math.max(0, Math.sin(t * 9)) * clap * (Math.sin(t * 0.9) > 0 ? 1 : 0);
      q.turn(`arm${tag}`, m * (0.4 * beat * wet - 0.75 * c), m * -0.5 * wet, 0);
      q.turn(`hand${tag}`, m * (0.35 * Math.sin(t * 4.5 - 0.9) * wet), 0, 0);
      q.turn(`foot${tag}`, m * 0.25 * Math.sin(t * 4.5 - 1.6) * wet, 0, 0.3 * wet);
    }
    q.turn("tail", 0, 0.2 * Math.sin(t * 4.5 - 1.2) * wet, 0.1 * wet);
  }
}

export class SharkBody {
  readonly puppet: Puppet;
  private t = 0;
  constructor(scene: THREE.Object3D, material: THREE.Material) {
    this.puppet = new Puppet(scene, material);
  }
  update(s: WhaleShark, dt: number) {
    const q = this.puppet;
    this.t += dt * (s.leaving > 0 && s.leaving < 17 ? 1.7 : 1);
    const { t } = this;
    q.group.position.set(s.pos.x, s.pos.y, s.pos.z);
    q.group.rotation.set(-s.bank * 0.35, heading(s.yaw), 0, "YXZ");
    const w = (k: number) => Math.sin(t * 1.35 - k);
    q.turn("head", 0, 0.05 * w(-0.6), 0);
    q.turn("jaw", 0, 0, -0.12 - 0.08 * Math.sin(t * 0.4));
    q.turn("tail1", 0, 0.12 * w(0.5) - s.bank * 0.15, 0);
    q.turn("tail2", 0, 0.2 * w(1.1), 0);
    q.turn("tail3", 0, 0.3 * w(1.8), 0);
    for (const [tag, m] of [
      ["r", 1],
      ["l", -1],
    ] as const) {
      q.turn(`fin${tag}`, m * (0.12 + 0.06 * Math.sin(t * 0.7)), 0, 0);
      q.turn(`fin2${tag}`, m * 0.08 * Math.sin(t * 0.7 - 0.6), 0, 0);
    }
  }
}

export class GullBody {
  readonly puppet: Puppet;
  private t = Math.random() * 9;
  private up = 0;
  constructor(scene: THREE.Object3D, material: THREE.Material) {
    this.puppet = new Puppet(scene, material);
  }
  update(g: Gull, dt: number) {
    const q = this.puppet;
    this.t += dt;
    this.up = ease(this.up, g.awake > 0 ? 1 : 0, dt * 6);
    const { t, up } = this;
    const flap = Math.sin(t * 13) * up;
    // Woken, it flaps up, complains, and settles again.
    const lift = up * Math.min(1, Math.max(0, g.awake - 1)) * (0.9 + 0.2 * Math.sin(t * 2));
    q.group.position.set(
      g.pos.x + Math.sin(t * 1.1) * 0.6 * lift,
      g.pos.y + lift * 0.9,
      g.pos.z + Math.cos(t * 1.1) * 0.6 * lift,
    );
    q.group.rotation.y = heading(g.yaw) + t * 1.1 * Math.min(1, lift);
    for (const [tag, m] of [
      ["r", 1],
      ["l", -1],
    ] as const) {
      q.turn(`wing${tag}`, m * (-0.65 * flap + 0.25 * (1 - up)), m * (-1.25 * (1 - up)), 0);
      q.turn(`wing2${tag}`, m * -0.4 * Math.sin(t * 13 - 0.8) * up, m * (-0.35 * (1 - up)), 0);
      q.turn(`leg${tag}`, 0, 0, -1.2 * Math.min(1, lift));
    }
    q.turn("neck", 0, (1 - up) * 1.1, (1 - up) * -0.7);
    q.turn("head", 0, (1 - up) * 1.4, up * 0.3 * Math.abs(Math.sin(t * 9)));
  }
}
