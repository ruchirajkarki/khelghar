/** The toys: loads each kind once, then poses one for every ship the rules know about. */
import { type Battle, type Kind, type Ship, SPECS } from "@khelghar/tub-war";
import * as THREE from "three";
import type { Assets } from "./assets";
import type { Sea } from "./sea";
import type { Dials, Spray } from "./spray";

/** Kinds that share another's model. */
const MODEL: Partial<Record<Kind, string>> = { duckling: "duck" };
const THINGS = new Set<string>(["duck", "bomb", "ice", "plug", "bottle"]);
/** Things come in one file with one set of textures. */
const file = (kind: Kind) => {
  const m = MODEL[kind] ?? kind;
  return THINGS.has(m) ? "things" : m;
};

export function filesFor(kinds: Iterable<Kind>): string[] {
  const out = new Set<string>();
  for (const k of kinds) {
    out.add(file(k));
    if (SPECS[k].weapon || k === "layer" || k === "paddler" || k === "plunger" || k === "tug")
      out.add("crew");
  }
  out.add("things");
  return [...out];
}

export async function skin(assets: Assets, name: string): Promise<THREE.MeshStandardMaterial> {
  const [map, orm, normalMap] = await Promise.all([
    assets.texture(`${name}_color`, true),
    assets.texture(`${name}_orm`),
    assets.texture(`${name}_normal`),
  ]);
  return new THREE.MeshStandardMaterial({
    name,
    map,
    aoMap: orm,
    roughnessMap: orm,
    metalnessMap: orm,
    normalMap,
    roughness: 1,
    metalness: 1,
  });
}

interface Rig {
  root: THREE.Object3D;
  parts: Record<string, THREE.Object3D | undefined>;
  mates: Mate[];
}

/** A sailor: a small skeleton that leans against the deck's movements. */
interface Mate {
  root: THREE.Object3D;
  bones: Record<string, THREE.Object3D | undefined>;
  lean: THREE.Vector2;
  swing: THREE.Vector2;
  home: THREE.Vector3;
  seed: number;
}

const CREW: Partial<Record<Kind, [number, number, number, number][]>> = {
  // Place on deck, and which way they look (turns from the bow).
  tug: [
    [0.36, 0.34, 0.98, 0.5],
    [-0.3, 0.36, -0.75, 0.05],
  ],
  destroyer: [
    [0.42, 0.82, 0.62, 0],
    [0.22, 0.4, -1.45, 0.45],
  ],
  popper: [[0, 0.38, -0.42, 0]],
  fireboat: [[0.33, 0.5, 0.92, 0.02]],
  sub: [[0, 0.52, 0.12, 0]],
  raft: [[-0.36, 0.38, -0.2, 0.02]],
  galleon: [
    [0.26, 1.52, -1.55, 0],
    [-0.32, 0.56, 0.5, 0.2],
  ],
  paddler: [[0.44, 1.15, 0.2, 0.05]],
  plunger: [[0.42, 0.47, -0.55, -0.1]],
  layer: [[0.3, 0.98, -0.9, 0.5]],
};
const OURS = new Set<Kind>(["tug", "destroyer", "popper", "fireboat", "sub"]);

export class Fleet {
  readonly root = new THREE.Group();
  private readonly rigs = new Map<Ship, Rig>();
  private readonly skins = new Map<string, THREE.MeshStandardMaterial>();
  private readonly models = new Map<string, THREE.Group>();
  private readonly shots: Record<"pea" | "cork" | "drop", THREE.InstancedMesh>;
  private torpedoes: THREE.InstancedMesh | null = null;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly v = new THREE.Vector3();
  private readonly s = new THREE.Vector3();
  private readonly up = new THREE.Vector3(0, 0, 1);
  private readonly links: THREE.InstancedMesh;

  private constructor(
    private readonly battle: Battle,
    private readonly sea: Sea,
    private readonly sun: THREE.Vector3,
    private readonly calm: boolean,
    models: [string, THREE.Group][],
    skins: [string, THREE.MeshStandardMaterial][],
  ) {
    for (const [n, m] of models) this.models.set(n, m);
    for (const [n, m] of skins) this.skins.set(n, this.sea.soak(m, this.sun));
    const things = this.models.get("things");
    const mat = this.skins.get("things");
    const many = (name: string, n: number) => {
      const src = things ? meshIn(things, name) : null;
      const mesh = new THREE.InstancedMesh(src ? flat(src) : new THREE.BufferGeometry(), mat, n);
      mesh.count = 0;
      mesh.castShadow = false;
      mesh.frustumCulled = false;
      this.root.add(mesh);
      return mesh;
    };
    this.shots = { pea: many("pea", 24), cork: many("cork", 32), drop: many("drop", 90) };
    const water = new THREE.MeshStandardMaterial({
      color: 0xbfe3ee,
      roughness: 0.05,
      transparent: true,
      opacity: 0.75,
    });
    this.shots.drop.material = water;
    this.torpedoes = many("torpedo", 6);
    this.links = many("link", 18);
  }

  static async load(
    assets: Assets,
    battle: Battle,
    sea: Sea,
    sun: THREE.Vector3,
    kinds: Iterable<Kind>,
    calm: boolean,
  ): Promise<Fleet> {
    const names = filesFor(kinds);
    const [models, skins] = await Promise.all([
      Promise.all(names.map(async (n) => [n, await assets.model(n)] as [string, THREE.Group])),
      Promise.all(
        names.map(async (n) => [n, await skin(assets, n)] as [string, THREE.MeshStandardMaterial]),
      ),
    ]);
    return new Fleet(battle, sea, sun, calm, models, skins);
  }

  private rig(ship: Ship): Rig {
    const { kind } = ship;
    const name = file(kind);
    const from = this.models.get(name);
    const root = new THREE.Group();
    const parts: Rig["parts"] = {};
    const mat = this.skins.get(name);
    if (from) {
      const pick = THINGS.has(MODEL[kind] ?? kind)
        ? [from.getObjectByName(MODEL[kind] ?? kind)]
        : from.children;
      for (const p of pick) {
        if (!p) continue;
        const c = p.clone(true);
        root.add(c);
        parts[c.name] = c;
      }
      root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        m.material = mat as THREE.Material;
        m.castShadow = true;
        m.receiveShadow = true;
      });
      if (parts.turret && parts.barrel) parts.turret.attach(parts.barrel);
    }
    if (kind === "duckling") root.children[0]?.scale.multiplyScalar(0.27);
    if (kind === "duck") root.children[0]?.position.set(0, 0, 0);
    const rig: Rig = { root, parts, mates: [] };
    for (const [i, at] of (CREW[kind] ?? []).entries()) {
      const mate = this.mate(OURS.has(kind) ? "sailor" : "mouse", at, ship.id * 3 + i);
      if (!mate) continue;
      root.add(mate.root);
      rig.mates.push(mate);
    }
    this.root.add(root);
    this.rigs.set(ship, rig);
    return rig;
  }

  private mate(who: string, at: [number, number, number, number], seed: number): Mate | null {
    const from = this.models.get("crew")?.getObjectByName(who);
    if (!from) return null;
    const root = cloneSkinned(from);
    const bones: Mate["bones"] = {};
    root.traverse((o) => {
      const m = o as THREE.SkinnedMesh;
      if (m.isMesh) {
        m.material = this.skins.get("crew") as THREE.Material;
        m.castShadow = true;
        m.frustumCulled = false;
      }
      if ((o as THREE.Bone).isBone) bones[o.name.replace(/^(sailor|mouse)_/, "")] = o;
    });
    const holder = new THREE.Group();
    holder.add(root);
    holder.position.set(at[0], at[1], at[2]);
    holder.rotation.y = at[3] * Math.PI * 2;
    return {
      root: holder,
      bones,
      lean: new THREE.Vector2(),
      swing: new THREE.Vector2(),
      home: holder.position.clone(),
      seed,
    };
  }

  update(dt: number, time: number, spray: Spray, dials: Dials) {
    const { battle } = this;
    dials.begin();
    for (const ship of battle.ships) {
      let rig = this.rigs.get(ship);
      if (ship.gone) {
        if (rig) rig.root.visible = false;
        continue;
      }
      rig ??= this.rig(ship);
      this.pose(ship, rig, dt, time, spray);
      this.dial(ship, dials);
    }
    dials.end();
    this.fly();
    this.chain();
  }

  private dial(ship: Ship, dials: Dials) {
    const b = ship.body;
    if (b.sunk || ship.home) return;
    const y = b.y + (ship.kind === "whale" ? 2.6 : ship.spec.top + 0.75);
    if (ship.kind === "whale") {
      if (battleWhaleUp(this.battle)) dials.put(b.x, y, b.z, 1.05, b.flood, 0, false);
      return;
    }
    if (ship.kind === "bomb") {
      if (ship.fizz > 0) dials.put(b.x, b.y + 1, b.z, 0.85, 0, clamp01(ship.fizz / 0.9), false);
      return;
    }
    if (ship.side === "none") return;
    const every = ship.spec.weapon?.fuse ?? 0;
    let lit = 0;
    if (ship.side === "pirate") {
      if (every > 0.4) for (const f of ship.fuse) lit = Math.max(lit, f / every);
      if (ship.windup > 0) lit = 1 - ship.windup / 1.8;
    }
    if (lit > 0.02) dials.put(b.x, y, b.z, 1.05, 0, clamp01(lit), false);
    else if (b.flood > 0.06 || b.leak > 0.03)
      dials.put(b.x, y, b.z, 0.9, b.flood, 0, ship.side === "tin");
  }

  private pose(ship: Ship, rig: Rig, dt: number, time: number, spray: Spray) {
    const b = ship.body;
    const { root, parts } = rig;
    const up = ship.spec.hull.draft - ship.spec.hull.heft;
    root.position.set(b.x + b.r[1] * up, b.y + b.r[4] * up, b.z + b.r[7] * up);
    root.quaternion.set(b.qx, b.qy, b.qz, b.qw);
    if (ship.kind === "ice") root.scale.setScalar(Math.cbrt(Math.max(0.2, ship.melt)));
    if (ship.kind === "bomb" && ship.fizz > 0) {
      root.scale.setScalar(1 + 0.06 * Math.sin(time * 60));
      spray.bubbles(b.x, b.y + 0.3, b.z, 2, 1);
    }
    const run = b.sunk ? 0.2 : ship.engine;
    if (parts.key)
      parts.key.rotateY(dt * (0.6 + run * 5) * (b.sunk ? Math.max(0, 1 - b.under) : 1));
    if (parts.prop) parts.prop.rotateZ(dt * run * 26);
    const w = ship.spec.weapon;
    if (parts.turret) parts.turret.rotation.y = ship.yaw[0] ?? 0;
    if (parts.barrel) {
      if (!parts.turret) parts.barrel.rotation.y = ship.yaw[0] ?? 0;
      parts.barrel.rotation.x = -(ship.lift[0] ?? 0);
    }
    if (w && ship.kind === "galleon" && parts.gunsP && parts.gunsS) {
      // Guns run in after firing and creep back out.
      const back = (i: number) => clamp01((ship.load[i] - w.every + 1.6) / 1.6) * 0.24;
      parts.gunsP.position.x = -back(0);
      parts.gunsS.position.x = back(1);
    }
    if (parts.wheel) {
      const go = ship.strike > 0 ? -26 : ship.windup > 0 ? 3 * Math.sin(ship.windup * 40) : run * 6;
      parts.wheel.rotateX(dt * go);
      if (ship.strike > 0) {
        const x = b.x - b.r[2] * 2.6;
        const z = b.z - b.r[8] * 2.6;
        spray.splash(x + (Math.random() - 0.5) * 1.4, b.y + 0.2, z, 0.35, -b.r[2] * 5, -b.r[8] * 5);
      }
    }
    if (parts.ram) {
      const want =
        ship.strike > 0 ? -0.75 : ship.windup > 0 ? 0.75 * Math.min(1, ship.windup / 1.3) : 0;
      const p = parts.ram;
      p.userData.y ??= p.position.y;
      p.userData.d ??= 0;
      p.userData.d += (want - p.userData.d) * Math.min(1, dt * (ship.strike > 0 ? 30 : 5));
      p.position.y = p.userData.y + p.userData.d;
    }
    if (ship.kind === "whale" && this.battle.whale) this.whale(rig, dt, time);
    // Smoke from whoever has a fire in them.
    if (
      !b.sunk &&
      b.upright > 0.4 &&
      Math.random() <
        dt *
          (ship.kind === "tug" || ship.kind === "paddler" ? 5 : ship.kind === "popper" ? 4 : 0) *
          (0.3 + run)
    ) {
      const [h, a] =
        ship.kind === "tug" ? [1.7, -0.32] : ship.kind === "paddler" ? [2.2, -0.3] : [1.5, -0.46];
      const x = root.position.x + b.r[1] * h + b.r[2] * a;
      const y = root.position.y + b.r[4] * h + b.r[5] * a;
      const z = root.position.z + b.r[7] * h + b.r[8] * a;
      spray.add("smoke", x, y, z, b.vx * 0.3, 0.7, b.vz * 0.3, 0.09, 1.6, 0.17);
    }
    // Bow wave and wake.
    const v = b.vx * b.r[2] + b.vz * b.r[8];
    if (!b.sunk && b.wet > 0.2 && v > 1.1 && Math.random() < dt * v * 9) {
      const l = ship.spec.hull.long * 0.48;
      const side = Math.random() < 0.5 ? 1 : -1;
      spray.add(
        "drop",
        b.x + b.r[2] * l,
        b.y + 0.1,
        b.z + b.r[8] * l,
        b.vx * 0.8 + b.r[0] * side * 1.1,
        1 + Math.random() * v * 0.5,
        b.vz * 0.8 + b.r[6] * side * 1.1,
        0.03 + Math.random() * 0.03,
        0.5,
      );
    }
    if (b.sunk && b.under < 6 && Math.random() < dt * 24 * (1 - b.under / 6))
      spray.bubbles(b.x, this.surface(b.x, b.z), b.z, 2, 1.6);
    for (const f of ship.fuse)
      if (f > 0.05 && w && w.fuse > 0.4 && Math.random() < dt * 9) {
        const g = w.guns[ship.fuse.indexOf(f)];
        spray.sparks(
          root.position.x + b.r[0] * g.at[0] * 0.7 + b.r[2] * g.at[2] + b.r[1] * 0.95,
          root.position.y + b.r[3] * g.at[0] * 0.7 + b.r[5] * g.at[2] + b.r[4] * 0.95,
          root.position.z + b.r[6] * g.at[0] * 0.7 + b.r[8] * g.at[2] + b.r[7] * 0.95,
          2,
        );
      }
    for (const m of rig.mates) this.sway(ship, m, dt, time);
  }

  private readonly probe = { eta: 0, rise: 0, sx: 0, sz: 0, u: 0, w: 0, depth: 0 };
  private surface(x: number, z: number) {
    this.battle.water.sample(x, z, this.probe);
    return this.probe.eta;
  }

  /** Crew lean against the roll on a spring, wave when things go well, and float off when they don't. */
  private sway(ship: Ship, m: Mate, dt: number, time: number) {
    const b = ship.body;
    const cos = Math.cos(m.root.rotation.y);
    const sin = Math.sin(m.root.rotation.y);
    const side = b.r[3] * cos - b.r[5] * sin;
    const fore = b.r[3] * sin + b.r[5] * cos;
    const stiff = this.calm ? 60 : 34;
    // Short steps, so a slow frame can't throw anybody flat on their back.
    for (let left = Math.min(dt, 0.2); left > 0; left -= 1 / 60) {
      const t = Math.min(left, 1 / 60);
      m.swing.x += ((side * 0.95 - m.lean.x) * stiff - m.swing.x * 5) * t;
      m.swing.y += ((fore * 0.95 - m.lean.y) * stiff - m.swing.y * 5) * t;
      m.lean.x = Math.max(-0.75, Math.min(0.75, m.lean.x + m.swing.x * t));
      m.lean.y = Math.max(-0.75, Math.min(0.75, m.lean.y + m.swing.y * t));
    }
    const { bones } = m;
    const busy = ship.fuse.some((f) => f >= 0) || ship.windup > 0;
    const cheer = this.battle.state === "won" && ship.side === "tin";
    const fear = clamp01(b.flood * 1.3 + (1 - b.upright) * 1.5);
    if (bones.hips) bones.hips.rotation.set(m.lean.y * 0.7, 0, m.lean.x * 0.7);
    if (bones.chest)
      bones.chest.rotation.set(
        m.lean.y * 0.6 + 0.04 * Math.sin(time * 2 + m.seed),
        0.2 * Math.sin(time * 0.7 + m.seed),
        m.lean.x * 0.6,
      );
    if (bones.head)
      bones.head.rotation.set(
        -m.lean.y * 0.8 + 0.06 * Math.sin(time * 1.3 + m.seed * 2),
        0.5 * Math.sin(time * 0.5 + m.seed * 1.7),
        -m.lean.x * 0.8,
      );
    const flap = cheer
      ? 2.6 + 0.5 * Math.sin(time * 12 + m.seed)
      : fear * 2.1 + fear * 0.5 * Math.sin(time * 15 + m.seed);
    const point = busy && !cheer ? 1.5 : 0;
    if (bones.armL) bones.armL.rotation.set(-point, 0, 0.25 + flap + Math.max(0, m.lean.x) * 1.4);
    if (bones.armR)
      bones.armR.rotation.set(-point * 0.3, 0, -0.25 - flap + Math.min(0, m.lean.x) * 1.4);
    if (bones.tail)
      bones.tail.rotation.set(
        0.2 * Math.sin(time * 3 + m.seed),
        0.5 * Math.sin(time * 2.2 + m.seed),
        0,
      );
    if (b.sunk) {
      // Pop up beside the wreck, hold on to nothing, bob.
      const t = Math.min(1, b.under * 1.2);
      this.v.set(b.x + Math.sin(m.seed * 2.4) * 0.9, 0, b.z + Math.cos(m.seed * 2.4) * 0.9);
      this.v.y = this.surface(this.v.x, this.v.z) - 0.36;
      m.root.parent?.updateWorldMatrix(true, false);
      m.root.parent?.worldToLocal(this.v);
      m.root.position.lerpVectors(m.home, this.v, t);
      this.q.copy(m.root.parent?.quaternion ?? this.q).invert();
      m.root.quaternion.copy(this.q);
      m.root.visible = b.under < 7.5;
    }
  }

  private whale(rig: Rig, dt: number, time: number) {
    const { whale } = this.battle;
    if (!whale) return;
    const { parts } = rig;
    if (parts.jaw) parts.jaw.rotation.x = whale.jaw * 0.62;
    const swim = whale.mood === "stun" || whale.mood === "dead" ? 0 : Math.sin(time * 2.4) * 0.13;
    if (parts.tail) parts.tail.rotation.x = -whale.tail * 0.75 + swim;
    if (parts.fluke) parts.fluke.rotation.x = -whale.tail * 0.5 + swim * 1.6;
    if (parts.finL) parts.finL.rotation.z = 0.25 * Math.sin(time * 1.7);
    if (parts.finR) parts.finR.rotation.z = -0.25 * Math.sin(time * 1.7);
    if (whale.mood === "stun" && parts.key) parts.key.rotateY(-dt * 5);
  }

  private fly() {
    const n = { pea: 0, cork: 0, drop: 0, torpedo: 0 };
    for (const p of this.battle.shots) {
      if (!p.live) continue;
      this.v.set(p.vx, p.vy, p.vz).normalize();
      this.q.setFromUnitVectors(this.up, this.v);
      this.v.set(p.x, p.y, p.z);
      const mesh =
        p.kind === "torpedo" ? this.torpedoes : this.shots[p.kind === "jet" ? "drop" : p.kind];
      const key = p.kind === "jet" ? "drop" : p.kind;
      if (!mesh || n[key] >= mesh.instanceMatrix.count) continue;
      const k = p.kind === "jet" ? 0.7 + ((p.x * 13) % 1) * 0.6 : 1;
      this.s.set(k, k, p.kind === "jet" ? 2.4 : 1);
      mesh.setMatrixAt(n[key]++, this.m.compose(this.v, this.q, this.s));
    }
    for (const [key, mesh] of Object.entries({ ...this.shots, torpedo: this.torpedoes }) as [
      keyof typeof n,
      THREE.InstancedMesh | null,
    ][]) {
      if (!mesh) continue;
      mesh.count = n[key];
      mesh.visible = n[key] > 0;
      if (n[key]) mesh.instanceMatrix.needsUpdate = true;
    }
  }

  /** The plug's chain hangs between tug and plug. */
  private chain() {
    const { battle, links } = this;
    const plug = battle.ships.find((s) => s.kind === "plug" && !s.gone);
    const tug = battle.ships.find((s) => s.kind === "tug" && !s.gone);
    links.visible = !!plug && !!tug;
    if (!plug || !tug) {
      links.count = 0;
      return;
    }
    const a = new THREE.Vector3(
      tug.body.x - tug.body.r[2] * 1.4,
      tug.body.y + 0.3,
      tug.body.z - tug.body.r[8] * 1.4,
    );
    const c = new THREE.Vector3(plug.body.x, plug.body.y + 0.55, plug.body.z);
    const n = 18;
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      this.v.lerpVectors(a, c, t);
      this.v.y -= Math.sin(Math.PI * t) * 0.35;
      this.s.subVectors(c, a).normalize();
      this.q.setFromUnitVectors(this.up, this.s);
      if (i % 2) this.q.multiply(QUARTER);
      const k = Math.min(2.2, a.distanceTo(c) / n / 0.15);
      this.s.set(1, 1, Math.max(1, k));
      links.setMatrixAt(i, this.m.compose(this.v, this.q, this.s));
    }
    links.count = n;
    links.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.root.traverse((o) => {
      if ((o as THREE.SkinnedMesh).isSkinnedMesh) (o as THREE.SkinnedMesh).skeleton.dispose();
    });
    for (const m of this.skins.values()) m.dispose();
    for (const m of [...Object.values(this.shots), this.torpedoes, this.links]) {
      m?.geometry.dispose();
      m?.dispose();
    }
    (this.shots.drop.material as THREE.Material).dispose();
    this.root.removeFromParent();
  }
}

const QUARTER = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2);
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const battleWhaleUp = (b: Battle) => !!b.whale && (b.whale.open || b.whale.ship.body.flood > 0.02);

function meshIn(root: THREE.Object3D, name: string): THREE.Mesh | null {
  let found: THREE.Mesh | null = null;
  root.getObjectByName(name)?.traverse((o) => {
    if (!found && (o as THREE.Mesh).isMesh) found = o as THREE.Mesh;
  });
  return found;
}

/** A plain copy of a mesh with the compressor's scaling worked in, for drawing many at once. */
export function flat(mesh: THREE.Mesh): THREE.BufferGeometry {
  const from = mesh.geometry;
  const g = new THREE.BufferGeometry();
  for (const name of ["position", "normal", "uv"] as const) {
    const a = from.attributes[name];
    if (!a) continue;
    const size = name === "uv" ? 2 : 3;
    const out = new Float32Array(a.count * size);
    for (let i = 0; i < a.count; i++)
      for (let k = 0; k < size; k++) out[i * size + k] = a.getComponent(i, k);
    g.setAttribute(name, new THREE.BufferAttribute(out, size));
  }
  if (from.index) g.setIndex(new THREE.BufferAttribute(Uint16Array.from(from.index.array), 1));
  // Everything up to, but not including, the place where the named part stands.
  let o: THREE.Object3D | null = mesh;
  const m = new THREE.Matrix4();
  while (o?.parent && o.parent.type !== "Group") {
    o.updateMatrix();
    m.premultiply(o.matrix);
    o = o.parent;
  }
  g.applyMatrix4(m);
  return g;
}

function cloneSkinned(from: THREE.Object3D): THREE.Object3D {
  const map = new Map<THREE.Object3D, THREE.Object3D>();
  const copy = from.clone(true);
  const walk = (a: THREE.Object3D, b: THREE.Object3D) => {
    map.set(a, b);
    a.children.forEach((c, i) => {
      walk(c, b.children[i]);
    });
  };
  walk(from, copy);
  copy.traverse((o) => {
    const m = o as THREE.SkinnedMesh;
    if (!m.isSkinnedMesh) return;
    const bones = m.skeleton.bones.map((x) => (map.get(x) ?? x) as THREE.Bone);
    m.bind(new THREE.Skeleton(bones, m.skeleton.boneInverses), m.bindMatrix);
  });
  return copy;
}
