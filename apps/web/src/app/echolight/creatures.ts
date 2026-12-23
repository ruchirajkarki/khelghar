/** Everything alive in the cave: posed from the rules' state, one instanced mesh per body part. */
import { type Cave, clearance, type Game, type Hunter, normalAt } from "@khelghar/echolight";
import * as THREE from "three";
import { rockDepth } from "./cave-mesh";
import { creatureMaterial, type Echoes } from "./echo-shader";
import type { Models } from "./models";

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const X = V(1, 0, 0);
const damp = (from: number, to: number, rate: number, dt: number) =>
  from + (to - from) * (1 - Math.exp(-rate * dt));
const ease = (t: number) => {
  const k = Math.min(1, Math.max(0, t));
  return k * k * (3 - 2 * k);
};

/** Many copies of one part. */
class Part {
  readonly mesh: THREE.InstancedMesh;
  constructor(geometry: THREE.BufferGeometry, material: THREE.Material, max: number) {
    this.mesh = new THREE.InstancedMesh(geometry, material, max);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
  }
  put(m: THREE.Matrix4) {
    if (this.mesh.count < this.mesh.instanceMatrix.count)
      this.mesh.setMatrixAt(this.mesh.count++, m);
  }
  done() {
    this.mesh.visible = this.mesh.count > 0;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/** Looking along `dir`, with its back towards `up`. */
function facing(
  at: THREE.Vector3,
  dir: THREE.Vector3,
  up: THREE.Vector3,
  size: THREE.Vector3 | number = 1,
) {
  const x = dir.clone().normalize();
  const z = x.clone().cross(up);
  if (z.lengthSq() < 1e-6) z.set(0, 0, 1);
  z.normalize();
  const y = z.clone().cross(x);
  const m = new THREE.Matrix4().makeBasis(x, y, z).setPosition(at);
  return m.scale(typeof size === "number" ? V(size, size, size) : size);
}

interface Leg {
  foot: THREE.Vector3;
  from: THREE.Vector3;
  to: THREE.Vector3;
  t: number;
}

interface Motion {
  at: THREE.Vector3;
  dir: THREE.Vector3;
  up: THREE.Vector3;
  gape: number;
  legs: Leg[];
  trail: THREE.Vector3[];
}

interface Flier {
  yaw: number;
  pitch: number;
  bank: number;
  flap: number;
}
const newFlier = (): Flier => ({ yaw: 0, pitch: 0, bank: 0, flap: Math.random() * 6 });

export class Creatures {
  readonly group = new THREE.Group();
  private parts: Record<string, Part> = {};
  private materials: THREE.ShaderMaterial[] = [];
  private motions: Motion[] = [];
  private me = newFlier();
  private fliers: Flier[] = [];
  private flock: { flier: Flier; at: THREE.Vector3; seed: number }[] = [];

  constructor(
    models: Models,
    echoes: Echoes,
    private calm: boolean,
  ) {
    const material = (look: Parameters<typeof creatureMaterial>[1]) => {
      const m = creatureMaterial(echoes, look);
      this.materials.push(m);
      return m;
    };
    const you = material({ skin: "#655a50", rim: "#ffeccf", self: 1.5, keep: 0.4 });
    const pup = material({ skin: "#94806f", rim: "#ffd2b4", self: 0.3, keep: 0.8 });
    const sleeper = material({ skin: "#94654c", keep: 1.8 });
    const moth = material({ skin: "#e8cf8c", keep: 2 });
    const beast = material({ skin: "#c9b7a6", keep: 0.42, felt: 1.5 });
    const gum = material({ skin: "#a4503c", keep: 0.42, felt: 1.5 });
    const rock = material({ skin: "#8d8171", keep: 1 });
    const add = (key: string, model: string, m: THREE.Material, max: number) => {
      const p = new Part(models(model), m, max);
      this.parts[key] = p;
      this.group.add(p.mesh);
    };
    for (const [who, m, max] of [
      ["you", you, 1],
      ["pup", pup, 40],
    ] as const) {
      add(`${who}Body`, "bat_body", m, max);
      for (const s of ["l", "r"]) {
        add(`${who}Wing${s}`, `wing_${s}`, m, max);
        add(`${who}Hand${s}`, `hand_${s}`, m, max);
      }
    }
    add("asleep", "pup", sleeper, 6);
    add("mothBody", "moth_body", moth, 8);
    add("mothl", "moth_l", moth, 8);
    add("mothr", "moth_r", moth, 8);
    add("collar", "snag_collar", beast, 4);
    add("upper", "snag_upper", gum, 4);
    add("lower", "snag_lower", gum, 4);
    add("joint", "joint", beast, 110);
    add("stalker", "stalker_body", beast, 4);
    add("thigh", "thigh", beast, 32);
    add("shin", "shin", beast, 32);
    add("eel", "eel_head", beast, 3);
    add("jaw", "eel_jaw", gum, 3);
    add("fin", "fin", beast, 30);
    add("stone", "stone", rock, 6);
    add("drop", "stone", moth, 6);
  }

  reset(game: Game) {
    this.fliers = game.pups.map(newFlier);
    this.flock = [];
    this.motions = game.hunters.map((h) => this.begin(game.cave, h));
  }

  private begin(cave: Cave, h: Hunter): Motion {
    const at = V(h.x, h.y, h.kind === "eel" ? 0 : -0.5);
    const m: Motion = {
      at,
      dir: V(h.dir.x, h.dir.y, 0),
      up: V(0, 1, 0.4),
      gape: 0,
      legs: [],
      trail: Array.from({ length: 70 }, (_, i) => V(at.x - i * 0.08, at.y, 0)),
    };
    if (h.kind === "stalker") {
      for (let i = 0; i < 8; i++) {
        const foot = this.foothold(cave, m, i);
        m.legs.push({ foot, from: foot.clone(), to: foot.clone(), t: 1 });
      }
    }
    return m;
  }

  /** Where a leg would like to stand: on whatever rock is around it. */
  private foothold(cave: Cave, m: Motion, i: number): THREE.Vector3 {
    const side = i % 2 ? 1 : -1;
    const row = (i >> 1) - 1.5;
    const across = m.up.clone().cross(m.dir).normalize();
    const out = m.dir.clone().multiplyScalar(-row * 1.15 + 0.35 * Math.sin(i * 2.9));
    out.addScaledVector(across, side * (2.35 - Math.abs(row) * 0.35 + 0.3 * Math.sin(i * 4.7)));
    let x = m.at.x + out.x;
    let y = m.at.y + out.y;
    for (let k = 0; k < 4; k++) {
      const s = clearance(cave, x, y);
      if (s > -0.1) break;
      const n = normalAt(cave, x, y);
      x -= n.x * (s + 0.05);
      y -= n.y * (s + 0.05);
    }
    // Half its feet reach for the walls, the rest for the rock behind.
    const z = Math.max(m.at.z - 1.9, Math.min(m.at.z + 1.1, rockDepth(cave, x, y)));
    return V(x, y, z + out.z * 0.3);
  }

  private bat(who: "you" | "pup", at: THREE.Vector3, size: number, f: Flier, spread = 1) {
    const root = new THREE.Matrix4()
      .makeTranslation(at)
      // Tip its back towards us, so the wings show.
      .multiply(new THREE.Matrix4().makeRotationX(0.88))
      .multiply(new THREE.Matrix4().makeRotationY(f.yaw))
      .multiply(new THREE.Matrix4().makeRotationZ(f.pitch))
      .multiply(new THREE.Matrix4().makeRotationX(f.bank))
      .scale(V(size, size, size));
    this.parts[`${who}Body`].put(root);
    const up = (Math.sin(f.flap) * 0.75 + 0.12) * spread;
    const curl = (Math.sin(f.flap - 0.95) * 0.7 - 0.12) * spread;
    for (const [s, sign] of [
      ["l", -1],
      ["r", 1],
    ] as const) {
      const wing = root
        .clone()
        .multiply(new THREE.Matrix4().makeTranslation(0.06, 0.07, sign * 0.12))
        .multiply(new THREE.Matrix4().makeRotationX(-sign * up));
      this.parts[`${who}Wing${s}`].put(wing);
      const hand = wing
        .multiply(new THREE.Matrix4().makeTranslation(0.2, 0.05, sign * 0.62))
        .multiply(new THREE.Matrix4().makeRotationX(-sign * curl));
      this.parts[`${who}Hand${s}`].put(hand);
    }
  }

  private steer(f: Flier, vx: number, vy: number, facing: number, dt: number) {
    const speed = Math.hypot(vx, vy);
    f.yaw = damp(f.yaw, facing > 0 ? 0 : Math.PI, 9, dt);
    f.pitch = damp(f.pitch, Math.max(-0.9, Math.min(0.9, vy * 0.16)), 8, dt);
    f.flap += dt * (this.calm ? 8 : 11 + Math.max(0, vy) * 1.6 + (speed < 1 ? 5 : 0));
  }

  update(game: Game, dt: number) {
    for (const p of Object.values(this.parts)) p.mesh.count = 0;
    const { cave, bat, time } = game;
    if (game.status !== "caught") {
      this.steer(this.me, bat.vx, bat.vy, bat.facing, dt);
      const bob = this.calm ? 0 : Math.sin(this.me.flap) * -0.05;
      this.bat("you", V(bat.x, bat.y + bob, 0), 1.2, this.me);
    }
    game.pups.forEach((p, i) => {
      const f = this.fliers[i];
      if (p.state === "lost") {
        const sway = Math.sin(time * 1.4 + i * 2) * 0.09;
        const m = new THREE.Matrix4()
          .makeTranslation(p.x, p.y + 0.5, -0.2)
          .scale(V(1.25, 1.25, 1.25))
          .multiply(new THREE.Matrix4().makeRotationZ(sway))
          .multiply(new THREE.Matrix4().makeRotationY(-0.9 + sway * 3));
        this.parts.asleep.put(m);
        f.yaw = 0;
        return;
      }
      if (game.status === "caught") return;
      this.steer(f, bat.x - p.x, bat.y - p.y, bat.x - p.x > -0.05 ? 1 : -1, dt);
      this.bat("pup", V(p.x, p.y + Math.sin(time * 6 + i) * 0.08, -0.25), 0.62, f);
    });
    for (const f of this.flock) this.bat("pup", f.at, 0.62, f.flier);

    game.moths.forEach((m, i) => {
      if (m.eaten) return;
      const at = facing(
        V(m.x, m.y, -0.2),
        V(Math.cos(time * 1.3 + i), 0.3, Math.sin(time * 1.3 + i) * 0.7),
        V(0, 1, 0.7),
        1.05,
      );
      this.parts.mothBody.put(at);
      const beat = Math.sin(time * (this.calm ? 9 : 24) + i) * 0.9;
      for (const [k, sign] of [
        ["mothl", -1],
        ["mothr", 1],
      ] as const) {
        this.parts[k].put(at.clone().multiply(new THREE.Matrix4().makeRotationX(-sign * beat)));
      }
    });

    game.stones.forEach((s, i) => {
      if (s.y < cave.stones[i].floor - 1) return;
      const shake = s.state === "falling" ? Math.sin(time * 9) * 0.4 : 0;
      this.parts.stone.put(
        new THREE.Matrix4()
          .makeTranslation(s.x, s.y + 0.15, 0)
          .multiply(new THREE.Matrix4().makeRotationZ(shake + (s.state === "down" ? 1.3 : 0)))
          .scale(V(1.15, 1.15, 1.15)),
      );
    });
    cave.drips.forEach((d) => {
      // The drop you see lands when the rules say it does.
      const phase = (time - 1 - d.offset) % d.every;
      const left = phase < 0 ? -phase : d.every - phase;
      const fall = Math.sqrt((2 * Math.max(0, d.y - d.floor)) / 16);
      const y = left < fall ? d.floor + 8 * (fall ** 2 - (fall - left) ** 2) : d.y;
      const size = left < fall ? 0.13 : 0.13 * Math.max(0, 1 - left / d.every);
      this.parts.drop.put(
        new THREE.Matrix4().makeTranslation(d.x, y, 0).scale(V(size, size * 1.5, size)),
      );
    });

    game.hunters.forEach((h, i) => {
      const m = this.motions[i];
      if (h.kind === "snag") this.snag(h, m, time, dt);
      else if (h.kind === "stalker") this.stalk(cave, h, m, time, dt);
      else this.swim(h, m, time, dt, cave.pools[h.pool].y - 1.1);
    });
    for (const p of Object.values(this.parts)) p.done();
  }

  private snag(h: Hunter, m: Motion, time: number, dt: number) {
    const age = time - h.since;
    const open =
      h.mood === "windUp"
        ? 1
        : h.mood === "strike"
          ? age < 0.13
            ? 1.15
            : 0.05
          : h.mood === "stirred"
            ? 0.55
            : 0.12;
    m.gape = damp(m.gape, open + Math.sin(time * 1.7) * 0.04, h.mood === "strike" ? 40 : 7, dt);
    const out = V(h.dir.x, h.dir.y, 0.35).normalize();
    const root = V(h.home.x - h.dir.x * 0.55, h.home.y - h.dir.y * 0.55, -0.7);
    this.parts.collar.put(facing(root, out, V(0, 1, 0.2), 1.15));
    const lunge = Math.hypot(h.x - h.home.x, h.y - h.home.y);
    const back = h.mood === "windUp" ? -0.35 * ease(age / 0.4) : h.mood === "asleep" ? -0.25 : 0.05;
    const head = root.clone().addScaledVector(out, 0.55 + back);
    if (lunge > 0.05) head.lerp(V(h.x, h.y, 0), Math.min(1, lunge / 1.2));
    const aim =
      h.mood === "asleep" ? out : V(h.target.x - root.x, h.target.y - root.y, 0.3).normalize();
    m.dir.lerp(aim, 1 - Math.exp(-9 * dt)).normalize();
    const n = Math.min(24, Math.ceil(root.distanceTo(head) / 0.24));
    for (let k = 0; k < n; k++) {
      const at = root.clone().lerp(head, k / n);
      at.y += Math.sin((k / n) * Math.PI) * 0.12 * lunge;
      this.parts.joint.put(facing(at, head.clone().sub(root), V(0, 1, 0.3), 0.95 - 0.25 * (k / n)));
    }
    const base = facing(head, m.dir, V(0, 1, 0.45), 0.92);
    this.parts.upper.put(base.clone().multiply(new THREE.Matrix4().makeRotationZ(m.gape * 0.62)));
    this.parts.lower.put(base.multiply(new THREE.Matrix4().makeRotationZ(-m.gape * 0.62)));
  }

  private stalk(cave: Cave, h: Hunter, m: Motion, time: number, dt: number) {
    const moving = h.mood === "hunt" || h.mood === "return";
    const n = normalAt(cave, h.x, h.y);
    const away = V(n.x * 0.5, n.y * 0.5 + 0.25, 1).normalize();
    m.up.lerp(away, 1 - Math.exp(-5 * dt)).normalize();
    if (moving) m.dir.lerp(V(h.dir.x, h.dir.y, 0), 1 - Math.exp(-10 * dt)).normalize();
    m.at.set(h.x, h.y, damp(m.at.z, moving ? -0.45 : -1.1, 5, dt));
    const breath = Math.sin(time * (h.mood === "asleep" ? 1.2 : 5)) * 0.03;
    this.parts.stalker.put(facing(m.at, m.dir, m.up, 0.86 + breath));
    const across = m.up.clone().cross(m.dir).normalize();
    m.legs.forEach((leg, i) => {
      const want = this.foothold(cave, m, i);
      if (leg.t >= 1 && leg.to.distanceTo(want) > (moving ? 0.95 : 0.6) && m.legs[i ^ 1].t > 0.6) {
        leg.from.copy(leg.foot);
        leg.to.copy(want).addScaledVector(m.dir, moving ? 0.5 : 0);
        leg.t = 0;
      }
      if (leg.t < 1) {
        leg.t = Math.min(1, leg.t + dt / 0.13);
        leg.foot
          .lerpVectors(leg.from, leg.to, leg.t)
          .addScaledVector(m.up, Math.sin(leg.t * Math.PI) * 0.35);
      }
      const side = i % 2 ? 1 : -1;
      const row = (i >> 1) - 1.5;
      const hip = m.at
        .clone()
        .addScaledVector(m.dir, -row * 0.24)
        .addScaledVector(across, side * 0.27);
      const span = leg.foot.clone().sub(hip);
      const reach = Math.min(span.length(), 3.75);
      const a = 1.75;
      const b = 2.1;
      // Two bones and a knee held high.
      const along = Math.min(a, (a * a - b * b + reach * reach) / (2 * Math.max(0.6, reach)));
      const lift = Math.sqrt(Math.max(0.05, a * a - along * along));
      const line = span.clone().normalize();
      const bend = m.up.clone().addScaledVector(across, side * 0.55);
      bend.addScaledVector(line, -bend.dot(line)).normalize();
      const knee = hip.clone().addScaledVector(line, along).addScaledVector(bend, lift);
      const foot = hip.clone().addScaledVector(line, reach);
      const bone = (part: string, p: THREE.Vector3, q: THREE.Vector3) => {
        const d = q.clone().sub(p);
        this.parts[part].put(facing(p, d, m.up, V(d.length(), 0.8, 0.8)));
      };
      bone("thigh", hip, knee);
      bone("shin", knee, foot);
    });
  }

  private swim(h: Hunter, m: Motion, time: number, dt: number, deep: number) {
    const age = time - h.since;
    const wave = Math.sin(time * (h.mood === "hunt" ? 9 : 2.2)) * 0.12;
    const at = V(h.x, h.y + (h.mood === "strike" ? 0 : wave), 0);
    const last = m.trail[0];
    const gone = at.clone().sub(last);
    if (gone.length() > 0.09) {
      const steps = Math.min(40, Math.floor(gone.length() / 0.08));
      for (let k = 1; k <= steps; k++)
        m.trail.unshift(last.clone().addScaledVector(gone, k / steps));
      m.trail.length = Math.min(m.trail.length, 70);
      m.dir.lerp(gone.normalize(), 1 - Math.exp(-14 * dt)).normalize();
    }
    // Whatever is still out of the water falls back in.
    if (h.mood !== "strike") {
      for (const p of m.trail) if (p.y > deep + 0.2) p.y = Math.max(deep + 0.2, p.y - dt * 9);
    }
    if (h.mood === "windUp") m.dir.lerp(V(m.dir.x * 0.2, 1, 0), 1 - Math.exp(-6 * dt)).normalize();
    const open = h.mood === "strike" ? (age < 0.4 ? 1 : 0.1) : h.mood === "windUp" ? 0.6 : 0.1;
    m.gape = damp(m.gape, open, 10, dt);
    const head = facing(at, m.dir, V(0, 1, 0.5), 1.15);
    this.parts.eel.put(head);
    this.parts.jaw.put(
      head
        .clone()
        .multiply(new THREE.Matrix4().makeTranslation(0.02, -0.06, 0))
        .multiply(new THREE.Matrix4().makeRotationZ(-m.gape * 0.8)),
    );
    for (let k = 0; k < 23; k++) {
      const p = m.trail[Math.min(m.trail.length - 1, 2 + k * 3)];
      const q = m.trail[Math.min(m.trail.length - 1, k * 3)];
      const d = q.clone().sub(p);
      if (d.lengthSq() < 1e-5) d.copy(X);
      const size = 0.95 * (1 - (k / 23) ** 1.6 * 0.86);
      const sway = p
        .clone()
        .add(V(0, Math.sin(time * 5 - k * 0.6) * 0.05, Math.sin(time * 4 - k * 0.7) * 0.12));
      const f = facing(sway, d, V(0, 1, 0.4), V(1.45, size, size));
      this.parts.joint.put(f);
      if (k % 4 === 1)
        this.parts.fin.put(facing(sway.add(V(0, size * 0.2, 0)), d, V(0, 1, 0.4), size));
    }
  }

  /** The whole colony, streaming up and out. `t` counts from 0. */
  colony(from: THREE.Vector3, to: THREE.Vector3, t: number, dt: number) {
    if (!this.flock.length) {
      this.flock = Array.from({ length: 34 }, (_, i) => ({ flier: newFlier(), at: V(), seed: i }));
    }
    for (const f of this.flock) {
      const go = (t - f.seed * 0.17) / 3.4;
      const k = ease(go);
      const turn = f.seed * 2.4 + t * 1.6;
      const wide = 1.8 * Math.sin(Math.min(1, Math.max(0, go)) * Math.PI) + 0.3;
      const before = f.at.x;
      f.at.lerpVectors(from, to, k);
      f.at.x += Math.cos(turn) * wide;
      f.at.y += Math.sin(turn * 0.7) * wide * 0.5 + Math.max(0, go - 1) * 9;
      f.at.z += Math.sin(turn) * 0.9;
      if (go < 0) f.at.y = -99;
      this.steer(f.flier, (f.at.x - before) / Math.max(dt, 0.01), 3, f.at.x >= before ? 1 : -1, dt);
    }
  }

  dispose() {
    for (const p of Object.values(this.parts)) p.mesh.dispose();
    for (const m of this.materials) m.dispose();
  }
}
