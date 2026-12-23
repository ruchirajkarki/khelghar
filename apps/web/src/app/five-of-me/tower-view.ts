/**
 * Draws one room of the clock tower (Three.js). It knows no rules: it is given
 * two moments of a run and how far between them we are, which is also how it
 * can play a run backwards or show the whole dance again.
 */
import {
  BODY_H,
  BODY_W,
  type Frame,
  isOn,
  parseRoom,
  type Room,
  type RoomDef,
  SLOTS,
  TILE,
  throwSpeed,
  type When,
} from "@khelghar/five-of-me";
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { LOOKS, type StoreyLook, YOU } from "./look";
import { Batch, bead, dim, dress, gable, type Kit, loadKit, makeMaterial, slabOf } from "./parts";
import { drawSignTile, drawTagTile, SIGN_KINDS } from "./signs";

export interface Shot {
  from: Frame;
  to: Frame;
  /** 0 to 1 between the two. */
  mix: number;
  /** The one you are playing, or -1. */
  live: number;
  mode: "play" | "rewind" | "dance";
  /** 0 to 1 through the dance. */
  through: number;
  /** Someone has got out: they walk on through the door. Seconds since, or -1. */
  leaving: number;
  winner: number;
}

/** Pixels at each edge covered by controls: the room is framed in what is left. */
export interface Insets {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

const FOV = 24;
const WALL_Z = -1.62;
const COATS = YOU.map((y) => new THREE.Color(y.coat));
const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
const ease = (n: number) => {
  const t = clamp01(n);
  return t * t * (3 - 2 * t);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const damp = (a: number, b: number, rate: number, dt: number) =>
  lerp(a, b, 1 - Math.exp(-rate * dt));

/** What each caretaker's body is doing, kept between frames so it moves smoothly. */
interface Pose {
  yaw: number;
  reach: number;
  squash: number;
  wasAir: boolean;
  lift: number;
}

export class TowerView {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(FOV, 1, 1, 200);
  private material = makeMaterial();
  private kit: Kit | null = null;
  private look: StoreyLook = LOOKS.stairs;
  private room: Room | null = null;
  private still: THREE.Mesh | null = null;
  private set = new THREE.Group();
  private batches = new Map<string, Batch>();
  private sun = new THREE.DirectionalLight("#fff", 2.6);
  private sky = new THREE.HemisphereLight("#fff", "#444", 1.1);
  private rim = new THREE.DirectionalLight("#bcd6ff", 0.7);
  private lamps: THREE.PointLight[] = [];
  private tags: THREE.Mesh[] = [];
  private pointer: THREE.Mesh;
  private signs: {
    mesh: THREE.Mesh;
    when: When;
    lit: THREE.BufferGeometry;
    dark: THREE.BufferGeometry;
    /** The moving part it is screwed to, and where on it. */
    rides?: { solid: number; x: number; y: number };
  }[] = [];
  private signTexture: THREE.CanvasTexture;
  private tagTexture: THREE.CanvasTexture;
  private flat: THREE.MeshBasicMaterial;
  private tagFlat: THREE.MeshBasicMaterial;
  private wheels: {
    part: string;
    x: number;
    y: number;
    scale: number;
    rate: number;
    phase: number;
  }[] = [];
  private poses: Pose[] = [];
  private turning = 0;
  private spin = 0;
  private doors: number[] = [];
  private pads = new Map<string, number>();
  private time = 0;
  private last = 0;
  private focus = { x: 0, y: 0 };
  private near = 0;
  private resize: ResizeObserver;
  private dead = false;
  private calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

  insets: Insets = { top: 0, bottom: 0, left: 0, right: 0 };
  /** The machinery of this storey is running again. */
  alive = false;

  constructor(private host: HTMLElement) {
    const phone = matchMedia("(pointer: coarse)").matches;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "default" });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, phone ? 1.75 : 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    const { domElement } = this.renderer;
    domElement.setAttribute("aria-hidden", "true");
    domElement.style.cssText = "display:block;width:100%;height:100%;touch-action:none";
    host.prepend(domElement);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const studio = new RoomEnvironment();
    this.scene.environment = pmrem.fromScene(studio, 0.04).texture;
    this.scene.environmentIntensity = 0.42;
    studio.dispose();
    pmrem.dispose();

    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(phone ? 1024 : 2048, phone ? 1024 : 2048);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.03;
    this.sun.shadow.radius = 4;
    this.scene.add(this.sun, this.sun.target, this.sky, this.rim, this.set);
    for (let i = 0; i < 2; i++) {
      const lamp = new THREE.PointLight("#ffb859", 0, 6, 1.6);
      this.lamps.push(lamp);
      this.scene.add(lamp);
    }

    this.tagTexture = atlas(SLOTS, 2, (g, x, y, s) => drawTagTile(g, x, y, s, COATS[x], y === 1));
    this.signTexture = atlas(SIGN_KINDS, 2, (g, x, y, s) => drawSignTile(g, x, y, s, y === 1));
    const flat = (map: THREE.Texture) =>
      new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false });
    this.tagFlat = flat(this.tagTexture);
    this.flat = flat(this.signTexture);
    this.tagFlat.depthTest = false;
    for (let slot = 0; slot < SLOTS; slot++) {
      const tag = new THREE.Mesh(tile(slot, 0, SLOTS, 2), this.tagFlat);
      tag.userData.fine = tag.geometry;
      tag.userData.lost = tile(slot, 1, SLOTS, 2);
      tag.renderOrder = 5;
      tag.visible = false;
      this.tags.push(tag);
      this.scene.add(tag);
    }
    const arrow = new THREE.Shape([
      new THREE.Vector2(-0.2, 0.13),
      new THREE.Vector2(0.2, 0.13),
      new THREE.Vector2(0, -0.12),
    ]);
    this.pointer = new THREE.Mesh(
      new THREE.ShapeGeometry(arrow),
      new THREE.MeshBasicMaterial({ color: "#fff6df", depthTest: false, toneMapped: false }),
    );
    this.pointer.renderOrder = 6;
    this.scene.add(this.pointer);

    this.resize = new ResizeObserver(() => this.fit());
    this.resize.observe(host);
    this.fit();
  }

  async load() {
    const kit = await loadKit();
    if (this.dead) return;
    this.kit = kit;
    if (this.room) this.build();
  }

  /** Put up a room's walls and machinery. */
  setRoom(def: RoomDef, storey: string) {
    this.room = parseRoom(def);
    this.look = LOOKS[storey] ?? LOOKS.stairs;
    this.focus = { x: this.room.w / 2, y: this.room.h / 2 };
    this.near = 0;
    this.poses = [];
    this.doors = [];
    this.pads.clear();
    this.turning = 0;
    if (this.kit) this.build();
  }

  private fit() {
    const w = Math.max(1, this.host.clientWidth);
    const h = Math.max(1, this.host.clientHeight);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  // ---------- building ----------

  private clear() {
    for (const b of this.batches.values()) b.dispose();
    this.batches.clear();
    this.still?.geometry.dispose();
    this.still = null;
    for (const s of this.signs) {
      s.lit.dispose();
      s.dark.dispose();
    }
    this.signs = [];
    this.wheels = [];
    this.set.clear();
  }

  /** Wheels and weights sit back in the gloom, so the parts you use stand out. */
  private static readonly BACKDROP = new Set(["wheel", "pinion", "escape", "weight", "pendulum"]);

  private batch(name: string, max: number, shadows = true) {
    const shape = name === "dot" ? bead("#fff0c4") : dress(this.kit!, name, this.look.finishes);
    if (TowerView.BACKDROP.has(name)) dim(shape, 0.62);
    const b = new Batch(shape, this.material, max, shadows);
    this.batches.set(name, b);
    this.set.add(b.mesh);
    return b;
  }

  private build() {
    this.clear();
    const { kit, room, look } = this;
    if (!kit || !room) return;
    const { w, h, solid } = room;
    this.scene.background = new THREE.Color(look.dark);
    this.sun.color.set(look.sun);
    this.sky.color.set(look.sky);
    this.sky.groundColor.set(look.ground);

    // ---------- everything that never moves, joined into one mesh ----------
    const parts = new Map<string, THREE.BufferGeometry>();
    const part = (name: string) => {
      let g = parts.get(name);
      if (!g) {
        g = dress(kit, name, look.finishes);
        parts.set(name, g);
      }
      return g;
    };
    const still: THREE.BufferGeometry[] = [];
    const put = (name: string, x: number, y: number, z = 0, scale = 1, shade = 1, turn = 0) => {
      const g = part(name).clone();
      if (turn) g.rotateZ(turn);
      if (scale !== 1) g.scale(scale, scale, scale);
      g.translate(x, y, z);
      still.push(shade === 1 ? g : dim(g, shade));
    };
    const isStone = (x: number, y: number) => {
      if (x < 0 || x >= w) return true;
      if (y >= h) return true;
      if (y < 0) return solid[0][x];
      return solid[y][x];
    };
    const slabs = new Set<string>();
    for (const p of room.parts)
      if (p.def.kind === "slab" || p.def.kind === "lift" || p.def.kind === "pan")
        for (let i = 0; i < p.w; i++) slabs.add(`${p.x + i},${p.y}`);
    const side = 9;
    const deep = 7;
    for (let y = -deep; y < h + deep; y++)
      for (let x = -side; x < w + side; x++) {
        if (!isStone(x, y)) continue;
        const out = Math.max(-x - 0.5, x - w + 0.5, -y - 0.5, y - h + 0.5, 0);
        // The cut wall sinks into the dark away from the room.
        const shade = out ? 0.5 * 0.52 ** out : 0.86;
        if (shade < 0.006) continue;
        put(`stone${Math.abs((x * 7 + y * 13 + x * y) % 3)}`, x, y, 0, 1, shade);
        if (!out && y + 1 < h && !isStone(x, y + 1)) put(`floor${(x + y) & 1}`, x, y + 1.012);
      }

    // The back wall, a little darker towards the floor.
    const wall = slabOf([w + 1, h + 1, 0.1], [w / 2, h / 2, WALL_Z - 0.05], look.wall);
    const pos = wall.getAttribute("position");
    const col = wall.getAttribute("color");
    for (let i = 0; i < pos.count; i++) {
      const k = 0.62 + 0.38 * clamp01((pos.getY(i) + 1) / (h + 2));
      for (let c = 0; c < 3; c++) col.setComponent(i, c, col.getComponent(i, c) * k);
    }
    still.push(wall);
    // Under an open floor the shaft goes on down into the dark.
    const pit = solid[0].some((stone) => !stone);
    if (pit) {
      const rows = 5;
      for (let k = 0; k < rows; k++) {
        const g = slabOf([w + 1, 1, 0.1], [w / 2, -1 - k, WALL_Z - 0.05], look.wall);
        const at = g.getAttribute("position");
        const c = g.getAttribute("color");
        for (let i = 0; i < at.count; i++) {
          const by = 0.62 * clamp01(1 + (at.getY(i) + 0.5) / rows) ** 2;
          for (let q = 0; q < 3; q++) c.setComponent(i, q, c.getComponent(i, q) * by);
        }
        still.push(g);
      }
    }
    this.furnish(put, still);

    // Things on the wall that belong to the puzzle.
    const count = { lift: 0, slat: 0, drum: 0, slab: 0, chain: 0 };
    for (const p of room.parts) {
      const d = p.def;
      if (d.kind === "plate") put(p.w > 1 ? "plate2base" : "plate1base", p.x, p.y);
      if (d.kind === "flip") put("rockerbase", p.x, p.y);
      if (d.kind === "lever") put("quadrant", p.x + 0.5, p.y);
      if (d.kind === "socket") put("socket", p.x + 0.5, p.y + 0.5);
      if (d.kind === "exit") {
        put("arch", p.x + 0.5, p.y, -0.62);
        put("beyond", p.x + 0.5, p.y, -0.6);
        put("stair", p.x + 0.5, p.y, -0.6);
      }
      if (d.kind === "gate") {
        count.slat += p.w * p.h * 4;
        count.drum += p.w;
      }
      if (d.kind === "lift" || d.kind === "pan") {
        count.lift += p.w;
        count.chain += 2 * (h + 2);
      }
      if (d.kind === "slab") count.slab += p.w;
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (room.bars[y][x]) put("bars", x, y);

    const joined = mergeGeometries(still);
    for (const g of still) g.dispose();
    for (const g of parts.values()) g.dispose();
    this.still = new THREE.Mesh(joined, this.material);
    this.still.castShadow = true;
    this.still.receiveShadow = true;
    this.still.frustumCulled = false;
    this.set.add(this.still);

    // ---------- everything that does ----------
    if (count.lift) this.batch("deck", count.lift);
    if (count.chain) this.batch("chain", count.chain);
    if (count.slat) this.batch("slat", count.slat);
    if (count.drum) this.batch("drum", count.drum);
    if (count.slab) this.batch("slab", count.slab);
    const kinds = new Set(room.parts.map((p) => p.def.kind));
    if (kinds.has("cog")) this.batch("cog", 4);
    if (kinds.has("lever")) this.batch("handle", 4);
    if (kinds.has("flip")) this.batch("rocker", 4);
    if (kinds.has("exit")) this.batch("door", 2);
    for (const wide of [1, 2])
      if (room.parts.some((p) => p.def.kind === "plate" && Math.min(2, p.w) === wide))
        this.batch(`plate${wide}`, 6);
    for (const name of new Set(this.wheels.map((q) => q.part)))
      this.batch(name, this.wheels.filter((q) => q.part === name).length, name === "bell");
    this.batch("body", SLOTS);
    this.batch("head", SLOTS);
    this.batch("key", SLOTS);
    this.batch("arm", SLOTS * 2);
    this.batch("leg", SLOTS * 2);
    for (let i = 1; i <= SLOTS; i++) this.batch(`n${i}`, 1, false);
    this.batch("dot", 14, false);

    this.hangSigns();
    const reach = Math.max(w, h) * 0.75 + 2;
    const cam = this.sun.shadow.camera;
    cam.left = cam.bottom = -reach;
    cam.right = cam.top = reach;
    cam.near = 1;
    cam.far = 60;
    cam.updateProjectionMatrix();
    this.sun.position.set(w / 2 - 6, h / 2 + 8, 21);
    this.sun.target.position.set(w / 2, h / 2, 0);
    this.rim.position.set(w / 2 + 10, h / 2 + 2, 4);
  }

  /** What makes each storey its own place. Placed in open air, behind everything. */
  private furnish(
    put: (
      n: string,
      x: number,
      y: number,
      z?: number,
      s?: number,
      shade?: number,
      turn?: number,
    ) => void,
    still: THREE.BufferGeometry[],
  ) {
    const { w, h, solid } = this.room!;
    const storey = Object.keys(LOOKS).find((k) => LOOKS[k] === this.look)!;
    const open = (x: number, y: number) => x >= 0 && x < w && y >= 0 && y < h && !solid[y][x];
    /** The roomiest spot left on the wall, and how much space it has. */
    const taken: { x: number; y: number; r: number }[] = [];
    const roomiest = (want: number) => {
      let best = { x: w / 2, y: h / 2, r: 0 };
      for (let y = 1; y < h; y += 0.5)
        for (let x = 1; x < w; x += 0.5) {
          let r = want;
          for (let sy = 0; sy < h; sy++)
            for (let sx = 0; sx < w; sx++) {
              if (open(sx, sy)) continue;
              const dx = Math.max(sx - x, 0, x - sx - 1);
              const dy = Math.max(sy - y, 0, y - sy - 1);
              r = Math.min(r, Math.hypot(dx, dy) + 0.35);
            }
          for (const t of taken) r = Math.min(r, Math.hypot(t.x - x, t.y - y) - t.r);
          // Rather high than low, rather central than not.
          const score = r + 0.04 * y - 0.02 * Math.abs(x - w / 2);
          const old = best.r + 0.04 * best.y - 0.02 * Math.abs(best.x - w / 2);
          if (score > old) best = { x, y, r };
        }
      taken.push(best);
      return best;
    };
    const wheel = (part: string, x: number, y: number, scale: number, rate: number, phase = 0) =>
      this.wheels.push({ part, x, y, scale, rate, phase });

    for (let x = -1; x < w + 1; x++) put("rafter", x, h - 1.18, -1.42, 1, 0.7);

    if (storey === "belfry") {
      // Open arches with the evening outside: a sky, and roofs far below.
      const sky = slabOf([w, h, 0.02], [w / 2, h / 2, -1.58], "#ffffff", 1);
      const pos = sky.getAttribute("position");
      const col = sky.getAttribute("color");
      const low = new THREE.Color("#f08a4b");
      const high = new THREE.Color("#2f5277");
      const c = new THREE.Color();
      for (let i = 0; i < pos.count; i++) {
        c.copy(low).lerp(high, clamp01(pos.getY(i) / h));
        col.setXYZ(i, c.r, c.g, c.b);
        sky.getAttribute("aLook").setZ(i, 0.3);
      }
      still.push(sky);
      // The town: a far row and a near one, with lamps coming on.
      for (const [row, color, base] of [
        [0, "#7a5a6e", 1.7],
        [1, "#3f3a52", 0.95],
      ] as const)
        for (let i = 0, x = -0.3 * row; x < w; i++) {
          const wide = 0.8 + ((i * 5 + row * 3) % 4) * 0.22;
          const tall = base + ((i * 7 + row) % 5) * 0.21;
          still.push(gable(x, wide * 1.04, tall, -1.565 + 0.02 * row + 0.001 * (i % 2), color));
          if (row && (i * 3) % 4 !== 1)
            still.push(
              slabOf([0.1, 0.15, 0.01], [x + wide * 0.35, tall - 0.12, -1.53], "#ffce73", 1),
            );
          x += wide;
        }
    }
    if (storey === "stairs") {
      const at = roomiest(2.4);
      wheel("pendulum", at.x, h - 1.05, clamp01((h - 2.4) / 2.9), 1);
    }
    if (storey === "loft") {
      const a = roomiest(1.6);
      const s = a.r / 1.35;
      wheel("wheel", a.x, a.y, s, 0.25);
      wheel("pinion", a.x + 1.62 * s * 0.8, a.y - 1.62 * s * 0.6, s, -0.25 * (32 / 14), 0.1);
      const b = roomiest(0.9);
      if (b.r > 0.6) wheel("pinion", b.x, b.y, b.r / 0.62, 0.4);
    }
    if (storey === "weights") {
      const a = roomiest(1.9);
      const s = a.r / 1.75;
      put("dial", a.x, a.y, -1.5, s);
      wheel("hourhand", a.x, a.y, s, -0.02, 0.9);
      wheel("minutehand", a.x, a.y, s, -0.24, -0.6);
      for (const [k, dx] of [
        [0.35, 2.35],
        [0.62, -2.35],
      ]) {
        const x = Math.min(w - 1.6, Math.max(1.6, a.x + dx * s * 0.95));
        const y = h - 1 - k * 2.2;
        wheel("weight", x, y, 0.8, 0);
        for (let c = 0; y + c < h; c++) put("chain", x, y + c, -1.25, 1, 0.8);
      }
    }
    if (storey === "escapement") {
      const a = roomiest(1.6);
      const s = a.r / 1.3;
      wheel("escape", a.x, a.y, s, 0.4);
      const b = roomiest(1);
      if (b.r > 0.5) wheel("pinion", b.x, b.y, b.r / 0.62, -0.7);
    }
    if (storey === "belfry") {
      const a = roomiest(1.6);
      wheel("bell", a.x, h - 1.4, Math.min(1.25, a.r / 1.1), 1);
      wheel("clapper", a.x, h - 1.4, Math.min(1.25, a.r / 1.1), 1);
    }
    // Posts, where they don't stand in front of something.
    for (let x = 0.5; x <= w; x += 4) {
      if (storey !== "loft" && taken.some((t) => Math.abs(t.x - x) < t.r)) continue;
      if (this.room!.parts.some((p) => p.def.kind === "exit" && Math.abs(p.x + 0.5 - x) < 1))
        continue;
      for (let y = solid[0].every(Boolean) ? 0 : -5; y < h + 1; y++)
        put("post", x, y, -1.5, 1, y < 0 ? 0.7 * (1 + y / 5) ** 2 : 0.7);
    }
    // Two lanterns, high up, either side.
    this.lamps.forEach((lamp, i) => {
      let at: [number, number] | null = null;
      for (let k = 0; k < w && !at; k++) {
        const x = i ? w - 3 - k : 2 + k;
        for (let y = h - 2; y > 1 && !at; y--)
          if (
            open(x, y) &&
            open(x, y - 1) &&
            !taken.some((t) => Math.abs(t.x - x - 0.5) < t.r + 0.3)
          )
            at = [x + 0.5, y + 0.1];
      }
      lamp.intensity = at ? 5 : 0;
      if (!at) return;
      put("lantern", at[0], at[1], -1.42);
      lamp.position.set(at[0], at[1] - 0.2, -0.75);
    });
    // Odds and ends on the floor, clear of anything that matters.
    const busy = new Set<number>();
    for (const p of this.room!.parts) for (let x = -1; x <= p.w; x++) busy.add(p.x + x);
    let left = 2;
    for (let x = 1; x < w - 1 && left; x++) {
      if (busy.has(x) || !open(x, 1) || open(x, 0) || (x * 5) % 3 === 1) continue;
      put(left % 2 ? "sack" : "can", x + 0.5, 1, -1.2, 0.62, 0.7);
      left--;
      x += 3;
    }
  }

  /** Little enamel signs: the same shape on a plate and on what it works. */
  private hangSigns() {
    const { room } = this;
    if (!room) return;
    const names: string[] = [];
    const add = (
      signal: string,
      x: number,
      y: number,
      z: number,
      when: When,
      size = 0.34,
      solid = -1,
    ) => {
      const name = signal.replace("!", "");
      if (!names.includes(name)) names.push(name);
      const k = names.indexOf(name) % SIGN_KINDS;
      const lit = tile(k, 1, SIGN_KINDS, 2, size);
      const dark = tile(k, 0, SIGN_KINDS, 2, size);
      const mesh = new THREE.Mesh(dark, this.flat);
      mesh.position.set(x, y, z);
      mesh.renderOrder = 3;
      const rides = solid < 0 ? undefined : { solid, x, y };
      this.signs.push({ mesh, when, lit, dark, rides });
      this.set.add(mesh);
    };
    // First whatever works something, then what it works.
    for (const p of room.parts) {
      const d = p.def;
      if (d.kind === "plate" || d.kind === "flip") {
        // On the cut edge of the floor, right under it.
        add(d.signal, p.x + p.w / 2, p.y - 0.36, 0.66, [d.signal], 0.42);
      } else if (d.kind === "lever") add(d.signal, p.x + 0.5, p.y + 0.36, -0.15, [d.signal], 0.3);
      else if (d.kind === "socket") add(d.signal, p.x + 0.5, p.y - 0.36, 0.66, [d.signal], 0.42);
    }
    let solid = -1;
    for (const p of room.parts) {
      const d = p.def;
      if (["gate", "slab", "lift", "pan"].includes(d.kind)) solid++;
      if (d.kind !== "gate" && d.kind !== "exit" && d.kind !== "lift") continue;
      d.when.forEach((s, i) => {
        const shift = (i - (d.when.length - 1) / 2) * 0.46;
        const cx = p.x + p.w / 2 + shift;
        if (d.kind === "gate") add(s, cx, p.y + p.h + 0.42, 0.66, [s], 0.42);
        else if (d.kind === "exit") add(s, cx, p.y + 1.78, -0.9, [s], 0.42);
        else add(s, shift + p.w / 2, 0.16, 0.56, [s], 0.32, solid);
      });
    }
  }

  // ---------- drawing ----------

  draw(shot: Shot) {
    const now = performance.now() / 1000;
    const dt = Math.min(0.1, this.last ? now - this.last : 0);
    this.last = now;
    this.time += dt;
    if (this.kit && this.room) {
      this.turning = damp(this.turning, this.alive || shot.mode === "dance" ? 1 : 0, 1.2, dt);
      this.spin += dt * this.turning * (shot.mode === "rewind" ? -4 : 1);
      this.drawMachinery(shot, dt);
      this.drawPeople(shot, dt);
    }
    this.aim(shot, dt);
    this.renderer.render(this.scene, this.camera);
  }

  private drawMachinery(shot: Shot, dt: number) {
    const { room } = this;
    if (!room) return;
    const { from, to, mix } = shot;
    const on = new Set(to.on);
    const isSignal = (s: string) => on.has(s);
    for (const b of this.batches.values()) b.begin();
    const get = (name: string) => this.batches.get(name)!;

    let s = 0;
    for (const p of room.parts) {
      const d = p.def;
      if (!["gate", "slab", "lift", "pan"].includes(d.kind)) continue;
      const a = from.solids[s];
      const b = to.solids[s];
      s++;
      const x = lerp(a.x, b.x, mix) / TILE;
      const y = lerp(a.y, b.y, mix) / TILE;
      if (d.kind === "gate") {
        const top = p.y + p.h;
        for (let i = 0; i < p.w; i++) {
          get("drum").at(p.x + i, top - 0.02, 0, 0);
          for (let k = 0; y + k * 0.25 < top - 0.02; k++) get("slat").at(p.x + i, y + k * 0.25);
        }
      } else if (d.kind === "slab") {
        const since = b.gone ? b.timer / 60 : 0;
        const shake = b.timer >= 0 && !b.gone ? 0.02 * Math.sin(b.timer * 2.4) : 0;
        for (let i = 0; i < p.w; i++)
          get("slab").at(p.x + i + shake, p.y + 1 - 12 * since * since, 0, -since * 0.8);
      } else {
        const top = y + b.h / TILE;
        for (let i = 0; i < p.w; i++) get("deck").at(x + i, top);
        // Chains up to the ceiling; the stone hides what is above it.
        for (const cx of [x + 0.1, x + p.w - 0.1])
          for (let k = 0; top + k < room.h + 1; k++) get("chain").at(cx, top + k, -0.42);
      }
    }

    from.cogs.forEach((a, i) => {
      const b = to.cogs[i];
      if (a.out && b.out) return;
      const x = lerp(a.x, b.x, mix) / TILE + 0.25;
      const y = lerp(a.y, b.y, mix) / TILE + 0.25;
      const holder = to.actors.find((q) => q.slot === b.holder);
      if (holder) {
        const back = holder.charge / 45;
        // Hugged to the chest, and swung up and back while aiming.
        get("cog").at(
          x + holder.face * lerp(0.2, -0.16, ease(back)),
          y - 0.02 + 0.42 * ease(back),
          lerp(0.3, 0.12, ease(back)),
          0,
          0.86,
          0.86,
          0.86,
        );
      } else if (b.seated) get("cog").at(x, y, -0.2, this.spin * 0.9);
      else get("cog").at(x, y, 0.02, -x / 0.25);
    });

    let door = 0;
    for (const p of room.parts) {
      const d = p.def;
      if (d.kind === "plate" || d.kind === "flip") {
        const down = to.down.includes(p.letter) ? 1 : 0;
        const goal = d.kind === "flip" ? (on.has(d.signal) ? 1 : -1) : down;
        const at = damp(this.pads.get(p.letter) ?? goal, goal, 18, dt);
        this.pads.set(p.letter, at);
        if (d.kind === "flip") get("rocker").at(p.x + 0.5, p.y + 0.06, 0, at * 0.13);
        else get(p.w > 1 ? "plate2" : "plate1").at(p.x, p.y - 0.045 * at);
      } else if (d.kind === "lever") {
        const left = lerp(from.levers[p.letter] ?? 0, to.levers[p.letter] ?? 0, mix);
        const turn = lerp(0.85, -0.85, clamp01(left / d.ticks));
        get("handle").at(p.x + 0.5, p.y + 0.36, -0.12, turn, 0.82, 0.82, 0.82);
      } else if (d.kind === "exit") {
        const open = isOn(d.when, isSignal) ? 1 : 0;
        const at = damp(this.doors[door] ?? open, open, 5, dt);
        this.doors[door++] = at;
        const m = new THREE.Matrix4().makeRotationY(-at * 1.9).setPosition(p.x + 0.08, p.y, -1.28);
        get("door").put(m);
      }
    }

    for (const q of this.wheels) {
      const b = get(q.part);
      const beat = this.calm ? 0 : this.spin * 2.6;
      if (q.part === "pendulum") {
        // Stopped to one side; it swings when the clock is going again.
        b.at(
          q.x,
          q.y,
          -1.36,
          lerp(0.16, 0.2 * Math.sin(beat), this.turning),
          q.scale,
          q.scale,
          0.7,
        );
      } else if (q.part === "bell") {
        b.at(
          q.x,
          q.y - q.scale * 1.1,
          -1.0,
          0.09 * Math.sin(beat) * this.turning,
          q.scale,
          q.scale,
          q.scale,
        );
      } else if (q.part === "clapper") {
        b.at(
          q.x,
          q.y - 0.2 * q.scale,
          -1.0,
          -0.16 * Math.sin(beat + 0.5) * this.turning,
          q.scale,
          q.scale,
          q.scale,
        );
      } else if (q.part === "weight") b.at(q.x, q.y, -1.25, 0, q.scale, q.scale, q.scale * 0.8);
      else {
        // Wheels go in steps, like everything a clock drives.
        const step = this.spin * 2;
        const tick = (Math.floor(step) + ease((step % 1) * 4)) / 2;
        const z = q.part.endsWith("hand") ? -1.4 : q.part === "pinion" ? -1.3 : -1.34;
        b.at(q.x, q.y, z, q.phase + q.rate * tick, q.scale, q.scale, Math.min(1, q.scale));
      }
    }
    for (const sign of this.signs) {
      sign.mesh.geometry = isOn(sign.when, isSignal) ? sign.lit : sign.dark;
      if (!sign.rides) continue;
      const a = from.solids[sign.rides.solid];
      const b = to.solids[sign.rides.solid];
      sign.mesh.position.x = lerp(a.x, b.x, mix) / TILE + sign.rides.x;
      sign.mesh.position.y = lerp(a.y, b.y, mix) / TILE + sign.rides.y;
    }
  }

  private drawPeople(shot: Shot, dt: number) {
    const { from, to, mix, live, mode } = shot;
    const get = (name: string) => this.batches.get(name)!;
    const root = new THREE.Matrix4();
    const m = new THREE.Matrix4();
    const limb = new THREE.Object3D();
    limb.rotation.order = "YXZ";
    const backwards = mode === "rewind" ? -1 : 1;
    this.pointer.visible = false;
    for (const tag of this.tags) tag.visible = false;

    for (const b of to.actors) {
      const a = from.actors.find((q) => q.slot === b.slot) ?? b;
      if (b.out && a.out) continue;
      this.poses[b.slot] ??= {
        yaw: 0.9,
        reach: 0,
        squash: 0,
        wasAir: false,
        lift: 0,
      };
      const pose = this.poses[b.slot];
      const x = (lerp(a.x, b.x, mix) + BODY_W / 2) / TILE;
      const y = lerp(a.y, b.y, mix) / TILE;
      const walking = Math.abs(b.vx) > 8 && !b.air;
      const speed = Math.min(1, Math.abs(b.vx) / 72);
      const going = shot.leaving >= 0 && shot.winner === b.slot ? ease(shot.leaving / 1.1) : 0;

      let yaw = b.face * (walking || b.air ? 1.15 : b.held >= 0 ? 0.8 : 0.62);
      if (going) yaw = Math.PI;
      pose.yaw = damp(pose.yaw, yaw, 14, dt);
      pose.reach = damp(pose.reach, b.reaching ? 1 : 0, 18, dt);
      if (pose.wasAir && !b.air) pose.squash = 1;
      pose.wasAir = b.air;
      pose.squash = damp(pose.squash, 0, 12, dt);
      const squash = 1 - 0.13 * pose.squash + (b.air ? 0.05 : 0);

      const phase = (x / 0.3) * backwards;
      const bob = walking ? 0.028 * Math.abs(Math.sin(phase)) : 0;
      // A copy moves like clockwork: tiny jerks, twice a second.
      const beat = Math.floor(to.t / 15);
      const jerk = b.slot === live ? 0 : (beat % 2 ? 1 : -1) * 0.05 * (1 - speed);
      const z = 0.04 * (b.slot - 2) - 1.35 * going;
      const lean = b.held >= 0 ? -0.12 * (b.charge / 45) : 0.07 * speed * Number(walking);
      limb.position.set(x, y + bob, z);
      limb.rotation.set(0, pose.yaw, 0);
      limb.scale.set(2 - squash, squash, 2 - squash).multiplyScalar(1 - 0.25 * going);
      limb.updateMatrix();
      root.copy(limb.matrix);
      const tint = COATS[b.slot];
      const add = (
        part: string,
        px: number,
        py: number,
        pz: number,
        rx: number,
        ry: number,
        rz: number,
      ) => {
        limb.position.set(px, py, pz);
        limb.rotation.set(rx, ry, rz);
        limb.scale.setScalar(1);
        limb.updateMatrix();
        m.multiplyMatrices(root, limb.matrix);
        get(part).put(m, tint);
      };
      add("body", 0, 0, 0, lean, 0, 0);
      add(`n${b.slot + 1}`, 0, 0, 0, lean, 0, 0);
      const wobble = b.lost ? 0.28 * Math.sin(this.time * 9) : 0;
      add(
        "head",
        0,
        0.47,
        0,
        lean * 1.5 - 0.16 * pose.reach,
        jerk + wobble,
        b.lost ? 0.18 * Math.sin(this.time * 6) : jerk * 0.6,
      );
      // Winding down as the loop goes by; backwards, it is wound up again.
      add("key", 0, 0.36, -0.14, 0, 0, -Math.floor(to.t / 7.5) * 0.4);
      for (const s of [-1, 1]) {
        const swing = walking ? Math.sin(phase + (s > 0 ? Math.PI : 0)) : 0;
        const legs = b.air ? (s > 0 ? -0.75 : 0.45) : 0.85 * swing * speed;
        add("leg", s * 0.085, 0.24, 0, legs, 0, 0);
        let up = b.air ? -0.7 - 0.012 * Math.max(-60, b.vy) : -0.75 * swing * speed;
        let wide = b.air ? 0.65 : 0.14;
        if (b.held >= 0) {
          up = lerp(-1.25, -3.3, ease(b.charge / 45));
          wide = lerp(-0.22, 0.4, ease(b.charge / 45));
        }
        if (b.held < 0) {
          up = lerp(up, -2.75, pose.reach);
          wide = lerp(wide, 0.45, pose.reach);
        }
        if (going) up = -0.4;
        add("arm", s * 0.185, 0.43, 0, up, 0, s * wide);
      }

      if (going > 0.4) continue;
      const tag = this.tags[b.slot];
      // In a stack only the top one wears it: the others would hide whoever stands on them.
      const under = to.actors.some(
        (o) =>
          o !== b && !o.out && Math.abs(o.y - b.y - BODY_H) < 200 && Math.abs(o.x - b.x) < BODY_W,
      );
      tag.visible = b.lost || (b.slot !== live && !under);
      tag.geometry = b.lost ? tag.userData.lost : tag.userData.fine;
      tag.position.set(x, y + 1.14, 0.5 + 0.01 * b.slot);
      if (b.slot === live && !b.lost) {
        this.pointer.visible = mode === "play";
        const hop = this.calm ? 0 : 0.05 * Math.sin(this.time * 5);
        this.pointer.position.set(x, y + 1.14 + hop, 0.6);
      }
      if (b.slot === live && b.charge > 8 && mode === "play") this.drawArc(x, y, b.face, b.charge);
    }
    for (const b of this.batches.values()) b.end();
  }

  /** Where the cog would go if you let go now. */
  private drawArc(x: number, y: number, face: number, charge: number) {
    const dots = this.batches.get("dot")!;
    const { vx, vy } = throwSpeed(charge);
    let px = 0;
    let py = 330 + 256;
    let v = vy;
    for (let t = 1; t <= 56; t++) {
      v -= 7;
      px += vx;
      py += v;
      if (t % 4 === 0) {
        const s = 0.075 * (1 - t / 90);
        dots.at(x + (face * px) / TILE, y + py / TILE, 0.1, 0, s, s, s);
      }
    }
  }

  /** Frame the whole room in what the controls leave free, or circle it during the dance. */
  private aim(shot: Shot, dt: number) {
    const { room, camera, insets } = this;
    if (!room) return;
    const pw = Math.max(1, this.host.clientWidth);
    const ph = Math.max(1, this.host.clientHeight);
    const uw = Math.max(80, pw - insets.left - insets.right);
    const uh = Math.max(80, ph - insets.top - insets.bottom);
    const scale = Math.max((room.w - 0.9) / uw, (room.h - 0.7) / uh);
    const half = Math.tan((FOV * Math.PI) / 360);
    const dist = (scale * ph) / 2 / half;
    const cx = room.w / 2 - ((insets.left - insets.right) / 2) * scale;
    const cy = room.h / 2 + ((insets.top - insets.bottom) / 2) * scale;

    const dance = shot.mode === "dance";
    this.near = this.calm ? 0 : damp(this.near, dance ? 1 : 0, dance ? 1.6 : 4, dt);
    const crowd = shot.to.actors.filter((a) => !a.out);
    const mid = (k: "x" | "y") =>
      crowd.reduce((n, a) => n + a[k] / TILE + 0.4, 0) / Math.max(1, crowd.length);
    if (crowd.length) {
      this.focus.x = damp(this.focus.x, mid("x"), 1.4, dt);
      this.focus.y = damp(this.focus.y, mid("y") + 0.4, 1.4, dt);
    }
    const k = this.near;
    const swing = lerp(-0.5, 0.42, ease(shot.through));
    const yaw = k * swing;
    const tilt = lerp(0.09, 0.2, k);
    // A phone held upright has no width to spare: stay back, so the door stays in sight.
    const tall = camera.aspect < 1;
    const d = dist * lerp(1, tall ? 1.02 : 0.8, k);
    const tx = lerp(cx, lerp(cx, this.focus.x, tall ? 0.1 : 0.55), k);
    const ty = lerp(cy, lerp(cy, this.focus.y, 0.45), k);
    camera.position.set(
      tx + d * Math.sin(yaw) * Math.cos(tilt),
      ty + d * Math.sin(tilt),
      d * Math.cos(yaw) * Math.cos(tilt),
    );
    camera.near = Math.max(0.5, d - 30);
    camera.far = d + 60;
    camera.updateProjectionMatrix();
    camera.lookAt(tx, ty, 0);
  }

  dispose() {
    this.dead = true;
    this.resize.disconnect();
    this.clear();
    if (this.kit)
      for (const raw of this.kit.values()) for (const { geometry } of raw) geometry.dispose();
    for (const tag of this.tags) {
      tag.userData.fine.dispose();
      tag.userData.lost.dispose();
    }
    this.pointer.geometry.dispose();
    (this.pointer.material as THREE.Material).dispose();
    this.tagTexture.dispose();
    this.signTexture.dispose();
    this.flat.dispose();
    this.tagFlat.dispose();
    this.material.dispose();
    this.sun.shadow.map?.dispose();
    this.scene.environment?.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

/** A small picture sheet drawn in code. */
function atlas(
  cols: number,
  rows: number,
  draw: (g: CanvasRenderingContext2D, x: number, y: number, size: number) => void,
) {
  const size = 96;
  const canvas = document.createElement("canvas");
  canvas.width = cols * size;
  canvas.height = rows * size;
  const g = canvas.getContext("2d")!;
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < cols; x++) {
      g.save();
      g.translate(x * size, y * size);
      draw(g, x, y, size);
      g.restore();
    }
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** A square showing one tile of such a sheet. */
function tile(x: number, y: number, cols: number, rows: number, size = 0.5) {
  const g = new THREE.PlaneGeometry(size, size);
  const uv = g.getAttribute("uv");
  for (let i = 0; i < uv.count; i++)
    uv.setXY(i, (x + uv.getX(i)) / cols, 1 - (y + 1 - uv.getY(i)) / rows);
  return g;
}
