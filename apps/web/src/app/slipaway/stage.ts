/** Draws the building and everyone in it, and turns the loop. */
import {
  AREAS,
  type AreaId,
  Camera,
  type Fixture,
  type Input,
  type Item,
  idle,
  type Night,
  type NightEvent,
  type Person,
  type Solid,
  STEP,
  type V3,
} from "@khelghar/slipaway";
import * as THREE from "three";
import { Assets } from "./assets";
import {
  CrabBody,
  Folk,
  GullBody,
  PenguinBody,
  type Puppet,
  SeaLionBody,
  SharkBody,
} from "./beasts";
import type { Controls } from "./controls";
import { Beam, Bits, Prints, Rain, Sky } from "./effects";
import { Nori } from "./nori";
import { type Level, QUALITY, type Quality } from "./quality";
import {
  bakedMaterial,
  creatureMaterial,
  eyeMaterial,
  glassMaterial,
  glowMaterial,
  movingMaterial,
  Shared,
  signMaterial,
  skinMaterial,
  waterMaterial,
} from "./surface";

interface Room {
  group: THREE.Group;
  statics: THREE.Mesh[];
  env: THREE.Texture | null;
  cube: THREE.CubeTexture | null;
  materials: THREE.Material[];
}

/** The Great Tank has a lighter copy, for seeing it through the hall's window. */
type RoomKey = AreaId | "tank-far";

/** How much brighter than the bake each room is shown: eyes get used to the dark. */
const GAIN: Record<AreaId, number> = {
  hall: 3.6,
  kitchen: 3.1,
  vents: 9,
  penguins: 1.7,
  shop: 5.2,
  plant: 6,
  tank: 3.6,
  roof: 6.2,
};

/** The same for whoever moves about in them. */
const LIFT: Record<AreaId, number> = {
  hall: 1.9,
  kitchen: 1.9,
  vents: 3.4,
  penguins: 1,
  shop: 1.7,
  plant: 1.6,
  tank: 1.5,
  roof: 2.3,
};

interface Gate {
  solid: Solid;
  object: THREE.Object3D;
  k: number;
}

interface Tool {
  def: Fixture;
  object: THREE.Object3D;
  moving: THREE.Object3D;
  base: THREE.Quaternion;
}

/** Ways to see from one room into the next: where, how near, and what must be open. */
const DOORS: { a: AreaId; b: AreaId; at: [number, number, number]; far: number; tag?: string }[] = [
  { a: "hall", b: "tank", at: [6, 2.5, 12], far: 11 },
  { a: "hall", b: "kitchen", at: [16.1, 0.5, 2.6], far: 2.2 },
  { a: "hall", b: "shop", at: [16.1, 1, 9.7], far: 8, tag: "door-shop" },
  { a: "hall", b: "vents", at: [14, 5.1, 4], far: 1.6, tag: "grille-hall" },
  { a: "kitchen", b: "vents", at: [22, 2.6, 1], far: 1 },
  { a: "kitchen", b: "penguins", at: [26.1, 1.3, 5.5], far: 6, tag: "hatch" },
  { a: "vents", b: "penguins", at: [33.6, 5, 4], far: 1.3 },
  { a: "vents", b: "shop", at: [22, 4, 11], far: 1.5, tag: "grille-shop" },
  { a: "penguins", b: "plant", at: [35, -1.1, 8.1], far: 4, tag: "drain" },
  { a: "shop", b: "plant", at: [29.9, 1, 16.6], far: 7, tag: "door-plant" },
  { a: "plant", b: "tank", at: [30, -2.8, 13.4], far: 3, tag: "sluice" },
  { a: "tank", b: "roof", at: [8, 8.5, 22], far: 5, tag: "skylight" },
];

const MURK: Record<AreaId, [number, number, number, number]> = {
  hall: [0.008, 0.02, 0.032, 0.016],
  kitchen: [0.03, 0.026, 0.02, 0.008],
  vents: [0.012, 0.012, 0.013, 0.03],
  penguins: [0.05, 0.09, 0.13, 0.014],
  shop: [0.02, 0.016, 0.014, 0.012],
  plant: [0.016, 0.018, 0.016, 0.022],
  tank: [0.006, 0.03, 0.055, 0.02],
  roof: [0.012, 0.02, 0.038, 0.013],
};
const DEEP: [number, number, number, number] = [0.008, 0.1, 0.15, 0.085];

export interface StageHooks {
  onEvent(e: NightEvent): void;
  /** Once a frame: where things are on the screen. */
  onFrame(): void;
  onSlow(level: Level): void;
  onLost(): void;
}

export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(58, 1, 0.06, 160);
  readonly assets: Assets;
  view: Camera;
  night: Night;
  nori: Nori | null = null;
  paused = false;
  calm = false;
  /** Steps of the rules to run before each picture; null follows the clock. */
  pace: number | null = null;
  /** Called before each step, for a driver that works the real controls. */
  before: ((dt: number) => void) | null = null;
  bits: Bits;
  outro = 0;
  /** The camera is under water. */
  shadedUnder = false;
  private shared: Shared;
  private rooms = new Map<RoomKey, Room>();
  private loadingRoom = new Set<RoomKey>();
  private q: Quality;
  private moving!: THREE.MeshStandardMaterial;
  private glow!: THREE.ShaderMaterial;
  private glass!: THREE.ShaderMaterial;
  private water!: THREE.ShaderMaterial;
  private signs!: THREE.MeshStandardMaterial;
  private cube: { value: THREE.CubeTexture | null } = { value: null };
  private models = new Map<string, THREE.Object3D>();
  private gates: Gate[] = [];
  private tools: Tool[] = [];
  private loose = new Map<string, THREE.Object3D>();
  private coins: THREE.Object3D[] = [];
  private fans: THREE.Object3D[] = [];
  private folk = new Map<Person, { body: Folk; torch: THREE.Object3D; beam: Beam | null }>();
  private penguins: PenguinBody[] = [];
  private crab: CrabBody | null = null;
  private sealion: SeaLionBody | null = null;
  private shark: SharkBody | null = null;
  private gulls: GullBody[] = [];
  private pals = new Map<string, THREE.Object3D[]>();
  private fish: {
    mesh: THREE.InstancedMesh;
    area: AreaId;
    at: { c: V3; r: number; h: number; s: number; p: number; k: number }[];
  }[] = [];
  private prints: Prints;
  private rain: Rain;
  private planes: { mesh: THREE.Mesh; id: string; area: AreaId }[] = [];
  private bowl: THREE.Object3D | null = null;
  private key = new THREE.DirectionalLight(0xffffff, 1);
  private spot = new THREE.SpotLight(0xffe4b0, 0, 16, 0.32, 0.55, 1.6);
  private beacon: Beam;
  private sky: Sky;
  private keyDir = new THREE.Vector3(0.2, 1, 0.1);
  private keyColor = new THREE.Color(1, 1, 1);
  private raf = 0;
  private last = 0;
  private debt = 0;
  private gone = false;
  private slow = 0;
  private frames = 0;
  private seen = new Set<AreaId>();
  private ripple = 0;
  private lookAt: V3 | null = null;
  private pick: string | null = null;
  private shake = 0;
  private drip = 0;
  private resize: ResizeObserver;
  private a = new THREE.Vector3();
  private b = new THREE.Vector3();
  private one = new THREE.Vector3(1, 1, 1);
  private mat = new THREE.Matrix4();
  private quat = new THREE.Quaternion();
  private pm: THREE.PMREMGenerator;
  private shaped = false;

  constructor(
    private host: HTMLElement,
    night: Night,
    private controls: Controls,
    public level: Level,
    private hooks: StageHooks,
  ) {
    this.q = QUALITY[level];
    this.night = night;
    this.view = new Camera(night.world);
    this.renderer = new THREE.WebGLRenderer({
      antialias: level !== "low",
      powerPreference: "high-performance",
    });
    const r = this.renderer;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.5;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.domElement.className = "block h-full w-full touch-none";
    host.appendChild(r.domElement);
    r.domElement.addEventListener("webglcontextlost", this.lost);
    this.assets = new Assets(r);
    this.pm = new THREE.PMREMGenerator(r);
    this.shared = new Shared(this.q.blend);
    this.bits = new Bits(this.q.life);
    this.prints = new Prints(this.shared);
    this.rain = new Rain(this.shared, Math.round(900 * this.q.life));
    this.sky = new Sky(this.shared);
    this.beacon = new Beam(this.shared, 0xfff0c8);
    this.scene.add(
      this.bits.points,
      this.prints.mesh,
      this.rain.mesh,
      this.beacon.mesh,
      this.sky.mesh,
    );
    this.key.castShadow = true;
    this.key.shadow.mapSize.setScalar(this.q.shadow);
    const c = this.key.shadow.camera;
    c.left = c.bottom = -2.4;
    c.right = c.top = 2.4;
    c.near = 0.5;
    c.far = 9;
    this.key.shadow.normalBias = 0.02;
    this.key.shadow.radius = 3;
    this.spot.castShadow = this.q.torch;
    this.spot.shadow.mapSize.setScalar(this.q.shadow);
    this.spot.shadow.camera.near = 0.25;
    this.spot.shadow.normalBias = 0.03;
    this.scene.add(this.key, this.key.target, this.spot, this.spot.target);
    this.scene.background = new THREE.Color(0x02060a);
    this.splitShadows();
    this.resize = new ResizeObserver(() => this.fit());
    this.resize.observe(host);
    this.fit();
  }

  private lost = (e: Event) => {
    e.preventDefault();
    this.hooks.onLost();
  };

  /** Baked things already have their soft shadows, so only the torch throws new ones from them. */
  private splitShadows() {
    const map = this.renderer.shadowMap as unknown as {
      render(l: THREE.Light[], s: THREE.Object3D, c: THREE.Camera): void;
    };
    const draw = map.render.bind(map);
    const statics = (on: boolean) => {
      for (const a of this.seen)
        for (const m of this.rooms.get(a)?.statics ?? []) m.castShadow = on;
    };
    map.render = (lights, scene, camera) => {
      for (const l of lights) {
        const torch = l === this.spot;
        if (torch && this.spot.intensity <= 0) continue;
        statics(torch);
        draw([l], scene, camera);
      }
      statics(false);
    };
  }

  // --- Loading --------------------------------------------------------------------

  /** What the first room needs. */
  async load() {
    const { assets, shared } = this;
    const low = this.level === "low";
    const [a, b, , skin, signs, noriFile] = await Promise.all([
      assets.texture("surfaces-512-colour"),
      assets.texture("surfaces-512-relief"),
      this.loadMoving(),
      assets.skin("octopus"),
      assets.picture("signs", true),
      assets.model(low ? "octopus-low" : "octopus"),
    ]);
    if (this.gone) return;
    shared.u.uSurfA.value = a;
    shared.u.uSurfB.value = b;
    this.moving = movingMaterial(shared);
    this.glow = glowMaterial(shared);
    this.glass = glassMaterial(shared, this.cube);
    this.water = waterMaterial(shared, this.cube);
    this.signs = signMaterial(shared, signs);
    const meshes: Record<string, THREE.SkinnedMesh> = {};
    noriFile.scene.updateMatrixWorld(true);
    noriFile.scene.traverse((o) => {
      const m = o as THREE.SkinnedMesh;
      if (m.isSkinnedMesh) meshes[(m.material as THREE.Material).name] = m;
    });
    this.nori = new Nori(meshes.skin, meshes.eye, skinMaterial(shared, skin), eyeMaterial(shared));
    this.scene.add(this.nori.group);
    await this.room(this.night.area);
    if (this.gone) return;
    this.dress();
    this.fit();
  }

  private async loadMoving() {
    const { scene } = await this.assets.model("moving");
    for (const o of [...scene.children]) this.models.set(o.name, o);
  }

  /** The rest of the building, quietly, nearest first. */
  async rest() {
    const order: AreaId[] = [
      this.night.area,
      "hall",
      "tank",
      "kitchen",
      "vents",
      "penguins",
      "shop",
      "plant",
      "roof",
    ];
    const people = this.people();
    await people;
    for (const a of order) {
      if (this.gone) return;
      try {
        await this.room(a);
        await this.animals(a);
      } catch (e) {
        if (!this.gone) console.warn("Slipaway: a room didn't load", a, e);
      }
    }
    await this.finer();
  }

  /** Sharper surfaces, on machines that can carry them. */
  private async finer() {
    if (!this.q.fine || this.fine || this.gone) return;
    this.fine = true;
    const [a, b] = await Promise.all([
      this.assets.texture("surfaces-1024-colour"),
      this.assets.texture("surfaces-1024-relief"),
    ]);
    if (this.gone) return;
    this.shared.u.uSurfA.value = a;
    this.shared.u.uSurfB.value = b;
    this.assets.drop("surfaces-512-colour");
    this.assets.drop("surfaces-512-relief");
  }
  private fine = false;

  /** Draw more or less from now on, without stopping. */
  adjust(level: Level) {
    if (level === this.level) return;
    this.level = level;
    this.q = QUALITY[level];
    for (const l of [this.key, this.spot]) {
      l.shadow.mapSize.setScalar(this.q.shadow);
      l.shadow.map?.dispose();
      l.shadow.map = null;
    }
    this.spot.castShadow = this.q.torch;
    this.slow = 0;
    this.frames = 0;
    this.fit();
    void this.finer().catch(() => {});
  }

  private async people() {
    const { assets, shared } = this;
    const low = this.level === "low";
    const [g, gs, c, cs] = await Promise.all([
      assets.model(low ? "guard-low" : "guard"),
      assets.skin("guard"),
      assets.model("cleaner"),
      assets.skin("cleaner"),
    ]);
    this.make.guard = () => new Folk(g.scene, creatureMaterial(shared, gs), "guard");
    this.make.cleaner = () => new Folk(c.scene, creatureMaterial(shared, cs), "cleaner");
  }
  private make: { guard?: () => Folk; cleaner?: () => Folk } = {};

  private async room(area: AreaId, key: RoomKey = area) {
    if (this.rooms.has(key) || this.loadingRoom.has(key)) return;
    this.loadingRoom.add(key);
    const { assets, shared } = this;
    const [parts, light] = await Promise.all([assets.parts(key), assets.picture(area, false)]);
    if (this.gone) return;
    light.minFilter = THREE.LinearMipmapLinearFilter;
    light.generateMipmaps = true;
    const group = new THREE.Group();
    const statics: THREE.Mesh[] = [];
    const materials: THREE.Material[] = [];
    for (const [name, m] of parts) {
      m.removeFromParent();
      const w = m.matrixWorld.clone();
      let mat: THREE.Material;
      if (name === "walls") {
        m.geometry.setAttribute("mapUv", m.geometry.attributes.uv);
        mat = bakedMaterial(shared, { kind: "walls", light });
        materials.push(mat);
        (mat.userData.own.uBakeGain as { value: number }).value = GAIN[area];
        (mat.userData.own.uLeast as { value: number }).value =
          area === "vents" ? 0.2 : area === "tank" ? 0.03 : 0.015;
      } else if (name === "detail") {
        mat = bakedMaterial(shared, { kind: "detail" });
        materials.push(mat);
        (mat.userData.own.uBakeGain as { value: number }).value = GAIN[area];
        (mat.userData.own.uLeast as { value: number }).value =
          area === "vents" ? 0.2 : area === "tank" ? 0.03 : 0.015;
      } else mat = name === "glow" ? this.glow : name === "signs" ? this.signs : this.glass;
      m.material = mat;
      m.matrixAutoUpdate = false;
      w.decompose(m.position, m.quaternion, m.scale);
      m.updateMatrix();
      m.receiveShadow = name === "walls" || name === "detail";
      // The torch throws the shadows of big things; small ones have theirs baked.
      if (name === "walls") statics.push(m);
      if (name === "glass") m.renderOrder = 2;
      group.add(m);
    }
    for (const p of this.night.plan.pools) {
      if (p.area !== area || key !== area) continue;
      const g = new THREE.PlaneGeometry(p.hi.x - p.lo.x, p.hi.z - p.lo.z);
      g.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(g, this.water);
      m.position.set((p.lo.x + p.hi.x) / 2, p.hi.y, (p.lo.z + p.hi.z) / 2);
      m.renderOrder = 1;
      group.add(m);
      this.planes.push({ mesh: m, id: p.id, area });
    }
    group.visible = false;
    this.scene.add(group);
    this.rooms.set(key, { group, statics, env: null, cube: null, materials });
    if (key === area) this.mirror(area);
  }

  /** What the room looks like from its middle, for everything shiny in it. */
  private mirror(area: AreaId) {
    const room = this.rooms.get(area);
    if (!room) return;
    const mid: Record<AreaId, [number, number, number]> = {
      hall: [9.5, 2.4, 8.6],
      kitchen: [21, 1.9, 5.4],
      vents: [22, 5.75, 6],
      penguins: [31.5, 2.2, 4],
      shop: [23, 2.4, 12],
      plant: [36.5, -0.6, 15],
      tank: [8, 5.6, 22],
      roof: [-2, 9.8, 22],
    };
    const target = new THREE.WebGLCubeRenderTarget(128, {
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
      type: THREE.HalfFloatType,
    });
    const eye = new THREE.CubeCamera(0.05, 120, target);
    eye.position.set(...mid[area]);
    const was = this.scene.children.map((o) => [o, o.visible] as const);
    for (const [o] of was) o.visible = o === room.group;
    for (const o of room.group.children)
      if ((o as THREE.Mesh).material === this.water || (o as THREE.Mesh).material === this.glass)
        o.visible = false;
    const env = this.scene.environment;
    const tone = this.renderer.toneMapping;
    const back = this.scene.background;
    this.scene.environment = null;
    this.scene.background = new THREE.Color(area === "roof" ? 0x0c1626 : 0x010203);
    this.renderer.toneMapping = THREE.NoToneMapping;
    eye.update(this.renderer, this.scene);
    this.renderer.toneMapping = tone;
    this.scene.environment = env;
    this.scene.background = back;
    for (const o of room.group.children) o.visible = true;
    for (const [o, v] of was) o.visible = v;
    room.cube = target.texture;
    room.env = this.pm.fromCubemap(target.texture).texture;
  }

  private model(name: string, material: THREE.Material = this.moving): THREE.Object3D {
    const from = this.models.get(name);
    if (!from) throw new Error(`No model called ${name}`);
    const o = from.clone();
    o.position.set(0, 0, 0);
    const holder = new THREE.Group();
    // Keep any scale the packer left on the mesh, but not its place in a row.
    holder.add(o);
    o.traverse((c) => {
      const m = c as THREE.Mesh;
      if (!m.isMesh) return;
      const n = (m.material as THREE.Material).name;
      m.material =
        n === "glow"
          ? this.glow
          : n === "sign"
            ? this.signs
            : n === "glass"
              ? this.glass
              : material;
      m.castShadow = n === "solid";
      m.receiveShadow = true;
    });
    return holder;
  }

  /** Doors, handles, things to pick up. */
  private dress() {
    const { night } = this;
    for (const s of night.world.live) {
      if (!s.tag || !this.models.has(s.tag)) continue;
      const object = this.model(s.tag);
      object.position.set(s.pos.x, s.pos.y, s.pos.z);
      this.scene.add(object);
      this.gates.push({ solid: s, object, k: s.on ? 0 : 1 });
    }
    for (const f of night.fixtures.values()) {
      if (f.def.model === "none") continue;
      const object = new THREE.Group();
      const moving = this.model(f.def.model);
      if (f.def.model === "lever") object.add(this.model("lever-plate"));
      object.add(moving);
      object.position.set(f.def.at.x, f.def.at.y, f.def.at.z);
      const faces = ["hatch", "strap", "wheel"].includes(f.def.model)
        ? new THREE.Vector3(0, 1, 0)
        : new THREE.Vector3(0, 0, 1);
      const n = new THREE.Vector3(f.def.n.x, f.def.n.y, f.def.n.z);
      object.quaternion.setFromUnitVectors(faces, n);
      this.scene.add(object);
      this.tools.push({ def: f.def, object, moving, base: moving.quaternion.clone() });
    }
    for (const c of night.plan.coins) {
      const o = this.model("coin");
      o.position.set(c.at.x, c.at.y, c.at.z);
      this.scene.add(o);
      this.coins.push(o);
    }
    for (const f of night.fans) {
      const o = this.model("blades");
      o.position.set(f.at.x, f.at.y, f.at.z);
      if (f.axis === "x") o.rotation.z = Math.PI / 2;
      this.scene.add(o);
      this.fans.push(o);
    }
    this.bowl = this.model("bowl");
    this.bowl.visible = false;
    this.scene.add(this.bowl);
    this.shaped = true;
  }

  private async animals(area: AreaId) {
    const { assets, shared, night } = this;
    const one = async (name: string) =>
      [
        (await assets.model(name)).scene,
        creatureMaterial(shared, await assets.skin(name)),
      ] as const;
    if (area === "hall" || area === "tank") {
      if (this.fish.some((f) => f.area === area)) return;
      const parts = await assets.model("small");
      const shoal = await assets.model("shoal");
      const maps = await assets.skin("small");
      if (this.gone) return;
      const mat = creatureMaterial(shared, maps, { swim: true });
      const get = (n: string, from = parts) => {
        const o = from.scene.getObjectByName(n);
        let m: THREE.Mesh | null = null;
        o?.traverse((c) => {
          if ((c as THREE.Mesh).isMesh) m = c as THREE.Mesh;
        });
        if (!m) throw new Error(`No ${n}`);
        return m as THREE.Mesh;
      };
      const school = (
        name: string,
        n: number,
        places: (i: number) => { c: V3; r: number; h: number; s: number; p: number; k: number },
      ) => {
        const src = get(name, shoal);
        const g = src.geometry.clone();
        const swim = new Float32Array(n * 4);
        for (let i = 0; i < n; i++)
          swim.set([9 + Math.random() * 5, Math.random() * 6, 0.03, 0], i * 4);
        g.setAttribute("swim", new THREE.InstancedBufferAttribute(swim, 4));
        const mesh = new THREE.InstancedMesh(g, mat, n);
        mesh.frustumCulled = false;
        mesh.userData.inner = src.matrixWorld.clone().setPosition(0, 0, 0);
        this.scene.add(mesh);
        this.fish.push({ mesh, area, at: Array.from({ length: n }, (_, i) => places(i)) });
      };
      const R = Math.random;
      const many = (n: number) => Math.max(4, Math.round(n * this.q.life));
      if (area === "hall") {
        school("tang", many(26), (i) =>
          i % 3
            ? {
                c: { x: 8.5, y: 1.5 + R() * 2.3, z: 5.5 },
                r: 0.75 + R() * 0.45,
                h: 0.12,
                s: (0.25 + R() * 0.3) * (i % 2 ? 1 : -1),
                p: R() * 6,
                k: 1.5,
              }
            : {
                c: { x: [3, 11][((i / 3) % 2) | 0], y: 1.5 + R() * 0.5, z: 0.42 },
                r: 0.26,
                h: 0.05,
                s: 0.5,
                p: R() * 6,
                k: 1,
              },
        );
        school("wrasse", many(14), (i) =>
          i % 2
            ? {
                c: { x: 8.5, y: 1.2 + R() * 2.5, z: 5.5 },
                r: 0.6 + R() * 0.6,
                h: 0.2,
                s: -0.35 - R() * 0.3,
                p: R() * 6,
                k: 1.3,
              }
            : {
                c: { x: 11, y: 1.4 + R() * 0.6, z: 0.42 },
                r: 0.28,
                h: 0.06,
                s: -0.6,
                p: R() * 6,
                k: 0.8,
              },
        );
        const pal = (id: string, model: string, at: [number, number, number][], scale: number) => {
          this.pals.set(
            id,
            at.map((p, i) => {
              const m = new THREE.Mesh(get(model).geometry, mat);
              m.matrixAutoUpdate = true;
              const h = new THREE.Group();
              const inner = new THREE.Group();
              inner.applyMatrix4(get(model).matrixWorld.clone().setPosition(0, 0, 0));
              inner.add(m);
              h.add(inner);
              h.position.set(...p);
              h.scale.setScalar(scale);
              h.userData.home = h.position.clone();
              h.userData.turn = i * 2.2 - Math.PI / 2;
              m.castShadow = true;
              this.scene.add(h);
              return h;
            }),
          );
        };
        pal(
          "seahorses",
          "seahorse",
          [
            [6.75, 1.75, 0.45],
            [7.25, 1.65, 0.5],
          ],
          2.1,
        );
        pal("lobster", "lobster", [[22.7, 1.235, 4]], 1.35);
        pal("puffer", "puffer", [[25, 1.2, 10.95]], 1.0);
        pal("turtle", "turtle", [[40.9, -3.65, 10.1]], 1.35);
      } else {
        school("tang", many(46), (i) => ({
          c: { x: 8, y: -1 + R() * 4, z: 20.5 },
          r: 2.4 + (i % 5) * 0.4 + R() * 0.5,
          h: 0.4,
          s: 0.16 + R() * 0.03,
          p: (i / 46) * 2.6 + R() * 0.25,
          k: 1.7,
        }));
        school("wrasse", many(30), (i) => ({
          c: { x: 5 + (i % 3) * 4, y: -2.6 + R() * 1.4, z: 17 + (i % 4) * 3.4 },
          r: 0.8 + R() * 1.4,
          h: 0.25,
          s: -0.4 - R() * 0.3,
          p: R() * 6,
          k: 1.7,
        }));
      }
    }
    if (area === "tank") {
      const [w, wm] = await one("whaleshark");
      const [s, sm] = await one("sealion");
      if (this.gone) return;
      this.shark = new SharkBody(w, wm);
      this.sealion = new SeaLionBody(s, sm);
      this.scene.add(this.shark.puppet.group, this.sealion.puppet.group);
    }
    if (area === "penguins") {
      const model = (await assets.model("penguin")).scene;
      const maps = await assets.skin("penguin");
      if (this.gone) return;
      const m = creatureMaterial(shared, maps);
      this.penguins = night.penguins.list.map(
        (_, i) => new PenguinBody(model, m, i ? 0.98 + (i % 3) * 0.05 : 1.16),
      );
      for (const p of this.penguins) this.scene.add(p.puppet.group);
    }
    if (area === "vents") {
      const [c, cm] = await one("crab");
      if (this.gone) return;
      this.crab = new CrabBody(c, cm);
      this.scene.add(this.crab.puppet.group);
    }
    if (area === "roof") {
      const model = (await assets.model("gull")).scene;
      const maps = await assets.skin("gull");
      if (this.gone) return;
      const m = creatureMaterial(shared, maps);
      this.gulls = night.gulls.map(() => new GullBody(model, m));
      for (const p of this.gulls) this.scene.add(p.puppet.group);
    }
  }

  /** Start another night in the same building. */
  swap(night: Night) {
    this.night = night;
    this.view = new Camera(night.world);
    this.outro = 0;
    for (const g of [
      ...this.gates.map((x) => x.object),
      ...this.tools.map((x) => x.object),
      ...this.loose.values(),
      ...this.coins,
      ...this.fans,
    ])
      this.scene.remove(g);
    this.gates = [];
    this.tools = [];
    this.loose.clear();
    this.coins = [];
    this.fans = [];
    if (this.bowl) this.scene.remove(this.bowl);
    for (const p of [...this.folk.keys()]) this.forget(p);
    if (this.shaped) this.dress();
    for (const list of this.pals.values())
      for (const o of list) o.position.copy(o.userData.home as THREE.Vector3);
    this.nori?.jump();
    this.face();
  }

  /** Point the camera somewhere worth looking on arrival. */
  face() {
    const at = this.night.body.pos;
    const to: Record<string, number> = {
      home: -Math.PI / 2,
      sink: Math.PI + 0.4,
      "drip-tray": 0.2,
      "penguin-pool": Math.PI / 2,
      fountain: -Math.PI / 2 + 0.3,
      sickbay: Math.PI / 2,
      great: Math.PI * 0.8,
      "touch-pool": 0.6,
      sea: Math.PI / 2,
    };
    this.view.reset(to[this.night.home] ?? 0);
    void at;
  }

  // --- The loop --------------------------------------------------------------------

  start() {
    this.last = 0;
    const turn = (now: number) => {
      if (this.gone) return;
      this.raf = requestAnimationFrame(turn);
      let dt = this.last ? (now - this.last) / 1000 : STEP;
      this.last = now;
      if (!this.paused) this.judge(dt);
      dt = Math.min(dt, 0.1);
      if (Math.abs(dt - STEP) < 0.0035) dt = STEP;
      this.tick(dt);
    };
    this.raf = requestAnimationFrame(turn);
  }

  /** If pictures keep coming late, draw less. */
  private judge(dt: number) {
    if (this.pace !== null || document.hidden) return;
    this.frames++;
    if (this.frames < 90 || dt > 0.4) return;
    this.slow += ((dt > 0.03 ? 1 : 0) - this.slow) * 0.015;
    if (this.slow > 0.62 && this.level !== "low") {
      this.slow = 0;
      this.frames = 0;
      const to = this.level === "high" ? "medium" : "low";
      this.adjust(to);
      this.hooks.onSlow(to);
    }
  }

  private tick(dt: number) {
    if (!this.paused && this.nori) {
      if (this.pace === null) {
        this.debt = Math.min(this.debt + dt, STEP * 5);
        while (this.debt >= STEP - 1e-6) {
          this.debt -= STEP;
          this.step();
        }
      } else {
        for (let i = 0; i < this.pace; i++) this.step();
        dt = Math.min(0.1, this.pace * STEP);
      }
    }
    this.draw(this.paused ? 0 : dt);
    this.hooks.onFrame();
  }

  private step() {
    const { night, controls, view } = this;
    this.before?.(STEP);
    controls.frame(STEP);
    const look = controls.takeLook();
    if (this.outro > 0) {
      this.outro += STEP;
      night.shark.step(STEP);
      night.time += STEP;
      return;
    }
    const inp: Input = idle();
    inp.mx = controls.mx;
    inp.my = controls.my;
    inp.jump = controls.held.jump;
    inp.hide = controls.held.hide;
    inp.act = controls.takeAct();
    inp.yaw = view.yaw;
    inp.pitch = view.pitch;
    inp.looking = Math.abs(look.dx) + Math.abs(look.dy) > 1e-4;
    if (controls.tap) {
      this.pick = this.under(controls.tap.x, controls.tap.y);
      controls.tap = null;
    }
    night.step(inp, this.pick, STEP);
    this.pick = null;
    for (const e of night.events) {
      this.happen(e);
      this.hooks.onEvent(e);
    }
    this.shared.u.uTime.value += STEP;
    view.update(
      night.body,
      {
        dx: look.dx,
        dy: look.dy,
        cutaway: night.area === "vents" || night.body.pool?.id === "intake",
        calm: this.calm,
        back: this.camera.aspect < 0.8 ? 1.16 : 1,
      },
      STEP,
    );
  }

  /** The thing nearest a tap. */
  private under(x: number, y: number): string | null {
    const { night } = this;
    let best: string | null = null;
    let near = 58;
    const at = (id: string, p: V3) => {
      if (Math.hypot(p.x - night.body.pos.x, p.y - night.body.pos.y, p.z - night.body.pos.z) > 3)
        return;
      const s = this.project(p);
      if (!s) return;
      const d = Math.hypot(s.x - x, s.y - y);
      if (d < near) {
        near = d;
        best = id;
      }
    };
    for (const f of night.fixtures.values())
      if (!f.done && f.def.area === night.area) at(f.def.id, f.def.at);
    if (!night.carry) for (const i of night.items) if (!i.gone) at(i.id, i.pos);
    return best;
  }

  /** Where a place is on the screen, or null if it's behind. */
  project(p: V3): { x: number; y: number } | null {
    this.a.set(p.x, p.y, p.z).project(this.camera);
    if (this.a.z > 1) return null;
    return {
      x: (this.a.x * 0.5 + 0.5) * this.host.clientWidth,
      y: (0.5 - this.a.y * 0.5) * this.host.clientHeight,
    };
  }

  /** What an event looks like. */
  private happen(e: NightEvent) {
    const { bits, night } = this;
    const b = night.body;
    if (e.kind === "body") {
      const p = b.pos;
      if (e.what === "jet") {
        this.nori?.squirt();
        bits.put("bubble", p.x, p.y, p.z, -b.vel.x * 0.3, -b.vel.y * 0.3, -b.vel.z * 0.3, 0.5, 14);
      }
      if (e.what === "splash") {
        const f = Math.min(1, 0.3 + (e.force ?? 0) / 5);
        bits.put("drop", p.x, (b.pool?.hi.y ?? p.y) + 0.05, p.z, 0, 2.6 * f, 0, 0.7 * f, 26 * f);
        this.splash(p.x, p.z, f);
      }
      if (e.what === "surface") {
        bits.put("drop", p.x, p.y, p.z, 0, 2, 0, 0.6, 18);
        this.splash(p.x, p.z, 0.7);
      }
      if (e.what === "land" && b.wet > 0.25)
        bits.put(
          "drop",
          p.x - b.n.x * 0.1,
          p.y - b.n.y * 0.1,
          p.z - b.n.z * 0.1,
          b.n.x,
          b.n.y * 1.2,
          b.n.z,
          0.32,
          4 + (e.force ?? 0) * 1.4,
        );
      if (e.what === "land")
        this.shake = Math.max(this.shake, Math.min(0.05, (e.force ?? 0) * 0.005));
    } else if (e.kind === "pop") {
      if (night.area !== "tank" && b.depth < 0 && b.wet > 0.1 && Math.random() < 0.6) {
        const arm = night.arms.list.find((m) => m.grip === e.at);
        if (arm) this.prints.put(e.at, arm.gripN, this.shared.u.uTime.value);
      }
    } else if (e.kind === "say") {
      if (e.what === "there") {
        this.nori?.startle();
        if (b.depth > 0.1) bits.put("ink", b.pos.x, b.pos.y, b.pos.z, 0, 0, 0, 0.5, 12);
      }
      if (e.what === "hm" || e.what === "huh") this.nori?.startle(0.45);
    } else if (e.kind === "coin" || e.kind === "find" || e.kind === "friend")
      bits.put("spark", e.at.x, e.at.y, e.at.z, 0, 0.5, 0, 0.4, e.kind === "friend" ? 26 : 14);
    else if (e.kind === "pinch" || e.kind === "fan") {
      this.nori?.startle();
      this.shake = 0.06;
    } else if (e.kind === "done" && e.id === "winch") this.shake = 0.12;
    else if (e.kind === "caught") this.nori?.startle();
    else if (e.kind === "over" && !night.errand) this.outro = 0.001;
  }

  private splash(x: number, z: number, f: number) {
    if (!this.water) return;
    const list = this.water.uniforms.uRipple.value as THREE.Vector4[];
    list[this.ripple++ % 6].set(x, z, this.shared.u.uTime.value, f);
  }

  // --- The picture -----------------------------------------------------------------

  private forget(p: Person) {
    const f = this.folk.get(p);
    if (!f) return;
    this.scene.remove(f.body.puppet.group, f.torch);
    if (f.beam) {
      this.scene.remove(f.beam.mesh);
      f.beam.dispose();
    }
    this.folk.delete(p);
  }

  private draw(dt: number) {
    const { night, camera, view, nori } = this;
    if (!nori || !this.shaped) return;
    const b = night.body;
    // Backed into something solid? Cut it away, so she's never behind it.
    const from = this.outro > 0 ? 0.06 : Math.max(0.06, view.cut);
    if (Math.abs(from - camera.near) > 1e-3) {
      camera.near = from;
      camera.updateProjectionMatrix();
    }
    if (this.outro > 0) this.ending(dt);
    else {
      this.shake = Math.max(0, this.shake - dt * 0.25);
      const s = this.calm ? 0 : this.shake;
      const t = this.shared.u.uTime.value;
      camera.position.set(
        view.pos.x + Math.sin(t * 61) * s,
        view.pos.y + Math.sin(t * 53) * s,
        view.pos.z,
      );
      camera.lookAt(view.focus.x, view.focus.y, view.focus.z);
    }
    camera.updateMatrixWorld();
    this.show();
    this.lighting(dt);

    // What matters most: whoever is looking, then whatever could be used.
    let worst: Person | null = null;
    for (const p of night.people)
      if (p.area === night.area && p.mood !== "asleep" && (!worst || p.doubt > worst.doubt))
        worst = p;
    this.lookAt =
      worst && (worst.doubt > 0.05 || Math.hypot(worst.pos.x - b.pos.x, worst.pos.z - b.pos.z) < 5)
        ? worst.eye()
        : (night.target?.at ?? null);
    const near = this.lit(b.pos);
    const torch = worst?.kind === "guard" ? Math.min(1, worst.sight * 1.4) : 0;
    nori.group.visible = night.bucket <= 0 || night.bucket > 1.5;
    nori.update(b, night.arms, this.lookAt, near + torch * 0.4, Math.max(dt, 1e-4));
    this.things(dt);
    this.everyone(dt);
    this.swimmers(dt);

    // Wet skin drips; a wet guard's nose whistles; a tank bubbles.
    this.drip -= dt;
    if (this.drip < 0 && dt > 0) {
      this.drip = b.depth > 0 ? 0.5 : 0.35 + (1 - b.wet) * 2.5;
      if (b.depth > 0)
        this.bits.put(
          "bubble",
          b.pos.x - b.face.x * 0.05,
          b.pos.y + 0.05,
          b.pos.z - b.face.z * 0.05,
          0,
          0.2,
          0,
          0.08,
          2,
        );
      else if (b.wet > 0.2 && night.bucket <= 0)
        this.bits.put("drop", b.pos.x, b.pos.y - 0.08, b.pos.z, 0, 0, 0, 0.12, 1);
      for (const p of night.people)
        if (p.mood === "asleep" && p.area === night.area)
          this.bits.put(
            "snore",
            p.pos.x + 0.2,
            p.pos.y + 1.15,
            p.pos.z + 0.15,
            0.1,
            0.12,
            0.1,
            0.05,
            1,
          );
      if (night.target && night.target.kind !== "crab")
        this.bits.put(
          "spark",
          night.target.at.x,
          night.target.at.y + 0.04,
          night.target.at.z,
          0,
          0.1,
          0,
          0.12,
          1,
        );
    }
    for (const j of night.jets)
      if (night.area === "plant" && j.now > 0.2 && dt > 0)
        this.bits.put(
          "steam",
          j.at.x,
          j.at.y,
          j.at.z,
          j.dir.x * 4.5,
          j.dir.y * 4.5,
          j.dir.z * 4.5,
          0.22,
          2,
        );
    this.bits.update(dt, this.renderer.domElement.height * 0.9);
    this.renderer.render(this.scene, camera);
  }

  /** Which rooms to draw. */
  private show() {
    const { night, seen } = this;
    seen.clear();
    seen.add(night.area);
    const p = night.body.pos;
    for (const d of DOORS) {
      if (d.a !== night.area && d.b !== night.area) continue;
      if (d.tag && !night.open.has(d.tag)) continue;
      const l = Math.hypot(p.x - d.at[0], p.y - d.at[1], p.z - d.at[2]);
      if (l < d.far) seen.add(d.a === night.area ? d.b : d.a);
    }
    if (this.outro > 0) {
      seen.clear();
      seen.add("roof");
    }
    const far = seen.has("tank") && night.area === "hall";
    for (const a of AREAS) {
      const r = this.rooms.get(a);
      const on = seen.has(a) && !(a === "tank" && far);
      if (r) r.group.visible = on;
      else if (on) void this.room(a).catch(() => {});
    }
    const window = this.rooms.get("tank-far");
    if (window) window.group.visible = far;
    else if (far) void this.room("tank", "tank-far").catch(() => {});
    const here = this.rooms.get(night.area);
    if (here) {
      this.scene.environment = here.env;
      this.cube.value = here.cube;
    }
    // Up to six stretches of water, for light and colour under them.
    let n = 0;
    for (const w of night.body.pools) {
      if (!seen.has(w.area as AreaId) || n >= 6) continue;
      if (w.hi.y - w.lo.y < 0.3) continue;
      this.shared.u.uPool.value[n].set(w.lo.x, w.lo.z, w.hi.x, w.hi.z);
      this.shared.u.uPoolY.value[n].set(w.lo.y - 0.5, w.hi.y, 1, 0);
      n++;
    }
    if (seen.has("hall") && n < 6) {
      this.shared.u.uPool.value[n].set(7.1, 4.1, 9.9, 6.9);
      this.shared.u.uPoolY.value[n++].set(0.7, 4.2, 1, 0);
    }
    if (seen.has("hall") && n < 6) {
      this.shared.u.uPool.value[n].set(2, 0, 12, 0.86);
      this.shared.u.uPoolY.value[n++].set(0.98, 2.3, 1, 0);
    }
    for (; n < 6; n++) this.shared.u.uPoolY.value[n].set(0, -99, 0, 0);
    const c = this.camera.position;
    const under = night.body.pools.find(
      (w) =>
        c.x > w.lo.x &&
        c.x < w.hi.x &&
        c.z > w.lo.z &&
        c.z < w.hi.z &&
        c.y > w.lo.y - 0.3 &&
        c.y < w.hi.y - 0.01 &&
        w.hi.y - w.lo.y > 0.8,
    );
    this.shadedUnder = !!under;
    const dawn = this.sky.m.uniforms.uDawn.value as number;
    this.renderer.toneMappingExposure = 1.5 * (1 + 0.7 * dawn);
    const m =
      this.outro > 0
        ? [0.012 + 0.2 * dawn, 0.02 + 0.1 * dawn, 0.038 + 0.08 * dawn, 0.013]
        : under
          ? DEEP
          : MURK[night.area];
    const k = 0.18;
    const v = this.shared.u.uMurk.value;
    v.set(
      v.x + (m[0] - v.x) * k,
      v.y + (m[1] - v.y) * k,
      v.z + (m[2] - v.z) * k,
      v.w + (m[3] - v.w) * k,
    );
    (this.scene.background as THREE.Color).setRGB(v.x, v.y, v.z);
    for (const w of this.planes) {
      if (w.id === "flood") {
        w.mesh.position.y = night.flood;
        w.mesh.visible = night.flood > -3.9;
      }
    }
    this.shared.u.uRainy.value =
      night.area === "roof"
        ? 1
        : night.area === "shop"
          ? Math.min(1, night.sprinkle / 4)
          : night.area === "tank"
            ? 0.6
            : 0;
    this.rain.update(
      c,
      night.area === "shop" ? 3.4 : 99,
      night.area === "roof" ? -0.4 : 0,
      night.area === "roof" ? 0.34 : night.area === "shop" && night.sprinkle > 0 ? 0.5 : 0,
    );
  }

  /** How brightly things are lit where they stand. */
  private lit(p: V3): number {
    return (0.55 + 1.6 * this.night.lightAt(p)) * LIFT[this.night.area];
  }

  private lighting(dt: number) {
    const { night } = this;
    const p = night.body.pos;
    // The strongest lamp hereabouts gives the shadow its direction.
    let best = 0;
    this.a.set(0.15, 1, 0.1);
    this.b.set(1, 1, 1);
    let sum = 0;
    for (const l of night.plan.lamps) {
      if (l.area !== night.area) continue;
      const x = l.at[0] - p.x;
      const y = l.at[1] - p.y;
      const z = l.at[2] - p.z;
      const d2 = x * x + y * y + z * z + 0.5;
      const s =
        (l.power / d2) *
        Math.max(
          0.1,
          -(x * l.aim[0] + y * l.aim[1] + z * l.aim[2]) / (Math.sqrt(d2) * Math.hypot(...l.aim)),
        );
      sum += s;
      if (s > best) {
        best = s;
        this.a.set(x, y + 0.35, z);
        this.b.setFromColor(new THREE.Color(l.color));
      }
    }
    this.a.normalize();
    const k = Math.min(1, (dt || 1) * 2.2);
    this.keyDir.lerp(this.a, k).normalize();
    this.keyColor.r += (this.b.x - this.keyColor.r) * k;
    this.keyColor.g += (this.b.y - this.keyColor.g) * k;
    this.keyColor.b += (this.b.z - this.keyColor.b) * k;
    this.key.color.copy(this.keyColor).lerp(new THREE.Color(1, 1, 1), 0.25);
    this.key.intensity = (0.7 + 3.2 * (1 - Math.exp(-sum * 0.09))) * (0.5 + 0.5 * LIFT[night.area]);
    // Move the shadow's window in whole texels, or its edge crawls.
    const g = 4.8 / this.q.shadow;
    this.key.target.position.set(
      Math.round(p.x / g) * g,
      Math.round(p.y / g) * g,
      Math.round(p.z / g) * g,
    );
    this.key.position.copy(this.key.target.position).addScaledVector(this.keyDir, 4.5);
    this.key.target.updateMatrixWorld();
  }

  private things(dt: number) {
    const { night, seen } = this;
    const k = (r: number) => Math.min(1, dt * r);
    const lit = this.moving.userData.own as { uLit: { value: number } };
    lit.uLit.value = this.lit(night.body.pos);
    for (const g of this.gates) {
      const s = g.solid;
      g.k += ((s.on ? 0 : 1) - g.k) * k(s.tag === "sea-gate" ? 0.7 : 5);
      const o = g.object;
      o.visible =
        seen.has(s.area as AreaId) ||
        seen.has(night.area === "vents" ? "vents" : (s.area as AreaId));
      const [w, h, d] = [s.half[0], s.half[1], s.half[2]];
      if (s.tag === "door-kitchen" || s.tag === "door-plant") {
        // Swings on its far edge.
        const a = g.k * 1.75;
        o.position.set(s.pos.x + Math.sin(a) * d, s.pos.y, s.pos.z - d + Math.cos(a) * d);
        o.rotation.y = a;
      } else if (s.tag === "door-shop" || s.tag === "hatch" || s.tag === "sea-gate") {
        o.position.y = s.pos.y + g.k * h * 1.96;
        o.visible = o.visible && !(s.tag === "hatch" && g.k > 0.97);
      } else if (s.tag === "skylight") o.position.x = s.pos.x - g.k * w * 1.9;
      else if (s.tag?.startsWith("grille")) {
        o.position.y = s.pos.y - g.k * w * 0.98;
        o.position.x = s.pos.x - g.k * w * 0.98;
        o.rotation.z = g.k * Math.PI * 0.5;
      } else {
        o.position.y = s.pos.y - g.k * h * 0.95;
        o.rotation.x = g.k * 1.3 * (s.tag === "drain" ? 1 : 0);
      }
    }
    for (const t of this.tools) {
      const f = night.fixtures.get(t.def.id);
      if (!f) continue;
      const here = seen.has(t.def.area);
      t.object.visible =
        here &&
        !((t.def.model === "strap" || t.def.model === "hatch") && f.done) &&
        t.def.model !== "none";
      if (!here) continue;
      const m = t.moving;
      const held = f.arm >= 0 ? 1 : 0;
      if (t.def.model === "wheel" || t.def.model === "hatch") m.rotation.y = f.turn * 15;
      if (t.def.model === "hatch") m.position.y = f.turn * 0.05;
      if (t.def.model === "strap") m.scale.z = 1 - f.turn * 0.4;
      if (t.def.model === "lever") {
        const goal = t.def.kind === "hold" ? f.turn : f.done ? 1 : 0;
        m.userData.k =
          ((m.userData.k as number) ?? 0) + (goal - ((m.userData.k as number) ?? 0)) * k(10);
        m.rotation.x = -0.75 + 1.7 * (m.userData.k as number);
      }
      if (t.def.model === "chain") {
        m.position.y = -0.16 * held - 0.12 * f.turn;
        m.rotation.z = Math.sin(night.time * 1.7) * 0.03;
      }
      if (t.def.model === "crank")
        m.rotation.z = night.winch * 24 * t.def.n.z + (night.gate > 0 ? 24 : 0);
      if (t.def.model === "ring")
        m.position.z = f.done
          ? 0.45
          : f.turn * 0.25 + (held ? Math.sin(night.time * 21) * 0.006 : 0);
      if (t.def.model === "alarm" && f.done) m.scale.z = 0.6;
      if (t.def.model === "lock") m.rotation.z = f.done ? -0.8 : 0;
    }
    for (const i of night.items) this.item(i, dt);
    night.plan.coins.forEach((c, i) => {
      const o = this.coins[i];
      o.visible = !night.errand && seen.has(c.area) && !night.coins.has(i);
      if (o.visible) o.rotation.y = night.time * 1.6 + i;
    });
    if (night.errand)
      night.errand.finds.forEach((f, i) => {
        const o = this.coins[i];
        o.visible = seen.has(f.area) && !night.found.has(i);
        o.position.set(f.at.x, f.at.y + 0.07, f.at.z);
        o.rotation.y = night.time * 1.6 + i;
        o.scale.setScalar(1.5);
      });
    night.fans.forEach((f, i) => {
      const o = this.fans[i];
      o.visible = f.id === "hood" ? seen.has("kitchen") || seen.has("vents") : seen.has("vents");
      o.children[0].rotation.y = f.turn;
    });
    if (this.bowl) {
      const b = night.body;
      this.bowl.visible = night.bowl && night.bucket <= 0;
      this.a.set(b.n.x, b.n.y, b.n.z);
      this.bowl.quaternion.setFromUnitVectors(this.b.set(0, 1, 0), this.a);
      this.bowl.position.set(
        b.pos.x - b.n.x * 0.04,
        b.pos.y - b.n.y * 0.04,
        b.pos.z - b.n.z * 0.04,
      );
      this.bowl.scale.set(1.15, 1 - 0.5 * b.squeeze, 1.15);
    }
  }

  private item(i: Item, dt: number) {
    let o = this.loose.get(i.id);
    if (!o) {
      o = this.model(i.kind);
      o.rotation.y = i.pos.x * 7;
      this.loose.set(i.id, o);
      this.scene.add(o);
    }
    o.visible =
      !i.gone &&
      Math.hypot(
        i.pos.x - this.camera.position.x,
        i.pos.y - this.camera.position.y,
        i.pos.z - this.camera.position.z,
      ) < 12 &&
      (this.night.area !== "vents" || i.pos.y > 5);
    if (!o.visible) return;
    o.position.set(i.pos.x, i.pos.y - (i.resting ? 0.035 : 0), i.pos.z);
    if (i === this.night.carry) o.rotation.set(0.3, this.view.yaw + 1.2, 0.2);
    else if (!i.resting) {
      o.rotation.x += i.spin.x * dt;
      o.rotation.z += i.spin.z * dt;
    } else {
      o.rotation.x += (0 - o.rotation.x) * Math.min(1, dt * 9);
      o.rotation.z += (0 - o.rotation.z) * Math.min(1, dt * 9);
    }
  }

  /** Is somebody standing between the camera and her, and not about to grab her? */
  private inTheWay(p: Person): boolean {
    const c = this.camera.position;
    const f = this.view.focus;
    const dx = f.x - c.x;
    const dz = f.z - c.z;
    const l2 = dx * dx + dz * dz;
    const px = p.pos.x - c.x;
    const pz = p.pos.z - c.z;
    if (Math.hypot(px, pz) < 0.6) return true;
    const t = (px * dx + pz * dz) / Math.max(l2, 0.01);
    if (t < 0 || t > 0.72) return false;
    return Math.hypot(px - dx * t, pz - dz * t) < 0.42;
  }

  private everyone(dt: number) {
    const { night, seen } = this;
    for (const p of [...this.folk.keys()]) if (!night.people.includes(p)) this.forget(p);
    let torch: { p: Person; f: { body: Folk; torch: THREE.Object3D; beam: Beam | null } } | null =
      null;
    let near = 1e9;
    for (const p of night.people) {
      let f = this.folk.get(p);
      if (!f) {
        const make = this.make[p.kind];
        if (!make) continue;
        const beam = p.kind === "guard" ? new Beam(this.shared) : null;
        f = { body: make(), torch: this.model(p.kind === "guard" ? "torch" : "mop"), beam };
        this.scene.add(f.body.puppet.group, f.torch);
        if (beam) this.scene.add(beam.mesh);
        this.folk.set(p, f);
      }
      const on = seen.has(p.area);
      // Don't let anybody's back fill the screen.
      const close = this.inTheWay(p);
      f.body.puppet.group.visible = on && !close;
      f.torch.visible = on && !close;
      if (f.beam) f.beam.mesh.visible = on && p.mood !== "asleep";
      if (!on) continue;
      f.body.update(
        p,
        dt,
        night.bucket > 0 &&
          p.mood !== "asleep" &&
          Math.hypot(p.pos.x - night.body.pos.x, p.pos.z - night.body.pos.z) < 2,
      );
      f.body.puppet.shadow(Math.hypot(p.pos.x - night.body.pos.x, p.pos.z - night.body.pos.z) < 4);
      f.body.puppet.own.uLit.value = this.lit({ x: p.pos.x, y: p.pos.y + 1.2, z: p.pos.z });
      const h = f.body.hand;
      if (p.kind === "guard") {
        const d = p.beam({ x: 0, y: 0, z: 0 });
        this.a.set(d.x, d.y, d.z);
        f.torch.position.copy(h).addScaledVector(this.a, 0.06);
        f.torch.quaternion.setFromUnitVectors(this.b.set(0, 0, -1), this.a);
        const l = Math.hypot(p.pos.x - night.body.pos.x, p.pos.z - night.body.pos.z);
        if (p.mood !== "asleep" && l < near) {
          near = l;
          torch = { p, f };
        }
        if (p.mood === "asleep") {
          f.torch.position.set(p.pos.x + 0.35, 1.06, p.pos.z + 1.15);
          f.torch.quaternion.setFromAxisAngle(this.b.set(0, 1, 0), 1.2);
        }
        const far = night.world.ray({ x: h.x, y: h.y, z: h.z }, d, 11, true, 0);
        f.beam?.aim(f.torch.position, this.a, 10, far, 0.3, p.mood === "chase" ? 0.3 : 0.17);
      } else {
        const push = Math.sin(this.shared.u.uTime.value * 2.1) * 0.2;
        const fx = -Math.sin(p.yaw);
        const fz = -Math.cos(p.yaw);
        f.torch.position.set(p.pos.x + fx * (0.95 + push), p.pos.y, p.pos.z + fz * (0.95 + push));
        f.torch.rotation.set(0, p.yaw + Math.PI, 0);
        this.quat.setFromAxisAngle(this.a.set(1, 0, 0), -0.18);
        f.torch.quaternion.multiply(this.quat);
      }
    }
    if (torch) {
      const { p, f } = torch;
      const d = p.beam({ x: 0, y: 0, z: 0 });
      this.spot.position.copy(f.torch.position).addScaledVector(this.a.set(d.x, d.y, d.z), 0.12);
      this.spot.target.position.copy(this.spot.position).addScaledVector(this.a, 3);
      this.spot.target.updateMatrixWorld();
      this.spot.intensity +=
        ((p.mood === "chase" ? 34 : 24) - this.spot.intensity) * Math.min(1, dt * 6);
    } else this.spot.intensity = 0;

    const set = (p: Puppet | undefined, area: AreaId, at: V3, up = 0.3) => {
      if (!p) return false;
      p.group.visible = seen.has(area);
      if (p.group.visible) p.own.uLit.value = this.lit({ x: at.x, y: at.y + up, z: at.z });
      p.shadow(Math.hypot(at.x - night.body.pos.x, at.z - night.body.pos.z) < 4);
      return p.group.visible;
    };
    night.penguins.list.forEach((p, i) => {
      const o = this.penguins[i];
      if (set(o?.puppet, "penguins", p.pos))
        o.update(
          p,
          dt,
          Math.hypot(p.pos.x - night.body.pos.x, p.pos.z - night.body.pos.z) < 3.5 ? 1 : 0,
        );
    });
    if (this.crab && set(this.crab.puppet, "vents", night.crab.pos))
      this.crab.update(
        night.crab,
        dt,
        Math.hypot(night.crab.pos.x - night.body.pos.x, night.crab.pos.z - night.body.pos.z) <
          2.6 && night.area === "vents"
          ? 1
          : 0,
      );
    if (this.sealion && set(this.sealion.puppet, "tank", night.sealion.pos))
      this.sealion.update(night.sealion, dt);
    if (
      this.shark &&
      set(this.shark.puppet, night.shark.leaving > 6 ? "roof" : "tank", night.shark.pos, 1)
    )
      this.shark.update(night.shark, dt);
    night.gulls.forEach((g, i) => {
      const o = this.gulls[i];
      if (set(o?.puppet, "roof", g.pos)) o.update(g, dt);
    });
    const t = this.shared.u.uTime.value;
    const where: Record<string, AreaId> = {
      seahorses: "hall",
      lobster: "kitchen",
      puffer: "shop",
      turtle: "plant",
    };
    if (this.outro <= 0)
      for (const [id, list] of this.pals) {
        const free = night.friends.has(id as never);
        list.forEach((o, i) => {
          const h = o.userData.home as THREE.Vector3;
          // Freed: up, over and away down the pipe.
          const gone = (o.userData.gone as number) ?? 0;
          o.userData.gone = free ? Math.min(1, gone + dt * 0.7) : 0;
          const g = o.userData.gone as number;
          o.visible = seen.has(where[id]) && g < 1;
          o.position.set(
            h.x + Math.sin(t * 0.5 + i * 2) * 0.06,
            h.y + Math.sin(t * 1.3 + i) * 0.03 + Math.sin(g * Math.PI) * 0.8 - g * 0.3,
            h.z,
          );
          o.rotation.y = (o.userData.turn as number) + Math.sin(t * 0.4 + i) * 0.5 + g * 9;
          const s = o.userData.size ?? o.scale.x;
          o.userData.size = s;
          o.scale.setScalar(s * (1 - g * 0.6));
        });
      }
    this.beacon.mesh.visible = seen.has("roof");
    this.sky.mesh.visible = seen.has("roof") || (night.area === "shop" && !this.shadedUnder);
    this.sky.m.uniforms.uDawn.value = Math.min(1, Math.max(0, this.outro - 3) / 14);
    if (this.beacon.mesh.visible) {
      const a = t * 0.42;
      this.a.set(Math.cos(a), -0.02, Math.sin(a)).normalize();
      this.beacon.aim(this.b.set(-46, 8.3, 2), this.a, 90, 90, 0.045, 0.16);
    }
  }

  private swimmers(_dt: number) {
    const t = this.shared.u.uTime.value;
    for (const f of this.fish) {
      f.mesh.visible = this.night.area === f.area && this.outro <= 0;
      if (!f.mesh.visible) continue;
      f.at.forEach((p, i) => {
        const a = p.p + t * p.s;
        const r = p.r * (1 + 0.12 * Math.sin(t * 0.3 + p.p * 3));
        this.a.set(
          p.c.x + Math.cos(a) * r,
          p.c.y + Math.sin(t * 0.7 + p.p * 5) * p.h,
          p.c.z + Math.sin(a) * r,
        );
        // Along the circle, whichever way it swims it.
        this.quat.setFromAxisAngle(this.b.set(0, 1, 0), -a - Math.sign(p.s) * (Math.PI / 2));
        this.one.setScalar(p.k);
        this.mat
          .compose(this.a, this.quat, this.one)
          .multiply(f.mesh.userData.inner as THREE.Matrix4);
        f.mesh.setMatrixAt(i, this.mat);
      });
      f.mesh.instanceMatrix.needsUpdate = true;
      (
        f.mesh.material as THREE.Material & { userData: { own: { uLit: { value: number } } } }
      ).userData.own.uLit.value = f.area === "hall" ? 1.5 : 1;
    }
  }

  /** Out in the harbour, holding on. */
  private ending(dt: number) {
    const { night, camera } = this;
    const b = night.body;
    const s = night.shark;
    const t = this.outro;
    if (night.gate <= 0) {
      // Nobody came to meet her: just the sea, and the lights getting smaller.
      b.pos.x -= dt * 0.9;
      b.pos.y += (-0.75 - b.pos.y) * dt;
      b.pace = 0.95;
      b.mode = "swim";
      b.heading.x = -1;
      b.heading.y = 0;
      b.heading.z = 0;
    } else {
      const y = -0.95 + Math.sin(t * 0.7) * 0.12;
      s.pos.y += (y - s.pos.y) * Math.min(1, dt);
      b.mode = "grip";
      b.pace = 0;
      b.vel.x = b.vel.y = b.vel.z = 0;
      const fx = -Math.sin(s.yaw);
      const fz = -Math.cos(s.yaw);
      const k = Math.min(1, dt * 2.5);
      b.pos.x += (s.pos.x + fx * 0.6 - b.pos.x) * k;
      b.pos.y += (s.pos.y + 0.84 - b.pos.y) * k;
      b.pos.z += (s.pos.z + fz * 0.6 - b.pos.z) * k;
      b.n.x += (0 - b.n.x) * k;
      b.n.y += (1 - b.n.y) * k;
      b.n.z += (0 - b.n.z) * k;
      b.heading.x = b.face.x = fx;
      b.heading.y = b.face.y = 0;
      b.heading.z = b.face.z = fz;
    }
    b.match = 0;
    b.wet = 1;
    if (dt) night.arms.update(Math.min(dt, 1 / 30));
    this.shared.u.uTime.value += dt;
    let i = 0;
    for (const [id, list] of this.pals) {
      const free = night.friends.has(id as never);
      for (const o of list) {
        o.visible = free;
        if (!free) continue;
        const a = 0.7 + i++ * 1.05;
        const up = Math.min(1, Math.max(0, (t - 2 - i * 0.6) / 1.2));
        o.scale.setScalar(((o.userData.size as number) ?? 1) * 1.5);
        o.position.set(
          b.pos.x + Math.cos(a) * (1.6 + (i % 2) * 0.7),
          -0.9 + up * 0.52 + Math.sin(t * 1.6 + i) * 0.05,
          b.pos.z + Math.sin(a) * (1.5 + (i % 3) * 0.4),
        );
        o.rotation.y = -a + Math.PI;
      }
    }
    const w = Math.min(1, t / 9);
    const a = 0.9 + t * 0.035;
    const l = 3.1 + 2.6 * w;
    this.a.set(b.pos.x - Math.cos(a) * l, 0.35 + 1.15 * w, b.pos.z + Math.sin(a) * l);
    camera.position.lerp(this.a, t < 0.1 ? 1 : Math.min(1, dt * 1.6));
    // Keep them in the upper half: the words come in below.
    const low = this.camera.aspect < 0.8 ? 0.34 : 0.2;
    this.b.set(b.pos.x + 0.6 * w, b.pos.y + 0.25 - l * low * w, b.pos.z);
    camera.lookAt(this.b);
    this.view.focus.x = b.pos.x;
  }

  // --- Housekeeping -------------------------------------------------------------------

  fit() {
    const w = Math.max(1, this.host.clientWidth);
    const h = Math.max(1, this.host.clientHeight);
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, this.q.ratio));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.fov = w / h < 0.8 ? 68 : w / h > 1.9 ? 50 : 58;
    this.camera.updateProjectionMatrix();
  }

  /** The numbers behind the last picture. */
  stats() {
    const i = this.renderer.info;
    return {
      calls: i.render.calls,
      triangles: i.render.triangles,
      textures: i.memory.textures,
      geometries: i.memory.geometries,
      textureMB: +(this.assets.bytes / 1e6).toFixed(1),
      level: this.level,
    };
  }

  dispose() {
    this.gone = true;
    cancelAnimationFrame(this.raf);
    this.resize.disconnect();
    this.renderer.domElement.removeEventListener("webglcontextlost", this.lost);
    for (const p of [...this.folk.keys()]) this.forget(p);
    for (const r of this.rooms.values()) {
      r.env?.dispose();
      r.cube?.dispose();
      for (const m of r.materials) m.dispose();
    }
    for (const w of this.planes) w.mesh.geometry.dispose();
    for (const f of this.fish) {
      f.mesh.geometry.dispose();
      f.mesh.dispose();
    }
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) for (const q of [m.material].flat()) q.dispose();
    });
    this.bits.dispose();
    this.prints.dispose();
    this.rain.dispose();
    this.beacon.dispose();
    this.sky.dispose();
    this.shared.dispose();
    this.assets.dispose();
    this.pm.dispose();
    this.key.dispose();
    this.spot.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}
