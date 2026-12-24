/** Skyherd's scene: puts the valley, the flock and the bird together, and holds the camera. */
import {
  before,
  type Game,
  type Hour,
  hangBells,
  type News,
  PLACES,
  type Save,
  Valley,
} from "@khelghar/skyherd";
import * as THREE from "three";
import { Assets, type First } from "./assets";
import { BirdView } from "./birdview";
import { CloudView, cloudMaterial } from "./clouds";
import { Bolt, puffFlock, Rain, Ships, standing, Trails, Wanted } from "./effects";
import { Frame } from "./frame";
import { SHADES } from "./glsl";
import { Ground, Land } from "./land";
import { Daylight } from "./look";
import { Plants } from "./plants";
import { Motes, Puffs } from "./puffs";
import { type Level, QUALITY, type Quality } from "./quality";
import { Scenery } from "./scenery";
import { Sky } from "./sky";
import { Water } from "./water";

export type Shot = "follow" | "title" | "won" | "ending";

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const ease = (dt: number, tau: number) => 1 - Math.exp(-dt / tau);
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const FAR = 9000;
const NEAR = 1;

/** The last flight, down the whole living valley: x, height over the ground, z. */
const HOME: [number, number, number][] = [
  [960, 70, 180],
  [1040, 34, 520],
  [1075, 46, 860],
  [1010, 30, 1240],
  [900, 9, 1610],
  [990, 34, 1960],
  [1040, 26, 2240],
  [1010, 40, 2520],
  [1070, 30, 2860],
  [1000, 14, 3300],
  [985, 8, 3500],
  [1010, 34, 3820],
  [1000, 130, 4080],
  [1000, 380, 4420],
  [1060, 520, 5000],
];
export const ENDING = 46;

export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly camera = new THREE.PerspectiveCamera(60, 1, NEAR, FAR);
  readonly light = new Daylight();
  valley!: Valley;
  private q: Quality;
  private scene = new THREE.Scene();
  private over = new THREE.Scene();
  private assets = new Assets();
  private first!: First;
  private ground!: Ground;
  private land!: Land;
  private sky!: Sky;
  private water!: Water;
  private plants!: Plants;
  private scenery: Scenery | null = null;
  private bird!: BirdView;
  private rain!: Rain;
  private bolt!: Bolt;
  private trails!: Trails;
  private wanted!: Wanted;
  private puffs!: Puffs;
  private motes: Motes;
  private ships: Ships | null = null;
  private frame: Frame | null = null;
  private cloudBox = new THREE.BoxGeometry(2, 2, 2);
  private cloudBase: THREE.ShaderMaterial | null = null;
  private clouds = new Map<number, CloudView>();
  private sun = new THREE.DirectionalLight(0xffffff, 1);
  private env: THREE.WebGLRenderTarget | null = null;
  private screen = new THREE.Vector4();
  private lens = new THREE.Vector4(0, 0, 0, 0.34);
  private time = 0;
  private width = 1;
  private height = 1;
  private ratio: number;
  private game: Game | null = null;
  private masts = false;
  private greenIn = 0;

  // The camera.
  private eye = new THREE.Vector3();
  private aim = new THREE.Vector3();
  private lead = new THREE.Vector3(0, 0, -1);
  private fast = 0;
  private roll = 0;
  private shake = 0;
  private cut = true;
  private shotT = 0;
  private shot: Shot = "follow";
  private flash = 0;
  private wet = 0;
  private slow = 0;
  private quick = 0;
  /** Asked for once, when even small pictures are slow. */
  tooSlow = false;
  readonly cost = { calls: 0, triangles: 0, puffs: 0, volumes: 0, textures: 0, ratio: 1 };
  /** Heard by the sound: her wing coming down, and how hard. */
  onBeat: ((hard: number) => void) | null = null;
  onRestore: (() => void) | null = null;
  private stop = new AbortController();
  private endPath: THREE.CatmullRomCurve3 | null = null;

  constructor(
    private host: HTMLElement,
    readonly level: Level,
    private calm: boolean,
  ) {
    this.q = QUALITY[level];
    this.motes = new Motes(level === "low" ? 150 : 260);
    const r = new THREE.WebGLRenderer({
      antialias: level === "low",
      powerPreference: "high-performance",
      stencil: false,
    });
    this.renderer = r;
    r.toneMapping = THREE.AgXToneMapping;
    r.autoClear = false;
    r.info.autoReset = false;
    r.shadowMap.enabled = this.q.shadow > 0;
    r.shadowMap.type = THREE.PCFShadowMap;
    this.ratio = Math.min(devicePixelRatio || 1, this.q.ratio);
    r.domElement.style.cssText = "display:block;width:100%;height:100%;touch-action:none";
    host.append(r.domElement);
    const opts = { signal: this.stop.signal };
    r.domElement.addEventListener("webglcontextlost", (e) => e.preventDefault(), opts);
    r.domElement.addEventListener(
      "webglcontextrestored",
      () => {
        if (!this.first) return;
        this.relight();
        this.onRestore?.();
      },
      opts,
    );
    window.addEventListener("resize", () => this.resize(), opts);
    const watch = new ResizeObserver(() => this.resize());
    watch.observe(host);
    this.stop.signal.addEventListener("abort", () => watch.disconnect());
  }

  /** Enough to fly. The houses, ships and people follow by themselves. */
  async load(step: (done: number) => void, later: () => void) {
    const a = await this.assets.first(this.q.tile, this.q.sharp, step);
    if (this.stop.signal.aborted) return;
    this.first = a;
    this.valley = new Valley(a.heights);
    const map = new THREE.DataTexture(a.land, 512, 1024);
    map.magFilter = THREE.LinearFilter;
    map.minFilter = THREE.LinearMipmapLinearFilter;
    map.generateMipmaps = true;
    map.needsUpdate = true;
    this.map = map;
    const g = new Ground(a.heights, map, a.tiles, a.reliefs);
    this.ground = g;
    const lit = this.light.uniforms as Record<string, THREE.IUniform>;
    const all = { ...lit, ...g.uniforms };
    this.uniforms = all;
    const direct = this.level === "low";

    this.land = new Land(g, lit, this.q.ground, this.q.fine);
    this.sky = new Sky(lit, g.grain);
    this.water = new Water(a.river, all, direct);
    this.plants = new Plants(a, this.valley, all, this.q.trees);
    this.bird = new BirdView(a, all);
    this.rain = new Rain(lit, Math.round(this.q.rain / 5), direct);
    this.bolt = new Bolt(direct);
    this.trails = new Trails({ uSunColour: lit.uSunColour }, direct);
    this.wanted = new Wanted(lit, g.uniforms, direct);
    if (!direct) {
      this.frame = new Frame(g.grain, this.q.share, this.q.samples);
      this.lens = this.frame.lens.value;
      const depth = { value: this.frame.world.depthTexture };
      const screen = { value: this.screen };
      this.cloudBase = cloudMaterial(lit, a.noise, { steps: this.q.steps, stride: this.q.stride });
      this.cloudBase.uniforms.uDepth = depth;
      this.cloudBase.uniforms.uScreen = screen;
      this.puffs = new Puffs(lit, a.puffs, this.q.puffs, { uDepth: depth, uScreen: screen });
      this.over.add(this.puffs.mesh);
    } else {
      this.puffs = new Puffs(lit, a.puffs, this.q.puffs, null);
      this.scene.add(this.puffs.mesh);
    }
    this.sun.castShadow = this.q.shadow > 0;
    if (this.q.shadow) {
      const s = this.sun.shadow;
      s.mapSize.set(this.q.shadow, this.q.shadow);
      Object.assign(s.camera, { left: -62, right: 62, top: 62, bottom: -62, near: 5, far: 460 });
      s.bias = -0.0012;
      s.normalBias = 0.35;
    }
    this.scene.add(
      this.land.mesh,
      this.sky.mesh,
      this.water.group,
      this.plants.group,
      this.bird.root,
      this.rain.mesh,
      this.bolt.strip.mesh,
      this.wanted.group,
      this.sun,
      this.sun.target,
    );
    for (const s of this.trails.strips) this.scene.add(s.mesh);
    this.resize();
    void this.assets.rest().then(
      ({ props, folk }) => {
        if (this.stop.signal.aborted) return;
        this.scenery = new Scenery(
          a,
          props,
          folk,
          this.valley,
          all,
          hangBells((x, z) => this.valley.ground(x, z)),
          this.q.crowd,
        );
        this.scene.add(this.scenery.group);
        this.dress();
        later();
      },
      () => {
        // The valley can be flown without its houses.
      },
    );
  }
  private map: THREE.DataTexture | null = null;
  private uniforms: Record<string, THREE.IUniform> = {};

  private relight() {
    this.light.set(this.light.hour);
    this.ground.sun(this.light.uniforms.uSun.value);
    this.env?.dispose();
    this.env = this.sky.surround(this.renderer);
    this.scene.environment = this.env.texture;
    this.sun.color.copy(this.light.uniforms.uSunColour.value);
    this.renderer.toneMappingExposure = this.light.exposure;
  }

  hour(h: Hour) {
    this.light.set(h);
    this.relight();
  }

  /** Show a flight from its start. */
  show(g: Game, save: Save) {
    this.game = g;
    this.save = save;
    this.hour(g.plan.hour);
    const pass = g.plan.id === "pass" || save.done >= 7;
    this.ground.uniforms.uLand.value.set(
      g.plan.hour === "snow" ? 650 : 715,
      g.river,
      pass ? 1 : 0,
      0,
    );
    this.ground.grow(g.green, this.scorch);
    this.water.update(g.dry, 0, true);
    for (const c of this.clouds.values()) {
      this.over.remove(c.mesh);
      c.dispose();
    }
    this.clouds.clear();
    this.motes.clear();
    this.flash = this.wet = 0;
    this.cut = true;
    this.dress();
  }
  private save: Save | null = null;

  /** Buildings and people to match the flight and the save. */
  private dress() {
    const g = this.game;
    const s = this.scenery;
    if (!g || !s) return;
    if (this.ships) {
      this.scene.remove(this.ships.group);
      this.ships.dispose();
      this.ships = null;
    }
    if (g.ships.length) {
      this.ships = new Ships(s, g.ships);
      this.scene.add(this.ships.group);
    }
    if (!this.masts) {
      this.masts = true;
      s.masts([
        { x: 430, z: 3030 },
        { x: 338, z: 2985 },
        { x: 515, z: 2990 },
        { x: 425, z: 3120 },
      ]);
    }
    const done = this.save?.done ?? 0;
    const daily = g.plan.id === "daily" || g.plan.id === "open";
    s.wake(daily ? Object.keys(PLACES) : before(done).wakes.map((p) => p.id));
    s.glow.value = done >= 6 || daily ? (g.plan.hour === "night" ? 1 : 0.35) : 0;
    if (done >= 6 && g.plan.id !== "mills") for (let i = 0; i < 4; i++) s.light(i);
    s.snow.visible = done >= 7 || (g.plan.id === "pass" && g.over === "won");
    s.snow.scale.set(1, 1, 1);
    for (const b of this.save?.bells ?? []) s.ring(b, true);
  }

  private scorch = (x: number, z: number) => {
    let s = 0;
    for (const f of this.game?.fires ?? []) {
      const d = Math.hypot(f.x - x, f.z - z);
      if (d < 44) s = Math.max(s, Math.min(1, f.burnt * 1.6 + f.heat * 0.4) * (1 - d / 52));
    }
    // The pine shelf keeps its scars, until the green covers them.
    return s;
  };

  /** What happened in the steps since the last picture. */
  hear(news: readonly News[]) {
    const g = this.game;
    if (!g) return;
    const b = g.bird;
    for (const n of news) {
      if (n.type === "clap") {
        this.bird.clap();
        this.bump(0.35);
        for (let i = 0; i < 16; i++) {
          const a = (i / 16) * Math.PI * 2;
          const c = Math.cos(b.yaw);
          const s = Math.sin(b.yaw);
          const u = Math.cos(a);
          const w = Math.sin(a);
          this.motes.add({
            x: b.x + s * 4 + c * u * 3,
            y: b.y + w * 3,
            z: b.z - c * 4 + s * u * 3,
            vx: (c * u + s * 0.5) * 46,
            vy: w * 40,
            vz: (s * u - c * 0.5) * 46,
            c: [0.9, 0.92, 0.95],
            a: 0.26,
            size: 2,
            grow: 12,
            life: 0.7,
            cell: 8 + (i % 4),
            drag: 2.4,
          });
        }
      } else if (n.type === "touch") {
        if (n.how === "skim") {
          this.water.skim(b.x, b.z, this.light.uniforms.uTime.value, 0.55);
          for (const s of [-1, 1])
            this.motes.add({
              x: b.x + Math.cos(b.yaw) * s,
              y: b.y - 2.2,
              z: b.z + Math.sin(b.yaw) * s,
              vx: b.vx * 0.35 + Math.cos(b.yaw) * s * 5,
              vy: 5 + Math.random() * 4,
              vz: b.vz * 0.35 + Math.sin(b.yaw) * s * 5,
              c: [0.95, 0.97, 1],
              a: 0.42,
              size: 0.7,
              grow: 3.4,
              life: 0.75,
              cell: 8 + Math.floor(Math.random() * 4),
            });
        } else if (n.how === "brush") {
          if (Math.random() < 0.35)
            this.motes.add({
              x: b.x,
              y: b.y - 2,
              z: b.z,
              vx: b.vx * 0.2,
              vy: 1.5,
              vz: b.vz * 0.2,
              c: g.green[0] > 1 ? [0.5, 0.5, 0.4] : [0.62, 0.5, 0.36],
              a: 0.34,
              size: 1.2,
              grow: 4,
              life: 1.1,
            });
        } else {
          this.bump(0.8);
          for (let i = 0; i < 9; i++)
            this.motes.add({
              x: b.x,
              y: b.y,
              z: b.z,
              vx: (Math.random() - 0.5) * 16,
              vy: Math.random() * 8,
              vz: (Math.random() - 0.5) * 16,
              c: [0.45, 0.36, 0.27],
              a: 0.6,
              size: 0.6,
              grow: 2.6,
              life: 1.3,
            });
        }
      } else if (n.type === "enter") {
        this.wet = 1;
        for (let i = 0; i < 10; i++)
          this.motes.add({
            x: b.x + (Math.random() - 0.5) * 6,
            y: b.y + (Math.random() - 0.5) * 6,
            z: b.z + (Math.random() - 0.5) * 6,
            vx: b.vx * 0.55,
            vy: b.vy * 0.5 - 2,
            vz: b.vz * 0.55,
            c: [0.95, 0.96, 1],
            a: 0.42,
            size: 2,
            grow: 5,
            life: 1.1,
          });
      } else if (n.type === "bolt") {
        this.bolt.strike(n.from, n.to);
        this.flash = 1;
        this.light.uniforms.uFlash.value.set(n.from.x, (n.from.y + n.to.y) / 2, n.from.z, 0);
        this.bump(n.hit === "bird" ? 1.2 : 0.6);
        for (let i = 0; i < 8; i++)
          this.motes.add({
            x: n.to.x,
            y: n.to.y,
            z: n.to.z,
            vx: (Math.random() - 0.5) * 22,
            vy: Math.random() * 16,
            vz: (Math.random() - 0.5) * 22,
            c: i % 2 ? [5, 3.6, 1.6] : [0.7, 0.7, 0.72],
            a: 0.6,
            size: 0.8,
            grow: 3,
            life: 0.8,
            lit: i % 2 ? 0 : 1,
          });
      } else if (n.type === "rod") this.scenery?.light(n.index);
      else if (n.type === "bell") this.scenery?.ring(n.index, false);
      else if (n.type === "split" || n.type === "merge" || n.type === "dry") {
        const id = n.type === "split" ? n.from : n.cloud;
        const c = g.clouds.find((q) => q.id === (n.type === "merge" ? n.into : id));
        if (c)
          for (let i = 0; i < 12; i++)
            this.motes.add({
              x: c.x + (Math.random() - 0.5) * c.r,
              y: c.y + (Math.random() - 0.5) * c.r,
              z: c.z + (Math.random() - 0.5) * c.r,
              vx: (Math.random() - 0.5) * 12,
              vy: (Math.random() - 0.3) * 6,
              vz: (Math.random() - 0.5) * 12,
              c: [0.95, 0.96, 1],
              a: 0.35,
              size: c.r * 0.3,
              grow: 6,
              life: 1.4,
            });
      } else if (n.type === "fire" && n.what === "out") {
        const f = g.fires[n.index];
        for (let i = 0; i < 9; i++)
          this.motes.add({
            x: f.x + (Math.random() - 0.5) * 18,
            y: f.y + 3,
            z: f.z + (Math.random() - 0.5) * 18,
            vy: 9 + Math.random() * 8,
            c: [0.85, 0.86, 0.88],
            a: 0.55,
            size: 4,
            grow: 6,
            life: 2.6,
          });
      } else if (n.type === "ship" && n.what === "cut") this.bump(0.5);
      else if (n.type === "wind" && (n.what === "cough" || n.what === "beaten") && g.hunger) {
        this.bump(0.9);
        const many = n.what === "beaten" ? 46 : 20;
        for (let i = 0; i < many; i++) {
          const a = Math.random() * 6.28;
          const v = 18 + Math.random() * 36;
          this.motes.add({
            x: g.hunger.x,
            y: g.valley.ground(g.hunger.x, g.hunger.z) + Math.random() * 90,
            z: g.hunger.z,
            vx: Math.cos(a) * v,
            vy: Math.random() * 14,
            vz: Math.sin(a) * v,
            c: i % 3 ? [0.66, 0.5, 0.32] : [0.92, 0.93, 0.96],
            a: 0.7,
            size: 7,
            grow: 13,
            life: 2.8,
            drag: 0.9,
          });
        }
      } else if (n.type === "goal") {
        const goal = g.plan.goals[n.index];
        this.scenery?.wake((goal.wakes ?? []).map((p) => p.id));
        if (g.plan.id === "mills" && this.scenery) this.scenery.glow.value = 1;
        if (goal.kind === "rain" && goal.snow && this.scenery) {
          this.scenery.snow.visible = true;
          this.scenery.snow.scale.set(1, 0.02, 1);
        }
      }
    }
  }

  private bump(k: number) {
    if (!this.calm) this.shake = Math.min(1.4, Math.max(this.shake, k));
  }

  /** Where the camera takes its next picture from. */
  film(shot: Shot) {
    if (this.shot === shot) return;
    this.shot = shot;
    this.shotT = 0;
    if (shot !== "won") this.cut = true;
  }

  private place(bx: number, by: number, bz: number, dt: number) {
    const g = this.game as Game;
    const b = g.bird;
    const tall = this.width / this.height;
    this.shotT += dt;
    const upright = tall < 0.8;
    const pose = this.shot;
    if (pose === "follow") {
      dir.set(b.vx, b.vy * 0.62, b.vz);
      if (dir.lengthSq() < 1) dir.set(Math.sin(b.yaw), 0, -Math.cos(b.yaw));
      dir.normalize();
      this.lead.lerp(dir, this.cut ? 1 : ease(dt, 0.27)).normalize();
      this.fast += (clamp((b.speed - 22) / 50, 0, 1) - this.fast) * (this.cut ? 1 : ease(dt, 0.5));
      const back = (upright ? 19.5 : 16) + this.fast * 4.5;
      this.eye.set(bx, by, bz).addScaledVector(this.lead, -back);
      this.eye.y += 4.6 + (upright ? 1.2 : 0);
      this.aim.set(bx, by, bz).addScaledVector(this.lead, 26);
      this.aim.y += upright ? -0.8 : 2.4;
      // Glance a little towards the flock when it is off to one side.
      let fx = 0;
      let fz = 0;
      let n = 0;
      for (const c of g.clouds) {
        const d = Math.hypot(c.x - bx, c.z - bz);
        if (d > 230 || c.held) continue;
        const k = 1 / (30 + d);
        fx += ((c.x - bx) / d) * k;
        fz += ((c.z - bz) / d) * k;
        n += k;
      }
      if (n) {
        this.glance.x += ((fx / n) * 5 - this.glance.x) * ease(dt, 0.9);
        this.glance.z += ((fz / n) * 5 - this.glance.z) * ease(dt, 0.9);
      }
      this.aim.x += this.glance.x;
      this.aim.z += this.glance.z;
      this.roll += ((this.calm ? 0 : -b.bank * 0.13) - this.roll) * ease(dt, 0.3);
    } else if (pose === "title") {
      const a = this.shotT * 0.055 + 2.5;
      const d = upright ? 15 : 13.5;
      this.eye.set(
        bx + Math.sin(a - b.yaw) * d,
        by + 2.2 + Math.sin(this.shotT * 0.13) * 1.6,
        bz + Math.cos(a - b.yaw) * d,
      );
      this.aim.set(bx, by + (upright ? 1.8 : 0.4), bz);
      if (!upright) {
        // The words sit on the left.
        const s = right.subVectors(this.aim, this.eye).cross(UP).normalize();
        this.aim.addScaledVector(s, -3.4);
      }
      this.fast = 0;
      this.roll = 0;
    } else if (pose === "won") {
      const goal = g.plan.goals[g.plan.goals.length - 1];
      const at = "at" in goal ? goal.at : { x: bx, z: bz };
      const a = Math.atan2(bx - at.x, bz - at.z) + 0.5 + this.shotT * 0.09;
      const r = 150 + this.shotT * 9;
      const y = this.valley.ground(at.x, at.z);
      const k = this.shotT < 0.05 ? 0 : ease(dt, 1.1);
      p0.set(at.x + Math.sin(a) * r, y + 62 + this.shotT * 6, at.z + Math.cos(a) * r);
      this.eye.lerp(p0, k);
      this.aim.lerp(p1.set(at.x, y + (upright ? 6 : 20), at.z), k);
      this.fast *= 1 - ease(dt, 0.6);
      this.roll *= 1 - ease(dt, 0.6);
    } else {
      const k = clamp(this.shotT / ENDING, 0, 1);
      this.endPath ??= new THREE.CatmullRomCurve3(
        HOME.map(
          ([x, up, z]) => new THREE.Vector3(x, Math.max(0, this.valley.ground(x, z)) + up, z),
        ),
      );
      this.endPath.getPointAt(Math.max(0, k - 0.012), this.eye);
      this.endPath.getPointAt(Math.min(1, k + 0.02), this.aim);
      this.roll *= 1 - ease(dt, 0.5);
      this.fast = 0.25;
    }
    const g0 = Math.max(this.valley.ground(this.eye.x, this.eye.z), 0);
    this.eye.y = Math.max(this.eye.y, g0 + 2.6);
    const cam = this.camera;
    if (this.cut || pose !== "follow") cam.position.copy(this.eye);
    else {
      cam.position.lerp(this.eye, ease(dt, 0.075));
    }
    if (this.cut) this.look.copy(this.aim);
    else this.look.lerp(this.aim, ease(dt, pose === "follow" ? 0.09 : 0.02));
    cam.up.set(0, 1, 0);
    cam.lookAt(this.look);
    cam.rotateZ(this.roll);
    if (this.shake > 0.01) {
      const t = this.time * 31;
      const s = this.shake * this.shake * 0.02;
      cam.rotateX(Math.sin(t) * s);
      cam.rotateY(Math.sin(t * 1.37 + 1) * s);
      this.shake *= Math.exp(-dt * 4.2);
    }
    // Upright phones see as much from side to side as they can without bending.
    const wide = 50 + this.fast * (this.calm ? 4 : 11);
    const v = 2 * Math.atan(Math.tan((wide * Math.PI) / 360) / tall) * (180 / Math.PI);
    cam.fov = clamp(upright ? v : wide + 3, 44, 78 + this.fast * 4);
    cam.aspect = tall;
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld(true);
    this.cut = false;
  }
  private look = new THREE.Vector3();
  private glance = new THREE.Vector3();

  /** One picture. `k` is how far we are between the last step and the next. */
  draw(k: number, dt: number, still = false) {
    const g = this.game;
    if (!g || !this.first || !this.width) return;
    const b = g.bird;
    this.time += dt;
    const lit = this.light.uniforms;
    lit.uTime.value = this.time % 3000;
    let x = b.px + (b.x - b.px) * k;
    let y = b.py + (b.y - b.py) * k;
    let z = b.pz + (b.z - b.pz) * k;
    if (this.shot === "ending" && this.endPath) {
      const at = clamp(this.shotT / ENDING, 0, 1);
      this.endPath.getPointAt(Math.min(1, at + 0.0085), p0);
      this.endPath.getPointAt(Math.min(1, at + 0.012), p1);
      x = p0.x;
      y = p0.y - 1.5;
      z = p0.z;
      dir.subVectors(p1, p0);
      const to = Math.atan2(dir.x, -dir.z);
      b.swing = clamp((to - b.yaw) * 1.4, -1, 1);
      b.yaw = to;
      b.pitch = Math.atan2(dir.y, Math.hypot(dir.x, dir.z)) * 0.8;
      b.bank = b.bank * 0.96 + b.swing * 0.04;
      b.speed = 28;
      b.tuck = 0;
      b.effort = 0.15;
    }
    this.bird.update(b, x, y, z, dt, still || this.calm);
    if (this.bird.downstroke) this.onBeat?.(this.bird.strength);
    this.place(x, y, z, dt);
    const cam = this.camera;
    const eye = cam.position;

    // Lightning lights everything for a blink.
    this.flash *= Math.exp(-dt * 7);
    lit.uFlash.value.w = this.flash > 0.02 ? this.flash * (this.calm ? 0.5 : 1) : 0;

    // The ground under all this.
    this.greenIn -= dt;
    const land = this.ground.uniforms.uLand.value as THREE.Vector4;
    land.y = g.river;
    if (this.greenIn <= 0) {
      this.greenIn = 0.12;
      this.ground.grow(g.green, g.fires.length ? this.scorch : undefined);
    }
    this.land.follow(eye);
    this.water.update(g.dry, dt);
    this.plants.update(eye, p0.set(x, y, z));
    if (this.scenery) {
      const w = g.plan.id === "mills" && !g.over ? 0.02 : 0.55;
      this.scenery.update(dt, this.time, w, eye);
      const s = this.scenery.snow;
      if (s.visible && s.scale.y < 1) s.scale.y = Math.min(1, s.scale.y + dt * 0.22);
    }
    this.ships?.update(g, k, dt, this.time, this.motes);
    this.rain.update(g, dt);
    this.bolt.update(eye, dt);
    this.trails.update(
      this.bird.tips,
      clamp((b.speed - 38) / 26, 0, 1) * (1 - b.tuck * 0.5),
      eye,
      dt,
    );
    this.wanted.update(g, dt);

    // The flock.
    const shade = this.ground.uniforms.uShade.value as THREE.Vector4[];
    this.puffs.begin();
    let n = 0;
    let volumes = 0;
    let inside = 0;
    const alive = new Set<number>();
    for (const c of g.clouds) {
      alive.add(c.id);
      let v = this.clouds.get(c.id);
      if (!v) {
        v = new CloudView(this.cloudBox, this.cloudBase ?? spare());
        this.clouds.set(c.id, v);
        if (this.cloudBase) this.over.add(v.mesh);
      }
      const cx = c.px + (c.x - c.px) * k;
      const cy = c.py + (c.y - c.py) * k;
      const cz = c.pz + (c.z - c.pz) * k;
      const d = Math.hypot(cx - x, cy - y, cz - z);
      const minds =
        c.fear > 0.12 || d < 120
          ? Math.atan2(x - cx, -(z - cz)) + (c.fear > 0.3 ? Math.PI : 0)
          : null;
      v.update(c, cx, cy, cz, still ? 0.0001 : dt, minds);
      const ed = Math.hypot(cx - eye.x, cy - eye.y, cz - eye.z);
      inside = Math.max(inside, clamp(1.15 - ed / c.r, 0, 1));
      v.mesh.visible = false;
      p0.set(cx, cy, cz).applyMatrix4(cam.matrixWorldInverse);
      const seen = p0.z < c.r * 2.4 && c.swallowed < 0.98 && ed < 3600;
      if (seen) {
        if (this.cloudBase) {
          v.mesh.visible = true;
          v.mesh.renderOrder = -ed;
          volumes++;
        } else puffFlock(v.shape.blobs, c, cx, cy, cz, lit.uSun.value, this.puffs);
      }
      if (n < SHADES - 1) shade[n++].set(cx, cy, cz, c.swallowed ? 0 : c.r * 1.05);
    }
    // Without a shadow map, a soft dark spot says how high she is.
    if (!this.q.shadow && n < SHADES) shade[n++].set(x, y, z, 2.7);
    for (; n < SHADES; n++) shade[n].w = 0;
    for (const [id, v] of this.clouds)
      if (!alive.has(id)) {
        this.over.remove(v.mesh);
        v.dispose();
        this.clouds.delete(id);
      }
    standing(g, this.puffs, this.time, eye, this.level !== "low");
    this.motes.update(dt, this.puffs);
    this.puffs.end(cam);
    this.wet *= Math.exp(-dt * 0.75);
    this.lens.set(this.calm ? 0 : this.wet * (1 - inside), inside, this.flash * 0.05, 0.34);

    if (this.q.shadow) {
      const s = lit.uSun.value;
      p1.set(x, y, z).addScaledVector(dir.set(-Math.sin(-b.yaw), 0, -Math.cos(b.yaw)), 16);
      // Shift by whole texels so still shadows don't crawl.
      const t = 124 / this.q.shadow;
      p1.set(Math.round(p1.x / t) * t, Math.round(p1.y / t) * t, Math.round(p1.z / t) * t);
      this.sun.target.position.copy(p1);
      this.sun.position.copy(p1).addScaledVector(s, 230);
    }
    this.sky.look(cam);

    const r = this.renderer;
    r.info.reset();
    if (this.frame && this.cloudBase) {
      this.screen.set(1 / this.frame.clouds.width, 1 / this.frame.clouds.height, NEAR, FAR);
      this.cloudBase.uniforms.uFrame.value = (this.cloudBase.uniforms.uFrame.value + 1) % 64;
      this.frame.draw(r, this.scene, this.over, cam, this.time);
    } else {
      r.setRenderTarget(null);
      r.clear();
      r.render(this.scene, cam);
    }
    this.cost.calls = r.info.render.calls;
    this.cost.triangles = r.info.render.triangles;
    this.cost.puffs = this.puffs.mesh.geometry.instanceCount;
    this.cost.volumes = volumes;
    this.cost.ratio = this.ratio;
    if (!still) this.pace(dt);
  }

  /** Step the picture down when frames stay slow, and back up when there is room. */
  private pace(dt: number) {
    if (dt > 0.24) return;
    if (dt > 1 / 38) this.slow += dt;
    else this.slow = Math.max(0, this.slow - dt * 0.6);
    if (dt < 1 / 55) this.quick += dt;
    else this.quick = Math.max(0, this.quick - dt * 3);
    const most = Math.min(devicePixelRatio || 1, this.q.ratio);
    if (this.slow > 1.6) {
      this.slow = 0;
      this.quick = 0;
      if (this.ratio > 0.72) this.setRatio(Math.max(0.7, this.ratio * 0.8));
      else this.tooSlow = true;
    } else if (this.quick > 14 && this.ratio < most) {
      this.quick = 0;
      this.setRatio(Math.min(most, this.ratio * 1.12));
    }
  }

  private setRatio(v: number) {
    this.ratio = v;
    this.width = 0;
    this.resize();
  }

  private resize() {
    const w = this.host.clientWidth;
    const h = this.host.clientHeight;
    if (!w || !h || (w === this.width && h === this.height)) return;
    this.width = w;
    this.height = h;
    this.renderer.setPixelRatio(this.ratio);
    this.renderer.setSize(w, h, false);
    this.frame?.size(Math.round(w * this.ratio), Math.round(h * this.ratio));
  }

  /** Where a point in the valley falls on the screen, in CSS pixels. */
  project(x: number, y: number, z: number, out: { x: number; y: number; behind: boolean }) {
    p0.set(x, y, z).applyMatrix4(this.camera.matrixWorldInverse);
    out.behind = p0.z > -0.5;
    p0.applyMatrix4(this.camera.projectionMatrix);
    out.x = (p0.x * 0.5 + 0.5) * this.width;
    out.y = (0.5 - p0.y * 0.5) * this.height;
    return out;
  }

  /** Bytes of textures on the graphics card, worked out from their sizes. */
  weigh(): number {
    const a = this.first;
    const tile = this.q.tile ** 2 * 13 * 4 * 1.33 * 2;
    const bird = (this.q.sharp ? 2048 : 1024) ** 2 * 4 * 1.33 * 2;
    const land = 513 * 1025 * (4 + 4 * 1.33 + 2) + 512 * 1024 * 4 * 1.33 + 128 * 256 * 4;
    const small = 512 * 512 * 4 * 1.33 * 2 + 256 * 256 * 4 * 1.33 + 48 ** 3 * 2;
    const px = this.width * this.height * this.ratio ** 2;
    const frame = this.frame
      ? px * (8 + 4) * (1 + this.q.samples) + px * this.q.share ** 2 * 8
      : px * 8;
    void a;
    return tile + bird + land + small + frame + this.q.shadow ** 2 * 4;
  }

  setCalm(c: boolean) {
    this.calm = c;
  }

  dispose() {
    this.stop.abort();
    for (const c of this.clouds.values()) c.dispose();
    this.cloudBase?.dispose();
    this.cloudBox.dispose();
    this.ships?.dispose();
    if (this.first) {
      for (const x of [
        this.ground,
        this.land,
        this.sky,
        this.water,
        this.plants,
        this.scenery,
        this.bird,
        this.rain,
        this.wanted,
        this.puffs,
        this.frame,
        this.map,
        this.env,
      ])
        x?.dispose();
      this.bolt.strip.dispose();
      for (const s of this.trails.strips) s.dispose();
    }
    this.assets.dispose();
    this.sun.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}

let blank: THREE.ShaderMaterial | null = null;
/** A stand-in where clouds are puffs and need no material of their own. */
function spare(): THREE.ShaderMaterial {
  blank ??= cloudMaterial({}, null as unknown as THREE.Data3DTexture, { steps: 1, stride: 1 });
  return blank;
}

const dir = new THREE.Vector3();
const right = new THREE.Vector3();
const p0 = new THREE.Vector3();
const p1 = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
void mix;
