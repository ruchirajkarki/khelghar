/**
 * Draws one Game: the town at three sizes, everyone in it, and what their
 * moving about stirs up. It reads the game and never changes it.
 */
import {
  ATTIC,
  BAKERY,
  CAROUSEL,
  type Game,
  type GameEvent,
  GUTTER_WATER,
  HAND,
  HUGE,
  MODEL,
  NORMAL,
  type Size,
  TINY,
  topAt,
} from "@khelghar/big-little";
import * as THREE from "three";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { KTX2Loader } from "three/addons/loaders/KTX2Loader.js";
import { Eye } from "./camera";
import { Folk } from "./folk";
import { MOODS, type Mood } from "./look";
import { makeShared, type Shared, townMaterial } from "./material";
import { loadPieces, makePuppet, type Piece, type Puppet } from "./pieces";
import { bend, type Doing, poseCat, poseGull, poseHorse, Walker } from "./puppets";
import { type Level, QUALITY } from "./quality";
import { Specks } from "./specks";
import { Waters } from "./water";

const MODELS = "/models/big-little/";
const LAYERS = "/textures/big-little/";

interface Chunk {
  name: string;
  kind: string;
  mesh: THREE.Mesh;
  levels: THREE.BufferGeometry[];
  box: THREE.Box3;
  at: number;
}

/** What each chapter needs before it starts, beyond the town itself. */
const CAST: Record<string, string[]> = {
  whistle: [
    "juno",
    "parcel",
    "mimms",
    "trike",
    "bell",
    "whistle",
    "leaf",
    "toyarch",
    "toywall",
    "pebble",
    "barrel",
  ],
  bakery: [
    "juno",
    "mimms",
    "cat",
    "bakerydoor",
    "catflap",
    "major",
    "cake",
    "rollingpin",
    "bakerydoor",
    "catflap",
    "key",
  ],
  clock: [
    "juno",
    "mimms",
    "gull",
    "cockerel",
    "washing",
    "crownwheel",
    "greatwheel",
    "peg",
    "bob",
    "clockhands",
    "pebble",
  ],
  harbour: [
    "juno",
    "mimms",
    "duck",
    "duckflat",
    "bottle0",
    "bottle1",
    "bottle2",
    "fishingboat0",
    "fishingboat1",
    "fishingboat2",
    "paperboat",
    "rib",
    "squeaker",
  ],
  fair: [
    "juno",
    "mimms",
    "horse",
    "engine",
    "wagon0",
    "wagon1",
    "wagon2",
    "wagon3",
    "banner0",
    "banner1",
    "banner2",
    "banner3",
    "trunks",
    "handle",
    "carousel",
    "barrel",
  ],
  ending: [
    "juno",
    "mimms",
    "bell",
    "cake",
    "fishingboat0",
    "fishingboat1",
    "fishingboat2",
    "clockhands",
    "carousel",
    "parcel",
  ],
  model: ["juno", "mimms", "anchor", "innsign", "lighthousetoy", "modeltable", "bell", "cake"],
};
const ROOMS: Record<string, string[]> = {
  whistle: ["gutter"],
  bakery: ["room_bakery"],
  clock: ["room_clock"],
  harbour: ["cove", "shore", "room_duck"],
  fair: ["shore"],
  ending: ["shore"],
  model: ["room_attic", "gutter"],
};
const FOLK = ["constable", "baker", "nan", "carter", "girl"];

export class WorldView {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly eye = new Eye();
  readonly shared: Shared = makeShared();
  specks: Specks;
  private waters = new Waters();
  private ktx: KTX2Loader;
  private chunks: Chunk[] = [];
  private models = new Map<string, Piece>();
  private busy = new Map<string, Promise<void>>();
  private skin: THREE.MeshStandardMaterial;
  private stone: THREE.MeshStandardMaterial;
  private sky: THREE.Mesh;
  private skies = new Map<string, { dome: THREE.Texture; env: THREE.Texture }>();
  private sun = new THREE.DirectionalLight("#fff", 3);
  private lamp = new THREE.PointLight("#ffb765", 0, 14, 1.8);
  private lampB = new THREE.PointLight("#ffb765", 0, 14, 1.8);
  private juno: Walker | null = null;
  private town = new THREE.Group();
  private stage = new THREE.Group();
  private folk: Folk | null = null;
  private level: Level;
  private quality = QUALITY.medium;
  private game: Game | null = null;
  private mood: Mood = MOODS.morning;
  private motionMesh = new Map<number, THREE.Object3D>();
  private buttons: THREE.InstancedMesh | null = null;
  private buttonGone = new Set<number>();
  private thingMesh = new Map<string, { obj: THREE.Object3D; model: string; s: number }>();
  private rival: { model: string; puppet: Puppet; walker?: Walker; seat?: Walker } | null = null;
  private cat: Puppet | null = null;
  private mount: { model: string; obj: THREE.Object3D; puppet?: Puppet } | null = null;
  private litter: THREE.InstancedMesh | null = null;
  private hand: THREE.Group | null = null;
  private shadowSpot: THREE.Mesh;
  private ringMesh: THREE.Mesh;
  private pocket: THREE.Group | null = null;
  private tableModel: THREE.Group | null = null;
  private t = 0;
  private steps = 0;
  private blow = 0;
  private land = 0;
  private cheer = 0;
  private flap = 0;
  private catPhase = 0;
  private gallop = 0;
  private steamAt = 0;
  private tmp = new THREE.Object3D();
  private white = new THREE.Color(1, 1, 1);
  private size = new THREE.Vector2();
  private gone = false;
  private frame = 0;
  lost = false;

  constructor(
    readonly canvas: HTMLCanvasElement,
    level: Level,
  ) {
    this.level = level;
    this.quality = QUALITY[level];
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: this.quality.smooth,
      powerPreference: "high-performance",
    });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.info.autoReset = false;
    this.ktx = new KTX2Loader()
      .setTranscoderPath("/basis/")
      .detectSupport(this.renderer)
      .setWorkerLimit(2);
    this.stone = townMaterial(this.shared, this.quality.fine);
    this.skin = this.stone;
    this.specks = new Specks(this.quality.specks);
    this.sky = new THREE.Mesh(
      new THREE.SphereGeometry(800, 32, 20),
      new THREE.MeshBasicMaterial({
        side: THREE.BackSide,
        fog: false,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    this.sky.renderOrder = -1;
    this.sky.frustumCulled = false;
    this.scene.fog = new THREE.FogExp2("#c9d8e2", 0.004);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.setScalar(this.quality.shadow);
    this.shadowSpot = new THREE.Mesh(
      new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { uA: { value: 0 }, uC: { value: new THREE.Color("#05070c") } },
        vertexShader:
          "varying vec2 p; void main() { p = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
        fragmentShader:
          "varying vec2 p; uniform float uA; uniform vec3 uC; void main() { float d = length(p); gl_FragColor = vec4(uC, uA * smoothstep(1.0, 0.72, d)); }",
      }),
    );
    this.shadowSpot.visible = false;
    this.shadowSpot.renderOrder = 3;
    this.ringMesh = new THREE.Mesh(
      new THREE.RingGeometry(0.86, 1, 64).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: "#fff1cf",
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    this.ringMesh.visible = false;
    this.ringMesh.renderOrder = 3;
    this.scene.add(
      this.sky,
      this.sun,
      this.sun.target,
      this.lamp,
      this.lampB,
      this.town,
      this.stage,
      this.waters.sea,
      this.waters.gutter,
      this.specks.points,
      this.shadowSpot,
      this.ringMesh,
    );
    canvas.addEventListener("webglcontextlost", this.onLost);
    canvas.addEventListener("webglcontextrestored", this.onBack);
  }

  private onLost = (e: Event) => {
    e.preventDefault();
    this.lost = true;
  };
  private onBack = () => {
    this.lost = false;
    // Textures went with the context; ask for the skies' light again.
    for (const s of this.skies.values()) s.env.dispose();
    this.skies.clear();
    if (this.game) void this.setMood(this.mood);
  };

  // --- Loading -----------------------------------------------------------------

  private async file(name: string) {
    let p = this.busy.get(name);
    if (!p) {
      p = loadPieces(`${MODELS}${name}.bin`).then((pieces) => {
        if (this.gone) return;
        for (const q of pieces) {
          if (q.head.kind === "model") this.models.set(q.head.name, q);
          else this.addChunk(q);
        }
      });
      p.catch(() => this.busy.delete(name));
      this.busy.set(name, p);
    }
    return p;
  }

  private houses = new Map<string, Chunk>();
  private addChunk(q: Piece) {
    const { head } = q;
    if (head.lod !== undefined) {
      const was = this.houses.get(head.name);
      if (was) {
        was.levels[head.lod] = q.levels[0];
        if (head.lod === 0) was.box = q.levels[0].boundingBox as THREE.Box3;
        return;
      }
    }
    const mesh = new THREE.Mesh(q.levels[0], this.stone);
    mesh.castShadow = head.kind !== "far" && head.name !== "land";
    mesh.receiveShadow = head.kind !== "far";
    mesh.matrixAutoUpdate = false;
    const c: Chunk = {
      name: head.name,
      kind: head.kind,
      mesh,
      levels: head.lod !== undefined ? [] : q.levels,
      box: q.levels[0].boundingBox as THREE.Box3,
      at: 0,
    };
    if (head.lod !== undefined) {
      c.levels[head.lod] = q.levels[0];
      this.houses.set(head.name, c);
    }
    this.chunks.push(c);
    this.town.add(mesh);
  }

  private async texture(name: string): Promise<THREE.CompressedArrayTexture> {
    const t = (await this.ktx.loadAsync(`${LAYERS}${name}.ktx2`)) as THREE.CompressedArrayTexture;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = this.level === "low" ? 1 : 4;
    return t;
  }

  private async surfaces(big: boolean) {
    const n = big ? 1024 : 512;
    const [colour, relief] = await Promise.all([
      this.texture(`colour-${n}`),
      this.texture(`relief-${n}`),
    ]);
    if (this.gone) {
      colour.dispose();
      relief.dispose();
      return;
    }
    const [a, b] = [this.shared.uColour.value, this.shared.uRelief.value];
    this.shared.uColour.value = colour;
    this.shared.uRelief.value = relief;
    a?.dispose();
    b?.dispose();
  }

  /** Everything the first moments need. `tell` hears how far along it is, 0 to 1. */
  async prepare(chapter: string, light: keyof typeof MOODS, tell: (share: number) => void) {
    const jobs = [
      this.shared.uColour.value ? Promise.resolve() : this.surfaces(false),
      this.file("town"),
      this.setMood(MOODS[light]),
      ...(ROOMS[chapter] ?? ["gutter"]).map((n) => this.file(n)),
      ...(CAST[chapter] ?? CAST.whistle).map((n) => this.file(n)),
    ];
    let done = 0;
    await Promise.all(
      jobs.map((j) =>
        j.then(() => {
          done++;
          tell(done / jobs.length);
        }),
      ),
    );
    // The rest arrives while playing.
    void Promise.allSettled([
      ...[
        "near",
        "shore",
        "gutter",
        "cove",
        "room_bakery",
        "gull",
        "carousel",
        "buoy",
        ...FOLK,
      ].map((n) => this.file(n)),
      this.quality.big ? this.surfaces(true) : Promise.resolve(),
    ]).then(() => {
      if (this.game && !this.gone) this.dress();
    });
  }

  private async setMood(mood: Mood) {
    this.mood = mood;
    let s = this.skies.get(mood.sky);
    if (!s) {
      const [dome, hdr] = await Promise.all([
        new THREE.TextureLoader().loadAsync(`${LAYERS}sky-${mood.sky}.webp`),
        new HDRLoader().loadAsync(`${LAYERS}light-${mood.sky}.hdr`),
      ]);
      if (this.gone) return;
      dome.colorSpace = THREE.SRGBColorSpace;
      hdr.mapping = THREE.EquirectangularReflectionMapping;
      const pm = new THREE.PMREMGenerator(this.renderer);
      const env = pm.fromEquirectangular(hdr).texture;
      pm.dispose();
      hdr.dispose();
      s = { dome, env };
      this.skies.set(mood.sky, s);
    }
    if (mood !== this.mood) return;
    const m = this.sky.material as THREE.MeshBasicMaterial;
    m.map = s.dome;
    m.color.setScalar(mood.dim);
    m.needsUpdate = true;
    this.sky.rotation.y = mood.turn;
    this.scene.environment = s.env;
    this.scene.environmentRotation.set(0, mood.turn, 0);
    this.scene.environmentIntensity = mood.air;
    (this.scene.fog as THREE.FogExp2).color.set(mood.haze);
    (this.scene.fog as THREE.FogExp2).density = mood.thick;
    this.sun.color.set(mood.colour);
    this.sun.intensity = mood.power;
    this.renderer.toneMappingExposure = mood.exposure;
    this.shared.uGlow.value = mood.glow;
    this.shared.uWet.value = mood.wet;
    this.waters.set(mood, mood.sky === "cloud");
  }

  // --- Putting a chapter on the stage -----------------------------------------------

  play(game: Game) {
    this.clearStage();
    this.game = game;
    this.buttonGone.clear();
    this.dress();
    this.eye.snap(game);
    if (game.cut) this.eye.yaw = game.hero.face + Math.PI;
  }

  private clearStage() {
    for (const o of [...this.stage.children]) {
      this.stage.remove(o);
      o.traverse((q) => {
        const s = q as THREE.SkinnedMesh;
        if (s.isSkinnedMesh) s.skeleton.dispose();
        const i = q as THREE.InstancedMesh;
        if (i.isInstancedMesh) i.dispose();
      });
    }
    this.motionMesh.clear();
    this.thingMesh.clear();
    this.rival = null;
    this.cat = null;
    this.mount = null;
    this.juno = null;
    this.folk = null;
    this.buttons = null;
    this.litter = null;
    this.hand = null;
    this.tableModel = null;
  }

  /** A plain copy of a model, or null while it's still on its way. */
  model(name: string, level = 0): THREE.Mesh | null {
    const p = this.models.get(name);
    if (!p) {
      void this.file(name).catch(() => {});
      return null;
    }
    const m = new THREE.Mesh(p.levels[Math.min(level, p.levels.length - 1)], this.stone);
    m.castShadow = m.receiveShadow = true;
    return m;
  }
  puppet(name: string, level = 0): Puppet | null {
    const p = this.models.get(name);
    if (!p?.head.rig) {
      if (!p) void this.file(name).catch(() => {});
      return null;
    }
    return makePuppet(p, this.skin, level);
  }

  private dress() {
    const g = this.game;
    if (!g) return;
    if (!this.juno) {
      const p = this.puppet("juno");
      if (p) {
        this.juno = new Walker(p);
        this.stage.add(p.root);
      }
    }
    if (!this.folk && FOLK.every((n) => this.models.has(n)))
      this.folk = new Folk(this, this.stage, g.chapter.id);
    for (const [i, m] of g.motions.entries()) {
      if (this.motionMesh.has(i)) continue;
      const o = this.model(m.m);
      if (o) {
        this.motionMesh.set(i, o);
        this.stage.add(o);
      }
    }
    if (g.chapter.id === "clock" && !this.stage.getObjectByName("greatwheel")) {
      const o = this.model("greatwheel");
      if (o) {
        o.name = "greatwheel";
        o.position.set(-0.55, 21.25, -72.97);
        this.stage.add(o);
      }
    }
    this.furnish(g);
    if (!this.buttons) this.buttons = this.makeButtons(g);
    if (g.chapter.id === "model" && !this.tableModel) this.tableModel = this.makeTable();
  }

  /** What stands in town unless this chapter's story says otherwise. */
  private furnish(g: Game) {
    const id = g.chapter.id;
    const put = (name: string, model: string, x: number, y: number, z: number, turn = 0) => {
      if (this.stage.getObjectByName(name)) return null;
      const o = this.model(model);
      if (!o) return null;
      o.name = name;
      o.position.set(x, y, z);
      o.rotation.y = turn;
      this.stage.add(o);
      return o;
    };
    put("door", "bakerydoor", -7.1, 1.2, -0.68);
    put("flap", "catflap", -6.5, 1.47, -0.64);
    if (id !== "whistle" && id !== "wander" && id !== "ending" && id !== "title")
      put("bell", "bell", 0, 3.72, 27.5);
    if (id !== "clock" && id !== "ending") put("hands", "clockhands", 0, 22.2, -69.1);
    if (id !== "harbour" && id !== "ending")
      for (const [i, x, z] of [
        [0, -36, 40],
        [1, 20, 44],
        [2, -8, 46],
      ])
        put(`moored${i}`, `fishingboat${i}`, x, 0, z, i * 0.7);
    if (!this.stage.getObjectByName("horses")) {
      const p = this.models.get("horse");
      if (!p) void this.file("horse").then(() => this.game && this.dress());
      else {
        const m = new THREE.InstancedMesh(p.levels[1], this.stone, 8);
        m.name = "horses";
        m.frustumCulled = false;
        m.castShadow = true;
        this.stage.add(m);
      }
    }
  }

  private drawFurniture(g: Game) {
    const door = this.stage.getObjectByName("door");
    if (door) {
      const open = g.town.build.shapes.some((s) => s.tag === "bakerydoor" && s.off);
      door.rotation.y += ((open ? -1.75 : 0) - door.rotation.y) * 0.08;
    }
    const flap = this.stage.getObjectByName("flap");
    if (flap && door) {
      flap.visible = Math.abs(door.rotation.y) < 0.05;
      const near =
        Math.abs(g.hero.x + 6.5) < 0.4 && Math.abs(g.hero.z + 0.68) < 0.3 && g.hero.y < 1.6;
      flap.rotation.x +=
        ((near ? 1.2 * Math.sign(g.hero.vz || -1) : 0.06 * Math.sin(this.t * 1.1)) -
          flap.rotation.x) *
        (near ? 0.4 : 0.09);
    }
    for (let i = 0; i < 3; i++) {
      const b = this.stage.getObjectByName(`moored${i}`);
      if (b)
        b.rotation.set(
          0.03 * Math.sin(this.t * 1.1 + i),
          b.rotation.y,
          0.045 * Math.sin(this.t * 0.9 + i * 2),
        );
    }
    const horses = this.stage.getObjectByName("horses") as THREE.InstancedMesh | undefined;
    if (!horses) return;
    // All home, unless this is the night they bolted.
    const home = g.chapter.id !== "fair" ? 8 : g.n.home2 ? 8 : g.n.home1 ? 5 : g.n.home0 ? 3 : 0;
    const turn = g.time * 0.35;
    const o = this.tmp;
    for (let i = 0; i < home; i++) {
      const a = turn + (i / 8) * Math.PI * 2 + 0.39;
      const r = i % 2 ? 3.4 : 2.35;
      o.position.set(
        CAROUSEL.x + Math.sin(a) * r,
        CAROUSEL.y + 0.55 + 0.32 * Math.sin(g.time * 1.6 + i * 1.9),
        CAROUSEL.z + Math.cos(a) * r,
      );
      o.rotation.set(0, a + Math.PI / 2, 0);
      o.scale.setScalar(1.45);
      o.updateMatrix();
      horses.setMatrixAt(i, o.matrix);
    }
    horses.count = home;
    horses.instanceMatrix.needsUpdate = true;
    horses.visible = g.space === "town" && g.hero.x > 0;
  }

  /** Brass buttons, spinning where they lie. */
  private makeButtons(g: Game) {
    const list = g.town.build.buttons;
    const s = new THREE.Shape();
    s.absarc(0, 0, 1, 0, Math.PI * 2);
    for (const [x, y] of [
      [0.28, 0.28],
      [-0.28, 0.28],
      [0.28, -0.28],
      [-0.28, -0.28],
    ]) {
      const h = new THREE.Path();
      h.absarc(x, y, 0.14, 0, Math.PI * 2);
      s.holes.push(h);
    }
    const geo = new THREE.ExtrudeGeometry(s, {
      depth: 0.16,
      bevelEnabled: true,
      bevelSize: 0.1,
      bevelThickness: 0.09,
      bevelSegments: 3,
      curveSegments: 22,
    });
    geo.translate(0, 0, -0.08);
    const mat = new THREE.MeshStandardMaterial({
      color: "#d9a441",
      metalness: 1,
      roughness: 0.24,
      emissive: "#6a4308",
      emissiveIntensity: 0.6,
    });
    const m = new THREE.InstancedMesh(geo, mat, list.length);
    m.frustumCulled = false;
    this.stage.add(m);
    return m;
  }

  /** The town again, at one twentieth, on Mimms' table. */
  private makeTable() {
    const g = new THREE.Group();
    for (const c of this.chunks) {
      if (c.kind === "far" || c.kind === "room" || c.kind === "tiny") continue;
      if (c.name === "house_signal") continue;
      const m = new THREE.Mesh(
        c.levels[Math.min(1, c.levels.length - 1)] ?? c.levels[0],
        this.stone,
      );
      m.receiveShadow = true;
      m.castShadow = c.kind === "house";
      g.add(m);
    }
    const sea = new THREE.Mesh(
      new THREE.PlaneGeometry(150, 60).rotateX(-Math.PI / 2),
      new THREE.MeshPhysicalMaterial({ color: "#2f7f93", roughness: 0.08, clearcoat: 1 }),
    );
    sea.position.set(8, 0.02, 58);
    g.add(sea);
    g.scale.setScalar(MODEL.scale);
    g.position.set(MODEL.x, MODEL.y - 1.2 * MODEL.scale, MODEL.z);
    // Trim what would hang off the table's edge.
    const edge = [
      new THREE.Plane(new THREE.Vector3(1, 0, 0), -26.32),
      new THREE.Plane(new THREE.Vector3(-1, 0, 0), 33.68),
      new THREE.Plane(new THREE.Vector3(0, 0, 1), 66.08),
      new THREE.Plane(new THREE.Vector3(0, 0, -1), -57.92),
    ];
    const cut = townMaterial(this.shared, false);
    cut.clippingPlanes = edge;
    (sea.material as THREE.Material).clippingPlanes = edge;
    this.renderer.localClippingEnabled = true;
    g.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && m !== sea) m.material = cut;
    });
    this.stage.add(g);
    return g;
  }

  // --- Every frame -------------------------------------------------------------------

  resize(w: number, h: number) {
    const ratio = Math.min(this.quality.ratio, window.devicePixelRatio || 1);
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h, false);
    this.eye.camera.aspect = w / h;
    this.eye.portrait = h > w * 1.05;
    this.eye.camera.updateProjectionMatrix();
    this.renderer.getDrawingBufferSize(this.size);
  }

  setLevel(level: Level) {
    if (level === this.level) return;
    const was = this.quality;
    this.level = level;
    this.quality = QUALITY[level];
    if (this.quality.fine !== was.fine) {
      const next = townMaterial(this.shared, this.quality.fine);
      const old = this.stone;
      this.stone = this.skin = next;
      this.scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh && m.material === old) m.material = next;
      });
      old.dispose();
    }
    if (this.quality.big !== was.big) void this.surfaces(this.quality.big);
    this.sun.shadow.mapSize.setScalar(this.quality.shadow);
    this.sun.shadow.map?.dispose();
    this.sun.shadow.map = null;
  }
  get quality_() {
    return this.level;
  }

  /** Things that happened in the game: kick up what they'd kick up. */
  hear(e: GameEvent) {
    const g = this.game;
    if (!g) return;
    const x = e.x ?? 0;
    const y = e.y ?? 0;
    const z = e.z ?? 0;
    const h = g.hero;
    const s = h.h;
    const inside = this.floury(x, y, z);
    const soft = inside ? "flour" : h.water ? "spray" : "dust";
    switch (e.type) {
      case "land": {
        const p = e.power as number;
        this.land = h.size === HUGE ? 0.3 : 0.16;
        if (p > 0.35)
          this.specks.burst(
            soft,
            x,
            y,
            z,
            e.heavy ? 16 : 7,
            s * (e.heavy ? 0.24 : 0.13),
            s * (e.heavy ? 3.2 : 1.4),
            s * 0.6,
          );
        if (e.heavy || h.size === HUGE) this.eye.jolt(h.size === HUGE ? 0.65 : 0.4);
        if (h.water?.tag === "sea" || h.water?.tag === "gutter") this.waters.ring(x, z, s, 1);
        break;
      }
      case "step":
        this.steps++;
        if (h.size === HUGE) {
          this.eye.jolt(0.14);
          this.specks.burst(soft, x, y, z, 4, s * 0.1, s * 0.8, s * 0.2);
          if (h.water) this.waters.ring(x, z, s * 0.6, 0.8);
        } else if (h.speed > h.body.run * 0.7 && this.steps % 2 === 0)
          this.specks.burst(soft, x, y, z, 2, s * 0.07, s * 0.6, s * 0.35);
        break;
      case "size":
        this.blow = 0.32;
        this.specks.burst("star", x, y + s * 0.5, z, 12, s * 0.08, s * 2.4, s * 1.2);
        break;
      case "blocked":
        this.specks.burst("star", x, y + s, z, 5, s * 0.1, s * 1.6, s * 0.6, "#ff9d7a");
        break;
      case "splash":
      case "skip":
        this.specks.burst("spray", x, y + s * 0.1, z, 12, s * 0.16, s * 1.8, s * 3.4);
        this.waters.ring(x, z, s, 1);
        break;
      case "bump":
      case "trip":
      case "bowled":
      case "ouch":
        this.specks.burst(
          e.type === "bump" ? "spray" : "star",
          x,
          y + s * 0.5,
          z,
          9,
          s * 0.12,
          s * 2.6,
          s * 1.6,
        );
        this.eye.jolt(0.45);
        break;
      case "hoop":
      case "button":
        this.specks.burst("spark", x, y, z, 12, s * 0.09, s * 2, s * 2);
        break;
      case "caught":
      case "duelhit":
        this.specks.burst("spark", x, y, z, 22, s * 0.14, s * 4, s * 3);
        this.specks.burst("dust", x, y, z, 10, s * 0.2, s * 2, s);
        this.eye.jolt(0.8);
        this.cheer = e.type === "caught" ? 0.7 : 0;
        break;
      case "beaten":
        this.cheer = 1.4;
        this.specks.burst("spark", x, y + s, z, 34, s * 0.16, s * 5, s * 5);
        break;
      case "stamp":
      case "clang":
      case "handdown":
        this.specks.burst(
          "dust",
          x,
          y,
          z,
          18,
          e.type === "handdown" ? 0.5 : s * 0.22,
          e.type === "handdown" ? 5 : s * 3.4,
          s * 0.5,
        );
        this.eye.jolt(0.7);
        break;
      case "growthing":
      case "shrinkthing": {
        const k = e.boat ? 2.4 : 1.2;
        this.specks.burst("star", x, y + k, z, 26, k * 0.3, k * 2.6, k * 2);
        if (e.boat) {
          this.specks.burst("spray", x, 0, z, 34, 0.6, 7, 9);
          this.waters.ring(x, z, 5, 1);
        }
        this.eye.jolt(0.5);
        break;
      }
      case "flip":
        this.specks.burst("spray", x, y, z, 36, 1, 9, 12);
        this.waters.ring(x, z, 8, 1);
        break;
      case "strain":
        if (Math.random() < 0.5) this.specks.burst("spark", x, y - 0.6, z, 4, 0.12, 5, 3);
        break;
      case "door":
        this.specks.burst("dust", x, y, z, 14, 0.2, 2, 1);
        break;
      case "done":
        this.cheer = 9;
        break;
    }
  }
  private floury(x: number, y: number, z: number) {
    const q = BAKERY.table;
    return x > -9 && x < -8 && z > q.z0 && z < q.z1 && Math.abs(y - q.y) < 0.2;
  }

  /** Where the eye thinks "away" is, for turning a stick into a direction. */
  heading() {
    return this.eye.yaw;
  }

  draw(dt: number, alpha: number) {
    const g = this.game;
    if (!g || this.lost || this.gone) return;
    this.t += dt;
    this.frame++;
    const h = g.hero;
    void alpha;
    this.drawHero(g, dt);
    this.drawThings(g, dt);
    this.drawRival(g, dt);
    this.drawCat(g, dt);
    this.drawMount(g, dt);
    this.drawMotions(g);
    this.drawFurniture(g);
    this.drawButtons(g);
    this.drawHand(g, dt);
    this.folk?.update(g, dt, this.t);
    this.steam(g, dt);
    this.specks.tick(dt);
    this.waters.tick(this.t, dt);
    this.eye.update(g, h.x, h.feetShown, h.z, dt, this.t);
    this.light(g);
    this.cull(g);
    this.sky.position.copy(this.eye.camera.position);
    this.specks.light(
      this.white
        .set(this.mood.colour)
        .lerp(new THREE.Color(1, 1, 1), 0.6)
        .multiplyScalar(this.mood.sky === "night" ? 0.45 : 1),
      this.size.y,
    );
    this.renderer.info.reset();
    this.renderer.render(this.scene, this.eye.camera);
  }

  private drawHero(g: Game, dt: number) {
    const w = this.juno;
    if (!w) return;
    const h = g.hero;
    const { root } = w.puppet;
    this.blow = Math.max(0, this.blow - dt);
    this.land = Math.max(0, this.land - dt);
    this.cheer = Math.max(0, this.cheer - dt);
    const s = h.shown / 1.4;
    root.position.set(h.x, h.feetShown, h.z);
    let d: Doing = "stand";
    let phase: number | undefined;
    const speed = h.speed / h.body.run;
    if (g.out > 0) d = g.outWhy === "cat" ? "carried" : "tumble";
    else if (h.mode === "ride")
      d =
        g.ride?.spec.id === "horse" || g.ride?.spec.id === "gull"
          ? "ride"
          : g.ride?.spec.id === "duckflight"
            ? "glide"
            : "stand";
    else if (h.mode === "tumble") d = "tumble";
    else if (h.mode === "climb") {
      d = "climb";
      phase = (h.y + (h.x + h.z) * 0.6) / (h.h * 0.62);
    } else if (h.mode === "mantle") {
      d = "mantle";
      phase = w.was === "mantle" ? Math.min(1, w.phase + dt / 0.24) : 0;
    } else if (h.mode === "swim") d = "swim";
    else if (h.mode === "air") d = h.gliding ? "glide" : h.vy > 0 ? "rise" : "fall";
    else if (this.cheer > 0 && speed < 0.1) d = "cheer";
    else if (this.blow > 0 && speed < 0.4) d = "blow";
    else if (this.land > 0 && speed < 0.5) d = "land";
    else if (speed > 0.08) {
      d = "run";
      phase = (w.phase + (h.speed * dt) / (h.h * (1.5 + 0.5 * Math.min(1.4, speed)))) % 1;
    }
    w.update(d, dt, this.t, Math.min(1.3, speed), phase);
    // A squash as she lands, a stretch as she shoots off.
    const st =
      h.dart > 0
        ? 0.16
        : this.land > 0
          ? -0.12 * (this.land / 0.2)
          : h.blocked > 0
            ? 0.2 * Math.sin(h.blocked * 40)
            : 0;
    root.scale.set(
      s * (1 - st * 0.5),
      s * (1 + st * (h.dart > 0 ? -0.3 : 1)),
      s * (1 + (h.dart > 0 ? st * 2 : -st * 0.5)),
    );
    root.rotation.set(0, h.face, 0, "YXZ");
    if (d === "tumble") root.rotation.x = this.t * (h.size === HUGE ? 5 : 10);
    if (h.dart > 0 && h.mode !== "climb") root.rotation.x = 0.55;
    if (g.ride) {
      root.rotation.z = -g.ride.lean * 0.3;
      if (g.ride.spec.id === "leaf") root.rotation.x = -0.05 + g.ride.dy * 0.4;
    }
    if (h.dart > 0 && this.frame % 2 === 0)
      this.specks.add("star", h.x, h.y + h.h * 0.5, h.z, h.h * 0.12);
    root.visible = !(g.cut && Math.hypot(g.cut.from[0] - h.x, g.cut.from[2] - h.z) < h.shown * 1.2);
  }

  private drawMotions(g: Game) {
    for (const [i, o] of this.motionMesh) {
      const m = g.motions[i];
      const p = g.poses[i];
      o.position.set(p.x, p.y, p.z);
      if (m.m === "rollingpin") {
        o.position.y += 0.028;
        o.rotation.set(p.roll, 0, 0);
      } else if (m.m === "bob") o.rotation.set(0, 0, -p.roll * 0.4);
      else if (m.m === "buoy") o.rotation.set(p.roll, p.turn, 0);
      else o.rotation.set(0, p.turn, 0);
    }
    const w = this.stage.getObjectByName("greatwheel");
    if (w) w.rotation.z = g.time * 0.36;
  }

  private drawThings(g: Game, dt: number) {
    for (const [id, t] of g.things) {
      let q = this.thingMesh.get(id);
      const name = this.nameOf(t.m, t.c);
      if (q && q.model !== name) {
        this.stage.remove(q.obj);
        q = undefined;
        this.thingMesh.delete(id);
      }
      if (!q) {
        const obj = this.standIn(name);
        if (!obj) continue;
        q = { obj, model: name, s: t.from ?? t.s };
        this.thingMesh.set(id, q);
        this.stage.add(obj);
      }
      q.s += (t.s - q.s) * (1 - Math.exp(-dt * 7));
      q.obj.position.set(t.x, t.y, t.z);
      q.obj.rotation.y = t.t;
      q.obj.scale.setScalar(Math.max(0.001, q.s));
      if (
        id === "whistle" ||
        id === "key" ||
        id === "anchor" ||
        id === "handle" ||
        id === "sign" ||
        id === "lightsmall"
      ) {
        q.obj.rotation.y = this.t * 1.4;
        q.obj.position.y +=
          (id === "key" ? 0.02 : id === "whistle" ? 0.12 : 0.25) *
          (1 + 0.4 * Math.sin(this.t * 2.4));
        if (id === "whistle") q.obj.scale.setScalar(q.s * 2.2);
        if (Math.random() < dt * 5)
          this.specks.add(
            "star",
            t.x + (Math.random() - 0.5) * 0.3,
            q.obj.position.y + 0.1,
            t.z,
            id === "key" ? 0.03 : 0.09,
            0,
            0.1,
            0,
          );
      }
      if (t.m === "leaf" || t.m === "fishingboat")
        q.obj.rotation.set(
          0.04 * Math.sin(this.t * 1.7 + t.x),
          t.t,
          0.05 * Math.sin(this.t * 1.3 + t.x),
        );
      if (id === "engine" || id.startsWith("wagon"))
        q.obj.position.y += 0.012 * Math.abs(Math.sin(this.t * 13 + t.x));
      if (id === "engine" && Math.random() < dt * 14)
        this.specks.add("smoke", t.x - 1.4, t.y + 2.9, t.z, 0.4, 1.5, 1.8, 0);
      const pup = q.obj.userData.puppet as Puppet | undefined;
      if (pup) this.idle(pup, t.m, dt, q.obj.userData);
    }
    for (const [id, q] of this.thingMesh)
      if (!g.things.has(id)) {
        this.stage.remove(q.obj);
        this.thingMesh.delete(id);
      }
  }

  private nameOf(m: string, c?: number) {
    if (["bottle", "fishingboat", "wagon", "banner"].includes(m)) return `${m}${c ?? 0}`;
    return m;
  }

  /** Models that need a body: a sleeping Mimms, a gull on a chimney. */
  private standIn(name: string): THREE.Object3D | null {
    const body: Record<string, string> = {
      mimmsasleep: "mimms",
      mimmssit: "mimms",
      mimmsstand: "mimms",
      gullsit: "gull",
      duck: "duck",
    };
    if (body[name]) {
      const p = this.puppet(body[name]);
      if (!p) return null;
      const o = new THREE.Group();
      o.add(p.root);
      if (name === "duck") p.root.scale.setScalar(BODY_DUCK);
      if (name === "gullsit") p.root.position.y = 0.15;
      if (name === "mimmsasleep" || name === "mimmssit") {
        p.root.position.y = -0.17;
        o.userData.walker = new Walker(p);
      }
      if (name === "mimmsstand") o.userData.walker = new Walker(p);
      o.userData.puppet = p;
      return o;
    }
    return this.model(name);
  }
  private idle(p: Puppet, name: string, dt: number, data: Record<string, unknown>) {
    if (name === "gullsit") poseGull(p, 0, 0, this.t);
    else if (data.walker)
      (data.walker as Walker).update(
        name === "mimmsstand" ? "wave" : "sit",
        dt,
        name === "mimmsasleep" ? this.t * 0.4 : this.t,
      );
    else if (name === "duck") {
      p.root.rotation.z = 0.35;
      bend(p, "head", 0.2, 0.2 * Math.sin(this.t * 0.8), 0.2);
    }
  }

  /** Whoever she chases or duels. */
  private drawRival(g: Game, dt: number) {
    const r = g.runner;
    const d = g.duel;
    const want = r ? r.leg.m : d ? d.spec.m : null;
    if (this.rival && this.rival.model !== want) {
      this.stage.remove(this.rival.puppet.root);
      if (this.rival.seat) this.stage.remove(this.rival.seat.puppet.root);
      this.rival = null;
    }
    if (want && !this.rival) {
      if (want === "paperboat") {
        const o = this.model("paperboat");
        const p = this.puppet("mimms", 1);
        if (o && p) {
          const root = new THREE.Group();
          root.add(o);
          this.rival = { model: want, puppet: { ...p, root }, seat: new Walker(p) };
          this.stage.add(root, p.root);
        }
      } else {
        const body = want === "mimmsrun" ? "mimms" : want;
        const p = this.puppet(body);
        if (p) {
          this.rival = { model: want, puppet: p };
          if (body === "mimms") this.rival.walker = new Walker(p);
          if (want === "trike") {
            const m = this.puppet("mimms", 0);
            if (m) {
              this.rival.seat = new Walker(m);
              this.stage.add(m.root);
            }
          }
          this.stage.add(p.root);
        }
      }
    }
    const q = this.rival;
    this.drawLitter(g);
    this.ringMesh.visible = false;
    if (!q) return;
    const { root } = q.puppet;
    if (r) {
      const tall = r.leg.tall;
      root.position.set(r.x, r.y, r.z);
      const face = Math.atan2(r.dx, r.dz);
      const da = Math.atan2(Math.sin(face - root.rotation.y), Math.cos(face - root.rotation.y));
      root.rotation.y += da * Math.min(1, dt * 9);
      const pace = r.v / Math.max(0.01, tall);
      this.gallop = (this.gallop + pace * dt * 0.62) % 1;
      if (q.model === "trike") {
        const s = tall / 1.75;
        root.scale.setScalar(s);
        const spin = (r.v / s) * dt;
        q.puppet.bones.front.rotation.x += spin / 0.42;
        q.puppet.bones.back.rotation.x += spin / 0.24;
        bend(q.puppet, "fork", 0, Math.max(-0.5, Math.min(0.5, da * 2)));
        root.rotation.z = -da * 0.3;
        if (q.seat) {
          const m = q.seat.puppet.root;
          m.scale.setScalar(s * 0.92);
          m.position
            .copy(root.position)
            .add(
              new THREE.Vector3(
                -Math.sin(root.rotation.y) * 0.08 * s,
                0.17 * s,
                -Math.cos(root.rotation.y) * 0.08 * s,
              ),
            );
          m.rotation.copy(root.rotation);
          q.seat.look = Math.sin(this.t * 1.3) > 0.4 ? 0.9 : 0;
          q.seat.update(
            "pedal",
            dt,
            this.t,
            1,
            (q.puppet.bones.front.rotation.x / (Math.PI * 2)) % 1,
          );
        }
        if (Math.random() < dt * 8)
          this.specks.add("dust", r.x, r.y + 0.05 * s, r.z, 0.2 * s, 0, 0.3 * s, 0);
      } else if (q.model === "paperboat") {
        root.scale.setScalar(tall / 0.12);
        root.position.y = 0.0 + 0.012 * Math.sin(this.t * 3);
        root.rotation.y = face - Math.PI / 2;
        root.rotation.z = 0.08 * Math.sin(this.t * 2.6);
        if (q.seat) {
          const m = q.seat.puppet.root;
          m.scale.setScalar(0.07 / 1.8);
          m.position.set(r.x, root.position.y + 0.012, r.z);
          m.rotation.y = face;
          q.seat.update("sit", dt, this.t);
        }
      } else if (q.model === "horse") {
        root.scale.setScalar(tall);
        poseHorse(q.puppet, this.gallop, 1, this.t);
        if (g.space === "town" && r.y < 0 && Math.random() < dt * 9)
          this.specks.burst("spray", r.x, 0, r.z, 5, tall * 0.09, tall * 0.6, tall * 0.7);
      } else if (q.model === "cockerel") {
        root.scale.setScalar(tall);
        const a = this.gallop * Math.PI * 2;
        for (const [n, o] of [
          ["L", 0],
          ["R", Math.PI],
        ] as const) {
          bend(q.puppet, `leg${n}`, -0.9 * Math.sin(a + o));
          const up =
            r.leg.size === HUGE
              ? 1.1 * Math.sin(this.t * 14)
              : 0.35 * Math.abs(Math.sin(this.t * 11));
          bend(q.puppet, `wing${n}`, 0, 0, (n === "L" ? 1 : -1) * (0.3 + up));
        }
        bend(q.puppet, "head", 0.2 * Math.sin(a * 2));
        bend(q.puppet, "tail", 0.1 * Math.sin(a));
        root.position.y += Math.abs(Math.sin(a)) * tall * 0.07;
      } else if (q.walker) {
        root.scale.setScalar(tall / 1.8);
        q.walker.look = 0.5 * Math.sin(this.t * 2);
        q.walker.update("run", dt, this.t, 1.1, this.gallop);
      }
      return;
    }
    if (!d) return;
    const k = d.shown;
    root.position.set(d.x, d.y, d.z);
    root.rotation.set(0, d.face, 0, "YXZ");
    const wind = d.state === "wind" ? Math.min(1, d.t / 0.74) : 0;
    const lunge = d.state === "lunge" ? Math.min(1, d.t / 0.25) : 0;
    const stuck = d.state === "stuck";
    const reel = d.state === "reel" || d.beaten;
    if (q.model === "major" || q.model === "duck") {
      root.scale.setScalar(k * (q.model === "duck" ? 1.05 : 0.95));
      const p = q.puppet;
      if (q.model === "major") {
        this.gallop = (this.gallop + dt * (d.state === "stalk" ? 1.1 : 0)) % 1;
        const a = this.gallop * Math.PI * 2;
        const m = d.state === "stalk" ? 1 : 0;
        bend(p, "legL", -0.55 * Math.sin(a) * m, 0, 0, 0.4);
        bend(p, "legR", 0.55 * Math.sin(a) * m, 0, 0, 0.4);
        bend(p, "armL", 0.5 * Math.sin(a) * m, 0, 0, 0.4);
        bend(
          p,
          "armR",
          d.state === "stamp"
            ? -2.6 * Math.min(1, d.t / 0.6) * (d.ringOn ? 0 : 1)
            : wind
              ? -1.9 * wind
              : lunge
                ? -1.2
                : -0.3,
          0,
          0,
          0.35,
        );
        p.bones.key.rotation.z -= dt * (stuck ? 0.6 : d.state === "wind" ? 14 : 4);
        bend(p, "jaw", Math.max(0, Math.sin(this.t * 13)) * 0.12);
        bend(
          p,
          "head",
          stuck ? 0.25 * Math.sin(this.t * 5) : 0,
          stuck ? 0.4 * Math.sin(this.t * 3) : 0,
          0,
          0.3,
        );
        root.rotation.x =
          -0.22 * wind +
          0.5 * lunge +
          (stuck ? 0.55 : 0) +
          (d.beaten ? Math.min(1.5, d.t * 2.4) : 0);
        root.rotation.z = m * 0.07 * Math.sin(a);
      } else {
        const rock = Math.sin(this.t * 4.6);
        root.rotation.z = d.state === "stalk" ? rock * 0.14 : stuck ? 0.3 : 0;
        root.rotation.x =
          -0.3 * wind +
          0.34 * lunge +
          (stuck ? 0.2 : 0) +
          (d.state === "stamp" ? -0.5 * Math.min(1, d.t / 0.6) * (d.ringOn ? 0 : 1) : 0);
        root.position.y +=
          (d.state === "stalk"
            ? Math.abs(rock) * 0.05
            : d.state === "stamp" && !d.ringOn
              ? Math.sin(Math.min(1, d.t / 0.7) * Math.PI) * 0.4
              : 0) * k;
        bend(p, "beak", wind ? 0.35 * Math.abs(Math.sin(this.t * 20)) : 0);
        bend(p, "head", -0.2 * wind, stuck ? 0.5 * Math.sin(this.t * 3) : 0.1 * rock, 0);
        const sq = 1 + 0.12 * Math.sin(this.t * 16) * (reel || lunge ? 1 : 0);
        root.scale.set(k * 1.05 * (2 - sq), k * 1.05 * sq, k * 1.05 * (2 - sq));
      }
    } else if (q.walker) {
      const s = k / 1.8;
      root.scale.setScalar(s);
      const doing: Doing =
        d.beaten || reel
          ? "tumble"
          : stuck
            ? "dizzy"
            : d.state === "stalk"
              ? "run"
              : d.state === "enter"
                ? "stand"
                : "swing";
      if (doing === "run") this.gallop = (this.gallop + dt * 1.1) % 1;
      const ph =
        d.state === "wind"
          ? wind * 0.55
          : d.state === "lunge"
            ? 0.55 + lunge * 0.45
            : d.state === "stamp"
              ? d.ringOn
                ? 1
                : Math.min(0.55, d.t * 0.8)
              : this.gallop;
      q.walker.update(doing, dt, this.t, 0.55, ph);
      if (doing === "tumble") root.rotation.x = -d.t * 5;
    }
    if (stuck && this.frame % 5 === 0) {
      const a = this.t * 5;
      this.specks.add(
        "star",
        d.x + Math.sin(a) * k * 0.3,
        d.y + k * 1.05,
        d.z + Math.cos(a) * k * 0.3,
        k * 0.09,
      );
    }
    if (d.ringOn) {
      this.ringMesh.visible = true;
      this.ringMesh.position.set(d.x, d.y + d.shown * 0.03, d.z);
      this.ringMesh.scale.setScalar(d.ring);
      if (this.frame % 2 === 0) {
        const a = Math.random() * Math.PI * 2;
        this.specks.add(
          "dust",
          d.x + Math.sin(a) * d.ring,
          d.y + k * 0.03,
          d.z + Math.cos(a) * d.ring,
          k * 0.16,
          0,
          k * 0.4,
          0,
        );
      }
    } else if (d.state === "wind" || d.state === "stamp") {
      // The ground it's about to cover.
      this.ringMesh.visible = true;
      this.ringMesh.position.set(d.x, d.y + d.shown * 0.03, d.z);
      this.ringMesh.scale.setScalar(k * (0.55 + 0.1 * Math.sin(this.t * 20)));
    }
  }

  private drawLitter(g: Game) {
    const list = g.runner?.litter ?? [];
    if (!this.litter) {
      const p = this.models.get(g.chapter.id === "fair" ? "barrel" : "pebble");
      if (!p) return;
      this.litter = new THREE.InstancedMesh(p.levels[0], this.stone, 12);
      this.litter.frustumCulled = false;
      this.litter.castShadow = true;
      this.stage.add(this.litter);
    }
    const o = this.tmp;
    let n = 0;
    for (const q of list) {
      if (n >= 12) break;
      const pop = Math.min(1, q.t * 5);
      o.position.set(
        q.x,
        q.y + (q.hit ? q.r * 2 * Math.sin(Math.min(1, q.t) * 3) : 0) + q.r * 0.6 * (1 - pop),
        q.z,
      );
      o.rotation.set(0, q.x * 9, 0);
      o.scale.setScalar((q.r / 0.05) * pop);
      o.updateMatrix();
      this.litter.setMatrixAt(n++, o.matrix);
    }
    // On the horse's road and the gull's, the things in the way.
    if (g.ride && (g.ride.spec.id === "horse" || g.ride.spec.id === "gull")) {
      const at = { x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 0 };
      for (const [s, u, v, r] of g.ride.spec.rocks) {
        if (n >= 12 || s < g.ride.s - 6 || s > g.ride.s + 60) continue;
        g.ride.path.at(s, at);
        o.position.set(at.x - at.dz * u, at.y + (g.ride.spec.tall ? v : 0), at.z + at.dx * u);
        o.rotation.set(0, s, 0);
        o.scale.setScalar(g.chapter.id === "fair" ? 1.05 : r / 0.05);
        o.updateMatrix();
        this.litter.setMatrixAt(n++, o.matrix);
      }
    }
    this.litter.count = n;
    this.litter.instanceMatrix.needsUpdate = true;
  }

  private drawCat(g: Game, dt: number) {
    const c = g.cat;
    if (!c) return;
    if (!this.cat) {
      this.cat = this.puppet("cat");
      if (!this.cat) return;
      this.stage.add(this.cat.root);
    }
    const { root } = this.cat;
    root.position.set(c.x, c.y, c.z);
    root.rotation.y = c.face;
    this.catPhase = (this.catPhase + (c.v * dt) / (c.state === "pounce" ? 0.75 : 0.42)) % 1;
    const doing =
      c.state === "watch"
        ? "crouch"
        : c.state === "pounce"
          ? "leap"
          : c.state === "purr" || c.state === "carry" || c.state === "doze"
            ? "sit"
            : c.state === "hide"
              ? "leap"
              : "walk";
    poseCat(this.cat, doing, this.catPhase, this.t, dt);
    if (c.state === "carry" && g.out > 0) {
      const h = this.juno?.puppet.root;
      if (h) h.position.set(c.x + Math.sin(c.face) * 0.3, c.y + 0.24, c.z + Math.cos(c.face) * 0.3);
    }
  }

  /** What she's riding, and the hoops in the sky. */
  private hoops: THREE.InstancedMesh | null = null;
  private drawMount(g: Game, dt: number) {
    const r = g.ride;
    if (this.mount && this.mount.model !== r?.spec.m) {
      this.stage.remove(this.mount.obj);
      this.mount = null;
    }
    if (this.hoops) this.hoops.visible = !!r?.spec.hoops;
    if (!r) return;
    if (!this.mount) {
      const p = r.spec.m === "gull" || r.spec.m === "horse" ? this.puppet(r.spec.m) : null;
      const obj = p?.root ?? this.model(r.spec.m);
      if (!obj) return;
      this.mount = { model: r.spec.m, obj, puppet: p ?? undefined };
      this.stage.add(obj);
    }
    const { obj, puppet } = this.mount;
    obj.position.set(r.x, r.y, r.z);
    obj.rotation.set(0, Math.atan2(r.dx, r.dz), 0, "YXZ");
    if (r.spec.id === "leaf") {
      obj.rotation.y += Math.PI / 2;
      obj.rotation.x = -r.lean * 0.35 + 0.05 * Math.sin(this.t * 5);
      obj.rotation.z = 0.06 * Math.sin(this.t * 4.1);
      if (Math.random() < dt * 20)
        this.specks.add(
          "spray",
          r.x + 0.1,
          r.y,
          r.z + (Math.random() - 0.5) * 0.1,
          0.012,
          0.2,
          0.25,
          0,
        );
    } else if (r.spec.id === "gull") {
      obj.scale.setScalar(1.25);
      this.flap = (this.flap + dt * (r.dy > 0.02 || r.vv > 0.5 ? 2.3 : 0.7)) % 1;
      if (puppet) poseGull(puppet, r.vv < -0.8 ? 0.2 : this.flap, 1, this.t, r.lean);
      obj.rotation.z = -r.lean * 0.7;
      obj.rotation.x = -Math.atan(r.dy) * 0.8 - (r.vv / 6) * 0.5;
      obj.position.y -= 0.02;
    } else if (r.spec.id === "horse") {
      obj.scale.setScalar(1.9);
      this.gallop = (this.gallop + dt * 1.9 * r.pace) % 1;
      if (puppet)
        poseHorse(puppet, r.hopY > 0.05 ? 0.2 : this.gallop, r.hopY > 0.05 ? 1.2 : 0.9, this.t);
      obj.rotation.z = -r.lean * 0.25;
      if (Math.random() < dt * 10) this.specks.add("spark", r.x, r.y + 0.05, r.z, 0.06, 0, 1, 0);
    } else obj.rotation.y += this.t * 3;
    const list = r.spec.hoops;
    if (list) {
      if (!this.hoops) {
        this.hoops = new THREE.InstancedMesh(
          new THREE.TorusGeometry(1, 0.07, 10, 36),
          new THREE.MeshStandardMaterial({
            color: "#f2c14e",
            metalness: 0.6,
            roughness: 0.3,
            emissive: "#a86a10",
            emissiveIntensity: 0.8,
          }),
          12,
        );
        this.hoops.frustumCulled = false;
        this.scene.add(this.hoops);
      }
      const at = { x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 0 };
      const o = this.tmp;
      let n = 0;
      for (const [i, [s, u, v, rr]] of list.entries()) {
        if (r.won.has(i) || s < r.s - 1) continue;
        r.path.at(s, at);
        o.position.set(at.x - at.dz * u, at.y + v + 0.3, at.z + at.dx * u);
        o.rotation.set(0, Math.atan2(at.dx, at.dz), 0);
        o.scale.setScalar(rr);
        o.updateMatrix();
        this.hoops.setMatrixAt(n++, o.matrix);
      }
      this.hoops.count = n;
      this.hoops.instanceMatrix.needsUpdate = true;
    }
  }

  private drawButtons(g: Game) {
    const m = this.buttons;
    if (!m) return;
    const o = this.tmp;
    const list = g.town.build.buttons;
    m.visible = g.space !== "model";
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      const s = g.found.has(i) ? 0 : b.max === 0 ? 0.035 : b.max === 1 ? 0.13 : 0.5;
      o.position.set(b.x, b.y + s * (1.3 + 0.25 * Math.sin(this.t * 2 + i)), b.z);
      o.rotation.set(0, this.t * 1.8 + i, 0);
      o.scale.setScalar(s);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
  }

  /** Mimms' own hand, twenty times life size to someone in the model. */
  private drawHand(g: Game, dt: number) {
    const on = g.space === "model" && g.now.id !== "steeple_" && (g.n.hand ?? -9) > -9 && !g.cut;
    this.shadowSpot.visible = false;
    if (!on) {
      if (this.hand) this.hand.visible = false;
      return;
    }
    if (!this.hand) this.hand = makeHand(this.stone, this.models.get("mimms"));
    if (this.hand && !this.hand.parent) this.stage.add(this.hand);
    const n = g.n.hand;
    const hand = this.hand;
    if (!hand) return;
    hand.visible = true;
    const floor = groundUnder(g, g.n.hx, g.n.hz);
    const over = 16;
    let y = over;
    if (n > HAND.warn - 0.16 && n < HAND.warn) y = over * (1 - (n - HAND.warn + 0.16) / 0.16) ** 2;
    else if (n >= HAND.warn && n < HAND.warn + 0.55) y = 0;
    else if (n >= HAND.warn + 0.55) y = over * Math.min(1, (n - HAND.warn - 0.55) / 0.6);
    hand.position.set(g.n.hx, floor + y, g.n.hz);
    hand.rotation.y += (Math.atan2(g.n.hx, 40) - hand.rotation.y) * Math.min(1, dt * 2);
    if (n > 0 && n < HAND.warn + 0.1) {
      const k = Math.min(1, n / HAND.warn);
      this.shadowSpot.visible = true;
      this.shadowSpot.position.set(g.n.hx, floor + 0.05, g.n.hz);
      this.shadowSpot.scale.setScalar(HAND.r * (1.9 - 0.9 * k));
      (this.shadowSpot.material as THREE.ShaderMaterial).uniforms.uA.value = 0.2 + 0.55 * k;
    }
  }

  private steam(g: Game, dt: number) {
    this.steamAt += dt;
    if (this.steamAt < 0.07) return;
    this.steamAt = 0;
    const h = g.hero;
    for (const v of g.world.winds) {
      const d = Math.hypot(h.x - v.x, h.z - v.z);
      const reach = v.r * 40 + 3;
      if (d > reach || Math.abs(h.y - v.y0) > 14) continue;
      const a = Math.random() * 6.28;
      const r = Math.random() * v.r * 0.7;
      this.specks.add(
        v.tag === "smoke" ? "smoke" : "steam",
        v.x + Math.cos(a) * r,
        v.y0 + 0.02,
        v.z + Math.sin(a) * r,
        v.r * 0.55,
        v.ux * 0.1,
        v.uy * 0.8,
        v.uz * 0.1,
      );
    }
  }

  // --- Light and what's worth drawing ----------------------------------------------------

  private where(g: Game): "town" | "bakery" | "clock" | "attic" | "duck" | "model" {
    if (g.space !== "town") return g.space;
    const p = g.cut ? { x: g.cut.from[0], y: g.cut.from[1], z: g.cut.from[2] } : g.hero;
    if (p.x > -13.7 && p.x < -4.8 && p.z > -9.2 && p.z < -0.8 && p.y < 4.4 && p.y > 1)
      return "bakery";
    if (Math.abs(p.x) < 2.25 && p.z > -74.3 && p.z < -69.3 && p.y > 19.9 && p.y < 24.3)
      return "clock";
    if (
      p.x > 23.4 &&
      p.x < 36.6 &&
      p.z > -68.1 &&
      p.z < -55.7 &&
      p.y > ATTIC.floor - 0.2 &&
      p.y < 16.7
    )
      return "attic";
    return "town";
  }
  private inside = 0;

  private light(g: Game) {
    const h = g.hero;
    const place = this.where(g);
    const dark =
      place === "bakery"
        ? 0.55
        : place === "clock"
          ? 0.6
          : place === "attic"
            ? 0.7
            : place === "duck"
              ? 0.35
              : 0;
    this.inside += (dark - this.inside) * (g.cut ? 1 : 0.08);
    this.scene.environmentIntensity = this.mood.air * (1 - this.inside * 0.72);
    this.shared.uToy.value = place === "model" ? 1 : 0;
    this.shared.uWet.value = place === "model" ? 0 : this.mood.wet * (1 - this.inside);
    const s = Math.exp(Math.log(this.eye.tall));
    // Shadows as fine as she is small.
    const half = g.cut
      ? 12
      : Math.min(60, Math.max(0.75, s * (h.size === HUGE ? 4.6 : h.size === NORMAL ? 9 : 11)));
    const cam = this.sun.shadow.camera;
    const f = g.cut ? { x: g.cut.at[0], y: g.cut.at[1], z: g.cut.at[2] } : h;
    const fx = f.x - Math.sin(this.eye.yaw) * half * 0.42;
    const fz = f.z - Math.cos(this.eye.yaw) * half * 0.42;
    const [sx, sy, sz] = this.mood.sun;
    const l = Math.hypot(sx, sy, sz);
    const reach = 60;
    // Step the light in whole shadow dots so edges don't crawl.
    const grain = (half * 2) / this.quality.shadow;
    const ox = Math.round(fx / grain) * grain;
    const oz = Math.round(fz / grain) * grain;
    this.sun.target.position.set(ox, f.y, oz);
    this.sun.position.set(ox + (sx / l) * reach, f.y + (sy / l) * reach, oz + (sz / l) * reach);
    if (Math.abs(cam.right - half) > half * 0.02) {
      cam.left = cam.bottom = -half;
      cam.right = cam.top = half;
      cam.near = 1;
      cam.far = reach + Math.max(30, half * 2);
      cam.updateProjectionMatrix();
    }
    this.sun.shadow.bias = -0.00004 * Math.min(6, 1 + half * 0.12);
    this.sun.shadow.normalBias = half * 0.0024;
    this.sun.intensity =
      place === "duck" ? 0 : this.mood.power * (place === "bakery" || place === "clock" ? 1.25 : 1);
    // One or two lamps, where they matter.
    const night = this.mood.glow;
    this.lamp.intensity = this.lampB.intensity = 0;
    if (place === "bakery") this.shine(this.lamp, -9.4, 3.9, -5, 16, 9);
    else if (place === "clock") this.shine(this.lamp, 0.4, 23.6, -71.4, 13, 7);
    else if (place === "attic") {
      this.shine(this.lamp, 30, 14.9, -62, 38, 14);
      this.shine(this.lampB, 23.9, 13.3, -61.7, 6, 5);
    } else if (place === "duck") this.shine(this.lamp, 0, 123, 60, 26, 9, "#ffe3a0");
    else if (night > 0.6) {
      if (h.x > 47) {
        this.shine(this.lamp, CAROUSEL.x, 5.2, CAROUSEL.z, 60 * night * 0.6, 26);
        this.shine(this.lampB, 58, 4.6, 24, 34 * night * 0.6, 20);
      } else {
        const list = g.town.build.props.filter((p) => p.m === "lamp");
        list.sort(
          (a, b) => (a.x - h.x) ** 2 + (a.z - h.z) ** 2 - (b.x - h.x) ** 2 - (b.z - h.z) ** 2,
        );
        if (list[0])
          this.shine(this.lamp, list[0].x, list[0].y + 3.1, list[0].z, 24 * night * 0.6, 15);
        if (list[1])
          this.shine(this.lampB, list[1].x, list[1].y + 3.1, list[1].z, 24 * night * 0.6, 15);
      }
    }
  }
  private shine(
    l: THREE.PointLight,
    x: number,
    y: number,
    z: number,
    power: number,
    far: number,
    colour = "#ffb765",
  ) {
    l.position.set(x, y, z);
    l.intensity = power;
    l.distance = far;
    l.color.set(colour);
  }

  private cull(g: Game) {
    const place = this.where(g);
    const cam = this.eye.camera.position;
    const reach = this.quality.reach * (g.hero.size === HUGE ? 1.5 : 1);
    const outdoors = place === "town" || place === "bakery" || place === "model";
    this.waters.sea.visible = outdoors;
    this.waters.gutter.visible =
      outdoors && place !== "model" && Math.abs(cam.z - 10.2) < 30 && cam.x < 10;
    this.sky.visible = place !== "duck";
    for (const c of this.chunks) {
      const d = c.box.distanceToPoint(cam);
      let show = outdoors;
      let lod = 0;
      if (c.kind === "room")
        show =
          c.name === `room_${place}` || (place === "town" && c.name === "room_bakery" && d < 16);
      else if (c.kind === "tiny") {
        show = outdoors && place !== "model" && d < 24;
        lod = d < 4 * reach ? 0 : d < 11 * reach ? 1 : 2;
      } else if (c.kind === "far") show = outdoors && place !== "model";
      else {
        lod = d < 13 * reach ? 0 : d < 46 * reach ? 1 : 2;
        if (c.kind === "props" && d > 95 * reach) show = false;
        // On the model's table, Mimms' own house isn't there.
        if (place === "model" && c.name === "house_signal") show = false;
        if (place === "attic" || place === "clock") show = false;
        // Pocketed, until the last fight.
        if (
          c.name === "lighthouse" &&
          g.chapter.id === "model" &&
          place === "town" &&
          g.beat < g.chapter.beats.findIndex((b) => b.id === "duel")
        )
          show = false;
      }
      c.mesh.visible = show;
      if (!show) continue;
      const q = c.levels[Math.min(lod, c.levels.length - 1)] ?? c.levels[1] ?? c.levels[0];
      if (q && c.mesh.geometry !== q) c.mesh.geometry = q;
      c.mesh.castShadow = c.kind !== "far" && c.name !== "land" && lod < 2;
    }
    if (this.tableModel) this.tableModel.visible = place === "attic";
    const t = this.thingMesh.get("cake");
    if (t) t.obj.visible = place === "bakery" || d2(cam, -11, -5.6) < 200;
    this.attic(g, place === "model");
  }

  /** Beyond the edge of the model: the attic, as big as the sky. */
  private attic(g: Game, on: boolean) {
    if (on && !this.pocket) {
      const room = this.chunks.find((c) => c.name === "room_attic");
      if (!room) return;
      const p = new THREE.Group();
      const m = new THREE.Mesh(room.levels[0], this.stone);
      p.add(m);
      const table = this.model("modeltable");
      if (table) {
        table.position.set(30, 12, -62);
        table.castShadow = false;
        p.add(table);
      }
      const body = this.puppet("mimms");
      if (body) {
        const w = new Walker(body);
        body.root.position.set(29.6, 11.95, -56.5);
        body.root.rotation.y = Math.PI;
        p.userData.mimms = w;
        p.add(body.root);
      }
      const k = 1 / MODEL.scale;
      p.scale.setScalar(k);
      p.position.set(-MODEL.x * k, 1.2 - MODEL.y * k, -MODEL.z * k);
      p.traverse((o) => {
        o.castShadow = false;
      });
      this.pocket = p;
      this.scene.add(p);
    }
    if (!this.pocket) return;
    this.pocket.visible = on;
    if (!on) return;
    const w = this.pocket.userData.mimms as Walker | undefined;
    if (!w) return;
    // He leans over the table's edge and follows her with his eyes.
    const { root } = w.puppet;
    const hx = MODEL.x + g.hero.x * MODEL.scale;
    root.position.x += (Math.min(33, Math.max(26.5, hx + 0.35)) - root.position.x) * 0.03;
    w.look = Math.max(-0.5, Math.min(0.5, root.position.x - hx));
    w.update("stand", 0.016, this.t);
    bend(w.puppet, "hips", 0.42);
    bend(w.puppet, "chest", 0.22);
    bend(w.puppet, "head", 0.1, w.look);
    const down = g.n.hand > HAND.warn - 0.3 && g.n.hand < HAND.warn + 0.7;
    bend(w.puppet, "armR", down ? -1.7 : -1.0, 0, 0.2, 0.2);
    bend(w.puppet, "foreR", down ? -0.1 : -0.9, 0, 0, 0.2);
  }

  /** What the last picture cost. */
  stats() {
    const { render, memory } = this.renderer.info;
    let bytes = 0;
    for (const t of [this.shared.uColour.value, this.shared.uRelief.value])
      for (const m of (t as THREE.CompressedTexture | null)?.mipmaps ?? [])
        bytes += (m as { data?: ArrayBufferView }).data?.byteLength ?? 0;
    bytes += this.quality.shadow ** 2 * 4;
    for (const s of this.skies.values()) {
      const i = s.dome.image as { width: number; height: number };
      bytes += i.width * i.height * 4 * 1.33 + 768 * 1024 * 8 * 0.5;
    }
    return {
      calls: render.calls,
      triangles: render.triangles,
      textures: memory.textures,
      geometries: memory.geometries,
      bytes,
      level: this.level,
    };
  }

  dispose() {
    this.gone = true;
    this.canvas.removeEventListener("webglcontextlost", this.onLost);
    this.canvas.removeEventListener("webglcontextrestored", this.onBack);
    this.clearStage();
    for (const c of this.chunks) for (const g of c.levels) g?.dispose();
    for (const p of this.models.values()) for (const g of p.levels) g.dispose();
    this.shared.uColour.value?.dispose();
    this.shared.uRelief.value?.dispose();
    for (const s of this.skies.values()) {
      s.dome.dispose();
      s.env.dispose();
    }
    this.stone.dispose();
    this.waters.dispose();
    this.specks.dispose();
    this.sky.geometry.dispose();
    (this.sky.material as THREE.Material).dispose();
    this.sun.shadow.map?.dispose();
    this.ktx.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}

/** The bath duck beached: as tall as it was at its biggest. */
const BODY_DUCK = 11.2 * 1.55 * 1.05 * 0.62;

const d2 = (p: THREE.Vector3, x: number, z: number) => (p.x - x) ** 2 + (p.z - z) ** 2;

function groundUnder(g: Game, x: number, z: number) {
  let y = g.world.ground(x, z);
  for (const s of g.town.build.shapes)
    if (
      Math.abs(s.x - x) <= s.hx &&
      Math.abs(s.z - z) <= s.hz &&
      s.y1 < 8.5 &&
      s.y1 > y &&
      s.y0 < 2
    )
      y = Math.max(y, topAt(s, x, z));
  return y;
}

/** A hand and cuff lifted from Mimms himself, blown up. */
function makeHand(material: THREE.Material, mimms?: Piece): THREE.Group | null {
  const rig = mimms?.head.rig;
  if (!mimms || !rig) return null;
  const want = new Set(["foreR", "handR"].map((n) => rig.findIndex((b) => b[0] === n)));
  const g = mimms.levels[0];
  const j = g.attributes.skinIndex;
  const w = g.attributes.skinWeight;
  const index = g.index;
  if (!index) return null;
  const mine = (i: number) => {
    let s = 0;
    for (let k = 0; k < 4; k++) if (want.has(j.getComponent(i, k))) s += w.getComponent(i, k);
    return s > 0.6;
  };
  const keep: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const [a, b, c] = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    if (mine(a) && mine(b) && mine(c)) keep.push(a, b, c);
  }
  const h = new THREE.BufferGeometry();
  for (const k of ["position", "normal", "uv", "aTint", "aKind"])
    h.setAttribute(k, g.attributes[k]);
  h.setIndex(keep);
  const wrist = rig[rig.findIndex((b) => b[0] === "handR")];
  const tip = new THREE.Vector3(wrist[5], wrist[6], wrist[7]);
  const down = tip
    .clone()
    .sub(new THREE.Vector3(wrist[2], wrist[3], wrist[4]))
    .normalize();
  const m = new THREE.Mesh(h, material);
  m.castShadow = true;
  m.receiveShadow = true;
  // Fingers down.
  const turn = new THREE.Group();
  turn.quaternion.setFromUnitVectors(down, new THREE.Vector3(0, -1, 0));
  m.position.copy(tip).multiplyScalar(-1).addScaledVector(down, -0.035);
  turn.add(m);
  const out = new THREE.Group();
  out.add(turn);
  out.scale.setScalar(20 * 1.2);
  return out;
}

export type { Size };
export { GUTTER_WATER, TINY };
