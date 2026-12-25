/**
 * The picture. Reads a ride and draws it: sand, sky, beasts, rider, rope and
 * everything thrown up in the air. It never changes a ride.
 */
import {
  BEASTS,
  type Beast,
  type BeastId,
  frame,
  type Land,
  type Ride,
  type RideEvent,
  WORLD,
  wayAt,
} from "@khelghar/sandhook";
import {
  ACESFilmicToneMapping,
  type BufferGeometry,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  type MeshStandardMaterial,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  Scene,
  ShaderMaterial,
  type SkinnedMesh,
  Vector3,
  WebGLRenderer,
} from "three";
import { AIR_HEAD, air, Sky, setAir } from "./air";
import { Assets } from "./assets";
import { Creature } from "./creature";
import { Grains } from "./grains";
import { RopeMesh, Scarf } from "./line";
import { LOOKS, type Look, SANDS } from "./look";
import { Person } from "./person";
import { type Level, QUALITY } from "./quality";
import { RiderView } from "./rider-view";
import { Sand } from "./sand";
import {
  Bolt,
  beacon,
  clothMaterial,
  Flags,
  Marks,
  Posts,
  type Shapes,
  sailGeometry,
  shapesOf,
} from "./things";
import { Trails } from "./trails";

const a = new Vector3();
const b = new Vector3();
const c = new Vector3();
const toward = new Vector3();
const m = new Matrix4();
const n = new Matrix4();
const q = new Quaternion();
const Y = new Vector3(0, 1, 0);
const one = new Vector3(1, 1, 1);

/** How far back along the body, and how wide its furrow is there. */
const WEDGE = [
  [0.04, 0.4],
  [0.1, 0.65],
  [0.17, 0.86],
  [0.25, 1],
] as const;

interface Shown {
  creature: Creature;
  beast: Beast;
  irons: Mesh[];
  nose: Vector3;
  tail: Vector3;
}

interface Yacht {
  group: Group;
  sail: Mesh;
  person: Person;
  dust: number;
}

export interface Cost {
  calls: number;
  triangles: number;
  textures: number;
  pixels: number;
}

export class View {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(60, 1, 0.15, 2600);
  readonly assets: Assets;
  /** How fast time should run: slower for a moment when iron comes out. */
  slow = 1;
  reduced: boolean;
  level: Level;
  /** The camera's own shake, 0..1. */
  private jolt = 0;
  private host: HTMLElement;
  private sun = new DirectionalLight();
  private sky = new Sky();
  sand: Sand | null = null;
  private trails: Trails;
  grains: Grains;
  private rope = new RopeMesh();
  scarf = new Scarf();
  private marks = new Marks();
  private bolt = new Bolt();
  private world = new Group();
  private posts: Posts | null = null;
  private flags: Flags | null = null;
  rider: RiderView | null = null;
  private shown: Shown[] = [];
  private yachts: Yacht[] = [];
  private relics: { cairn: Mesh; thing: Mesh; light: Mesh }[] = [];
  private irons: Mesh[] = [];
  private hook: Mesh | null = null;
  gear: Shapes | null = null;
  gearSkin: MeshStandardMaterial | null = null;
  private stone: Shapes | null = null;
  private stoneSkin: MeshStandardMaterial | null = null;
  private sources = new Map<string, { source: SkinnedMesh; material: MeshStandardMaterial }>();
  private raider: { source: SkinnedMesh; material: MeshStandardMaterial } | null = null;
  look: Look = LOOKS.morning;
  land: Land | null = null;
  private eye = new Vector3();
  private aim = new Vector3();
  private heading = 0;
  private fresh = true;
  private roll = 0;
  private f = frame();
  private last = { x: 0, z: 0, ok: false };
  private waited = 0;
  private slowFrames = 0;
  private ratio = 1;
  private watching: ResizeObserver;
  private lost = false;
  private side = 1;
  private bright = 1;
  /** Where the middle of what matters sits across the screen. */
  portrait = false;
  onSlower: ((l: Level) => void) | null = null;

  constructor(host: HTMLElement, level: Level, reduced: boolean) {
    this.host = host;
    this.level = level;
    this.reduced = reduced;
    this.renderer = new WebGLRenderer({
      antialias: level !== "low",
      powerPreference: "high-performance",
      alpha: false,
    });
    const r = this.renderer;
    r.toneMapping = ACESFilmicToneMapping;
    r.shadowMap.enabled = true;
    r.shadowMap.type = PCFShadowMap;
    r.info.autoReset = false;
    r.domElement.style.cssText =
      "display:block;width:100%;height:100%;touch-action:none;outline:none";
    host.appendChild(r.domElement);
    r.domElement.addEventListener("webglcontextlost", this.onLost);
    r.domElement.addEventListener("webglcontextrestored", this.onBack);
    this.assets = new Assets(r);
    this.assets.small = level === "low";
    const quality = QUALITY[level];
    this.trails = new Trails(r, quality.trails);
    this.grains = new Grains(quality.grains);
    this.grains.amount = level === "low" ? 0.55 : 1;
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(quality.shadow, quality.shadow);
    const s = this.sun.shadow.camera;
    s.left = s.bottom = -40;
    s.right = s.top = 40;
    s.near = 10;
    s.far = 260;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.09;
    this.scene.add(
      this.sun,
      this.sun.target,
      this.sky.mesh,
      this.world,
      this.grains.points,
      this.rope.mesh,
      this.scarf.mesh,
      this.marks.group,
      this.bolt.mesh,
    );
    this.watching = new ResizeObserver(() => this.size());
    this.watching.observe(host);
    this.size();
  }

  private onLost = (e: Event) => {
    e.preventDefault();
    this.lost = true;
  };

  private onBack = () => {
    this.lost = false;
    this.trails.forget();
    this.scene.environment = this.sky.light(this.renderer);
  };

  private size() {
    const w = Math.max(1, this.host.clientWidth);
    const h = Math.max(1, this.host.clientHeight);
    this.portrait = h > w;
    this.ratio = Math.min(this.ratio || 1, 1);
    this.renderer.setPixelRatio(
      Math.min(window.devicePixelRatio, QUALITY[this.level].ratio) * this.ratio,
    );
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  setLevel(level: Level) {
    if (level === this.level) return;
    this.level = level;
    const quality = QUALITY[level];
    this.ratio = 1;
    this.sun.shadow.mapSize.set(quality.shadow, quality.shadow);
    this.sun.shadow.map?.dispose();
    this.sun.shadow.map = null;
    this.grains.amount = level === "low" ? 0.55 : 1;
    this.size();
  }

  // --- Building a place ---------------------------------------------------------------

  /** Things every ride needs. */
  async loadBasics() {
    const [gear, gearSkin, rider, riderSkin] = await Promise.all([
      shapesOf(this.assets, "gear"),
      this.assets.skin("gear"),
      this.assets.file("rider"),
      this.assets.skin("rider"),
      this.assets.texture("ripple"),
      this.assets.texture("grain"),
    ]);
    this.gear = gear;
    this.gearSkin = gearSkin;
    if (!this.rider) {
      const person = new Person(skinned(rider.scene), riderSkin);
      const board = new Mesh(gear.get("plank"), gearSkin);
      board.castShadow = true;
      this.rider = new RiderView(person, board);
      this.hook = new Mesh(gear.get("hook"), gearSkin);
      this.hook.scale.setScalar(1.5);
      this.scene.add(person.mesh, board, this.hook);
      this.scarf.mesh.visible = true;
    }
  }

  setBoard(id: string) {
    const g = this.gear?.get(id);
    if (g && this.rider) this.rider.board.geometry = g;
  }

  /** The land and its light. Yields so a loading screen can move. */
  async ground(land: Land, look: Look, tell?: (done: number) => void) {
    this.clear();
    this.land = land;
    this.look = look;
    setAir(look);
    const [ripple, grain] = await Promise.all([
      this.assets.texture("ripple"),
      this.assets.texture("grain"),
    ]);
    this.trails.forget();
    const sand = new Sand(land, look, this.trails, ripple, grain, QUALITY[this.level].fine);
    for (const done of sand.bake(look)) {
      tell?.(done);
      await new Promise((go) => setTimeout(go, 0));
    }
    this.sand = sand;
    this.world.add(sand.mesh);
    this.scene.environment = this.sky.light(this.renderer);
    this.scene.environmentIntensity = look.sky * 1.25;
    this.sun.color.copy(look.sun);
    this.sun.intensity = look.sunPower;
    this.renderer.toneMappingExposure = look.exposure;
    this.bright = look.exposure;
    const u = this.grains.points.material.uniforms;
    u.uSand.value = SANDS[land.spec.style].sand;
    u.uShine.value = look.shine;
    u.uLit.value = Math.min(1.1, look.sunPower / 4);
    air.uMurk.value = land.spec.style === "storm" ? 0.0022 : 0;
    this.grains.clear();
    this.fresh = true;
  }

  async stones() {
    if (!this.stone) {
      const [shapes, skin] = await Promise.all([
        shapesOf(this.assets, "stone"),
        this.assets.skin("stone"),
      ]);
      this.stone = shapes;
      this.stoneSkin = skin;
    }
    return { shapes: this.stone, skin: this.stoneSkin as MeshStandardMaterial };
  }

  async beastOf(id: BeastId, far = false) {
    const light = far || this.assets.small;
    const key = light ? `${id}-far` : id;
    let s = this.sources.get(key);
    if (!s) {
      s = await Creature.load(this.assets, id, light);
      this.sources.set(key, s);
    }
    return s;
  }

  /** Everything a ride needs, then the ride itself. */
  async enter(ride: Ride, tell?: (done: number) => void) {
    const { quest, land } = ride;
    await this.loadBasics();
    const wants: Promise<unknown>[] = [this.stones()];
    if (quest.beast) wants.push(this.beastOf(quest.beast));
    if (quest.beast === "tarrow" || quest.friend === "tarrow")
      wants.push(this.beastOf("tarrow", true));
    await Promise.all(wants);
    if (quest.raiders?.length) {
      const [f, skin] = await Promise.all([this.assets.file("raider"), this.assets.skin("raider")]);
      this.raider = { source: skinned(f.scene), material: skin };
    }
    await this.ground(land, LOOKS[quest.light], tell);
    const { shapes, skin } = await this.stones();
    const gear = this.gear as Shapes;
    const gearSkin = this.gearSkin as MeshStandardMaterial;
    this.posts = new Posts(land, shapes, skin, this.level === "low" ? 420 : 640);
    if (land.spec.style === "city") this.posts.risen = 0;
    this.world.add(this.posts.group);
    this.flags = new Flags(ride, gear, gearSkin);
    this.world.add(this.flags.group);
    this.furnish(ride, shapes, skin);
    for (const r of ride.relics) {
      const cairn = new Mesh(gear.get("cairn"), gearSkin);
      cairn.position.set(r.at.x, r.at.y - 1.4, r.at.z);
      cairn.castShadow = cairn.receiveShadow = true;
      const thing = new Mesh(gear.get(r.id), gearSkin);
      thing.position.set(r.at.x, r.at.y - 0.12, r.at.z);
      thing.scale.setScalar(1.7);
      const light = beacon("#ffd58a");
      light.position.set(r.at.x, r.at.y, r.at.z);
      this.relics.push({ cairn, thing, light });
      this.world.add(cairn, thing, light);
    }
    if (ride.great) {
      for (const _ of ride.great.irons) {
        const iron = new Mesh(gear.get("great"), gearSkin);
        iron.castShadow = iron.receiveShadow = true;
        iron.frustumCulled = false;
        this.irons.push(iron);
        this.world.add(iron);
      }
    }
    if (land.spec.style === "storm") this.world.add(this.wall());
    this.last.ok = false;
    // The friend can come while you ride; its model is on the way.
    if (quest.friend) void this.beastOf(quest.friend).catch(() => {});
    if (ride.great)
      for (const id of Object.keys(BEASTS) as BeastId[]) void this.beastOf(id).catch(() => {});
  }

  /** Things that belong to one ride only: the skull, plates, nets and cables. */
  private furnish(ride: Ride, shapes: Shapes, skin: MeshStandardMaterial) {
    const { land, quest } = ride;
    const put = (
      g: BufferGeometry | undefined,
      material: MeshStandardMaterial,
      places: { x: number; z: number; yaw: number; size: number; up?: number }[],
    ) => {
      if (!g || !places.length) return;
      const mesh = new InstancedMesh(g, material, places.length);
      places.forEach((p, i) => {
        q.setFromAxisAngle(Y, p.yaw);
        m.compose(a.set(p.x, land.height(p.x, p.z) + (p.up ?? 0), p.z), q, b.setScalar(p.size));
        mesh.setMatrixAt(i, m);
      });
      mesh.frustumCulled = false;
      mesh.castShadow = mesh.receiveShadow = true;
      this.world.add(mesh);
    };
    const mid = WORLD / 2;
    if (land.spec.style === "canyon") {
      const at = [WORLD * 0.5, WORLD * 0.97];
      put(
        shapes.get("skull"),
        skin,
        at.map((x, i) => ({
          x,
          z: mid + wayAt("canyon", x) + (i ? -58 : 60),
          yaw: i ? 0.6 : 2.4,
          size: 1.9,
        })),
      );
    }
    if (land.spec.style === "sleeper") {
      const places = [];
      for (let i = 0; i < 46; i++) {
        const x = (i / 46) * WORLD + ((i * 37) % 23);
        const side = i % 2 ? 1 : -1;
        places.push({
          x,
          z: mid + wayAt("open", x) + side * (84 + ((i * 53) % 70)),
          yaw: 0.1 * side + ((i * 7) % 5) * 0.08,
          size: 1.1 + ((i * 29) % 10) * 0.09,
          up: -3.4,
        });
      }
      put(shapes.get("plate"), skin, places);
    }
    if (land.spec.style === "storm" || land.spec.style === "glass") {
      const places = [];
      for (let i = 0; i < 26; i++) {
        const t = i * 2.4;
        const d = 60 + i * 24;
        places.push({
          x: mid + Math.cos(t) * d,
          z: mid + Math.sin(t) * d,
          yaw: t,
          size: 0.8 + (i % 4) * 0.3,
        });
      }
      put(shapes.get("root"), skin, places);
    }
    const nets = (quest.hazards ?? []).filter((h) => h.kind === "net");
    const cables = (quest.hazards ?? []).filter((h) => h.kind === "cable");
    const gear = this.gear as Shapes;
    const gearSkin = this.gearSkin as MeshStandardMaterial;
    put(
      gear.get("net"),
      gearSkin,
      nets.map((h) => ({ x: h.x, z: mid + wayAt("open", h.x) + h.at * 8.5, yaw: 0, size: 1.25 })),
    );
    if (cables.length) {
      put(
        gear.get("pole"),
        gearSkin,
        cables.flatMap((h) =>
          [-1, 1].map((s) => ({ x: h.x, z: mid + wayAt("open", h.x) + s * 17, yaw: 0, size: 1.7 })),
        ),
      );
      for (const h of cables) {
        const z = mid + wayAt("open", h.x);
        const line = new RopeMesh();
        const y = land.broad(h.x, z) + 5.3;
        line.draw(
          a.set(h.x, y + 0.7, z - 17),
          b.set(h.x, y + 0.7, z + 17),
          0.6,
          0,
          0,
          0,
          () => -1e3,
          c.set(h.x - 60, y, z),
        );
        // Rags tied along it, so it can be seen in time.
        const g = sailRag();
        const rags = new InstancedMesh(g, clothMaterial("#b7392b", "#f0d9a0"), 11);
        for (let i = 0; i < 11; i++) {
          const u = (i + 0.5) / 11;
          q.setFromAxisAngle(Y, 0.2);
          m.compose(a.set(h.x, y + 0.6 - Math.sin(u * Math.PI) * 1.2, z - 17 + u * 34), q, one);
          rags.setMatrixAt(i, m);
        }
        rags.frustumCulled = false;
        this.world.add(line.mesh, rags);
      }
    }
  }

  /** The storm's own wall, turning round the eye. */
  private wall() {
    const mat = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      uniforms: { ...air },
      vertexShader: `varying vec2 vUv; varying vec3 vAt; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vAt = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `varying vec2 vUv; varying vec3 vAt; uniform vec3 uMid; ${AIR_HEAD}
        float h(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float nn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); float w = 24.0;
          return mix(mix(h(vec2(mod(i.x, w), i.y)), h(vec2(mod(i.x + 1.0, w), i.y)), f.x), mix(h(vec2(mod(i.x, w), i.y + 1.0)), h(vec2(mod(i.x + 1.0, w), i.y + 1.0)), f.x), f.y); }
        void main(){
          vec2 p = vec2(vUv.x * 24.0 - uTime * 0.16 - vUv.y * 1.4, vUv.y * 3.4 - uTime * 0.05);
          float f = nn(p) * 0.55 + nn(p * 2.0 + 3.0) * 0.28 + nn(p * 4.0 + 7.0) * 0.17;
          float a = smoothstep(0.24, 0.62, f + (1.0 - vUv.y) * 0.34) * (1.0 - smoothstep(0.62, 1.0, vUv.y));
          vec3 col = mix(uHaze * 0.42, uHaze * 1.05, f) + uGlow * 0.12 * f;
          gl_FragColor = vec4(col, a * 0.96);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const g = new CylinderGeometry(760, 640, 330, 64, 1, true);
    g.translate(0, 130, 0);
    const mesh = new Mesh(g, mat);
    mesh.position.set(WORLD / 2, 0, WORLD / 2);
    mesh.frustumCulled = false;
    mesh.renderOrder = 12;
    return mesh;
  }

  private clear() {
    for (const s of this.shown) {
      this.scene.remove(s.creature.mesh);
      s.creature.dispose();
      for (const i of s.irons) this.scene.remove(i);
    }
    for (const y of this.yachts) {
      this.scene.remove(y.group, y.person.mesh);
      y.person.dispose();
      (y.sail.material as MeshStandardMaterial).dispose();
      y.sail.geometry.dispose();
    }
    this.shown = [];
    this.yachts = [];
    this.relics = [];
    this.irons = [];
    this.posts?.dispose();
    this.flags?.dispose();
    this.posts = null;
    this.flags = null;
    const keep = new Set<unknown>([this.gearSkin, this.stoneSkin]);
    const shapes = new Set<unknown>([
      ...(this.gear?.values() ?? []),
      ...(this.stone?.values() ?? []),
    ]);
    for (const o of [...this.world.children]) {
      this.world.remove(o);
      o.traverse((x) => {
        const mesh = x as Mesh;
        if (!mesh.isMesh) return;
        if (!shapes.has(mesh.geometry)) mesh.geometry.dispose();
        for (const mat of [mesh.material].flat()) if (!keep.has(mat)) mat.dispose();
        (mesh as InstancedMesh).dispose?.();
      });
    }
    this.sand?.dispose();
    this.sand = null;
  }

  // --- Every frame -------------------------------------------------------------------------

  /** What just happened, for the eye. */
  react(ride: Ride, e: RideEvent) {
    const { grains } = this;
    const { me, board, land } = ride;
    switch (e.type) {
      case "land": {
        const k = Math.min(1.6, e.hard / 9 + e.air * 0.3);
        grains.throw(
          10 + k * 26,
          me,
          board.vel.x * 0.45,
          2 + k * 2.4,
          board.vel.z * 0.45,
          4 + k * 4,
          0.16,
        );
        grains.puff(3 + k * 5, me, board.vel.x * 0.3, 0.6, board.vel.z * 0.3, 3, 1.3);
        this.shake(e.hard * 0.018);
        break;
      }
      case "crash":
        grains.throw(50, me, board.vel.x * 0.4, 4, board.vel.z * 0.4, 9, 0.2);
        grains.puff(12, me, board.vel.x * 0.2, 1, board.vel.z * 0.2, 5, 1.8);
        this.shake(0.55);
        break;
      case "thrown":
        this.shake(0.5);
        break;
      case "splash":
      case "breach":
      case "dive": {
        const s = this.shown[e.beast];
        const beast = ride.beasts[e.beast];
        if (!s || !beast) break;
        const big = e.type === "splash" ? Math.min(1.5, e.hard / 11) : 0.8;
        for (let i = 0; i < 8; i++) {
          beast.spine(this.f.at, beast.shape.length * (i / 10));
          const w = beast.shape.girth[Math.min(12, i + 1)];
          for (const side of [-1, 1]) {
            a.set(
              this.f.at.x - Math.sin(beast.yaw) * w * side,
              land.height(this.f.at.x, this.f.at.z),
              this.f.at.z + Math.cos(beast.yaw) * w * side,
            );
            grains.throw(
              5 * big,
              a,
              beast.vel.x * 0.35 - Math.sin(beast.yaw) * side * 5,
              5 + big * 5,
              beast.vel.z * 0.35 + Math.cos(beast.yaw) * side * 5,
              5,
              0.34,
              1.3,
            );
            grains.puff(
              1.5 * big,
              a,
              beast.vel.x * 0.25,
              1.6,
              beast.vel.z * 0.25,
              5,
              3.4,
              0.45,
              2.8,
            );
          }
        }
        this.shake(
          big * 0.4 * Math.max(0, 1 - Math.hypot(beast.pos.x - me.x, beast.pos.z - me.z) / 70),
        );
        break;
      }
      case "act":
        this.shake(e.trick === "buck" ? 0.5 : 0.3);
        break;
      case "clench":
        this.shake(0.22);
        break;
      case "spike":
        this.slow = 0.25;
        this.shake(0.6);
        grains.puff(8, me, 0, 2.5, 0, 4, 1.4);
        grains.throw(24, me, 0, 6, 0, 7, 0.16);
        break;
      case "great":
        this.slow = 0.25;
        this.shake(1);
        for (let i = 0; i < 24; i++) {
          const iron = ride.great?.irons[e.n - 1];
          if (iron) grains.puff(1, iron.at, Math.cos(i) * 9, 4, Math.sin(i) * 9, 5, 4.5, 0.5, 3.4);
        }
        break;
      case "snap":
        grains.spark(8, ride.hook, 5);
        this.shake(0.35);
        break;
      case "hook":
        grains.spark(5, ride.ring, 3);
        break;
      case "bump":
        this.shake(e.hard * 0.02);
        break;
      case "bolt":
        this.shake(0.5);
        if (land.spec.style === "storm") {
          this.bolt.strike(e.at.x, e.at.y, e.at.z);
          this.sand?.fuse(this.renderer, e.at.x, e.at.z);
          grains.spark(20, e.at, 14, 0.2);
        }
        for (let i = 0; i < 10; i++)
          grains.throw(5, e.at, Math.cos(i) * 4, 13, Math.sin(i) * 4, 6, 0.3, 1.5);
        grains.puff(9, e.at, 0, 6, 0, 5, 3, 0.5, 2.4);
        break;
      case "capsize":
        grains.puff(16, e.at, 0, 2, 0, 9, 2.6);
        grains.throw(40, e.at, 0, 5, 0, 10, 0.22);
        break;
      case "relic":
        grains.spark(26, me, 6, 0.14);
        break;
      case "flag":
        grains.spark(5, me, 5, 0.1);
        break;
      case "call":
        grains.puff(14, me, 0, 1.5, 0, 12, 3);
        this.shake(0.5);
        break;
      case "hit":
        this.shake(0.8);
        grains.puff(14, me, 0, 2, 0, 9, 3);
        this.posts?.update(land, me.x, me.z, this.facing(), this.half, true);
        break;
      case "past":
        if (e.kind === "gate") {
          this.shake(0.7);
          grains.puff(16, me, 8, 3, 0, 9, 3);
          grains.throw(40, me, 14, 6, 0, 12, 0.34, 1.4);
          this.posts?.update(land, me.x, me.z, this.facing(), this.half, true);
        }
        break;
      case "wake":
      case "quake":
        this.shake(1);
        break;
    }
  }

  shake(k: number) {
    this.jolt = Math.min(1.2, this.jolt + k * (this.reduced ? 0.25 : 1));
  }

  private showBeasts(ride: Ride, dt: number) {
    // A new animal turned up, or the one you called.
    for (let i = 0; i < ride.beasts.length; i++) {
      const beast = ride.beasts[i];
      const old = this.shown[i];
      if (old && old.beast === beast) continue;
      if (old) {
        this.scene.remove(old.creature.mesh, ...old.irons);
        old.creature.dispose();
      }
      const id = beast.shape.id;
      const plainOne = this.assets.small || (!!beast.place && id === "tarrow");
      const got = this.sources.get(plainOne ? `${id}-far` : id);
      if (!got) {
        delete this.shown[i];
        continue;
      }
      const size = beast.shape.length / BEASTS[id].length;
      const creature = new Creature(got.source, got.material, id, undefined, size);
      this.scene.add(creature.mesh);
      const irons = beast.shape.spikes.map(() => {
        const iron = new Mesh(this.gear?.get("spike"), this.gearSkin as MeshStandardMaterial);
        iron.matrixAutoUpdate = false;
        iron.castShadow = true;
        this.scene.add(iron);
        return iron;
      });
      this.shown[i] = { creature, beast, irons, nose: new Vector3(), tail: new Vector3() };
    }
    while (this.shown.length > ride.beasts.length) {
      const old = this.shown.pop();
      if (!old) continue;
      this.scene.remove(old.creature.mesh, ...old.irons);
      old.creature.dispose();
    }
    this.shown.forEach((s, i) => {
      if (!s) return;
      const { beast } = s;
      const far = Math.hypot(beast.pos.x - this.eye.x, beast.pos.z - this.eye.z);
      s.creature.mesh.visible = beast.depth < 0.97 || beast.flying;
      s.creature.mesh.castShadow = far < 90;
      s.creature.pose(
        beast,
        dt,
        beast.mood === "swim" || beast.mood === "winded" || beast.mood === "free" ? ride.me : null,
        beast.mood === "free" || beast.mood === "tame" ? 1 : 0,
        ride.time,
      );
      s.irons.forEach((iron, k) => {
        iron.visible = beast.iron[k] && s.creature.mesh.visible;
        if (!iron.visible) return;
        const spike = beast.shape.spikes[k];
        const working = ride.mode === "heave" && ride.on === i && beast.next === k;
        const out = working ? ride.out * 0.85 : 0;
        beast.skin(this.f.at, this.f, spike.s, spike.a, 0);
        beast.skin(c as never, this.f, spike.s, spike.a, 0);
        const th = spike.a * 1.15;
        // Straight up out of the hide, leaning a little back, rocking as it's hauled.
        const rock = working
          ? Math.sin(ride.time * 21) * 0.05 * (ride.held ? 1 : 0.2) - ride.out * 0.18
          : 0;
        const { fwd, up, right } = this.f;
        a.set(
          up.x * Math.cos(th) + right.x * Math.sin(th),
          up.y * Math.cos(th) + right.y * Math.sin(th),
          up.z * Math.cos(th) + right.z * Math.sin(th),
        );
        a.x -= fwd.x * (0.16 - rock);
        a.y -= fwd.y * (0.16 - rock);
        a.z -= fwd.z * (0.16 - rock);
        a.normalize();
        b.set(fwd.x, fwd.y, fwd.z).cross(a).normalize();
        const x = new Vector3().crossVectors(a, b);
        iron.matrix.makeBasis(x, a, b);
        iron.matrix.setPosition(
          c.x + a.x * (out - 1.38),
          c.y + a.y * (out - 1.38),
          c.z + a.z * (out - 1.38),
        );
        iron.matrixWorldNeedsUpdate = true;
      });
      this.plough(ride, s, dt);
    });
  }

  /** What a beast does to the sand it swims through. */
  private plough(ride: Ride, s: Shown, dt: number) {
    const { beast } = s;
    const { shape } = beast;
    beast.spine(this.f.at, shape.length * 0.16);
    a.set(this.f.at.x, this.f.at.y, this.f.at.z);
    beast.spine(this.f.at, shape.length * 0.82);
    b.set(this.f.at.x, this.f.at.y, this.f.at.z);
    const far = Math.hypot(a.x - ride.me.x, a.z - ride.me.z);
    const jumped = a.distanceToSquared(s.nose) > 60;
    const wide = Math.max(...shape.girth);
    if (!jumped && far < 74 && dt > 0) {
      const on = !beast.flying;
      if (on) {
        // A wedge, opening from the nose to the shoulders, so nothing starts with a square edge.
        const mx = beast.vel.x * dt * 1.15;
        const mz = beast.vel.z * dt * 1.15;
        for (const [at, open] of WEDGE) {
          beast.spine(this.f.at, shape.length * at);
          const { x, z } = this.f.at;
          const w = wide * open * 1.45;
          if (beast.depth > 0.3)
            this.trails.stamp(x - mx, z - mz, x, z, w, 1.7 * beast.depth * open, 0.15, 0.75 * open);
          else this.trails.stamp(x - mx, z - mz, x, z, w, -0.5 * open, 0.85 * open, 0.9 * open);
        }
      }
      const floor = ride.land.height(b.x, b.z);
      if (b.y < floor + 2.5 && s.tail.distanceToSquared(b) < 60)
        this.trails.stamp(
          s.tail.x,
          s.tail.z,
          b.x,
          b.z,
          wide * 1.25,
          beast.depth > 0.5 ? -0.25 : -0.6,
          0.45,
          0.95,
        );
    }
    s.nose.copy(a);
    s.tail.copy(b);
    if (beast.flying || far > 130 || beast.speed < 2) return;
    // Sand rolls off its shoulders and hangs behind it.
    const k = (beast.speed / 18) * dt * 60;
    for (const side of [-1, 1]) {
      const u = 0.12 + Math.random() * 0.5;
      beast.spine(this.f.at, shape.length * u);
      const w = wide * (0.75 + Math.random() * 0.3);
      c.set(
        this.f.at.x - Math.sin(beast.yaw) * w * side,
        0,
        this.f.at.z + Math.cos(beast.yaw) * w * side,
      );
      c.y = ride.land.height(c.x, c.z) + 0.3;
      if (Math.random() < 0.5 * k)
        this.grains.puff(
          1,
          c,
          beast.vel.x * 0.3 - Math.sin(beast.yaw) * side * 2.5,
          0.9,
          beast.vel.z * 0.3 + Math.cos(beast.yaw) * side * 2.5,
          2.4,
          1.9,
          0.3,
          2.1,
        );
      this.grains.throw(
        0.8 * k * (1 - beast.depth * 0.6),
        c,
        beast.vel.x * 0.45 - Math.sin(beast.yaw) * side * 3.4,
        3,
        beast.vel.z * 0.45 + Math.cos(beast.yaw) * side * 3.4,
        3,
        0.26,
        0.9,
      );
    }
  }

  private showYachts(ride: Ride, dt: number) {
    ride.raiders.forEach((r, i) => {
      let y = this.yachts[i];
      if (!y && this.raider && this.gear) {
        const group = new Group();
        const hull = new Mesh(this.gear.get("yacht"), this.gearSkin as MeshStandardMaterial);
        const sail = new Mesh(sailGeometry(), clothMaterial("#7d2420", "#1f1a18", 0.75));
        hull.castShadow = sail.castShadow = true;
        hull.receiveShadow = true;
        group.add(hull, sail);
        const person = new Person(this.raider.source, this.raider.material);
        this.scene.add(group, person.mesh);
        y = this.yachts[i] = { group, sail, person, dust: 0 };
      }
      if (!y) return;
      y.group.visible = y.person.mesh.visible = !r.gone;
      if (r.gone) return;
      ride.land.normal(this.f.up, r.pos.x, r.pos.z);
      a.set(this.f.up.x, this.f.up.y, this.f.up.z);
      b.set(Math.cos(r.yaw), 0, Math.sin(r.yaw));
      b.addScaledVector(a, -b.dot(a)).normalize();
      c.crossVectors(b, a);
      m.makeBasis(b, a, c).setPosition(r.pos.x, r.pos.y, r.pos.z);
      n.makeRotationX(r.tip * 1.35 * r.tipSide + Math.sin(ride.time * 1.7 + i) * 0.03);
      m.multiply(n);
      y.group.matrixAutoUpdate = false;
      y.group.matrix.copy(m);
      y.group.matrixWorldNeedsUpdate = true;
      const p = y.person.now;
      if (r.over) {
        // Sat in the sand, shaking a fist.
        const t = Math.min(1, r.since);
        void t;
        n.makeTranslation(1.6, -0.35, 3.4 * r.tipSide);
        y.person.root.makeBasis(b, Y, c).setPosition(r.pos.x, r.pos.y, r.pos.z).multiply(n);
        p.hips.set(0, 0.2, 0);
        p.footR.set(0.62, 0.02, 0.2);
        p.footL.set(0.66, 0.02, -0.16);
        p.handR.set(0.32, 1.1 + Math.sin(ride.time * 11) * 0.12, 0.28);
        p.handL.set(-0.3, 0.05, -0.32);
        p.chest.set(0, 0, 0.05);
        const floor = ride.land.height(y.person.root.elements[12], y.person.root.elements[14]);
        y.person.root.elements[13] = floor;
      } else {
        n.makeTranslation(-1.55, 0.88, -0.5 * r.side);
        y.person.root.copy(m).multiply(n);
        const wind = r.winding > 0 ? 1 : 0;
        p.hips.set(0, 0.86, 0);
        p.footR.set(0.2, 0, 0.2);
        p.footL.set(-0.2, 0, -0.2);
        p.handR.set(0.2 - wind * 0.1, 1.15 + wind * 0.9, 0.35 + wind * 0.15);
        p.handL.set(0.45, 1.12, -0.3);
        if (wind)
          p.handR.add(a.set(Math.sin(ride.time * 14) * 0.3, 0, Math.cos(ride.time * 14) * 0.3));
        p.chest.set(-r.side * 0.5, 0, 0.12);
        p.head.set(-r.side * 0.6, 0, 0);
      }
      y.person.apply();
      if (!r.over && dt > 0) {
        for (const side of [-1, 1]) {
          c.set(
            r.pos.x - Math.cos(r.yaw) * 1.2 - Math.sin(r.yaw) * 2.2 * side,
            r.pos.y + 0.1,
            r.pos.z - Math.sin(r.yaw) * 1.2 + Math.cos(r.yaw) * 2.2 * side,
          );
          this.grains.throw(0.5, c, r.vel.x * 0.4, 1.4, r.vel.z * 0.4, 1.5, 0.1, 0.6);
          this.trails.stamp(
            c.x,
            c.z,
            c.x + r.vel.x * dt * 1.4,
            c.z + r.vel.z * dt * 1.4,
            0.3,
            -0.06,
            0.04,
            0.5,
          );
        }
        if (Math.random() < dt * 9)
          this.grains.puff(1, r.pos, r.vel.x * 0.3, 0.6, r.vel.z * 0.3, 2, 1.3, 0.3, 1.5);
      }
    });
  }

  /** The board's own line, and what its edge throws. */
  private carve(ride: Ride, dt: number) {
    const { board, me } = ride;
    const on = ride.mode === "board" && board.grounded;
    if (on && this.last.ok && dt > 0) {
      const slip = Math.min(1, Math.abs(board.skid) / 5);
      this.trails.stamp(
        this.last.x,
        this.last.z,
        me.x,
        me.z,
        0.42 + slip * 0.35,
        -0.075 - board.spray * 0.05,
        0.05 + board.spray * 0.09,
        0.5 + board.spray * 0.4,
        Math.sign(board.skid) * 0.7 * slip,
      );
      const v = board.speed;
      const k = board.spray * dt * 60;
      if (board.spray > 0.12) {
        // A fan off the outside edge.
        const out = Math.sign(board.skid) || Math.sign(-board.lean);
        const rx = -Math.sin(board.yaw) * out;
        const rz = Math.cos(board.yaw) * out;
        a.set(
          me.x - Math.cos(board.yaw) * 0.3 + rx * 0.2,
          me.y + 0.05,
          me.z - Math.sin(board.yaw) * 0.3 + rz * 0.2,
        );
        this.grains.throw(
          3.4 * k,
          a,
          board.vel.x * 0.5 + rx * (3 + v * 0.16),
          1.6 + board.spray * 2.4,
          board.vel.z * 0.5 + rz * (3 + v * 0.16),
          2 + board.spray,
          0.13,
          0.85,
        );
        if (Math.random() < 0.3 * k)
          this.grains.puff(
            1,
            a,
            board.vel.x * 0.3 + rx * 2,
            0.7,
            board.vel.z * 0.3 + rz * 2,
            1.4,
            0.95,
            0.3,
            1.4,
          );
      } else if (v > 8 && Math.random() < v * dt * 0.7) {
        a.set(me.x - Math.cos(board.yaw) * 0.7, me.y + 0.03, me.z - Math.sin(board.yaw) * 0.7);
        this.grains.throw(1, a, board.vel.x * 0.4, 0.9, board.vel.z * 0.4, 1, 0.09, 0.5);
      }
    }
    this.last.x = me.x;
    this.last.z = me.z;
    this.last.ok = on;
  }

  private film(ride: Ride, dt: number) {
    const { me, mode, board } = ride;
    const cam = this.camera;
    const tall = this.portrait ? 1 : 0;
    const beast = ride.beasts[ride.on] ?? ride.beast;
    let back = 7.4 + tall * 1.6;
    let up = 3 + tall * 0.7;
    let way = ride.facing;
    let lookUp = 1.35;
    let lookOn = 6;
    let quick = 5;
    let turnQuick = 3.2;
    let fov = this.portrait ? 74 : 60;
    let lean = 0;
    const speed = board.speed;
    a.set(me.x, me.y, me.z);
    if (mode === "board" || mode === "thrown") {
      way = board.speed > 4 ? Math.atan2(board.vel.z, board.vel.x) : board.yaw;
      let toward = 0;
      let share = 0;
      if (ride.hooked) {
        toward = Math.atan2(ride.ring.z - me.z, ride.ring.x - me.x);
        share = this.portrait ? 0.8 : 0.68;
      } else if (ride.quest.kind === "hunt" && beast && ride.after < 0) {
        toward = Math.atan2(beast.pos.z - me.z, beast.pos.x - me.x);
        share = this.portrait ? 0.82 : 0.6;
      } else if (ride.great && !ride.great.waking) {
        const iron = ride.great.irons[ride.great.n];
        if (iron) {
          toward = Math.atan2(iron.at.z - me.z, iron.at.x - me.x);
          share = 0.4;
        }
      }
      if (share) way += wrapTo(toward - way) * share;
      back += speed * 0.055 + (board.grounded ? 0 : 1);
      up += board.grounded ? 0 : 0.8;
      fov += this.reduced ? 0 : Math.min(13, Math.max(0, speed - 14) * 0.5);
      lean = this.reduced ? 0 : board.lean * 0.045 * Math.min(1, speed / 20);
      if (ride.hooked) lookOn = 9;
    } else if (mode === "back") {
      back = 7.6 + tall * 1.4;
      up = 3.4;
      lookOn = 5;
      turnQuick = 2.4;
    } else if (mode === "heave") {
      // Come round to the side and look up at it.
      const spike = beast?.shape.spikes[beast.next];
      // Stand on the side the iron is on, so nothing on its back comes between.
      if (spike && ride.clock < 0.2 && Math.abs(spike.a) > 0.2) this.side = spike.a > 0 ? -1 : 1;
      way = ride.facing + this.side * (1.0 + Math.min(1, ride.clock * 0.12) * 0.5);
      back = 5.6 + tall * 1.3;
      up = 1.5;
      lookOn = 0.4;
      lookUp = 1.25;
      quick = 3.2;
      turnQuick = 1.8;
    } else if (mode === "glory") {
      way = ride.facing + this.side * 1.35;
      back = 21;
      up = 3.5 + (beast?.flying ? 0 : 3);
      lookOn = 3;
      quick = 2;
      turnQuick = 1.3;
    } else if (mode === "mount") {
      if (ride.great) {
        const iron = ride.great.irons[ride.great.n];
        if (iron) way = Math.atan2(iron.at.z - me.z, iron.at.x - me.x) + 0.62 * this.side;
        back = 15 + tall * 4;
        up = 7.5;
        lookOn = 14;
        lookUp = 3;
        turnQuick = 1.6;
      } else {
        back = 13.5 + tall * 2.5;
        up = 5.6;
        lookOn = 11;
        const under = beast ? beast.depth : 0;
        up += under * 3;
        // Over the rock while you're under it.
        if (ride.quest.hazards?.some((h) => h.kind === "bar" && h.x > me.x - 24 && h.x < me.x + 12))
          up += 8.5;
        fov += this.reduced ? 0 : ride.mount.charge * 7;
      }
    } else if (mode === "vault") {
      back = 8.5;
      up = 3.8;
    } else if (mode === "done") {
      back = 12;
      up = 4;
    }
    if (ride.after >= 0 && mode === "board" && ride.quest.kind === "hunt" && beast) {
      // Riding home beside it.
      way = Math.atan2(beast.pos.z - me.z, beast.pos.x - me.x) * 1 + 0.5;
      back = 11;
      up = 3.2;
      turnQuick = 1.2;
    }
    if (this.fresh) this.heading = way;
    this.heading += wrapTo(way - this.heading) * (1 - Math.exp(-dt * turnQuick));
    const hx = Math.cos(this.heading);
    const hz = Math.sin(this.heading);
    b.set(a.x - hx * back, a.y + up, a.z - hz * back);
    const floor = ride.land.height(b.x, b.z);
    b.y = Math.max(b.y, floor + 1.3);
    // Nothing of the dune between you and the rider.
    const half = ride.land.height((a.x + b.x) / 2, (a.z + b.z) / 2) + 0.9;
    const line = (a.y + 1 + b.y) / 2;
    if (half > line) b.y += (half - line) * 2;
    // Nor of the beast: lift over its back rather than look through it.
    if (mode === "board" || mode === "thrown") {
      for (const o of ride.beasts) {
        if (o.shown < 0.4 || Math.hypot(o.pos.x - b.x, o.pos.z - b.z) > o.shape.length + 12)
          continue;
        for (let k = 1; k < 9; k++) {
          const at = o.spine(this.f.at, o.shape.length * k * 0.105);
          const wide = o.shape.girth[Math.min(12, Math.round(k * 1.26))];
          for (const t of [0, 0.35, 0.65]) {
            // Three spots along the line of sight.
            const d = Math.hypot(b.x + (a.x - b.x) * t - at.x, b.z + (a.z - b.z) * t - at.z);
            const in_ = 1 - d / (wide + 2.2);
            if (in_ <= 0) continue;
            const top = at.y + wide * 0.95 + 1.6;
            const need = (top - (a.y + 1) * t) / (1 - t);
            if (need > b.y) b.y += (need - b.y) * Math.min(1, in_ * 1.6);
          }
        }
      }
      b.y = Math.min(b.y, a.y + 13);
    }
    c.set(a.x + hx * lookOn, a.y + lookUp, a.z + hz * lookOn);
    if (mode === "glory" && beast) c.y += 1;
    if (this.fresh) {
      this.eye.copy(b);
      this.aim.copy(c);
      this.fresh = false;
      this.side = Math.random() < 0.5 ? 1 : -1;
    }
    // Sideways and along at once would lag at speed, so follow the rider and ease the rest.
    const k = 1 - Math.exp(-dt * quick);
    this.eye.x += this.moved.x;
    this.eye.z += this.moved.z;
    this.aim.x += this.moved.x;
    this.aim.z += this.moved.z;
    this.eye.lerp(b, k);
    this.aim.lerp(c, 1 - Math.exp(-dt * quick * 1.8));
    this.eye.y = Math.max(this.eye.y, ride.land.height(this.eye.x, this.eye.z) + 0.9);
    // Never inside an animal, whatever else is wanted.
    for (const o of ride.beasts) {
      if (
        o.shown < 0.4 ||
        Math.hypot(o.pos.x - this.eye.x, o.pos.z - this.eye.z) > o.shape.length + 8
      )
        continue;
      for (let k = 0; k < 10; k++) {
        const at = o.spine(this.f.at, o.shape.length * k * 0.1);
        const neck = o.shape.id === "tarrow" && k < 3;
        const room = (neck ? 2.4 : o.shape.girth[Math.min(12, Math.round(k * 1.2))]) + 1.1;
        const y = at.y + (neck ? 2.6 : 0);
        const dx = this.eye.x - at.x;
        const dy = this.eye.y - y;
        const dz = this.eye.z - at.z;
        const d = Math.hypot(dx, dy, dz);
        if (d >= room) continue;
        this.eye.y += room - d;
        this.eye.x += (dx / Math.max(d, 0.1)) * (room - d) * 0.7;
        this.eye.z += (dz / Math.max(d, 0.1)) * (room - d) * 0.7;
      }
    }
    this.jolt = Math.max(0, this.jolt - dt * 1.7);
    const j = this.jolt * this.jolt;
    const t = ride.time * 31;
    cam.position.copy(this.eye);
    cam.position.x += Math.sin(t * 1.1) * j * 0.45;
    cam.position.y += Math.sin(t * 1.7 + 1) * j * 0.45;
    cam.position.z += Math.sin(t * 1.3 + 2) * j * 0.45;
    cam.up.set(0, 1, 0);
    cam.lookAt(this.aim);
    this.roll += (lean - this.roll) * (1 - Math.exp(-dt * 4));
    cam.rotateZ(this.roll + Math.sin(t * 0.9) * j * 0.03);
    const wide = cam.fov + (fov - cam.fov) * (1 - Math.exp(-dt * 3));
    if (Math.abs(wide - cam.fov) > 0.01) {
      cam.fov = wide;
      cam.updateProjectionMatrix();
    }
    // Under the sand with it: dim and close.
    const under =
      mode === "mount" && beast && !ride.great && ride.mount.rise >= 1
        ? Math.max(0, beast.depth - 0.45) * 1.6
        : 0;
    const base = ride.land.spec.style === "storm" ? 0.0022 : 0;
    air.uMurk.value += (base + under * 0.05 - air.uMurk.value) * (1 - Math.exp(-dt * 6));
  }

  private moved = new Vector3();
  private was = new Vector3();

  /** Draw a ride as it is now, dt seconds after the last time. */
  frame(ride: Ride, dt: number, paint = true) {
    if (this.lost || !this.sand || !this.rider || this.land !== ride.land) return;
    const { me } = ride;
    air.uTime.value = ride.time;
    a.set(me.x, me.y, me.z);
    this.moved.subVectors(a, this.was);
    if (this.moved.lengthSq() > 400 || this.fresh) this.moved.set(0, 0, 0);
    this.was.copy(a);
    if (this.slow < 1) this.slow = Math.min(1, this.slow + dt * (this.slow < 0.5 ? 1.1 : 2.2));

    this.showBeasts(ride, dt);
    this.showYachts(ride, dt);
    this.rider.pose(ride, dt);
    this.carve(ride, dt);
    this.film(ride, dt);

    // Rope and hook.
    const { rope } = this;
    const on = !!ride.hooked || (!!ride.great?.towing && ride.mode === "mount");
    rope.mesh.visible = on;
    if (this.hook) this.hook.visible = on;
    if (on && this.hook) {
      const to = b.set(ride.hook.x, ride.hook.y, ride.hook.z);
      if (ride.great?.towing) {
        const g = ride.great.irons[ride.great.n];
        const h = 15.5;
        to.set(
          g.at.x + Math.cos(g.yaw) * Math.sin(g.tilt) * h,
          ride.land.height(g.at.x, g.at.z) + Math.cos(g.tilt) * h - 2,
          g.at.z + Math.sin(g.yaw) * Math.sin(g.tilt) * h,
        );
      }
      const from = this.rider.hand;
      const tight = ride.great?.towing
        ? ride.held
          ? 1
          : 0.4
        : ride.rope.held
          ? Math.min(1, ride.rope.tension / 14)
          : 0;
      rope.draw(
        from,
        to,
        ride.rope.held ? ride.rope.slack : 1.5,
        tight,
        ride.rope.strain,
        dt,
        (x, z) => ride.land.height(x, z),
        this.eye,
      );
      this.hook.position.copy(to);
      c.subVectors(to, from);
      this.hook.rotation.set(
        0,
        -Math.atan2(c.z, c.x),
        Math.atan2(c.y, Math.hypot(c.x, c.z)),
        "YZX",
      );
    }
    // Scarf: the wind is mostly your own speed.
    this.rider.person.spot(a, "chest", -0.1, 0.2, 0);
    const rush = Math.max(dt, 0.016);
    b.set(2.5 - this.moved.x / rush, -this.moved.y / rush, 1.2 - this.moved.z / rush).clampLength(
      0,
      26,
    );
    this.scarf.step(a, b.x, b.y, b.z, ride.time, dt, (x, z) => ride.land.height(x, z));

    ride.relics.forEach((r, i) => {
      const s = this.relics[i];
      if (!s) return;
      s.thing.visible = s.light.visible = !r.got;
      s.thing.rotation.y = ride.time * 0.8;
      const far = Math.hypot(r.at.x - me.x, r.at.z - me.z);
      (s.light.material as ShaderMaterial).uniforms.uPower.value =
        Math.min(1, Math.max(0, (far - 6) / 30)) * 0.55;
    });
    if (ride.great) {
      ride.great.irons.forEach((g, i) => {
        const iron = this.irons[i];
        if (!iron) return;
        iron.position.set(
          g.at.x,
          ride.land.height(g.at.x, g.at.z) +
            (g.out ? 0.5 : ride.great?.towing && ride.great.n === i ? ride.out * 2.5 : 0),
          g.at.z,
        );
        c.set(Math.sin(g.yaw), 0, -Math.cos(g.yaw));
        iron.quaternion.setFromAxisAngle(c, -g.tilt);
      });
    }
    this.marks.update(ride);
    const flash = this.bolt.step(dt);
    this.renderer.toneMappingExposure = this.bright * (1 + flash * (this.reduced ? 0.25 : 1.3));
    if (this.posts) {
      if (this.posts.risen < 1) {
        // The wind turns, and there are roofs.
        this.posts.risen = Math.min(1, ride.time / 11);
        this.posts.update(ride.land, me.x, me.z, this.facing(), this.half, true);
        if (Math.random() < 0.5) {
          a.set(me.x + 40 + Math.random() * 90, 0, me.z + (Math.random() - 0.5) * 150);
          a.y = ride.land.height(a.x, a.z);
          this.grains.puff(1, a, -5, 1.5, 2, 6, 6, 0.4, 3);
        }
      } else this.posts.update(ride.land, me.x, me.z, this.facing(), this.half);
    }
    if (ride.land.spec.style === "storm" && dt > 0) {
      for (let i = 0; i < 2; i++) {
        a.set(this.eye.x + (Math.random() - 0.5) * 60, 0, this.eye.z + (Math.random() - 0.5) * 60);
        a.y = ride.land.height(a.x, a.z) + Math.random() * 3;
        this.grains.puff(0.3, a, -12, 0.3, 9, 3, 2.4, 0.22, 1.4);
      }
    }
    if (ride.great?.waking && dt > 0) {
      // The wave you're running from.
      for (let i = 0; i < 5; i++) {
        a.set(ride.great.waveX + Math.random() * 6, 0, me.z + (Math.random() - 0.5) * 90);
        a.y = ride.land.height(a.x, a.z) + 2;
        this.grains.puff(0.8, a, 20, 7, 0, 7, 6, 0.6, 1.8);
      }
    }
    if (paint) this.draw(ride.land, me.x, me.y, me.z, dt);
    else this.grains.step(dt, 3, 1.4);
  }

  /** The way the camera looks. */
  facing(): Vector3 {
    return this.camera.getWorldDirection(toward);
  }

  /** How far to either side of straight ahead the picture reaches, in radians. */
  get half(): number {
    const { fov, aspect } = this.camera;
    return Math.atan(Math.tan((fov * Math.PI) / 360) * Math.max(0.3, aspect));
  }

  /** The last part of any frame: trails, light, and the draw itself. */
  draw(land: Land, x: number, y: number, z: number, dt: number) {
    void land;
    const { renderer } = this;
    renderer.info.reset();
    this.grains.step(dt, 3, 1.4);
    this.grains.points.material.uniforms.uScale.value =
      (renderer.domElement.height / 2 / Math.tan((this.camera.fov * Math.PI) / 360)) * 1;
    this.trails.step(renderer, x, z, dt);
    // Shadows follow you, in whole steps of their own dots, or they'd shimmer.
    const dot = 80 / Math.max(256, QUALITY[this.level].shadow);
    a.set(Math.round(x / dot) * dot, y, Math.round(z / dot) * dot);
    this.sun.target.position.copy(a);
    this.sun.position.copy(a).addScaledVector(air.uSun.value, 120);
    this.sand?.update(this.camera.position, x, z, this.facing(), this.half);
    renderer.render(this.scene, this.camera);
  }

  /** Give way a step if frames have been slow for a while. Call with the real time between frames. */
  watchSpeed(real: number) {
    if (real > 0.4) return;
    this.waited += real;
    if (real > 1 / 38) this.slowFrames += real;
    if (this.waited < 3) return;
    const bad = this.slowFrames / this.waited;
    this.waited = this.slowFrames = 0;
    if (bad < 0.55) return;
    if (this.ratio > 0.72) {
      this.ratio *= 0.85;
      this.size();
    } else if (this.level !== "low") {
      const next: Level = this.level === "high" ? "medium" : "low";
      this.setLevel(next);
      this.onSlower?.(next);
    }
  }

  /** Where something is on the screen, in 0..1, or null when it's behind you. */
  onScreen(p: { x: number; y: number; z: number }, o: { x: number; y: number }): boolean {
    a.set(p.x, p.y, p.z).project(this.camera);
    o.x = a.x * 0.5 + 0.5;
    o.y = 0.5 - a.y * 0.5;
    return a.z < 1;
  }

  /** Start the next picture from a clean cut. */
  cut() {
    this.fresh = true;
  }

  get cost(): Cost {
    const i = this.renderer.info;
    return {
      calls: i.render.calls,
      triangles: i.render.triangles,
      textures: this.assets.bytes,
      pixels: this.renderer.domElement.width * this.renderer.domElement.height,
    };
  }

  dispose() {
    this.clear();
    this.watching.disconnect();
    const el = this.renderer.domElement;
    el.removeEventListener("webglcontextlost", this.onLost);
    el.removeEventListener("webglcontextrestored", this.onBack);
    this.rider?.person.dispose();
    this.rope.dispose();
    this.scarf.dispose();
    this.grains.dispose();
    this.marks.dispose();
    this.bolt.dispose();
    this.trails.dispose();
    this.sky.dispose();
    this.sun.shadow.map?.dispose();
    for (const s of this.sources.values()) s.material.dispose();
    for (const g of [...(this.gear?.values() ?? []), ...(this.stone?.values() ?? [])]) g.dispose();
    this.assets.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    el.remove();
  }
}

export function skinned(scene: { traverse: (f: (o: unknown) => void) => void }): SkinnedMesh {
  let found: SkinnedMesh | undefined;
  scene.traverse((o) => {
    if ((o as SkinnedMesh).isSkinnedMesh) found = o as SkinnedMesh;
  });
  if (!found) throw new Error("No skeleton in this model");
  return found;
}

function wrapTo(x: number) {
  return Math.atan2(Math.sin(x), Math.cos(x));
}

/** A strip of cloth, hanging. */
function sailRag() {
  const g = new PlaneGeometry(1.1, 0.42, 6, 2);
  g.translate(0.55, 0, 0);
  g.rotateZ(-Math.PI / 2);
  return g;
}
